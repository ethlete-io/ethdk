---
'@ethlete/query': patch
---

A second run of the `prep-for-query-v3` generator no longer renames the v3 `Query`, `QueryClient` and similar names to their `V2` names, once the workspace also imports a v3-only name such as `createQueryClient` or `withArgs`.
