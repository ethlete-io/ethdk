---
name: subagent-models
description: A subagent runs on sonnet unless its call names a model - haiku for lookups and small specified jobs, opus for hard work, fable for judgment.
kind: rule
scope: both
---

## Delegating: sonnet by default

A subagent spawned without a `model` runs on the session's model, so an expensive model would do
every small job. The `subagent-model-policy` hook fills in **`sonnet`**. Name another model only
when the task matches its row; `opus` only for the work its row lists:

- `haiku`: lookups and small, fully specified jobs (grep, find, read and summarize files or a CI log, run a command and report, a mechanical edit).
- `sonnet`: scoped work with a clear target (a fix in a named file, a spec, a docs page, a lint cleanup, research that needs reasoning).
- `opus`: hard work (a bug with no known cause, a change across many files, a review of a diff, any task sonnet did not finish).
- `fable`: judgment-heavy work (planning, design, cross-cutting review, leading subagents). Most expensive: ask the user first.

Spawn cost, slice size and context limits: {%skill:subagent-delegation%}. A named agent type carries its own
model and a fork inherits the parent's.

Delegate to a Codex agent where another model family would answer better (a second opinion, a
review of your own diff, a bug hunt) and whenever the Claude usage limit is close, since a Codex
run does not draw on it. Read {%skill:codex-subagent%} first.
