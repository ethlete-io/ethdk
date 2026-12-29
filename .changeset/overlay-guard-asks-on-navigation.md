---
'@ethlete/components': patch
---

`createOverlayUnsavedChangesGuard` asks before a browser back, link or `router.navigate` closes the overlay, and a "stay" keeps the page and the history. Opt out with `dismissSources: { navigation: false }`.
