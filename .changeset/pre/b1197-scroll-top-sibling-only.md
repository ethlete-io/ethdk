---
'@ethlete/core': patch
---

`routerDisableScrollTop()` keeps the offset only when arriving from a route with the same parent and path params; any other navigation into it scrolls to top.
