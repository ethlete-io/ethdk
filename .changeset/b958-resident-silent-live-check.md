---
'@ethlete/studio': patch
---

A resident `design check` that stays silent past the silence limit no longer drops to the in-process path while the
resident process still lives; the limit now only catches a resident that is gone.
