---
'@ethlete/agent-rules': patch
---

`agent-sessions restart --process` is refused while the target pane shows running background shells or agents, and names them. Pass `--force` to stop them anyway. A plain restart still clears and leaves them running.
