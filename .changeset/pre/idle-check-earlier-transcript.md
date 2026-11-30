---
'@ethlete/agent-rules': patch
---

`builder-idle-check` counts an agent from before a `/clear` that waits on its own background work, also when its waiting notice sits in the transcript file from before the clear.
