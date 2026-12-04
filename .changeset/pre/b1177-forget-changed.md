---
'@ethlete/studio': patch
---

A resident design process keeps its compiled modules between commands and forgets them only when a loaded source file changed, so warm `system --json` and `check` answer faster.
