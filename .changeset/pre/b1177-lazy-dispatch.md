---
'@ethlete/studio': patch
---

The design CLI loads a command's module only when it runs it, and prints `--help` without loading any, so `et design --help` starts about 40 ms faster.
