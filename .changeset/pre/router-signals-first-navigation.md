---
'@ethlete/core': patch
---

Router signals: `injectRouterState`, `injectUrl` and the helpers built on them are current in the constructor of a routed component, also when they were read just before (blocking initial navigation, view transitions).
