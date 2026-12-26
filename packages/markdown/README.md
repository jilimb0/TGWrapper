# @tgwrapper/markdown

Escaping and formatting helpers for Telegram MarkdownV2. No dependencies.

```bash
pnpm add @tgwrapper/markdown
```

Requires Node.js `>=24.0`.

## Usage

```typescript
import { bold, escapeMarkdownV2, link } from "@tgwrapper/markdown"

const text = [
  bold("Order #42"),
  escapeMarkdownV2("Total: 10.50 (paid)"),
  link("Details", "https://example.com/orders/42"),
].join("\n")

await ctx.reply(text, { parse_mode: "MarkdownV2" })
```

| Function                                                            | Result                                |
| :------------------------------------------------------------------ | :------------------------------------ |
| `escapeMarkdownV2(text)`                                            | Plain text, safe to put in a message  |
| `escapeCode(text)`                                                  | Text for inside a code block          |
| `escapeLinkUrl(url)`                                                | URL for inside a link                 |
| `bold`, `italic`, `underline`, `strikethrough`, `spoiler`           | Formatted text                        |
| `inlineCode(text)`, `codeBlock(code, language?)`                    | Code                                  |
| `link(label, url)`                                                  | Link                                  |
| `quote(text)`                                                       | Block quote, one `>` per line         |

The formatting functions escape their argument themselves. Do not pass them text that is already escaped or formatted: `bold(italic("x"))` shows the inner markers as text.
