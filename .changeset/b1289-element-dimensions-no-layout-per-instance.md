---
'@ethlete/core': patch
---

`signalElementDimensions` no longer forces a layout per instance: it measures lazily on create and reads all elements in one shared `ResizeObserver` batch.
