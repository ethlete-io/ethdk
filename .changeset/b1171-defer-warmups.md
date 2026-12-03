---
'@ethlete/studio': patch
---

Start the design server's slow-check and open-points warm-up workers after the first system listing is sent, so a cold listing no longer competes with them for CPU.
