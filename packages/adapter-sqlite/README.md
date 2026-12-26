# @tgwrapper/adapter-sqlite

SQLite session storage for TGWrapper. It uses the `node:sqlite` module built into Node.js, so it adds no dependencies.

```bash
pnpm add @tgwrapper/core @tgwrapper/adapter-sqlite
```

Requires Node.js `>=24.0`.

## Usage

```typescript
import { type SessionEnvelope, SessionManager } from "@tgwrapper/core"
import { SqliteSessionAdapter } from "@tgwrapper/adapter-sqlite"

type State = "idle"
type Data = { lastMessage?: string }

const storage = new SqliteSessionAdapter<SessionEnvelope<State, Data>>({
  dbPath: "./sessions.db",
  tenantId: "tenant_abc",
  botId: "production_bot",
  ttlSeconds: 86_400,
})

const sessions = new SessionManager<State, Data>({ storage, initialData: () => ({}) })
```

| Option       | Default    | Meaning                                                 |
| :----------- | :--------- | :------------------------------------------------------ |
| `dbPath`     | `:memory:` | Database file. The default is lost when the bot stops.  |
| `tenantId`   | required   | Part of the key, keeps tenants apart.                   |
| `botId`      | required   | Part of the key, keeps bots apart.                      |
| `ttlSeconds` | `0`        | Session lifetime after the last write. `0` = no expiry. |

Call `storage.close()` when the bot stops.

## Behaviour

- `compareAndSet` runs in a transaction. If the stored version differs from the expected one, it returns `ok: false` and the current value, and writes nothing.
- An expired session reads as missing. Its row is deleted on the next read of the same key; there is no background cleanup.
- Calls to `node:sqlite` are synchronous and block the event loop while they run.
- Node.js 24 prints an `ExperimentalWarning` for `node:sqlite` at startup.
- Use it for a bot on one machine. For several instances on different machines, take `@tgwrapper/adapter-redis`.
