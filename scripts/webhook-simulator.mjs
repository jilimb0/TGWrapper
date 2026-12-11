import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

export function buildSyntheticUpdate(kind = 'message', updateId = 1) {
  const now = Math.floor(Date.now() / 1000);
  const baseUser = { id: 1000 + (updateId % 50), is_bot: false, first_name: 'SimUser' };
  const baseChat = { id: 2000 + (updateId % 20), type: 'private' };

  switch (kind) {
    case 'callback':
      return {
        update_id: updateId,
        callback_query: {
          id: `cb_${updateId}`,
          from: baseUser,
          chat_instance: `ci_${updateId}`,
          data: `action:confirm:${updateId}`,
        },
      };
    case 'guest_message':
      return {
        update_id: updateId,
        guest_message: {
          message_id: updateId,
          date: now,
          chat: baseChat,
          from: baseUser,
          text: `guest ping #${updateId}`,
        },
      };
    case 'widget_query':
      return {
        update_id: updateId,
        widget_query: {
          id: `wq_${updateId}`,
          from: baseUser,
          data: JSON.stringify({ step: updateId }),
        },
      };
    case 'ton_transfer':
      return {
        update_id: updateId,
        widget_query: {
          id: `ton_${updateId}`,
          from: baseUser,
          ton_wallet_transfer: { amount_nano: '1000000000', tx_hash: `hash_${updateId}` },
        },
      };
    case 'message':
    default:
      return {
        update_id: updateId,
        message: {
          message_id: updateId,
          date: now,
          chat: baseChat,
          from: baseUser,
          text: `/sim ${updateId}`,
        },
      };
  }
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  );
  return sortedValues[idx] ?? 0;
}

async function defaultTransport(url, init) {
  const response = await fetch(url, init);
  await response.arrayBuffer();
  return { status: response.status };
}

async function sendWebhookRequest(
  url,
  body,
  secret,
  headerName = 'x-telegram-bot-api-secret-token',
  transport = defaultTransport,
) {
  const started = performance.now();
  const headers = { 'content-type': 'application/json' };
  if (secret !== undefined) {
    headers[headerName] = secret;
  }
  const response = await transport(url, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return {
    status: response.status,
    durationMs: performance.now() - started,
  };
}

export async function runReplay({ url, updates, secret, concurrency = 4, transport }) {
  const statusCounts = {};
  const latencies = [];
  let cursor = 0;

  async function worker() {
    while (cursor < updates.length) {
      const idx = cursor;
      cursor += 1;
      const item = updates[idx];
      const res = await sendWebhookRequest(url, item, secret, undefined, transport);
      statusCounts[res.status] = (statusCounts[res.status] ?? 0) + 1;
      latencies.push(res.durationMs);
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, updates.length)) }, () => worker()),
  );
  latencies.sort((a, b) => a - b);

  return {
    total: updates.length,
    statusCounts,
    p50Ms: Number(percentile(latencies, 50).toFixed(2)),
    p95Ms: Number(percentile(latencies, 95).toFixed(2)),
  };
}

export async function runFuzz({ url, count = 20, concurrency = 4, secret, transport }) {
  const kinds = ['message', 'callback', 'guest_message', 'widget_query', 'ton_transfer'];
  const statusCounts = {};
  const latencies = [];
  let cursor = 0;

  async function worker() {
    while (cursor < count) {
      const idx = cursor;
      cursor += 1;

      let payload;
      let reqSecret = secret;
      if (idx % 7 === 5) {
        payload = '{malformed-json';
      } else if (idx % 7 === 6) {
        payload = buildSyntheticUpdate('message', 90_000 + idx);
        reqSecret = 'invalid-secret';
      } else {
        const kind = kinds[idx % kinds.length];
        payload = buildSyntheticUpdate(kind, 10_000 + idx);
      }

      const res = await sendWebhookRequest(url, payload, reqSecret, undefined, transport);
      statusCounts[res.status] = (statusCounts[res.status] ?? 0) + 1;
      latencies.push(res.durationMs);
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, count)) }, () => worker()),
  );
  latencies.sort((a, b) => a - b);

  return {
    total: count,
    statusCounts,
    p50Ms: Number(percentile(latencies, 50).toFixed(2)),
    p95Ms: Number(percentile(latencies, 95).toFixed(2)),
  };
}

export async function startDebugInspector(webhookDebugger, port = 4310) {
  const server = createServer((req, res) => {
    const reqUrl = req.url ?? '/';
    if (req.method === 'GET' && reqUrl === '/__debug/count') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ count: webhookDebugger.size }));
      return;
    }
    if (req.method === 'POST' && reqUrl === '/__debug/clear') {
      webhookDebugger.clear();
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(webhookDebugger.renderPage());
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return server;
}

function parseArg(args, name, fallback) {
  const prefix = `--${name}=`;
  const eq = args.find((a) => a.startsWith(prefix));
  if (eq) return eq.slice(prefix.length);
  const idx = args.indexOf(`--${name}`);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return fallback;
}

async function runCli() {
  const args = process.argv.slice(2);
  const mode = parseArg(args, 'mode', 'replay');
  const url = parseArg(args, 'url', 'http://127.0.0.1:3000/webhook');
  const secret = parseArg(args, 'secret', process.env.TELEGRAM_WEBHOOK_SECRET);
  const count = Number(parseArg(args, 'count', '25'));
  const concurrency = Number(parseArg(args, 'concurrency', '4'));
  const fixturePath = parseArg(args, 'fixture', '');
  const kind = parseArg(args, 'kind', 'message');

  let result;
  if (mode === 'fuzz') {
    result = await runFuzz({ url, count, concurrency, secret });
  } else {
    let updates;
    if (fixturePath) {
      const raw = readFileSync(fixturePath, 'utf8').trim();
      if (raw.startsWith('[')) {
        updates = JSON.parse(raw);
      } else {
        updates = raw
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => JSON.parse(line));
      }
    } else {
      updates = Array.from({ length: count }, (_, i) => buildSyntheticUpdate(kind, i + 1));
    }
    result = await runReplay({ url, updates, secret, concurrency });
  }

  console.log(JSON.stringify({ mode, url, ...result }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
