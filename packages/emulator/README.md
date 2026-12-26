# @tgwrapper/emulator

In-memory Telegram Bot API for TGWrapper tests. No network, no bot token, no dependencies.

```bash
pnpm add -D @tgwrapper/emulator
```

Requires Node.js `>=24.0`.

## Usage

```typescript
import { ApiClient } from "@tgwrapper/core"
import { TelegramBotEmulator } from "@tgwrapper/emulator"

const emulator = new TelegramBotEmulator()
const api = new ApiClient({ token: "test-token", fetchImpl: emulator.createFetch() })

await api.callApi("sendMessage", { chat_id: 100, text: "Hello" })

emulator.getSentMessages(100)[0]?.text // "Hello"
```

| Method                   | Purpose                                                   |
| :----------------------- | :-------------------------------------------------------- |
| `createFetch()`          | A `fetch` that answers Bot API calls from memory          |
| `handleRequest()`        | Call a method directly, without `fetch`                   |
| `pushUpdate(update)`     | Queue an update for the next `getUpdates`, returns its id |
| `getSentMessages(chat?)` | Messages sent so far, with edits applied                  |
| `getAnsweredCallbacks()` | Answers to callback queries                               |
| `reset()`                | Clear all state between tests                             |

## Limits

- Supported methods: `getMe`, `sendMessage`, `editMessageText`, `answerCallbackQuery`, `getUpdates`. Any other method gets a 404 error.
- Only JSON bodies are read, so file uploads are not emulated.
- `getUpdates` answers at once and does not wait for `timeout`.
- Telegram's own checks, such as text length, markup and rate limits, are not reproduced.
