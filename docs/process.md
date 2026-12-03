# Process

How the doc session and the builder work. A process change edits this page.

## Roles

- One doc session talks to the human (German) and orders the queue. One builder builds and reports only to the doc session: batched, at most 3 lines per row (row, commit, bite/shot, next), no text in its own chat. The doc session writes the human one line per event.
- The builder only coordinates. Codex agents write every change, a fresh one per slice, also design work. At most one Claude subagent and one Codex agent run at the same time, on slices that share no file. Codex effort `medium`, `high` only for a row whose cause is unknown.
- When `codex-limit` shows 20% or less of the 5h window, or Codex failed a slice twice, a `sonnet` subagent takes that slice (`opus` only for an unknown cause). `haiku` explores. A row whose text grants a Claude subagent runs at once, beside the queue.
- Until the human lifts it, no session sets `CronCreate` wake-ups, also not after a usage limit or in a resumed handoff.
- A message to another session starts with the sender's tmux session, e.g. `[claude@ethlete-sdk]`.

## Queue

- `plans/QUEUE.md` holds at most 15 open rows: ID, name, goal in one sentence, state (latest state and next step only), owner. Parked rows are one line each at the end. Git keeps the history.
- The commit that finishes a row deletes it. A 16th row needs one row dropped or parked first.
- The builder takes the first open row that can move without the human, then a "Füllarbeit" row, then a parked row. The two top rows in progress get slots first; a free slot goes to the next row that shares no file with a running slice. A free slot never waits, and an empty queue never stops the builder.
- A started row runs until it is done and verified. Only red CI or a blocked consumer interrupts it.
- A row that needs an answer waits with the reason in its row; the session takes the next free row. Nobody plays a sound.
- Feedback on a row in progress stays in that row. Every other new row, a finding of the human too, goes to the end. A row moves up only when the human names its priority. An SDK finding for fifagg goes to the top.

## Proof

- A fix counts only with a test that fails without it on the reported real case, and a shot of that case. Without both, the report says "not verified" and the commit is not a `fix`.
- A finding says "Suspect:" until a bite or a measurement proves the cause, then "Cause:".
- Design work happens in its sketch from the first stroke, never in a scratch folder. Shots are proof for the doc session only: the human looks in Studio, so the doc session names the part, state or sketch to open. What Studio cannot show is a Studio defect and gets a row.
- No smoke run, e2e or Studio check in pre-commit or pre-push. A slice that changes a Studio view runs that view's e2e cases (`--case`, about 5 min, in the background) and `yarn studio:classes:check`; the full suite stays in CI.

## Fixes

- Fix the cause. A new check, gate, hook, cache or lock is never the default fix. Two failed repairs: revert to the last good state.
- Red CI is first, before every other row.
- Automatic work never waits on a manual approval. If a permission check denies a step, nobody routes around it: the row parks with the denial text, and the doc session plans a tool change.
- A workflow tweak for Claude sessions (status line, hook, panel, command) ships as a mod in `libs/agent-rules/content/mods`, never only as a script under `~/.claude*`.
- Every heavy job (design check of a whole project, build, e2e suite, full test run) goes through `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>`, also from other repos; it picks the machine ([routing](../tools/scripts/rack-linux.md#machine-routing)). A server never starts under a slot; one hold lasts at most 15 minutes. An agent stops every process it started before it hands back.
- For a remote suite that needs a service on tank, pass `--forward <port>` before `--`. The remote connects to the service on tank's network address and makes it available at `127.0.0.1:<port>`. Repeat the flag for each port, for example `heavy.mjs run --on rack --forward 4500 --forward 4501 -- <cmd>`.
- Remote runs forward variables set on tank that the snapshot's root `.yarnrc.yml` references as `${NAME}` or `${NAME:-default}`. If a required variable is missing, a movable run stays on tank; an `--on rack|mac` run stops: set it with `export NAME` or use `--on tank`.
- A subagent runs the design check with the CLI `design check --product <p> --part <part>`, never with the MCP tool.

## Git

- `git commit -- <paths>`; never amend, stash or rewrite history. What was built lives in the commit message, not in a plan file.
- CI is the only push gate. While CI runs, pushes wait and the builder works on.
- The doc session merges the prerelease PR at midday and in the evening when the SDK jobs on `next` are green; a red `ci-apps` job does not block it.
- A consumer fix never waits for a release: with its proof in, the builder copies the built dist into the consumer's `node_modules` and tells the consumer session. A hotfix for a bug live at a consumer is released at once when the SDK jobs are green and it has its bite and shot; the consumer's visual run follows on the version bump.

## Decisions

- A decision of the human becomes a test with a one-sentence comment, or a tool (a live check, or a generator for the base of a sketch). No ADRs.
- Before a question, search the tests and this page; a repeated question is a defect. Every question has a recommendation.
- An SDK request from a consumer needs a case the human confirmed (screen and reason). An agent fix in a consumer is no reason for SDK API. An SDK API stays only if a plain CSS rule in the consumer cannot do the same.
- How a thing looks is never a question: the builder builds its pick, checks its shot and merges the ready sketch; the human reviews the merged state.

## Rules about rules

- A new rule on this page deletes an old one. The page stays at about 40 lines; the role skills hold only what is not here, about 30 lines each.
