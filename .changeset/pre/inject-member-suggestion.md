---
'@ethlete/eslint-plugin': patch
'@ethlete/agent-rules': patch
---

`inject-member-accessibility`: `--fix` no longer makes an injected member without a modifier `private`, which broke other classes that read it; the modifier is now an editor suggestion.
