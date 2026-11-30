---
'@ethlete/studio': patch
---

`design check` now checks an action a part declares on an element an embedded part draws, when that embedded part
does not declare the action itself, and reports ACTION-FAILED when the app never fires it.
