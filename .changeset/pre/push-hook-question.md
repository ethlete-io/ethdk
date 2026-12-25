---
'@ethlete/agent-rules': patch
---

`human-wait-check` holds a grilling question asked without a `PushNotification` once, so the push is sent before the session stops. A human who typed a message at most 5 minutes before the stop is taken to be reading along: no hold.
