---
'@ethlete/agent-rules': patch
---

`agent-sessions restart --process` waits until the new process shows the resume prompt or starts a turn before it decides to type the prompt, so a slow start no longer gets the prompt twice.
