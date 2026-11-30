---
'@ethlete/agent-rules': patch
---

The away-mode hook records the prompt of each CronCreate call and treats a matching prompt as not typed, so a scheduled wake-up no longer reports "The user is back".
