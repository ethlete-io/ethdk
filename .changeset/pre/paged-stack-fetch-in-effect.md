---
'@ethlete/query': patch
---

Paged query stack: `fetchNextPage()` and `fetchPreviousPage()` called in an `effect` fetch one page per trigger instead of loading every page.
