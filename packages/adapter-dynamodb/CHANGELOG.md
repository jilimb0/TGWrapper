# @tgwrapper/adapter-dynamodb

## 0.2.2

### Patch Changes

- 40273c1: DynamoDB: creating a session no longer fails with a `ValidationException`. MongoDB: `ttlSeconds` now works, because the expiry is stored as a date and the TTL index is also created when `db` is passed in. Both adapters no longer serve expired sessions that the database has not deleted yet. Observability: log redaction covers strings in arrays, bot tokens without the `bot` prefix, and data nested deeper than 8 levels.

## 0.2.1

### Patch Changes

- ef0e694: fix: generate dist-cjs/package.json with type commonjs and include it in published tarballs for CommonJS require() compatibility (#214)

## 0.2.0

### Minor Changes

- c2208c5: feat: ecosystem expansion — middleware chain, DynamoDB/MongoDB adapters, webhook debugger

  - Adds global and per-route middleware pipeline with `useMiddleware()` and `Middleware<TContext>` type
  - Adds `@tgwrapper/adapter-dynamodb` — DynamoDB session storage with CAS via condition expressions
  - Adds `@tgwrapper/adapter-mongodb` — MongoDB session storage with CAS via findOneAndUpdate
  - Adds `WebhookDebugger` — opt-in dev tool with ring buffer and HTML inspection page
