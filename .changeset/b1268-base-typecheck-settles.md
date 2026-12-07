---
'@ethlete/studio': patch
---

A sketch typecheck now waits for the typecheck of its base before it settles, so no `tsc` keeps writing into the checkout after `sketch ready` or `sketch check` returns.
