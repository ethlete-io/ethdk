---
'@ethlete/query': patch
---

Paged query stack: once the next page is out of range (`416`), `canFetchNextPage` turns `false` and `isLastPageLoaded` turns `true`, so a rail of two stacks moves on to the second.
