---
'@ethlete/studio': patch
---

`sketch check` and `sketch ready` refuse sketch text whose glyphs run out of an unclipped box (`TEXT-OVERFLOW`), and
count a source label only when a state writes it as a text of its own.
