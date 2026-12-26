---
'@ethlete/core': patch
---

`markdownToHtml` keeps wrapped list item lines and items after an uneven outdent instead of dropping them, and `htmlToMarkdown` indents nested lists by the width of the parent marker.
