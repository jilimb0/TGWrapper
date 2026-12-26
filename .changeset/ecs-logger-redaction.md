---
"@tgwrapper/core": patch
"@tgwrapper/observability": patch
---

`EcsJsonLogger` now redacts secrets and personal data in `data`, like `ConfigurableLogger` already did. Redaction also covers cookies, CVV and one-time codes, and no longer hides dates, UUIDs, token counts and values under id keys such as `chatId`. `message` is masked as user text, so runtime and API error events now also carry the error text in `error`.
