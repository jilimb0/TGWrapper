---
"@tgwrapper/core": minor
---

**Breaking, security:** `verifyTonWalletSignData` (`@tgwrapper/core/payments`) now verifies the TON Connect signature. Before, it only compared the `domain` field and returned `verified: true` for any JSON that contained `bot<bot_id>`, so anyone could forge it. Do not trust results of earlier versions.

- New required third argument: `{ address, publicKey }`, the expected signer and its Ed25519 key in hex. You must establish that the key belongs to the address; the function does not check this link. A call with the old two arguments returns `{ verified: false, reason: 'invalid_arguments' }`.
- The result is now a union: `{ verified: true, address, domain, timestamp, payload }` or `{ verified: false, reason }`. A failed result no longer carries `payload` or `domain`, and `payload` holds only the signed fields.
- Supports `text`, `binary` and `cell` payloads. Rejects a wrong signature, key, address or domain, a signature older than 900 seconds or more than 60 seconds in the future (both configurable), malformed data and unknown payload types.
- `@tgwrapper/core/payments` now imports `node:crypto`. On Cloudflare Workers enable `nodejs_compat`.
