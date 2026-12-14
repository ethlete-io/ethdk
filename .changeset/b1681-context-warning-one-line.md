---
'@ethlete/agent-rules': patch
---

The context-warning hook injects one short line per threshold and no longer emits a `systemMessage`. A sub-agent is warned at 120k tokens and told to hand back at 150k.
