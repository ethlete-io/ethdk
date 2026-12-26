---
'@ethlete/query': patch
---

Paged query stack: `isFirstLoad` stays `false` while a list with one loaded page refreshes, so polling or an invalidation no longer brings the skeleton back.
