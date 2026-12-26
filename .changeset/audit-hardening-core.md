---
"@tgwrapper/core": minor
---

**Behaviour changes**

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
