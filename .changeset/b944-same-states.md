---
'@ethlete/studio': patch
---

`sketch check` and `sketch ready` refuse a variant with two states that draw the same picture in every frame (within
the judge's tolerance of 12/255), also when one is the other's rest state; this replaces the warning for such pairs.
