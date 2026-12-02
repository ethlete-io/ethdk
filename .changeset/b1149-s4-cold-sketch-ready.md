---
'@ethlete/studio': patch
---

Two render inspections of one run that ask for the same frames at once now draw them once, so a cold `sketch ready` whose variant draws no changed state no longer inspects the sketch twice.
