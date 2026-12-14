---
'@ethlete/core': minor
'@ethlete/studio': none
---

`surfaceThemeCss` and `themeCss` now write `--et-shadow-color` on every surface (near-black on light, black on dark), so shadows render wherever the generated theme CSS applies. A surface theme can set its own with the new optional `shadowColor`.
