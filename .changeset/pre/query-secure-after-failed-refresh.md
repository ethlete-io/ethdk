---
'@ethlete/query': patch
---

Secure queries: keep sending requests with the current access token after a token refresh gave up on a transient failure, instead of failing with the refresh's error.
