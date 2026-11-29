---
'@ethlete/studio': patch
---

The design server keeps Vite's optimized dependencies across a restart: servers of one build share a package
snapshot named by its content, so Vite no longer re-optimizes on every start.
