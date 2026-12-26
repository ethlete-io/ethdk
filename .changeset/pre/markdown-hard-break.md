---
'@ethlete/core': patch
---

`htmlToMarkdown` writes a line break as a hard break that other Markdown renderers keep. `markdownToHtml` also reads a trailing backslash as one, and a line of only spaces now ends the paragraph.
