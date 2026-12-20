export interface EmulatedMessage {
  message_id: number;
  chat: { id: number | string; type: string };
  text?: string;
  parse_mode?: string;
  reply_markup?: unknown;
  date: number;
}

export interface EmulatedCallbackAnswer {
  callback_query_id: string;
  text?: string;
  show_alert?: boolean;
}

export interface BotApiResponse<T = unknown> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}

export class TelegramBotEmulator {
  private nextMessageId = 1;
  private nextUpdateId = 100;
  private readonly messages = new Map<string, EmulatedMessage>();
  private readonly callbacks: EmulatedCallbackAnswer[] = [];
  private updateQueue: Array<Record<string, unknown>> = [];

  constructor(
    private readonly botUser: { id: number; username: string; first_name: string } = {
      id: 999000,
      username: 'emulated_bot',
      first_name: 'Emulated Bot',
    },
  ) {}

  reset(): void {
    this.nextMessageId = 1;
    this.nextUpdateId = 100;
    this.messages.clear();
    this.callbacks.length = 0;
    this.updateQueue = [];
  }

  pushUpdate(update: Record<string, unknown>): number {
    const updateId = typeof update.update_id === 'number' ? update.update_id : this.nextUpdateId++;
    this.updateQueue.push({ ...update, update_id: updateId });
    return updateId;
  }

  getSentMessages(chatId?: number | string): EmulatedMessage[] {
    const all = [...this.messages.values()];
    if (chatId === undefined) return all;
    return all.filter((m) => String(m.chat.id) === String(chatId));
  }

  getAnsweredCallbacks(): EmulatedCallbackAnswer[] {
    return [...this.callbacks];
  }

  handleRequest(method: string, payload: Record<string, unknown> = {}): BotApiResponse {
    switch (method) {
      case 'getMe':
        return {
          ok: true,
          result: { ...this.botUser, is_bot: true },
        };

      case 'sendMessage': {
        const chatId = payload.chat_id as number | string | undefined;
        if (chatId === undefined) {
          return { ok: false, error_code: 400, description: 'Bad Request: chat_id is required' };
        }
        const messageId = this.nextMessageId++;
        const msg: EmulatedMessage = {
          message_id: messageId,
          chat: { id: chatId, type: 'private' },
          ...(typeof payload.text === 'string' ? { text: payload.text } : {}),
          ...(typeof payload.parse_mode === 'string' ? { parse_mode: payload.parse_mode } : {}),
          ...(payload.reply_markup !== undefined ? { reply_markup: payload.reply_markup } : {}),
          date: Math.floor(Date.now() / 1000),
        };
        this.messages.set(`${chatId}:${messageId}`, msg);
        return { ok: true, result: msg };
      }

      case 'editMessageText': {
        const chatId = payload.chat_id as number | string | undefined;
        const messageId = payload.message_id as number | undefined;
        const key = `${chatId}:${messageId}`;
        const existing = this.messages.get(key);
        if (!existing) {
          return {
            ok: false,
            error_code: 400,
            description: 'Bad Request: message to edit not found',
          };
        }
        const updated: EmulatedMessage = {
          ...existing,
          ...(typeof payload.text === 'string' ? { text: payload.text } : {}),
          ...(payload.reply_markup !== undefined ? { reply_markup: payload.reply_markup } : {}),
        };
        this.messages.set(key, updated);
        return { ok: true, result: updated };
      }

      case 'answerCallbackQuery': {
        const callbackQueryId = String(payload.callback_query_id ?? '');
        if (!callbackQueryId) {
          return {
            ok: false,
            error_code: 400,
            description: 'Bad Request: callback_query_id is required',
          };
        }
        this.callbacks.push({
          callback_query_id: callbackQueryId,
          ...(typeof payload.text === 'string' ? { text: payload.text } : {}),
          ...(typeof payload.show_alert === 'boolean' ? { show_alert: payload.show_alert } : {}),
        });
        return { ok: true, result: true };
      }

      case 'getUpdates': {
        const offset = typeof payload.offset === 'number' ? payload.offset : undefined;
        if (offset !== undefined) {
          this.updateQueue = this.updateQueue.filter((u) => Number(u.update_id) >= offset);
        }
        const batch = [...this.updateQueue];
        this.updateQueue = [];
        return { ok: true, result: batch };
      }

      default:
        return { ok: false, error_code: 404, description: `Not Found: unknown method ${method}` };
    }
  }

  createFetch(): typeof fetch {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(rawUrl);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const method = segments[segments.length - 1] ?? '';

      let payload: Record<string, unknown> = {};
      if (typeof init?.body === 'string' && init.body.trim().length > 0) {
        payload = JSON.parse(init.body) as Record<string, unknown>;
      }

      const body = this.handleRequest(method, payload);
      return new Response(JSON.stringify(body), {
        status: body.ok ? 200 : (body.error_code ?? 400),
        headers: { 'Content-Type': 'application/json' },
      });
    };
  }
}
