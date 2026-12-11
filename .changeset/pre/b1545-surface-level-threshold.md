---
'@ethlete/studio': patch
---

A product sets the smallest ΔE between adjacent surface levels as `surfaceLevelMinDeltaE` in `.ethlete/design/config.json` (5 when left out); `design check --product` and the Studio board both use it, and the board draws each adjacent level pair stacked with its ΔE.
