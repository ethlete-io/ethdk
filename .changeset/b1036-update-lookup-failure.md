---
'@ethlete/cli': patch
---

`et update` exits 1 and ends with a `Not updated` list naming each package whose registry lookup failed. The packages that did resolve are still updated.
