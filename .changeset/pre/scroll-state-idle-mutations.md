---
'@ethlete/core': patch
---

`signalElementScrollState` only triggers a render when the measured size changes, not for every DOM mutation inside the element.
