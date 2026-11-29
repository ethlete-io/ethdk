---
'@ethlete/studio': patch
---

`@assets/...` in a part a sketch borrows from another open sketch (for example `foundations/logo`) now resolves to the lending variant's own `assets/` folder instead of failing with "Cannot find module".
