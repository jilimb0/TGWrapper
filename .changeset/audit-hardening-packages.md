---
"@tgwrapper/adapter-dynamodb": patch
"@tgwrapper/adapter-mongodb": patch
"@tgwrapper/observability": patch
---

DynamoDB: creating a session no longer fails with a `ValidationException`. MongoDB: `ttlSeconds` now works, because the expiry is stored as a date and the TTL index is also created when `db` is passed in. Both adapters no longer serve expired sessions that the database has not deleted yet. Observability: log redaction covers strings in arrays, bot tokens without the `bot` prefix, and data nested deeper than 8 levels.
