---
'@ethlete/components': patch
---

Fix `et-scrollable` drawing an ignored last child, such as `etPagedQueryTrigger`, before the last item, which loaded the next page without a scroll.
