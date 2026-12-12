---
'@ethlete/agent-rules': minor
---

Add the `rm-guard` Claude Code mod: it refuses a Bash `rm -r` with a relative path after a `;`-chained `cd` and any `rm` of a `.git` directory.
