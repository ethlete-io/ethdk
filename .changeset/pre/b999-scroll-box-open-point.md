---
'@ethlete/studio': patch
'ethlete-studio': patch
---

`design check` raises a `missing-state` open point on a part that draws a box made to scroll vertically but lists
no state in `scrolls`, so its scrolled end is drawn and END-INSET can check it.
