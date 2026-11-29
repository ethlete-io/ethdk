---
'@ethlete/studio': patch
---

`design compare` no longer lets a forced hover or press open a delayed tooltip in a state whose design draws no
overlay pane, so a slow run cannot record and cache a stray `PANES 0 vs 1`.
