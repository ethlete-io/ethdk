---
'@ethlete/studio': patch
---

Harness shots of a part taller than the viewport wait until the page has seen the resize before they count settled frames, so an overlay that re-places after the resize is drawn where it rests.
