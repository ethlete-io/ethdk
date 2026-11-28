---
'timetrack-app': patch
---

Keep the agent setup command from breaking inside a word such as `src-tauri`; it wraps only after a `/` or a space and stays plain ASCII, so text selected by hand runs in a shell.
