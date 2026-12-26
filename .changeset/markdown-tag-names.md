---
'@ethlete/core': patch
'@ethlete/components': none
---

`htmlToMarkdown` no longer mistakes `<ul>` for `<u>`, `<br>` for `<b>`, `<span>` for `<s>` or `<img>` for `<i>`, which broke the rich text editor's stored value for a list with underlined text.
