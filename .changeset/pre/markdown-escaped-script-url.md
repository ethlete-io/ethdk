---
'@ethlete/core': patch
---

`markdownToHtml` refuses a script URL whose scheme is hidden behind a backslash escape, such as `javascript\:`.
