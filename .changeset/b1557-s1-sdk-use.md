---
'@ethlete/studio': patch
---

Studio finds a part's SDK components and icons by construction: an imported SDK class counts only where its selector matches the part's template, inner components (et-select's option) add their icons, and a theme foundation's example is no use.
