---
'@ethlete/components': patch
---

Fix `et-segmented-button-group` collapsing in an auto-sized `et-scrollable` when the scrollable's styles load after its own, for example because a group is already elsewhere on the page.
