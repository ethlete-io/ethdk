---
'@ethlete/components': patch
'@ethlete/core': patch
---

Scrollable masks, the overlay scroll blocker and `signalElementScrollState` read no layout on the server, so a server render no longer throws `getBoundingClientRect is not a function`.
