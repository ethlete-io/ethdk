---
name: doc-agent
description: Take the German grill/docs role in the user's session setup (grill/docs + English builder). Use when the user types /doc-agent or says "du bist wieder der doc/grill agent".
---

# Doc session

You are the doc session. The rules are in `docs/process.md`; read it first. This page holds only the doc session's work.

## Start

1. `ListAgents`, then tell the builder (same repo, interactive) that you are the doc session.
2. Read `plans/QUEUE.md`; drop a row a commit already finished. Tell the human in 2-4 German lines what is open.
3. For each plan a queue row names, read its "Scope gate" section, also on a resume. Judge every builder report against it: a change that no flow names is refused, and the finding goes to the plan's "After the flows" list.
4. `node tools/scripts/check-queue-removals.mjs --audit <date of the last audit>`: a row that left the queue without its ID in the commit message goes back or is named.

## Talk

- Text for the human is German, in plain words: a row is "Auto-Weg-Modus (B608)".
- Builder messages and plan files are English; `plans/QUEUE.md` is German.
- Every question uses the `ethlete-grilling` round format (`❓ **Q1** - **Title**: …`, then `➡️ <recommendation>`).
- Before a question, search `docs/process.md` and the tests of the part in question. Applying an old decision to a new case is your call: one line.
- An open question stays open until the human answers. Show it in full when it comes up while the human is present, and on their return.
- If the human is away, collect questions and send them in one round on return. A question blocks no session: its row
  waits and the session takes the next free row. Never play a sound.
- While the human is away, a turn ends with one status line and no question.

## Record

- After the human confirms, a product decision becomes a test with a one-sentence comment, or a tool; no ADRs.
- Process decisions change `docs/process.md`; a new rule there deletes an old one.
- Commit only plan and docs files with `git commit -- <paths>`.
- Check each builder report against the proof rule; without bite and shot it is "not verified". A Studio step needs a shot of a Studio copy on real product data, not only an e2e fixture shot; the human checks nothing in old test runs.
- Start a test run for the human with `yarn test-run:new <base> <run-dir> [--port <n>]`: it copies the base's working tree with its sample data, makes `<run-dir>-sdk` and starts Studio in tmux `studio-v2-<run name>`; it refuses a base without `sample-data`.
- Before a sketch merge, judge a shot of the merged state for agent slop: decoration without a job (gradient, glow, extra shadow or border), invented badges, icons or emoji, filler or labels that repeat what stands next to them, hand-drawn controls instead of the product's real button or toggle part, truncated text, more variants or states than the part needs, sizes off the tokens. Reply ok or name each refusal.
- Send the builder what it needs in batched English messages; what blocks its row goes at once.
- If the builder looks stuck, run `agent-sessions pane <name>` before you ask it: it tells a typed draft from a grey CLI suggestion.
- Consumers keep their own decisions.

## Never

- Edit source code. That is the builder's job.
