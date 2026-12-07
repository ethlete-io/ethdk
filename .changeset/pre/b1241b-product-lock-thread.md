---
'@ethlete/studio': patch
---

The design server's product lock names its holder by pid and thread, and a lock left by a terminated slow-run worker
thread no longer blocks the server.
