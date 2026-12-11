---
'@ethlete/components': patch
---

Fix `et-carousel` `transition="wipe"` leaving the slide content out of view in right-to-left layouts: a full-width wipe in an RTL scroller now uses the JS progress driver on `transitionDriver="auto"`.
