---
'@ethlete/components': patch
---

`<et-carousel>` with an `activeIndex` set at the start now ends on that slide when its track is resized while the first scroll is still running, instead of resting on another slide with the dots naming the requested one.
