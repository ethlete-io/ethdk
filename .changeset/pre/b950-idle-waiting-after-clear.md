---
'@ethlete/agent-rules': patch
---

The `builder-idle-check` hook counts an agent started before a `/clear` as running while its last notification says it waits on its own background work, even though its meta file is marked finished.
