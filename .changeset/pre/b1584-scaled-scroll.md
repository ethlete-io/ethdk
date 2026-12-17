---
'@ethlete/core': patch
---

`getElementScrollCoordinates` (and so a carousel's slide change) measures the way to an element in scroll pixels when an ancestor scales the track with a CSS transform; before, a scaled carousel stopped short, then snapped back or jumped to the end.
