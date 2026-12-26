---
'@ethlete/query': patch
---

Paged query stack: `reset({ initialPage })` holds for that reset only, so a later filter change or plain `reset()` starts at the created `initialPage` again.
