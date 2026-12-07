---
'@ethlete/core': patch
'@ethlete/components': patch
---

Element measurements from `signalElementDimensions`, `signalElementScrollState` and the table skeleton no longer force a layout on every render, which cuts main-thread time on pages with many scrollable elements.
