---
'@ethlete/core': patch
---

`htmlToMarkdown` writes a line break as a hard break (two trailing spaces) that other Markdown renderers keep, and `markdownToHtml` also reads a trailing backslash as one.
