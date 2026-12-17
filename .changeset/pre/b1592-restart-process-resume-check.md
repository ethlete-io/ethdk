---
'@ethlete/agent-rules': patch
---

`agent-sessions restart --process` checks that the new process shows the resume prompt or runs a turn; otherwise it writes the pane to `restart.log`, sends a notice with the prompt and exits 1.
