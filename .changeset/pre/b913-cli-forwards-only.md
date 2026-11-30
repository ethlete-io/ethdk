---
'@ethlete/cli': patch
'@ethlete/cli-core': patch
'@ethlete/studio': patch
'ethlete-studio': none
---

`et design` now needs an installed Ethlete Studio (or `ETHLETE_STUDIO_DESIGN`) and stops with a clear error without one; the cli no longer bundles the design tool.
