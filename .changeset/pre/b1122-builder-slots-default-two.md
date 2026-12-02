---
'@ethlete/agent-rules': patch
---

The `builder-idle-check` and `human-wait-check` hooks use a default slot limit of 2, one Claude subagent and one Codex agent. Set `builderSlots` in `ethlete-agents.config.local.json` to change it.
