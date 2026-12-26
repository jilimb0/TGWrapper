# @tgwrapper/core

## 0.23.0

### Minor Changes

- b743f49: **Breaking, security:** `verifyTonWalletSignData` (`@tgwrapper/core/payments`) now verifies the TON Connect signature. Before, it only compared the `domain` field and returned `verified: true` for any JSON that contained `bot<bot_id>`, so anyone could forge it. Do not trust results of earlier versions.
  
  - New required third argument: `{ address, publicKey }`, the expected signer and its Ed25519 key in hex. You must establish that the key belongs to the address; the function does not check this link. A call with the old two arguments returns `{ verified: false, reason: 'invalid_arguments' }`.
  - The result is now a union: `{ verified: true, address, domain, timestamp, payload }` or `{ verified: false, reason }`. A failed result no longer carries `payload` or `domain`, and `payload` holds only the signed fields.
  - Supports `text`, `binary` and `cell` payloads. Rejects a wrong signature, key, address or domain, a signature older than 900 seconds or more than 60 seconds in the future (both configurable), malformed data and unknown payload types.
  - `@tgwrapper/core/payments` now imports `node:crypto`. On Cloudflare Workers enable `nodejs_compat`.

## 0.22.0

### Minor Changes

- 40273c1: **Behaviour changes**
  
  - `BotRuntime.start()` and `BotClient.start()` no longer reject when an update handler throws: the error goes to the logger, the `onError` hook and the `onError` handlers, and the next update is processed. With none of them set it is printed with `console.error`. An `onError` handler that throws still stops the runtime.
  - A 429 whose `retry_after` is over 30 s rejects at once instead of blocking the caller. Raise the limit with `retry.maxRetryAfterMs`.
  - Retries use full jitter; `retry.jitterRatio` is ignored. 5xx and unreadable answers are now retried for idempotent methods.
  - `NodeHttpHandler` checks the secret before it reads the body, and answers 413 over 1 MiB (`maxBodyBytes`).
  - `ApprovalGateBotBridge` decides only an existing `PENDING` gate, and refuses Mini App decisions unless an `authorize` callback allows them.
  - `TmaSessionBridge.updateSession` uses compare-and-set and may call the updater more than once.
  
  **Fixes and additions**
  
  - A retry of a streamed upload sends the whole file again instead of an empty one, and files sent by URL get 60 s.
  - `NodeHttpHandler` and `AwsLambdaHandler` no longer garble non-ASCII text.
  - `WebhookDebugger` escapes session data and headers and hides secret headers.
  - `createPaymentMiddleware` accepts a `paymentLedger` that keeps a redelivered payment from being credited twice.
  - `FailsafeSessionStorage.degraded` tells whether the in-memory fallback is in use.
- 40273c1: Support for Telegram Bot API 10.x, Mini Apps, Stars payments and CAS approval gates. New packages: `@tgwrapper/emulator` (in-memory Bot API for tests), `@tgwrapper/adapter-sqlite` (sessions in the built-in `node:sqlite`) and `@tgwrapper/markdown` (MarkdownV2 formatting).

### Patch Changes

- 440a12e: `EcsJsonLogger` now redacts secrets and personal data in `data`, like `ConfigurableLogger` already did. Redaction also covers cookies, CVV and one-time codes, and no longer hides dates, UUIDs, token counts and values under id keys such as `chatId`. `message` is masked as user text, so runtime and API error events now also carry the error text in `error`.
- 40273c1: Fix idle long polling: `getUpdates` now gets its own long-poll timeout plus a 10 s margin instead of the flat 10 s request timeout, aborted long polls no longer count as circuit-breaker failures, `PollingSource` backs off and continues after transient errors instead of rejecting, and `stop()` (or the polling `signal`) ends an in-flight poll at once. `callApi` and `callApiUnsafe` accept an optional `{ signal }`.
- 40273c1: File uploads get a timeout that grows with their size instead of the flat 10 s, and non-idempotent calls such as `sendMessage` or `sendDocument` are no longer retried after a timeout or a lost connection, because Telegram may already have applied them. They reject with a `NETWORK_ERROR` whose `retryable` is `false`. Retries after a 429, an open circuit breaker or a failed connection attempt are unchanged. When such a retry of `deleteMessage` or of an inline-message edit finds that the first try was applied, it resolves to `true` instead of rejecting.

## 0.21.1

### Patch Changes

- 31957c7: Add support for Telegram Bot API 10.4:
  - Native HTML Widgets & Shared Widgets (`sendWidget`, `sendSharedWidget`, `answerWidgetQuery`, `editMessageWidgetData`, `editSharedWidgetData`)
  - Widget size & zlib compression limits enforcement (1-32 KB raw, <= 4 KB compressed)
  - TON Wallet integration (`TonWalletCard`, `TonWalletTransfer`, `WidgetQueryWallet`, transaction events and data signing)
  - Ephemeral button replies via `EphemeralMessageParameters` (`callback_query_id`, `replace_callback_query_message`)
  - Rich message quoting in `ReplyParameters` (`quote_rich_texts`)
  - Router matchers (`router.widgetQuery()`, `router.sharedWidgetQuery()`) and Context actions (`ctx.replyWidget()`, `ctx.replySharedWidget()`, `ctx.answerWidgetQuery()`, `ctx.editWidgetData()`, `ctx.editSharedWidget()`)
  - Testkit update factories for widget queries and TON transfers

## 0.21.0

### Minor Changes

- e7a6aab: Add support for Telegram Bot API 10.x and HTMLBubbles:
  - Streaming draft engine via `sendMessageDraft` and `sendRichMessageDraft` with adaptive throttler and `ActiveDraftRegistry`
  - Structured `RichMessageBuilder` with tables, expandable block quotes, and rich blocks up to 32,768 characters
  - `HTMLBubbles` subsystem in `./tma` with bundle minification, 32 KB sandbox byte limit, security scanner, and HMAC state verification
  - Routing for `guest_message` with `ephemeralGuestSessions`, `stopped_message_generation`, `subscription`, and `managed_bot`
  - Telegram Stars & Gifts: `getMyStarBalance`, `createChatSubscriptionInviteLink`, `sendGift` with signatures, and `convertGiftToStars`

## 0.20.2

### Patch Changes

- fix: generate dist-cjs/package.json with type commonjs for Node.js CJS compatibility

## 0.20.1

### Patch Changes

- ed5c65b: Resolve Telegram Bot API schema drift: add ephemeral message methods and latest update keys

## 0.19.0

### Minor Changes

- c2208c5: feat: ecosystem expansion — middleware chain, DynamoDB/MongoDB adapters, webhook debugger

  - Adds global and per-route middleware pipeline with `useMiddleware()` and `Middleware<TContext>` type
  - Adds `@tgwrapper/adapter-dynamodb` — DynamoDB session storage with CAS via condition expressions
  - Adds `@tgwrapper/adapter-mongodb` — MongoDB session storage with CAS via findOneAndUpdate
  - Adds `WebhookDebugger` — opt-in dev tool with ring buffer and HTML inspection page

## 0.17.1

### Patch Changes

- d1b2ac6: Telegram bot api update and fix

## 0.17.0

### Minor Changes

- 41e8d6f: Telegra API update

## 0.16.4

### Patch Changes

- 7b4d99c: Enhance docs, refactor

## 0.16.3

### Patch Changes

- fd432ba: Enhance docs, refactor

## 0.16.2

### Patch Changes

- 8922ff7: ver upgrade

## 0.16.1

### Patch Changes

- 20d6e70: Upgrade

## 0.16.1

### Patch Changes

- 8fc3cfe: Upgrade packages product readiness

## 0.16.1

### Patch Changes

- f9f6702: add platform trust and incident guidance

## 0.16.1

### Patch Changes

- 8a28888: Starter packages
- 5ff96a7: add platform trust and incident guidance

## 0.16.0

### Minor Changes

- 19a0fe3: Migration, upgrade, improvements
- 19a0fe3: Migration, upgrade, improvement

## 0.15.0

### Minor Changes

- 406e9bc: Platform ready upgrade

## 0.14.1

### Patch Changes

- ac73c0d: Enhance documentation and add new validation and hardening resources

## 0.14.0

### Minor Changes

- c97e4f5: Project upgrade

## 0.13.1

### Patch Changes

- c10bde0: Improvements after audit

## 0.13.0

### Minor Changes

- 52edf00: Product ready improvements

## 0.12.0

### Minor Changes

- 497805e: Update to 10.0 Telegram Bot API

## 0.11.0

### Minor Changes

- f60b373: Improve production readiness with CI/security hardening, TypeScript 6 compatibility updates, and dependency safety fixes (including Vite patch-level security update).

## 0.10.3

### Patch Changes

- b9de156: Improve production readiness with CI/security hardening, TypeScript 6 compatibility updates, and dependency safety fixes (including Vite patch-level security update).

## 0.10.2

### Patch Changes

- f29938e: Improve TypeScript 6 compatibility in CI/build pipelines and refresh release, security, and onboarding documentation.

## 0.10.1

### Patch Changes

- 3b40fad: Add telegram/schema compatibility follow-up for detected schema drift and release-gate tracking.

## 0.10.0

### Minor Changes

- 7f3f437: Release preparation for the next feature line with production-oriented DX improvements.

  Core (`@tgwrapper/core`):

  - add dual ESM/CJS package exports
  - add `createBotClient` facade with lifecycle and event API
  - expand typed high-level Telegram methods and bot-oriented exported types
  - extend testkit with `MockBotClient`

  Redis adapter (`@tgwrapper/adapter-redis`):

  - add `RedisCacheStore` for JSON cache operations and namespace utilities
  - add distributed rate limiter (`createRateLimiter`) with sliding window and block support
  - add namespace factories for app-layer usage

  Observability (`@tgwrapper/observability`):

  - add `attachBotObservability` helper
  - stabilize metrics snapshot schema with timestamp
  - document stable utility APIs and redaction guidance

  Docs:

  - refresh bot development, migration, production checklist, and observability docs in English

## 0.9.0

### Minor Changes

- Add production-ready developer APIs and tooling for building complex bots:

  - core: high-level API methods (`sendDocument`, `getFileLink`, `editMessage*`), runtime lifecycle (`start/stop/onError`), runtime and API hooks, and official testkit exports
  - adapter-redis: generic KV API with namespace/prefix utilities and atomic index helpers
  - observability: async/timer helpers, runtime observability binding, and standardized metrics snapshots

  This release improves day-1 and day-2 usability while keeping backward compatibility for existing integrations.

## 0.8.0

### Minor Changes

- Consolidate and modernize documentation in English, add a complete bot development guide, and introduce stricter release/readiness guardrails.

  ### Highlights

  - Add `docs/BOT_DEVELOPMENT_GUIDE.md` with end-to-end setup for polling and webhook bots.
  - Add `docs/DOCUMENTATION.md` as a single docs entrypoint.
  - Formalize release quality criteria with `DEFINITION_OF_DONE_1.0.0.md`.
  - Add strict schema full-coverage check and wire it into `verify:1.0`.
  - Update release workflows (`release-readiness`, `go-no-go`) for stronger pre-release confidence.
  - Remove obsolete 0.5.x documentation and legacy tracking files.
  - Align example package dependencies with current framework version.

## 0.7.0

### Minor Changes

- ceb8926: Finalize Telegram Bot API schema compatibility pipeline for 0.6.x:

  - harden Telegram docs parser to extract stable method/update schema from `core.telegram.org`
  - generate and lock schema-derived method/update unions in TypeScript types
  - enforce schema completeness gate in release checks (remote source + min method/update counts)
  - improve parser test coverage for heading/table/dl layout variations

  This release improves API surface reliability and upgrade safety without introducing breaking changes.

## 0.6.0

### Minor Changes

- 9de9fd0: Replace `@grammyjs/types` with internal Telegram type definitions, add Telegram API baseline sync checks, and expand runtime/context compatibility fallbacks for newer update scenarios.

## 0.5.2

### Patch Changes

- 37867ca: Strengthen 0.5.2 release reliability by:

  - running benchmark trend gates in release and publish dry-run workflows
  - standardizing publish dry-run on `verify:release`
  - adding a dedicated 0.5.2 release checklist

## 0.5.1

### Patch Changes

- 1ff28e6: Harden next release cycle quality gates by adding:

  - adapter contract tests for cross-platform webhook behavior consistency
  - package size budget checks in CI and release verification
  - benchmark trend regression check against repository baseline
  - reliability-aware release-readiness and go/no-go workflow gates

## 0.5.1 (Unreleased)

### Patch Changes

- add cross-platform adapter contract tests for webhook semantics
- enforce package size budgets in local/CI release verification
- enforce benchmark trend regression gate against repository baseline
- strengthen release-readiness and go/no-go workflows with benchmark checks

## 0.5.0

### Minor Changes

- 64fc2b5: Prepare 0.5.0 release hardening with:

  - frozen API surface guard in CI via `dist/index.d.ts` snapshot checks
  - release readiness and go/no-go workflows for automated gating
  - threshold-based reliability checks for load/chaos paths with repeated nightly runs
  - observability contract, production checklist, and 0.4 -> 0.5 migration documentation
  - release policy fail-fast for unsupported provenance mode on private repository

## 0.4.0

### Minor Changes

- 8fa2952: Phase 3 release foundation.

  - add workspace package architecture and release automation baseline
  - add production Redis adapter package with atomic CAS semantics
  - add observability package and ECS-compatible logging primitives
  - add runtime tenant guards (rate limiting and bounded concurrency)
  - add webhook E2E harness and platform examples (Node, AWS Lambda, Cloudflare)
