---
'@ethlete/agent-rules': patch
---

The iOS Simulator skill targets its own device by UDID, never `booted`, and waits for SpringBoard and retries a timed-out `openurl` once.
