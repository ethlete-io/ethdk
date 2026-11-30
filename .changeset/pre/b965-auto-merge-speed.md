---
'@ethlete/studio': patch
---

A sketch that merges by itself with no visible change merges about twice as fast: app specs run only for changed sources and stylesheets, and the merge typecheck reuses the last merge's state.
