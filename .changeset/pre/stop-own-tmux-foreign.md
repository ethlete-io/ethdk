---
'@ethlete/agent-rules': patch
---

`agent-sessions stop-own` leaves processes in tmux sessions the caller did not start (every `studio-v2-*` session, and panes without the caller's `CLAUDE_PID`).
