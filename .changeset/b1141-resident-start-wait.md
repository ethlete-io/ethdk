---
'@ethlete/studio': patch
---

A design call no longer waits 120 s for a resident that cannot start: a held start lock runs it in-process after 10 s, a resident on another build or one that ends during its start at once.
