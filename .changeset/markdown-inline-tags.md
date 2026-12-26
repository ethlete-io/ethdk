---
'@ethlete/core': patch
---

`htmlToMarkdown` drops a `<span>` or another tag without a Markdown form inside underlined text and new-tab links, where it showed as text, and writes a format nested in itself, next to itself or around spaces as one clean run.
