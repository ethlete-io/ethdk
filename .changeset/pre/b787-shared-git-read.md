---
'@ethlete/studio': patch
---

Sketch listings asked at the same time share one `git status` and one `git ls-files` read: a listing
reuses a read started after it arrived, so it never answers from a working tree older than its request.
