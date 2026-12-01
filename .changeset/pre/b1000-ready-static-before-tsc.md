---
'@ethlete/studio': patch
---

`sketch ready` reports the static rule problems of all variants first and runs the per-variant type check only when there are none, so a refused ready no longer pays for tsc.
