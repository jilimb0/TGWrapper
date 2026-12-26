# @tgwrapper/adapter-dynamodb

DynamoDB session storage for TGWrapper, for serverless bots and bots that run as several instances.

```bash
pnpm add @tgwrapper/core @tgwrapper/adapter-dynamodb
```

Requires Node.js `>=24.0`.

## Table

The adapter does not create the table. Create it with a string partition key `pk` and a string sort key `sk`:

```bash
aws dynamodb create-table \
  --table-name tgwrapper-sessions \
  --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S \
  --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST
```

If you use `ttlSeconds`, also turn on Time to Live for the `ttl` attribute.

## Usage

```typescript
import { type SessionEnvelope, SessionManager } from "@tgwrapper/core"
import { DynamoDBSessionAdapter } from "@tgwrapper/adapter-dynamodb"

type State = "idle"
type Data = { lastMessage?: string }

const storage = new DynamoDBSessionAdapter<SessionEnvelope<State, Data>>({
  region: "eu-central-1",
  tenantId: "tenant_abc",
  botId: "production_bot",
  ttlSeconds: 86_400,
})

const sessions = new SessionManager<State, Data>({ storage, initialData: () => ({}) })
```

| Option               | Default              | Meaning                                                 |
| :------------------- | :------------------- | :------------------------------------------------------ |
| `client`             | none                 | Your own `DynamoDBClient`; `region` and `endpoint` are then ignored |
| `region`             | `us-east-1`          | AWS region                                              |
| `endpoint`           | none                 | Custom endpoint, for example DynamoDB Local             |
| `tableName`          | `tgwrapper-sessions` | Table for sessions                                      |
| `tenantId`, `botId`  | required             | Parts of the partition key, keep tenants and bots apart |
| `ttlSeconds`         | `0`                  | Session lifetime after the last write. `0` = no expiry. |

## Behaviour

- `compareAndSet` uses a condition expression, so the version check and the write are one atomic operation. On a conflict it returns `ok: false` with the current value.
- DynamoDB deletes expired items with a delay, and until then the adapter treats them as missing.
