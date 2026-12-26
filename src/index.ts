export type { ApiGatewayV2Event, ApiGatewayV2Response } from './adapters/aws-lambda-handler.js';
export { AwsLambdaHandler } from './adapters/aws-lambda-handler.js';
export { CloudflareWorkerHandler } from './adapters/cloudflare-worker-handler.js';
export { NodeHttpHandler, type NodeHttpHandlerOptions } from './adapters/node-http-handler.js';
export { WebhookHandler } from './adapters/webhook-handler.js';
export {
  ApprovalGateBotBridge,
  type ApprovalGateBridgeOptions,
  type ApprovalGateData,
  type GateAuthorizer,
  type GateConflictReason,
  type DecideGateCasOptions,
  type GateDecisionCachedResult,
  type GateDecisionResult,
  type GateDecisionScope,
  type GateDecisionStatus,
  type TmaGateDecisionInput,
  type TmaGateDecisionResult,
} from './orchestration/approval-gate-bridge.js';
export type { BinaryInput } from './core/api-client.js';
export { ApiClient } from './core/api-client.js';
export type {
  BotClient,
  BotClientEventMap,
  BotEventHandler,
  BotEventName,
  CreateBotClientOptions,
} from './core/bot-client.js';
export { createBotClient } from './core/bot-client.js';
export { BotKernel } from './core/bot-kernel.js';
export { CircuitBreaker } from './core/circuit-breaker.js';
export { Context } from './core/context.js';
export {
  CircuitOpenError,
  CoreError,
  SessionConflictError,
  TelegramApiError,
} from './core/errors.js';
export { SessionManager } from './fsm/session-manager.js';
export { BoundedConcurrencyQueue, QueueOverflowError } from './guards/bounded-concurrency.js';
export { TokenBucketRateLimiter } from './guards/token-bucket-rate-limiter.js';
export { createApiHooks } from './observability/api-hooks.js';
export { EcsJsonLogger } from './observability/ecs-logger.js';
export { InMemoryMetrics } from './observability/metrics.js';
export { createRuntimeHooks } from './observability/runtime-hooks.js';
export { TreeRouter } from './router/router.js';
export { BotRuntime } from './runtime/bot-runtime.js';
export type { DraftStreamOptions } from './runtime/draft-stream.js';
export { ActiveDraftRegistry, DraftStreamSession } from './runtime/draft-stream.js';
export { MAX_RICH_MESSAGE_LENGTH, RichMessageBuilder } from './core/rich-message.js';
export { MemorySessionStorage } from './storage/memory-session-storage.js';
export { FailsafeSessionStorage } from './storage/failsafe-session-storage.js';
export type {
  RedisLikeClient,
  RedisLikeTransaction,
  SessionCrypto,
} from './storage/redis-session-storage.js';
export { RedisSessionStorage } from './storage/redis-session-storage.js';
export { createSessionKey, createSessionNamespace } from './tenant/key-namespace.js';
export { MockApiClient } from './testkit/mock-api-client.js';
export { MockBotClient } from './testkit/mock-bot-client.js';
export {
  createCallbackUpdate,
  createGuestMessageUpdate,
  createManagedBotUpdate,
  createMessageUpdate,
  createSharedWidgetQueryUpdate,
  createStoppedDraftUpdate,
  createSubscriptionUpdate,
  createTonTransferUpdate,
  createWidgetQueryUpdate,
} from './testkit/update-factory.js';

export type {
  ApiCallEvent,
  ApiClientOptions,
  ApiErrorEvent,
  ApiResultEvent,
  CasResult,
  CircuitBreakerOptions,
  ContextShortcuts,
  Handler,
  JsonObject,
  JsonValue,
  LogEvent,
  Logger,
  MetricsCollector,
  Middleware,
  PollingOptions,
  RetryOptions,
  RouteCandidate,
  RuntimeErrorEvent,
  RuntimeHooks,
  RuntimeLifecycle,
  RuntimeUpdateEvent,
  SessionEnvelope,
  SessionStorage,
  UpdateSource,
  VersionedValue,
  WebhookHandlerOptions,
  WebhookRequest,
  WebhookResponse,
} from './types/core.js';
export type {
  ApiMethods,
  BotSubscriptionUpdated,
  CallbackQuery,
  Chat,
  EditMessageReplyMarkupOptions,
  EditMessageTextOptions,
  EphemeralMessageParameters,
  InlineKeyboardButton,
  InlineKeyboardMarkup,
  InputRichMessage,
  KeyboardButton,
  ManagedBotUpdated,
  Message,
  MessageGenerationStopped,
  RichBlock,
  SendDocumentOptions,
  SendMessageOptions,
  SentGuestMessage,
  SharedWidgetQuery,
  StarAmount,
  TonWalletCard,
  TonWalletTransfer,
  UniqueGift,
  Update,
  User,
  Widget,
  WidgetQuery,
  WidgetQueryType,
} from './types/telegram.js';
export type { TelegramApiMethodPayloads } from './types/telegram.payloads.generated.js';
export type { TelegramApiMethodResults } from './types/telegram.results.generated.js';
export type { CapturedWebhook } from './debugger/webhook-debugger.js';
export { WebhookDebugger } from './debugger/webhook-debugger.js';
export { PollingSource } from './update-loop/polling.js';
export { isFreshUpdate, isValidTelegramUpdate } from './update-loop/update-validator.js';
export { WebhookSource } from './update-loop/webhook.js';

export * from './tma/index.js';
export * from './payments/index.js';
