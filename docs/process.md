# Process

How the doc session and the builder work. A process change edits this page; a new rule deletes an old one, and the page stays at about 40 lines, and the role skills (about 30 lines each) hold only what is not here.

## Roles

- One doc session talks to the human (German) and orders the queue. One builder builds and reports only to the doc session: batched, at most 3 lines per row (row, commit, bite/shot, next), no text in its own chat. The doc session writes the human one line per event.
- The builder runs at most 1 Claude subagent at a time (Tom 14.12.), Sonnet by default; Opus only for a row whose cause is unknown or after a failed Sonnet slice. No fork for builder work: a fresh subagent with a short brief. A subagent hands back at about 150k context, measured by the context-warning hook, never guessed (Tom 14.12.). Beside them runs at most one Codex agent, while the Codex limit is not reached (effort `medium`, `high` only for a row whose cause is unknown; after two failed slices Codex pauses until the reset). Out of Codex credits counts as reached; nobody asks the human to refill.
- Every builder report names its slots, for example "Sub 2/3, Codex 0/1", and the reason when one is free.
- Until the human lifts it, no session sets `CronCreate` wake-ups, also not after a usage limit or in a resumed handoff.
- A message to another session starts with the sender's tmux session, e.g. `[claude@ethlete-sdk]`.

## Queue

- `plans/QUEUE.md` holds at most 15 open rows: ID, name, goal in one sentence, state (latest state and next step only), owner. Parked rows are one line each at the end. Git keeps the history.
- The commit that finishes a row deletes it. A 16th row needs one row dropped or parked first.
- The builder takes the first open row that can move without the human, then the first row of `plans/BACKLOG.md`, then a parked row. The two top rows in progress get slots first; a free slot goes to the next row that shares no file with a running slice. A free slot never waits, and an empty queue never stops the builder.
- The human tests in an own Studio served from an SDK copy, refreshed to `next` only when the human asks; the builder keeps working during a test pass, with no hold (Tom 11.12.). Refresh, with the copy stopped: `yarn scratch:checkout --remove <copy> && yarn scratch:checkout --commit next <copy>` (committed state only; the hash lands in `<copy>/.scratch-source-commit`).
- A started row runs until it is done and verified. Only red CI or a blocked consumer interrupts it.
- A row that needs an answer waits with the reason in its row; the session takes the next free row. Nobody plays a sound.
- Feedback on a row in progress stays in that row only if it is about the row's goal. Every new defect is a new row at the end, also one found while testing that row, and a finding of the human too (Tom 13.12.). A row moves up only when the human names its priority. An SDK finding for fifagg goes to the top.

## Proof

- A fix counts only with a test that fails without it on the reported real case, and a shot of that case. Without both, the report says "not verified" and the commit is not a `fix`. No watering can in Studio v2 (Tom 07.12.): that test is committed only as an assertion in its step of the flow-01 e2e or as a unit test of real logic; otherwise the bite stays a log in the report.
- A Studio v2 shot: `node apps/studio-v2/e2e/shot.mjs <project dir> <product>/<route> <out.png>` (route: a sketch `radwerk/pages-termin-buchen` or a part `radwerk/pages/termin-buchen`; an unknown route aborts; copies the project, never writes it); the v1 shot command sees no v2 part.
- The human checks nothing afterwards in an old test run (Tom 13.12.). A row is done with the builder's bite and shot on a copy and green CI; the human's check is the next test run on a fresh product, and each defect he reports from it is a new row. A test run reaches the human only after two clean rehearsals on the same commit (Tom 14.12.): `yarn test-run:rehearse` drives a fresh small product from step 1 with a headless designer on one of its start prompts and a stand-in in the human's role that answers, picks and merges, until colours, font, spacing, radius, logo and both pages are merged. A new rehearsal pair starts only when the queue is empty (Tom 15.12.): no row open or waiting except B1630 itself and rows whose only open point is the pair's live proof. Rehearsal 2 starts when rehearsal 1 is clean; a fix from rehearsal 2 reruns it and then rehearsal 1 as the regression check. Every stall is a row; every run is kept in `plans/rehearsals/`. Loop, products, prompts: plans/studio-v2/rehearsal.md.
- A finding says "Suspect:" until a bite or a measurement proves the cause, then "Cause:".
- Design work happens in its sketch from the first stroke, never in a scratch folder. Shots are proof for the doc session only: the human looks in Studio. The doc session names a part, state or sketch to the human only after it has judged a shot of it for slop itself; a "ready for the human" report without a shot is not passed on. What Studio cannot show is a Studio defect and gets a row.
- No smoke run, e2e or Studio check in pre-commit or pre-push. A slice that changes a Studio v2 view runs the flow-01 e2e (in the background) and `nx lint studio-v2`; the full suite stays in CI. The checks are only the ones in plans/studio-v2/plan.md.

## Fixes

- Fix the cause. A new check, gate, hook, cache or lock is never the default fix. Two failed repairs: revert to the last good state.
- Red CI is first, before every other row.
- A model call inside a Studio or design command needs the human's explicit OK; a confirmed diagnosis does not approve the mechanism a row names (Tom 09.12.).
- Perf work is hill climbing: measure a baseline, change one thing, measure again, keep it only if it is faster, repeat until no step helps. The report lists each step with its time.
- Automatic work never waits on a manual approval. If a permission check denies a step, nobody routes around it: the row parks with the denial text, and the doc session plans a tool change.
- A workflow tweak for Claude sessions (status line, hook, panel, command) ships as a mod in `libs/agent-rules/content/mods`, never only as a script under `~/.claude*`.
- Every heavy job (design check of a whole project, build, e2e suite, full test run) goes through `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>`, also from other repos; it picks the machine ([routing](../tools/scripts/rack-linux.md#machine-routing)). A server never starts under a slot; one hold lasts at most 15 minutes. An agent stops every process it started and deletes the copies it made before it hands back. A tool that makes copies or shots deletes, on each new one, those older than 7 days that no running process uses.
- A subagent runs the design check with the CLI `design check --product <p> --part <part>`, never with the MCP tool.

## Git

- `git commit -- <paths>`; never amend, stash or rewrite history. What was built lives in the commit message, not in a plan file.
- A push waits for green CI on the last push, then for the builder's gate on the commit it pushes (an ancestor of HEAD; later commits ride the next gate): typecheck and the studio-v2 unit tests from a `git archive` plus flow-01 to flow-10, once per batch. While either runs, the builder works on.
- The doc session merges the prerelease PR at midday and in the evening when the SDK jobs on `next` are green; a red `ci-apps` job does not block it.
- A consumer fix never waits for a release: with its proof in, the builder copies the built dist into the consumer's `node_modules` and tells the consumer session. A hotfix for a bug live at a consumer is released at once when the SDK jobs are green and it has its bite and shot; the consumer's visual run follows on the version bump.

## Decisions

- The builder takes the function items of "After the flows" in order on its own (Tom 12.12.). Studio v2 UX and look work waits until the human says the flows work, then starts only with the human present, never as filler for free slots.
- Studio v2 has no users yet (Tom 11.12.): change its formats, commands and folders directly; no migration, compat path, fallback for old files or `et update` step for it.

- A new check or safeguard exists only if all hold (Tom 09.12.): (1) it holds for every product and Studio user, with no doc session or builder; (2) it catches a defect class the user sees or that breaks the app, not one past slip; (3) construction cannot prevent it instead; (4) it is deterministic, needs no model call and is fast from its first version: checks run in parallel, hot ones in Rust/Wasm where sensible, Electron's native and worker options are fair game, no pile of JS passes; (5) it has almost no false hits and names the place and the fix; (6) it replaces or merges an overlapping rule. Anything else is a tool hint that blocks nothing.
- A decision of the human becomes a test with a one-sentence comment, or a tool (a live check, or a generator for the base of a sketch). No ADRs.
- Before a goal, a question or a brief, search the commits (`git log --grep`), the tests and this page, and name the earlier decisions on the topic in it; a repeated question or a goal against a past decision is a defect. Every question has a recommendation, and each fact it rests on (a cost, a time, "temporary", "unused") names its source: a run id, a file line or a rule here; an unmeasured fact is marked "Suspect:" or measured first (Tom 15.12.).
- An SDK request from a consumer needs a case the human confirmed (screen and reason). An agent fix in a consumer is no reason for SDK API. An SDK API stays only if a plain CSS rule in the consumer cannot do the same.
- An agent merges only a fix sketch (a defect in an existing part, after the doc session's ok on a shot of the merged state). Every other sketch, a spacing or colour edit too, is readied by the builder and merged by the human in Studio.
