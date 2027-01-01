# Process

How Studio v3 is built. A process change edits this page; a new rule deletes an old one, and the page stays at about 40 lines. The doc-agent skill holds only what is not here. Principles: [plans/studio-v3/principles.md](../plans/studio-v3/principles.md); open work: [plans/QUEUE.md](../plans/QUEUE.md); a built decision is held by a test.

## Roles

- One doc session talks to the human (German), keeps the queue, and coordinates builder subagents (Tom 16.12.). It never edits source code. There is no builder session.
- Each slice goes to a fresh subagent with a short brief: the goal, the decisions it touches, the earlier commits on the topic, and the lines of `.agents/skills/builder-agent/subagent-brief.md` that apply. Sonnet by default; Opus for a new app or view across many files, an unknown cause, or after a failed Sonnet slice. At most 5 Claude subagents at a time (Tom 31.12.); from 80 % of the Claude 5-hour session limit at most 2, until that limit resets (Tom 22.12.; usage: `state/rate-limits.json` in the Claude config folder, checked by an in-session timer); beside them at most one Codex agent, which may build a slice, not only review (Tom 21.12.); keep all slots filled while the Codex limit is not reached (effort `medium`; after two failed slices Codex pauses until the reset; allowed again by Tom 23.12.). Out of Codex credits counts as reached.
- A slice is one step the human can click through in v3, about 30 minutes of agent work. Feature slices run only while the human is present; while away, only bugs, perf hill climbing and refactoring (Tom 16.12.). Exception: v3 rebuild slices 5-10, with the one round of real runs, run while he is away, judged by the doc session's shot check and clicked through in his one full test (Tom 22.12.).
- Human feedback during a slice lands in its queue row at once. If it is about the running slice, the doc session stops the subagent and restarts it with the correction; anything else goes into a later slice.
- A message to another session starts with the sender's tmux session, e.g. `[claude@ethlete-sdk]`.

## Queue

- `plans/QUEUE.md` holds at most 15 open rows: ID, name, goal in one sentence, state (latest state and next step only), owner. Parked rows are one line each at the end. Git keeps the history.
- The commit that finishes a row deletes it, with the ID in the commit message.
- A row that needs an answer waits with the reason in its row; the next free row runs. Nobody plays a sound.
- A row comes only from a defect the human can see in Studio, or that blocks a step he clicks. A code review of a slice is no row source; its constructed or invisible findings are dropped, not parked (Tom 19.12.: review rows chained B1908 → B1912 → B1918 without product progress).
- A real model run (r1, r2, …) runs headless by script without the human; he judges the result once (Tom 20.12.). Every round of runs covers at least two unlike products, and the words, fields and examples of a test product never enter a prompt, format, UI text, brief or question (Tom 22.12.). One round, then the human tests, also when the runs show weaknesses; only a step that cannot be completed is fixed before (Tom 22.12.). Its findings never become one row each: the doc session collects all of them, groups them by shared cause, and cuts a row only for a general mechanism that covers a group. A single edge case is dropped. Before the next run, the doc session asks whether the product moved forward as a whole, not whether the findings closed (Tom 20.12.: v1 and v2 died in a run → fix → run loop of fixes that were too specific).
- Every new defect is a new row at the end, also a finding of the human. A row moves up only when the human names its priority. An SDK finding for fifagg goes to the top.

## Proof

- A row carries the human's wish in his own words as its acceptance; only he may take something out of it, and a brief that leaves a part out names it in the row as "fehlt noch" (Tom 29.12.: SDK components were cut from "every component" in a brief, the row said "Gebaut", and he found it in his test).
- "Gebaut" stands in a row only after a fresh agent that did not build it proved every part of those words in the running v3 app, one shot per part, and the doc session judged the shots for slop. The human then clicks it through; the next feature slice starts after he accepts (Tom 16.12.).
- A fix counts only with a test that fails without it on the reported real case, and a shot of that case. It first extends the test that already covers the rule; a new test file needs a rule no test covers. A test runs with one product and one agent CLI, unless the difference between them is what it checks (Tom 1.1.: the suite had grown to 3832 tests, about 1000 of them repeats). Without both, the report says "not verified" and the commit is not a `fix`.
- Before each push of Studio v3 code, a fresh read-only agent holds the pushed range against `plans/studio-v3/principles.md`, one verdict with file and line per principle; a breach is fixed or taken out before the push (Tom 23.12.: written down alone, the principles were forgotten).
- A finding says "Suspect:" until a bite or a measurement proves the cause, then "Cause:".
- No smoke run, e2e or app check in pre-commit or pre-push; a slice runs the e2e of the view it changed, the full suite stays in CI.

## Fixes

- Fix the cause. A new check, gate, hook, cache or lock is never the default fix. Two failed repairs: revert to the last good state.
- Red CI is first, before every other row.
- A model call inside a Studio or design command needs the human's explicit OK; the real runs r1, r2, … have it (Tom 20.12.).
- Perf work is hill climbing: measure a baseline, change one thing, measure again, keep it only if it is faster, repeat until no step helps. The report lists each step with its time.
- If a permission check denies a step, nobody routes around it: the row parks with the denial text, and the doc session plans a tool change.
- A workflow tweak for Claude sessions (status line, hook, panel, command) ships as a mod in `libs/agent-rules/content/mods`, never only as a script under `~/.claude*`.
- Every heavy job (build, e2e suite, full test run) goes through `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>`; it picks the machine ([routing](../tools/scripts/rack-linux.md#machine-routing)). An agent stops every process it started and deletes the copies it made before it hands back.

## Git

- `git commit -- <paths>`; never amend, stash or rewrite history. What was built lives in the commit message, not in a plan file.
- A push waits for green CI on the last push. The doc session may cancel a run that hangs only when the cause is known and its fix is committed; it tells Tom which run and why (Tom 22.12.).
- The doc session merges the prerelease PR at midday and in the evening when the SDK jobs on `next` are green; a red `ci-apps` job does not block it.
- A consumer fix never waits for a release: with its proof in, the built dist goes into the consumer's `node_modules` and the consumer session is told. A hotfix for a bug live at a consumer is released at once when the SDK jobs are green and it has its bite and shot.

## Decisions

- Studio v3 has no users (Tom 16.12.): change its formats, commands and folders directly; no migration, compat path or `et update` step for it.
- A new check or safeguard exists only if all hold (Tom 09.12.): (1) it holds for every product and Studio user; (2) it catches a defect class the user sees or that breaks the app, not one past slip; (3) construction cannot prevent it instead; (4) it is deterministic, needs no model call and is fast from its first version; (5) it has almost no false hits and names the place and the fix; (6) it replaces or merges an overlapping rule. Anything else is a hint that blocks nothing.
- A decision of the human becomes a test with a one-sentence comment, or a tool. No ADRs.
- Before a goal, a question or a brief, search the commits (`git log --grep`), the tests, the queue and this page, and name the earlier decisions on the topic. Every question has a recommendation, and each fact it rests on names its source; an unmeasured fact is marked "Suspect:" or measured first (Tom 15.12.).
- An SDK request from a consumer needs a case the human confirmed (screen and reason). An SDK API stays only if a plain CSS rule in the consumer cannot do the same.
