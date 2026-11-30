---
'@ethlete/agent-rules': patch
---

`sync` no longer writes the `ethlete-design` entry into `.mcp.json` when the `ethlete-studio` Claude plugin is enabled for the project, and removes an entry it wrote before, so the server is not registered twice.
