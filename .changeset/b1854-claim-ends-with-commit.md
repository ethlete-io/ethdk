---
'@ethlete/agent-rules': patch
---

A file claim in `agent-sessions` ends once every claimed path has a commit after the claim and no uncommitted change, so a finished slice no longer blocks others until its owner process exits.
