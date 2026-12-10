---
'@ethlete/components': patch
---

`et-form-field` is its own stacking context, so the clear button and the select arrow no longer paint over a sticky
header or another `z-index: 1` element earlier in the page.
