---
'@ethlete/studio': patch
---

The render check no longer aborts when one frame of a large page needs more than 15 s to draw on a busy machine; it waits up to the part's budget.
