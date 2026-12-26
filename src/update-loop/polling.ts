import { abortableDelay } from '../core/abortable-delay.js';
import type { ApiClient } from '../core/api-client.js';
import { CoreError, TelegramApiError } from '../core/errors.js';
import type { PollingOptions, UpdateSource } from '../types/core.js';
import type { Update } from '../types/telegram.js';
import { isFreshUpdate, isValidTelegramUpdate } from './update-validator.js';

const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 30_000;

interface InternalPollingOptions {
  limit: number;
  timeoutSeconds: number;
  dropPendingUpdates: boolean;
  signal: AbortSignal | undefined;
}

export class PollingSource implements UpdateSource {
  private readonly apiClient: ApiClient;
  private readonly options: InternalPollingOptions;
  private running = false;
  private offset = 0;
  private stopController = new AbortController();

  public constructor(apiClient: ApiClient, options: PollingOptions = {}) {
    this.apiClient = apiClient;
    this.options = {
      limit: options.limit ?? 100,
      timeoutSeconds: options.timeoutSeconds ?? 30,
      dropPendingUpdates: options.dropPendingUpdates ?? true,
      signal: options.signal,
    };
  }

  public async run(onUpdate: (update: Update) => Promise<void>): Promise<void> {
    this.running = true;
    this.stopController = new AbortController();
    const signal = this.options.signal
      ? AbortSignal.any([this.stopController.signal, this.options.signal])
      : this.stopController.signal;
    let failures = 0;

    while (this.running && !signal.aborted) {
      let response: unknown;
      try {
        response = await this.apiClient.callApi(
          'getUpdates',
          {
            offset: this.offset,
            timeout: this.options.timeoutSeconds,
            limit: this.options.limit,
          },
          { signal },
        );
        failures = 0;
      } catch (error: unknown) {
        // ApiClient has already logged the error and reported it to onApiError.
        if (signal.aborted) {
          break;
        }
        if (!isTransient(error)) {
          throw error;
        }
        failures += 1;
        await abortableDelay(resolveBackoffMs(error, failures), signal);
        continue;
      }

      if (!Array.isArray(response)) {
        continue;
      }

      for (const candidate of response) {
        if (!isValidTelegramUpdate(candidate)) {
          continue;
        }

        const update = candidate as Update;
        this.offset = update.update_id + 1;

        if (this.options.dropPendingUpdates && !isFreshUpdate(update)) {
          continue;
        }

        await onUpdate(update);
      }
    }
  }

  public async stop(): Promise<void> {
    this.running = false;
    this.stopController.abort();
  }
}

function isTransient(error: unknown): boolean {
  if (error instanceof TelegramApiError) {
    return error.errorCode === 429 || error.errorCode >= 500;
  }
  return (
    error instanceof CoreError && (error.code === 'NETWORK_ERROR' || error.code === 'CIRCUIT_OPEN')
  );
}

function resolveBackoffMs(error: unknown, failures: number): number {
  const bounded = Math.min(BACKOFF_BASE_MS * 2 ** (failures - 1), BACKOFF_MAX_MS);
  const retryAfter = error instanceof TelegramApiError ? error.parameters?.retry_after : undefined;
  const floor = typeof retryAfter === 'number' ? retryAfter * 1000 : 0;
  return floor + Math.random() * bounded;
}
