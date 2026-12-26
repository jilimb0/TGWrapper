---
"@tgwrapper/core": patch
---

File uploads get a timeout that grows with their size instead of the flat 10 s, and non-idempotent calls such as `sendMessage` or `sendDocument` are no longer retried after a timeout or a lost connection, because Telegram may already have applied them. They reject with a `NETWORK_ERROR` whose `retryable` is `false`. Retries after a 429, an open circuit breaker or a failed connection attempt are unchanged. When such a retry of `deleteMessage` or of an inline-message edit finds that the first try was applied, it resolves to `true` instead of rejecting.
