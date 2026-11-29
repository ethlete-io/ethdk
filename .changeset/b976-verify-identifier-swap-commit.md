---
'@ethlete/studio': patch
---

`design task --verify` verifies one part on its own when every hunk of the commit only swaps identifiers (a token rename, read from the diff); the files outside the part are listed as a note instead of refusing.
