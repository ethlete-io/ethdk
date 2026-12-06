---
'@ethlete/studio': minor
---

`sketch check` and `sketch ready` refuse a sketch variant whose composing part paints its own text, background, border, image or shadow (`PARTS-ONLY`: every page, an element holding a part or an SDK component, a component holding a part), or that draws a painted group of its own markup two or more times with the same structure (`PART-REPEAT`). The foundations layer is exempt. On merged parts `design check` prints both as warnings.
