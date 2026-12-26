# @tgwrapper/adapter-mongodb

MongoDB session storage for TGWrapper, for bots that run as several instances.

```bash
pnpm add @tgwrapper/core @tgwrapper/adapter-mongodb
```

Requires Node.js `>=24.0`.

## Usage

```typescript
import { type SessionEnvelope, SessionManager } from "@tgwrapper/core"
import { MongoDBSessionAdapter } from "@tgwrapper/adapter-mongodb"

type State = "idle"
type Data = { lastMessage?: string }

const storage = new MongoDBSessionAdapter<SessionEnvelope<State, Data>>({
  connectionUrl: "mongodb://127.0.0.1:27017",
  dbName: "my_bot",
  tenantId: "tenant_abc",
  botId: "production_bot",
  ttlSeconds: 86_400,
})

const sessions = new SessionManager<State, Data>({ storage, initialData: () => ({}) })
```

| Option                    | Default              | Meaning                                                 |
| :------------------------ | :------------------- | :------------------------------------------------------ |
| `db`                      | none                 | Your own `Db` from the `mongodb` driver                 |
| `connectionUrl`, `dbName` | none                 | Required when `db` is not given                         |
| `collectionName`          | `tgwrapper_sessions` | Collection for sessions                                 |
| `tenantId`, `botId`       | required             | Parts of the document id, keep tenants and bots apart   |
| `ttlSeconds`              | `0`                  | Session lifetime after the last write. `0` = no expiry. |

`storage.disconnect()` closes the connection that the adapter opened. A `db` you passed in stays open.

## Behaviour

- `compareAndSet` checks the version and writes in one atomic operation. On a conflict it returns `ok: false` with the current value.
- With `ttlSeconds` set, the adapter creates a TTL index. MongoDB deletes expired documents with a delay, and until then the adapter treats them as missing.
