---
'@ethlete/studio': patch
---

A design run no longer waits forever on the lib build when a reader process has exited but its parent has not reaped it yet (a zombie).
