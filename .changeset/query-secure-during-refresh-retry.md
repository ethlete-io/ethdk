---
'@ethlete/query': patch
---

Secure queries: send with the current access token while it is still valid once the first attempt of a token refresh failed on a transient error, instead of staying in `loading` until the retries end.
