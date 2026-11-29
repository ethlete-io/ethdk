---
'@ethlete/studio': patch
---

`design sketch merge` no longer writes a `shared/` file that no merged part imports into a target when another part's
`shared/` already holds the same file byte for byte; the copy is dropped.
