---
name: subagent-delegation
description: 'Cost and context rules for spawning subagents: slice size, start-context cost, effort, handing back early. Read before you spawn a subagent or write its prompt.'
kind: skill
scope: both
---

# Delegating to subagents

Effort follows the prompt, not a parameter: scope the prompt to one question, name what "done"
means, and say "keep it brief" for a lookup. Two calls need no `model` of their own - a named
agent type carries the model and reasoning effort its own definition sets, and a fork always
inherits the parent's model.

A subagent starts cold: it loads the full start context (about 50k tokens) before its first step,
and measured subagents cost as much as the sessions that spawn them. A lookup or job of under about 10 tool
calls stays in the session. Give each subagent one large slice, not several small ones, and name the files and line ranges
in its prompt so it does not search for them. Stop each background subagent with `TaskStop` once its
result is in, so finished ones do not pile up.

A subagent has the same context budget as the session, measured on its own transcript, and the
context-warning hook tells it to hand back at the critical tier. Size each prompt to fit: one
slice of work, the files it needs named, and "keep your context small - no whole big files".
Work that will not fit goes to several subagents in sequence, a fresh one per slice; a subagent
that hands back early names its remaining steps, which become the next one's prompt.
