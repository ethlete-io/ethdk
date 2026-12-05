---
'@ethlete/components': patch
---

Table cells fade their background over 120 ms, so the row hover tint, pressed and selected states blend in instead of switching at once; no transition under `prefers-reduced-motion`. Tune it with a plain `transition` rule on `.et-table-cell`.
