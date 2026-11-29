---
'@ethlete/studio': minor
---

`sketch merge`, `part remove` and `commit-hunks` record what they wrote to a merged part, `fixtures.ts` or
`capabilities.json` in `.git/et-design-approved.log`, so a pre-commit guard can refuse a hand edit of those files.
