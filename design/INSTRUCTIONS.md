# TGWrapper — Design Tool Instructions

Copy and paste the prompt below into **Additional instructions** in your AI design tool:

> Design for **TGWrapper** (`@tgwrapper/core`), a zero-dependency TypeScript framework for Telegram Bot API 10.x, FSM workflows, Telegram Mini Apps (`./tma`), and Payments (`./payments`).
>
> - **Theme Mode:** Dark-first (`#0B111E` canvas, `#121B2E` surfaces, `#2AABEE` Telegram-sky primary accent), with clean light-mode parity for Telegram Mini Apps when adapting to host `themeParams`.
> - **Target Platform:** Telegram Mini App mobile viewports (`360px–420px`) + responsive developer documentation & telemetry dashboard (`1120px` max width).
> - **Key Screens / Components:**
>   1. **HTMLBubble & InlineKeyboard Preview:** Bot API 10.x HTML message bubble with `<code>`/`<pre>` blocks and tactile 2-column inline keyboard grid.
>   2. **ApprovalGateCard (CAS State):** Interactive Web/Telegram approval card showing optimistic CAS version, `Approve`/`Reject` actions, and `trace_id` correlation badge.
>   3. **Telemetry & Compatibility Docs:** Runtime portability matrix (Node.js, Cloudflare Workers, AWS Lambda) + CircuitBreaker (`CLOSED`/`HALF_OPEN`/`OPEN`) status pills.
> - **Logos:** No raster logo attached yet; use a crisp geometric SVG monogram (`TGW`) or clean monospace wordmark in `#2AABEE`.
> - **Typography & Privacy:** Use **zero external CDN fonts** (strictly `system-ui` for UI and `ui-monospace` for code/traces).
> - **Accessibility:** Meet **WCAG 2.1 AA** contrast (`>= 4.5:1`), visible focus rings (`2px solid #2AABEE`), and semantic landmarks.
