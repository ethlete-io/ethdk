---
'@ethlete/core': patch
---

`useCursorDragScroll` (`etScrollableDrag`, so the carousel's mouse swipe) clears the text selection and locks `user-select` for the length of a drag, and cancels the browser's native drag of an image or link, without needing the CDK stylesheet.
