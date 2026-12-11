---
'@ethlete/studio': patch
---

The sample-media spec builds its fixture under the real path of the temp dir, so it passes where tmp is a symlink.
