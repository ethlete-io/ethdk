---
'@ethlete/agent-rules': patch
---

`codex-limit.mjs` reports a rate-limit sample older than 5 hours as unknown (exit 2) instead of exhausted, because a limit can reset early.
