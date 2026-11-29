---
'@ethlete/studio': patch
---

The design server no longer hangs silently at its memory limit: its scope has no MemoryHigh, so it is killed at
MemoryMax. Its warm spec runner, spec runs and harness builds each run in a scope of their own.
