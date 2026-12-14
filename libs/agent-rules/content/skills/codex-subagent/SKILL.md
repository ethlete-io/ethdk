---
name: codex-subagent
description: 'Delegate a task to a Codex agent instead of a Claude subagent: second opinion, review, cheap parallel lookup. Read before spawning a subagent when another model fits, or on "codex", "GPT", "second opinion".'
kind: skill
scope: both
---

# Codex as a subagent

`codex exec` runs one Codex agent to completion without a terminal. It is a subagent with its
own context, its own tools and its own model family. It reads the repository's `AGENTS.md` by
itself, so it starts with the same rules you have.

Use it when the task gains from a model that is not Claude: a second opinion on a design, a
review of your own diff, a bug hunt that your reading already failed, or work you want to run
beside your own. Use it also when the Claude usage limit is close, because a Codex run does not
draw on it - move the delegatable work there and keep the limit for the work you lead. For
everything else, a Claude subagent stays the cheaper choice.

## Check the limit first

Run `node <skill-dir>/codex-limit.mjs` before every Codex start. It prints the share left of the
5h and the weekly limit with their reset times, from the rollout files under `~/.codex`. Exit
code 1 means a window is exhausted: do not start Codex, use a Claude subagent instead, and do not
ask first. Exit code 2 means no data, or a last sample older than 5 hours (a limit can reset
early); start Codex as usual. The numbers come from the last Codex call, so a window that has
passed its reset time counts as full.

## The call

The wrapper is {%resource:codex-agent.mjs%}. It keeps the Codex trace in a log file and prints
only the final message, so one run costs you a few hundred tokens instead of the whole trace.
Below, `<skill-dir>` is the directory this file sits in.

```bash
node <skill-dir>/codex-agent.mjs -m gpt-6.2-sol -e medium "<prompt>"
```

Options: `-m` model, `-e` effort (`low`, `medium`, `high`, `xhigh`), `-C` working root,
`--write`, `--resume <thread>`, `--prompt-file <file>`, `--schema <json-schema-file>`,
`--timeout <seconds>`, `--trace`. Run it with `--help` for the full list.

Start every run with the Bash tool's `run_in_background`, even a short lookup. The answer comes
back as the task's notification, and the user watches the run while it works: the `codex-runs`
mod draws a progress line under the call, `/codex-runs` opens the Codex pane with every run and
its trace, and the status line counts the running runs. The wrapper writes the trace to
`$TMPDIR/codex-agent/<stamp>.jsonl` and the run's state to `<stamp>.run.json` beside it.

The run prints a footer with the model, the sandbox, the time, the output tokens, the resume
id and the log path. Read the log only when a run fails.

## Pick the model

| Model           | The work it fits                                                                        |
| --------------- | --------------------------------------------------------------------------------------- |
| `gpt-6.2-sol`   | The default for real work, lookups included, and the wrapper's default. No need to ask. |
| `gpt-6.2-astra` | The hardest work. Ask the user (through the doc session) before you pick it.            |

Effort follows both the flag and the prompt. Pass `-e low` for a lookup and `-e high` for a
hard bug. Say "keep it brief" in the prompt when you want a short answer.

## Read-only by default

A run without `--write` gets the `read-only` sandbox. Codex can read and run commands, but it
cannot change a file. This is the right mode for a review, a second opinion and research.

Pass `--write` only when the user asked for a code change from Codex. Two rules hold then:

1. **Codex must not commit, push, or run `git add`.** Say so in the prompt. Other sessions
   share this checkout, so a broad stage takes work that is not yours.
2. **Name the files it may touch.** An open brief in a shared checkout is how two agents edit
   the same file.

`--resume` carries the sandbox and the working root of the thread it resumes. A thread that
started read-only stays read-only, so start a new run when you need write access.

## Run several at once

The wrapper blocks until the agent is done, which takes minutes for real work. Each run is a
background command already, so start several and collect the answers when they arrive. Give each run its own
question. Two agents on one question waste a model.

## Write the prompt for a stranger

The Codex agent shares no context with you. It sees your prompt, the repository and
`AGENTS.md`. So:

- State the task as one question, and name what "done" means.
- Give the file paths you already know. It costs a model minutes to find what you can name.
- Ask for the shape of the answer: a verdict, a list of findings with `file:line`, a patch in
  a fenced block.
- Do not paste the repository rules. It reads them itself.

Pass `--schema` with a JSON Schema file when you want the answer as JSON you can parse.

## Before you reach for it

- `codex` must be on `PATH` and logged in. If it is not, tell the user and stop. Do not
  install it, and do not write a token into the repository.
- If Codex reports that the project is not trusted, ask the user to run `codex` once in the
  repository and trust it there.
- A Codex run is not free. Prefer it where a second model earns its cost, not for the
  twentieth grep.
