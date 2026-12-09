---
version: "alpha"
name: "TGWrapper"
description: "Production Telegram Bot API 10.x framework in TypeScript — design system for HTMLBubbles, native HTML widgets, Telegram Mini Apps (./tma), and developer documentation."
colors:
  primary: "#2AABEE"
  primary-foreground: "#FFFFFF"
  secondary: "#1E293B"
  accent: "#229ED9"
  background: "#0B111E"
  surface: "#121B2E"
  surface-elevated: "#18243D"
  foreground: "#F1F5F9"
  muted: "#94A3B8"
  border: "#1E293B"
  success: "#10B981"
  warning: "#F59E0B"
  error: "#EF4444"
typography:
  sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
  base-size: "15px"
  scale: "1.25"
rounded:
  bubble: "14px"
  widget: "12px"
  button: "8px"
  badge: "9999px"
spacing:
  unit: "4px"
  bubble-padding: "10px 14px"
  widget-padding: "16px"
  section-gap: "24px"
components:
  - "HTMLBubble"
  - "NativeHTMLWidget"
  - "InlineKeyboardGrid"
  - "ApprovalGateCard"
  - "TraceSpanBadge"
  - "CompatibilityMatrix"
  - "CodeSnippetBlock"
---

# TGWrapper Design System

## Overview

TGWrapper (`@tgwrapper/core`) is a zero-dependency, serverless-first TypeScript framework for Telegram Bot API 10.x, Finite State Machines (FSM), Telegram Mini Apps (`./tma`), and Payments (`./payments`). Its visual language bridges **Telegram-native conversational clarity** (clean message bubbles, crisp inline keyboards, high-contrast status pills) with **production observability & developer documentation** (trace-ID badges, CAS state indicators, and capability matrices).

## Colors

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--tgw-primary` | `#2AABEE` | Primary brand actions, active bot links, inline CTA highlights |
| `--tgw-primary-fg` | `#FFFFFF` | Text/icons on primary surfaces |
| `--tgw-accent` | `#229ED9` | Hover/pressed states, Telegram Mini App header accents |
| `--tgw-bg` | `#0B111E` | Primary dark canvas for docs, telemetry views, and TMA dark mode |
| `--tgw-surface` | `#121B2E` | Message bubble & card background |
| `--tgw-surface-elevated` | `#18243D` | Hover cards, inline keyboard buttons, code block headers |
| `--tgw-fg` | `#F1F5F9` | Primary body copy and headings |
| `--tgw-muted` | `#94A3B8` | Timestamps, `trace_id` / `span_id` metadata, secondary labels |
| `--tgw-border` | `#1E293B` | Hairline dividers, matrix cell borders |
| `--tgw-success` | `#10B981` | Passed gates, CAS commit, `200 OK` webhook status |
| `--tgw-warning` | `#F59E0B` | `429 retry_after` backpressure, CircuitBreaker `HALF_OPEN` |
| `--tgw-error` | `#EF4444` | CAS conflict, HMAC validation failure, CircuitBreaker `OPEN` |

## Typography

- **UI / Prose (`--tgw-font-sans`):** `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` — zero external CDN font requests (Axis 5 privacy).
- **Telemetry / Code (`--tgw-font-mono`):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` — used for `trace_id`, `span_id`, TypeScript signatures, and Bot API payloads.
- **Scale:** `12px` (metadata/timestamps), `13px` (inline keyboard labels), `15px` (HTMLBubble body), `18px` (widget titles), `24px–36px` (docs section headings).
- **Numeric:** `font-variant-numeric: tabular-nums` on latency metrics, throughput counters, and Telegram Stars / minor-unit payment amounts.

## Layout

- **HTMLBubbles & Widgets:** Max width `420px` inside chat viewports; `16px` outer gutter; `8px` vertical gap between consecutive bubbles.
- **TMA / Docs Shell:** Single-column mobile-first (`100%` up to `480px`), expanding to `1120px` max-width container with a `260px` sticky sidebar on desktop documentation views.
- **Grid:** `4px` base unit (`4, 8, 12, 16, 24, 32px`).

## Elevation & Depth

- **Flat-first hierarchy:** Rely on `1px solid #1E293B` hairline borders and tonal surface steps (`#0B111E` -> `#121B2E` -> `#18243D`) rather than heavy drop shadows.
- **Floating Overlays / Popovers:** `0 12px 32px rgba(0, 0, 0, 0.45)` with `backdrop-filter: blur(12px)` for sticky docs headers and TMA bottom sheets.

## Shapes

- **HTMLBubble:** `14px` radius (`4px` on the tail corner).
- **NativeHTMLWidget / ApprovalGateCard:** `12px` radius.
- **InlineKeyboardButton / CodeBlock:** `8px` radius.
- **Status / Trace Badges:** `9999px` pill radius.

## Components

- **HTMLBubble:** Renders Telegram Bot API HTML-formatted messages (`<b>`, `<i>`, `<code>`, `<pre>`, `<a href>`) with safe link sanitization and optional inline keyboard rows below.
- **NativeHTMLWidget:** Compact interactive card for Bot API 10.x rich previews, payment summaries, and TMA launch triggers.
- **ApprovalGateCard:** Displays CAS-versioned approval state (`Pending`, `Approved`, `Conflict`) with `Approve` / `Reject` actions and correlation `trace_id`.
- **TraceSpanBadge:** Monospace pill showing `trace_id` / `span_id` and CircuitBreaker state (`CLOSED`, `HALF_OPEN`, `OPEN`).
- **CompatibilityMatrix:** Striped, keyboard-navigable table comparing Node.js, Cloudflare Workers, and AWS Lambda capabilities.

## Do's and Don'ts

- **Do** use system font stacks exclusively (`system-ui`, `ui-monospace`) with zero external font CDNs.
- **Do** preserve `>= 4.5:1` WCAG AA contrast on all `#2AABEE` and status badge text pairings.
- **Do** use `tabular-nums` for all latency, RPS, and payment figures.
- **Don't** render raw bot tokens, `InitData` secrets, or unredacted PII in any UI preview or log widget.
- **Don't** hardcode fixed pixel widths that break narrow `320px–390px` Telegram Mini App viewports.
