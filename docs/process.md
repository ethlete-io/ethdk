# Process

How the doc session and the builder work. A process change edits this page.

## Roles

- One doc session talks to the human (German) and keeps the queue. One builder builds.
- The builder only coordinates: Codex agents write every change, a fresh one per slice, also design and visual work. Until the human lifts this, the builder spawns no Claude subagents except `haiku` for exploring (search, read, summarize), and a `sonnet` or `opus` subagent for a row whose text grants one: that row runs at once, in parallel to the queue; when `codex-limit` shows 20% or less of the 5h window left, or Codex failed a slice twice, the builder does that slice itself, one slice at a time. It keeps as many at work as the slot limit allows whenever that many slices can move. The human sets the limit: at most 2 Codex runs at once, effort `medium`; `high` only for a row whose cause is unknown.
- Only the doc session orders the queue. The builder takes the first open row that can move without the human; if none can, it takes a row marked "Füllarbeit", then a parked row. An empty queue never stops it.
- The builder reports only to the doc session, in batched messages: at most 3 lines per row (row, commit, bite/shot, next); details go in the result file. The builder writes no text in its own chat, not between tool calls and not at the end of a turn. The doc session writes the human one line per event.
- Until the human lifts it, no session sets `CronCreate` wake-ups, also not after a usage limit or in a resumed handoff: the sessions work token-saving and stay under the limit.
- A message to another session (SendMessage or mailbox) starts with the sender's tmux session, e.g. `[claude@ethlete-sdk]`.

## Queue

- `plans/QUEUE.md` holds every open row, at most 15. A row: ID, name, goal in one sentence, state, owner.
- A finished row is deleted in the commit that finishes it. Git keeps the history.
- A 16th row needs one row dropped or parked first. Parked rows are one line at the end of the file.
- The two top rows in progress get slots first. Every slot they cannot fill goes to the next queue row that shares no file with a running slice; when every queue row is covered or waiting, it goes to a parked row. A free slot never waits. A started row stays started.
- A row in progress runs until it is done and verified. Only red CI or a blocked consumer interrupts it.
- No session is ever blocked on the human: a row that needs an answer waits with the reason in its row, and the session takes the next free row. Nobody plays a sound for a question.
- Feedback on a row in progress stays in that row. Any other new row, a finding of the human too, goes to the end of the queue. A row moves up only when the human names its priority.

## Proof

- A fix counts only with a test that fails without it on the reported real case, and a shot of that case.
- Without both, the report says "not verified" and the commit is not a `fix`.
- Design work happens in its sketch from the first stroke, so Studio shows what the agent does; never in a scratch folder outside the sketch.
- Shots are proof for the doc session only. The human looks at a design in Studio: the doc session names the part, state or sketch to open there and sends no image. If Studio cannot show it, that is a Studio defect and gets a row.
- A finding says "Suspect:" until a bite or a measurement proves the cause, then "Cause:".
- No smoke run, e2e or Studio check in pre-commit or pre-push. A subagent that changes a Studio view runs the e2e cases of that view (`--case`, at most about 5 min, in the background) and `yarn studio:classes:check` before it reports done; the full suite stays in CI.

## Fixes

- Fix the cause. A new check, gate, hook, cache or lock is never the default fix.
- Automatic work must not wait on a manual approval. If a permission check denies a step, nobody routes around it: the row parks with the denial text, and the doc session plans a tool change that makes the step transparent.
- A workflow tweak for Claude sessions (status line, hook, panel, command) ships as a mod in `libs/agent-rules/content/mods`, never only as a script under `~/.claude*`.
- Two failed repairs: revert to the last good state.
- Red CI is first, before every other row.
- At most 3 heavy jobs run on tank at once, across all repos: every design check of a whole project, build, e2e suite or full test run goes through `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>` (the other repo calls it by that absolute path), with at most 2 local e2e workers. Light jobs take no slot: one design check of one part, one spec file, one e2e `--case`. `heavy.mjs` picks the machine by job: visual jobs, builds, e2e, Studio and anything with `--fix`/`--write` run on tank (3 slots); lint, typecheck, unit tests and coverage run on the rack (2 slots, Linux container); a single spec file and WebKit run on the Mac (1 slot). A remote run gets a snapshot of the working tree, not only HEAD. A job falls back to tank when its machine is down or full; `--on <machine>` or `HEAVY_ROUTE=off` overrides. A long-running server (Storybook, `design serve`) never starts under a slot. One hold lasts at most 15 minutes: a longer suite runs in chunks. An agent stops every process it started before it hands back.
- A subagent runs the design check with the CLI `design check --product <p> --part <part>`, never with the ethlete-design MCP tool.

## Git

- CI is the only push gate; while a CI run is in progress, pushes wait and the builder works on. Nobody waits in the foreground for CI or a subagent.
- `git commit -- <paths>`; never amend, stash or rewrite history.
- The doc session merges the prerelease PR twice a day, at midday and in the evening, when the SDK jobs of CI on `next` are green; a red `ci-apps` job does not block it. A consumer fix never waits for CI or a release: once its proof is in, the builder builds the lib and copies the dist into the consumer's `node_modules`, and tells the consumer session; the release follows.
- A single-fix hotfix (a bug live for a consumer) is released at once, outside the two slots: when the SDK jobs are green and the fix has its bite and a shot of the affected story. The consumer's full visual run does not gate it; it runs on the version bump afterwards.
- What was built lives in the commit message, not in a plan file.

## Decisions

- A decision of the human becomes a test with a one-sentence comment, or a tool: a live check while the agent writes, or a generator for the base of a sketch the agent then extends. No ADRs.
- Before a question to the human, search the tests and this page. A repeated question is a defect.
- Every question has a recommendation. How a thing looks is never a question: the builder builds its pick, checks its shot, and merges the ready sketch itself; the human reviews the merged state and asks for changes.

## Rules about rules

- A new rule on this page deletes an old one. The page stays at about 40 lines.
- The role skills hold only what is not on this page, about 30 lines each.
