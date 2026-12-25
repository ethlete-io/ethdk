---
'@ethlete/agent-rules': patch
---

A file claim in `agent-sessions` also ends when a claimed path was never edited: a clean path counts as done once any path of the same claim has a commit after the claim.
