---
'@ethlete/components': patch
---

Fix `et-select` with async search picking an option of the previous search when Enter is pressed before the new results arrive; with `filterMode="external"`, Enter now picks no option while `loading` is set
