---
'@ethlete/core': patch
---

`signalElementScrollState` measures scroll overflow synchronously again, as before the change to read it when the `ResizeObserver` reports.
