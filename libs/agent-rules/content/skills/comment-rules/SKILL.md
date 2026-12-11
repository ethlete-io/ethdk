---
name: comment-rules
description: 'The delete list and the final re-read for code comments. Read when you are about to write a comment, or before you call a change done that adds or touches comments.'
kind: skill
scope: both
---

# Comments: the delete list

The comments rule in `AGENTS.md` is an allowlist of four cases. Everything else goes.

## Always delete

- **Restating the code** — `// increment the counter` over `counter++`; a JSDoc on `size` that
  says nothing beyond "the size of the button".
- **Section headers and dividers** — `// --- Inputs ---`, `// Helpers`, `// Public API`.
- **Rationale for a mechanical choice** — `Record<Size, X>` with literal keys, a `@__PURE__`
  annotation, a factory instead of a literal, a helper moved into its own file. The type, the
  annotation and the import already say what happens.
- **Migration narration** — "moved here from X", "used to be a tuple", "so Y no longer pulls
  Z", "renamed for clarity", "see ADR-0012". Git and the ADR index know; the next reader does
  not care.
- **The same explanation at every call site.** Explain a pattern once where it is defined (the
  helper's JSDoc, the lint rule's message, the guide) and let every use site stay silent.
- **Commented-out code.**
- **`TODO`/`FIXME` without an issue link.** Fix it now or leave nothing.
- **Hedging and meta** — "note that", "for clarity", "just in case", "this is cleaner", "we
  could also…".

## Before you call the change done

Re-read every comment in your diff and cut the ones that are not one of the four. Then fix or
delete any existing comment your change made wrong — one describing behaviour that no longer
exists is worse than none.

Two signals you have already over-commented: you wrote the word "because", or the diff adds
more than a handful of comments. Both mean go back and cut.
