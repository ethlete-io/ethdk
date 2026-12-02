---
'@ethlete/agent-rules': patch
---

The `builder-idle-check` hook counts a background command as a slot when a server or CI command appears only inside a quoted argument, for example a Codex prompt.
