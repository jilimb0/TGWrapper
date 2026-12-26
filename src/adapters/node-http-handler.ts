import type { WebhookRequest, WebhookResponse } from '../types/core.js';
import type { WebhookHandler } from './webhook-handler.js';

export interface NodeLikeIncomingMessage {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', listener: (chunk: unknown) => void): void;
  on(event: 'end', listener: () => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
}

export interface NodeLikeServerResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

export interface NodeHttpHandlerOptions {
  /** Larger bodies get a 413. Default: 1 MiB, far above any Telegram update. */
  maxBodyBytes?: number;
}

export class NodeHttpHandler {
  private readonly handler: WebhookHandler;
  private readonly maxBodyBytes: number;

  public constructor(handler: WebhookHandler, options: NodeHttpHandlerOptions = {}) {
    this.handler = handler;
    this.maxBodyBytes = options.maxBodyBytes ?? 1_048_576;
  }

  public async handle(req: NodeLikeIncomingMessage, res: NodeLikeServerResponse): Promise<void> {
    const headers: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      headers[key] = Array.isArray(value) ? value[0] : value;
    }
    const request: Omit<WebhookRequest, 'rawBody'> = { method: req.method ?? 'GET', headers };

    const rejected = this.handler.reject(request);
    if (rejected) {
      this.respond(res, rejected);
      return;
    }

    const rawBody = await this.readBody(req);
    if (rawBody === null) {
      res.setHeader('connection', 'close');
      this.respond(res, {
        status: 413,
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: '{"error":"payload_too_large"}',
      });
      return;
    }

    this.respond(res, await this.handler.handle({ ...request, rawBody }));
  }

  /** Resolves to null as soon as the body is over the limit; later chunks are dropped. */
  private readBody(req: NodeLikeIncomingMessage): Promise<string | null> {
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    return new Promise((resolve, reject) => {
      req.on('data', (chunk: unknown) => {
        const data = chunk instanceof Uint8Array ? chunk : new TextEncoder().encode(String(chunk));
        bytes += data.byteLength;
        if (bytes > this.maxBodyBytes) {
          text = '';
          resolve(null);
          return;
        }
        text += decoder.decode(data, { stream: true });
      });
      req.on('end', () => resolve(text + decoder.decode()));
      req.on('error', (error: Error) => reject(error));
    });
  }

  private respond(res: NodeLikeServerResponse, response: WebhookResponse): void {
    res.statusCode = response.status;
    for (const [header, value] of Object.entries(response.headers)) {
      res.setHeader(header, value);
    }
    res.end(response.body);
  }
}
