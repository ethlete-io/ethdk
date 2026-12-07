---
'@ethlete/studio': patch
---

A sketch.json that lists its sub-sketches as bare `<layer>/<name>` targets loads again: each entry counts as a sub-sketch without a merged hash, so `sketch pick` works on it.
