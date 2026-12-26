---
'@ethlete/components': minor
---

Stream slots accept `streamSlotAutoPip`: a playing video scrolled out of view goes on in the picture-in-picture window, except in browsers without `Node.moveBefore()` (Safari), where a move would restart it. A floating player also survives a change of its video id.
