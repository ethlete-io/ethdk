---
'@ethlete/core': patch
---

`markdownToHtml` reads titles underlined with `===` or `---` as headings and `~text~` as struck (not in image descriptions or inside bare URLs), and `htmlToMarkdown` escapes typed text that looks like either.
