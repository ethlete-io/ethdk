---
'@ethlete/core': patch
---

Fix the scroll Back button doing nothing at a fractional devicePixelRatio: an oversized item's edge within 1 px of the container edge now counts as aligned.
