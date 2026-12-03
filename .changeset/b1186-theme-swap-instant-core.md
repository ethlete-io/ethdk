---
'@ethlete/core': patch
---

`etProvideColor` and `etProvideSurface` mark their host with `data-et-theme-swap` for two frames after their theme changes, so components can skip colour transitions for a theme change.
