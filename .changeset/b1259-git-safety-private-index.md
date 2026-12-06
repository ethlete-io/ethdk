---
'@ethlete/agent-rules': patch
---

The git-safety hook allows a pathless `git commit` under a private `GIT_INDEX_FILE` and blocks `git commit-tree` and `git update-ref` on `refs/heads/...`.
