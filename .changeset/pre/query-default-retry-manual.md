---
'@ethlete/query': patch
---

The default retry policy keeps the manual Retry button after a transient failure of a `POST`, `PATCH` or GraphQL mutation. When a login fails that way, secure queries keep running with a valid token that is still held.
