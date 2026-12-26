import type { ApiClientOptions, JsonObject, RetryOptions } from '../types/core.js';
import type { TelegramApiMethodPayloads } from '../types/telegram.payloads.generated.js';
import type { TelegramApiMethodResults } from '../types/telegram.results.generated.js';
import type { TelegramApiMethodName } from '../types/telegram.schema.generated.js';
import { abortableDelay } from './abortable-delay.js';
import { CircuitBreaker } from './circuit-breaker.js';
import { CircuitOpenError, CoreError, TelegramApiError } from './errors.js';

const DEFAULT_RETRY: RetryOptions = {
  maxRetries: 3,
  baseDelayMs: 300,
  maxDelayMs: 5_000,
  jitterRatio: 0,
};

/** A longer flood wait is left to the caller: it would outlive a webhook request. */
const MAX_RETRY_AFTER_MS = 30_000;

const REQUEST_TIMEOUT_MS = 10_000;
const UPLOAD_TIMEOUT_MS = 60_000;
/** Slowest upload link that still finishes in time: 1 Mbit/s. */
const MIN_UPLOAD_BYTES_PER_MS = 125;

/** Fields where Telegram accepts a URL and downloads the file before it answers. */
const FILE_FIELD =
  /^(?:animation|audio|document|media|photo|sticker|thumbnail|video|video_note|voice)$/;

/** Methods that can run twice with the same effect. Anything else is not repeated blindly. */
const IDEMPOTENT_METHOD = /^(?:(?:get|set|delete|edit|answer)[A-Z]|sendChatAction$)/;

/** Failures before the connection exists: Telegram cannot have seen the request. */
const NOT_SENT_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** True for a client-side abort of a request that Telegram was allowed to hold open. */
class RequestAbortedError extends CoreError {}

export class ApiClient {
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly logger?: ApiClientOptions['logger'];
  private readonly metrics?: ApiClientOptions['metrics'];
  private readonly retry: RetryOptions;
  private readonly fetchImpl: typeof fetch;
  private readonly mockResponder?: ApiClientOptions['mockResponder'];
  private readonly circuitBreaker: CircuitBreaker;
  private readonly onApiCall?: ApiClientOptions['onApiCall'];
  private readonly onApiResult?: ApiClientOptions['onApiResult'];
  private readonly onApiError?: ApiClientOptions['onApiError'];

  public constructor(options: ApiClientOptions) {
    this.token = options.token;
    this.baseUrl = options.baseUrl ?? 'https://api.telegram.org';
    this.logger = options.logger;
    this.metrics = options.metrics;
    this.retry = { ...DEFAULT_RETRY, ...options.retry };
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.mockResponder = options.mockResponder;
    this.circuitBreaker = new CircuitBreaker(options.circuitBreaker);
    this.onApiCall = options.onApiCall;
    this.onApiResult = options.onApiResult;
    this.onApiError = options.onApiError;
  }

  public async callApi<
    TMethod extends TelegramApiMethodName,
    TResponse = TelegramApiMethodResults[TMethod],
  >(
    method: TMethod,
    payload: TelegramApiMethodPayloads[TMethod],
    options: { signal?: AbortSignal } = {},
  ): Promise<TResponse> {
    return this.callApiUnsafe(method, payload as JsonObject, options);
  }

  public async callApiUnsafe<TResponse = unknown>(
    method: string,
    payload: JsonObject,
    options: { signal?: AbortSignal } = {},
  ): Promise<TResponse> {
    const { signal } = options;
    const requestId = crypto.randomUUID();
    const started = Date.now();
    let mayBeApplied = false;
    // Built once: a stream can be read only once, and a retry must send the same bytes.
    let body: Promise<string | FormData> | undefined;
    const getBody = () => {
      body ??= this.createBody(payload);
      return body;
    };

    for (let attempt = 1; attempt <= this.retry.maxRetries + 1; attempt += 1) {
      try {
        await this.onApiCall?.({
          requestId,
          method,
          attempt,
          payload,
        });
        this.circuitBreaker.beforeRequest(Date.now());
        const response = await this.executeRequest<TResponse>(
          method,
          payload,
          getBody,
          signal,
        ).catch((error: unknown) => {
          if (mayBeApplied && isAlreadyApplied(method, payload, error)) {
            return true as TResponse;
          }
          throw error;
        });
        const durationMs = Date.now() - started;
        this.circuitBreaker.onSuccess();
        await this.onApiResult?.({
          requestId,
          method,
          attempt,
          durationMs,
        });

        this.metrics?.observe('telegram_api_latency_ms', durationMs, { method });

        this.logger?.log({
          level: 'info',
          event: 'telegram_api_call_success',
          timestamp: new Date().toISOString(),
          requestId,
          data: {
            method,
            attempt,
            duration_ms: durationMs,
          },
        });
        return response;
      } catch (error: unknown) {
        if (error instanceof CircuitOpenError) {
          this.metrics?.increment('circuit_breaker_open_count', 1, { method });
        } else if (error instanceof RequestAbortedError) {
          this.circuitBreaker.onAborted();
          if (signal?.aborted) {
            // The caller cancelled the request: not an error to report.
            throw error;
          }
        } else {
          this.circuitBreaker.onFailure(Date.now());
        }

        mayBeApplied ||=
          isServerError(error) ||
          (error instanceof CoreError && error.details?.outcome === 'unknown');
        const retryDelay = this.resolveRetryDelay(method, error, attempt);
        const shouldRetry =
          retryDelay !== null && attempt <= this.retry.maxRetries && !signal?.aborted;
        await this.onApiError?.({
          requestId,
          method,
          attempt,
          durationMs: Date.now() - started,
          retrying: shouldRetry,
          retryDelayMs: retryDelay ?? 0,
          error,
        });
        if (shouldRetry) {
          this.metrics?.increment('transport_retries', 1, { method });
        }

        this.logger?.log({
          level: 'error',
          event: 'telegram_api_call_error',
          timestamp: new Date().toISOString(),
          requestId,
          data: {
            method,
            attempt,
            duration_ms: Date.now() - started,
            retry_ms: retryDelay ?? 0,
            retrying: shouldRetry,
            error: error instanceof Error ? error.message : 'unknown',
            message: error instanceof Error ? error.message : 'unknown',
          },
        });

        if (!shouldRetry) {
          throw error;
        }

        await abortableDelay(retryDelay, signal);
        if (signal?.aborted) {
          throw error;
        }
      }
    }

    throw new CoreError('NETWORK_ERROR', 'Unexpected retry loop state', false);
  }

  private async executeRequest<TResponse>(
    method: string,
    payload: JsonObject,
    getBody: () => Promise<string | FormData>,
    callerSignal?: AbortSignal,
  ): Promise<TResponse> {
    if (this.mockResponder) {
      return this.mockResponder(method, payload) as Promise<TResponse>;
    }

    const longPollMs = resolveLongPollMs(method, payload);
    let timeoutSignal: AbortSignal | undefined;
    const toNetworkError = (error: unknown, retryable: boolean): CoreError => {
      const rawMessage = error instanceof Error ? error.message : 'Unknown network error';
      const safeMessage = this.token ? rawMessage.replaceAll(this.token, '[REDACTED]') : rawMessage;
      if (callerSignal?.aborted) {
        return new RequestAbortedError('NETWORK_ERROR', safeMessage, false);
      }
      if (longPollMs > 0 && timeoutSignal?.aborted) {
        return new RequestAbortedError('NETWORK_ERROR', safeMessage, true);
      }
      const sent = timeoutSignal !== undefined && !wasNotSent(error);
      return new CoreError(
        'NETWORK_ERROR',
        safeMessage,
        retryable,
        sent ? { outcome: 'unknown' } : undefined,
      );
    };

    let response: Response;
    try {
      const body = await getBody();
      const requestInit: RequestInit = {
        method: 'POST',
        body,
      };
      if (typeof body === 'string') {
        requestInit.headers = {
          'content-type': 'application/json',
        };
      }
      timeoutSignal = AbortSignal.timeout(
        typeof body === 'string'
          ? longPollMs + (hasFileUrl(payload) ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS)
          : resolveUploadTimeoutMs(body),
      );
      response = await this.fetchImpl(`${this.baseUrl}/bot${this.token}/${method}`, {
        signal: callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal,
        ...requestInit,
      });
    } catch (error: unknown) {
      throw toNetworkError(error, IDEMPOTENT_METHOD.test(method) || wasNotSent(error));
    }

    let body: {
      ok: boolean;
      result?: TResponse;
      error_code?: number;
      description?: string;
      parameters?: JsonObject;
    };
    try {
      body = (await response.json()) as typeof body;
    } catch (error: unknown) {
      // Telegram may already have applied the call: repeat it only where that is harmless.
      throw toNetworkError(error, IDEMPOTENT_METHOD.test(method));
    }

    if (!body.ok) {
      throw new TelegramApiError(
        body.error_code ?? response.status,
        body.description ?? 'Unknown error',
        body.parameters,
      );
    }

    if (!('result' in body)) {
      throw new CoreError('VALIDATION_ERROR', 'Telegram API response has no result field.', false);
    }

    return body.result as TResponse;
  }

  private resolveRetryDelay(method: string, error: unknown, attempt: number): number | null {
    if (error instanceof TelegramApiError && error.errorCode === 429) {
      const retryAfter = error.parameters?.retry_after;
      if (typeof retryAfter === 'number') {
        const waitMs = retryAfter * 1000;
        return waitMs <= (this.retry.maxRetryAfterMs ?? MAX_RETRY_AFTER_MS) ? waitMs : null;
      }
    }

    if (
      (error instanceof CoreError && error.retryable) ||
      (isServerError(error) && IDEMPOTENT_METHOD.test(method))
    ) {
      const exponential = this.retry.baseDelayMs * 2 ** (attempt - 1);
      return Math.floor(Math.random() * Math.min(exponential, this.retry.maxDelayMs));
    }

    return null;
  }

  public async sendDocument(
    chatId: number | string,
    document: BinaryInput,
    extra: JsonObject = {},
  ): Promise<TelegramApiMethodResults['sendDocument']> {
    return this.callApi('sendDocument', {
      chat_id: chatId,
      document,
      ...extra,
    } as unknown as TelegramApiMethodPayloads['sendDocument']);
  }

  public async sendMessage(
    chatId: number | string,
    text: string,
    extra: JsonObject = {},
  ): Promise<TelegramApiMethodResults['sendMessage']> {
    return this.callApi('sendMessage', {
      chat_id: chatId,
      text,
      ...extra,
    } as TelegramApiMethodPayloads['sendMessage']);
  }

  public async answerCallbackQuery(
    callbackQueryId: string,
    extra: JsonObject = {},
  ): Promise<TelegramApiMethodResults['answerCallbackQuery']> {
    return this.callApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...extra,
    } as TelegramApiMethodPayloads['answerCallbackQuery']);
  }

  public async getFileLink(fileId: string): Promise<string> {
    const result = await this.callApi<'getFile'>('getFile', {
      file_id: fileId,
    } as TelegramApiMethodPayloads['getFile']);
    const path = (result as { file_path?: string }).file_path;
    if (!path) {
      throw new CoreError('VALIDATION_ERROR', 'Telegram file response has no file_path.', false);
    }
    return `${this.baseUrl}/file/bot${this.token}/${path}`;
  }

  public async editMessageText(
    payload: TelegramApiMethodPayloads['editMessageText'],
  ): Promise<TelegramApiMethodResults['editMessageText']> {
    return this.callApi('editMessageText', payload);
  }

  public async editMessageCaption(
    payload: TelegramApiMethodPayloads['editMessageCaption'],
  ): Promise<TelegramApiMethodResults['editMessageCaption']> {
    return this.callApi('editMessageCaption', payload);
  }

  public async editMessageReplyMarkup(
    payload: TelegramApiMethodPayloads['editMessageReplyMarkup'],
  ): Promise<TelegramApiMethodResults['editMessageReplyMarkup']> {
    return this.callApi('editMessageReplyMarkup', payload);
  }

  public async editMessageMedia(
    payload: TelegramApiMethodPayloads['editMessageMedia'],
  ): Promise<TelegramApiMethodResults['editMessageMedia']> {
    return this.callApi('editMessageMedia', payload);
  }

  private containsBinaryPayload(value: unknown): boolean {
    if (isBinaryInput(value)) {
      return true;
    }
    if (Array.isArray(value)) {
      return value.some((item) => this.containsBinaryPayload(item));
    }
    if (value && typeof value === 'object') {
      const values: unknown[] = Object.values(value as Record<string, unknown>);
      return values.some((item) => this.containsBinaryPayload(item));
    }
    return false;
  }

  private async createBody(payload: JsonObject): Promise<string | FormData> {
    return this.containsBinaryPayload(payload)
      ? this.toFormData(payload)
      : JSON.stringify(payload);
  }

  private async toFormData(payload: JsonObject): Promise<FormData> {
    const form = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      await this.appendFormValue(form, key, value);
    }
    return form;
  }

  private async appendFormValue(form: FormData, key: string, value: unknown): Promise<void> {
    if (value === undefined || value === null) {
      return;
    }
    if (isBinaryInput(value)) {
      const file = await toBlob(value);
      form.append(key, file);
      return;
    }
    if (Array.isArray(value) || (typeof value === 'object' && value !== null)) {
      form.append(key, JSON.stringify(value));
      return;
    }
    form.append(key, String(value));
  }
}

/** How long Telegram may legitimately hold the request open before it answers. */
function resolveLongPollMs(method: string, payload: JsonObject): number {
  const seconds = method === 'getUpdates' ? payload.timeout : undefined;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds * 1000)
    : 0;
}

function hasFileUrl(payload: object): boolean {
  return Object.entries(payload).some(([key, value]: [string, unknown]) =>
    typeof value === 'string'
      ? FILE_FIELD.test(key) && /^https?:/i.test(value)
      : typeof value === 'object' && value !== null && hasFileUrl(value),
  );
}

/** Telegram, or a proxy in front of it, failed after it had received the request. */
function isServerError(error: unknown): boolean {
  return error instanceof TelegramApiError && error.errorCode >= 500;
}

function resolveUploadTimeoutMs(form: FormData): number {
  let bytes = 0;
  for (const value of form.values()) {
    bytes += typeof value === 'string' ? 0 : value.size;
  }
  return UPLOAD_TIMEOUT_MS + Math.ceil(bytes / MIN_UPLOAD_BYTES_PER_MS);
}

/** Only for calls whose documented result is `true`; a chat edit returns a Message we do not have. */
function isAlreadyApplied(method: string, payload: JsonObject, error: unknown): boolean {
  if (!(error instanceof TelegramApiError) || error.errorCode !== 400) {
    return false;
  }
  return method === 'deleteMessage'
    ? /message to delete not found/i.test(error.description)
    : /^edit/.test(method) &&
        Boolean(payload.inline_message_id) &&
        /message is not modified/i.test(error.description);
}

function wasNotSent(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
  return typeof code === 'string' && NOT_SENT_CODES.has(code);
}

export type BinaryInput =
  | Blob
  | Uint8Array
  | ArrayBuffer
  | AsyncIterable<Uint8Array | ArrayBuffer | string>;

function isBinaryInput(value: unknown): value is BinaryInput {
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return true;
  }
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return true;
  }
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    Symbol.asyncIterator in (value as Record<string, unknown>)
  );
}

async function toBlob(value: BinaryInput): Promise<Blob> {
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    return value;
  }
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return new Blob([toBlobPart(value)]);
  }

  const stream = value as AsyncIterable<Uint8Array | ArrayBuffer | string>;
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    if (typeof chunk === 'string') {
      chunks.push(new TextEncoder().encode(chunk));
    } else if (chunk instanceof Uint8Array) {
      chunks.push(chunk);
    } else {
      chunks.push(new Uint8Array(chunk));
    }
  }
  return new Blob(chunks.map((chunk) => toBlobPart(chunk)));
}

function toBlobPart(value: Uint8Array | ArrayBuffer): BlobPart {
  if (value instanceof ArrayBuffer) {
    return value.slice(0);
  }

  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer as ArrayBuffer;
}
