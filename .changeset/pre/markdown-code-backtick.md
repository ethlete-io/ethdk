---
'@ethlete/core': patch
---

`htmlToMarkdown` writes inline code that holds a backtick with a longer fence, and `markdownToHtml` reads code fenced with two or more backticks, so the code no longer splits at the backtick. Long runs of backticks no longer slow down `markdownToHtml`.
