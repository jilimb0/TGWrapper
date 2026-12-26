---
"@tgwrapper/core": patch
---

Fix idle long polling: `getUpdates` now gets its own long-poll timeout plus a 10 s margin instead of the flat 10 s request timeout, aborted long polls no longer count as circuit-breaker failures, `PollingSource` backs off and continues after transient errors instead of rejecting, and `stop()` (or the polling `signal`) ends an in-flight poll at once. `callApi` and `callApiUnsafe` accept an optional `{ signal }`.
