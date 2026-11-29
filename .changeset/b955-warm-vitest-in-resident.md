---
'@ethlete/studio': patch
---

The resident design process keeps one vitest per spec config up between checks, so the slow spec run of
`design check --part` no longer starts vitest and compiles unchanged files each time.
