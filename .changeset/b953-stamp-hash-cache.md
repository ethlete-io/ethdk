---
'@ethlete/studio': patch
---

A design server start hashes the cli files again only when one of them was added, removed or written, so a
process that starts servers repeatedly no longer reads every file each time.
