---
'@ethlete/query': patch
---

Paged query stack: `fetchNextPage()` and `fetchPreviousPage()` retry a page that failed instead of skipping it and leaving a gap in the list.
