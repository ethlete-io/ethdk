---
name: lint-and-format
description: Run lint with --fix before fixing anything by hand, and format every edited source file Prettier supports.
kind: rule
scope: both
vars: [lintCommand, lintFixCommand, formatCommand]
---

## Linting & formatting

Run lint with `--fix` first; most `@ethlete/eslint-plugin` rules ship auto-fixers:

```bash
{%lintFixCommand%}   # auto-fixes first (case, ordering, metadata, …); rename to the $ suffix by hand
{%lintCommand%}      # then re-run to see what needs a manual fix
```

For judgment calls lint cannot enforce, load the repository's focused guidance.

Format every edited Prettier-supported source file before wrapping up, in one call over all of
them. Never send binary, generated or unsupported files:

```bash
{%formatCommand%}
```
