---
'@ethlete/components': patch
---

Pasting into a rich text editor with `valueFormat="html"` keeps what the HTML value can hold: colours, blank paragraphs, merged table cells and image sizes. Text cut or copied in the editor pastes back unchanged. Pasting over a selection across blocks joins them, also with a Markdown value
