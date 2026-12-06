# B1259 timeline baseline briefs

The timeline baseline (motion-timeline@b, merged as 7f81c7c660) came from two briefs, recovered word for word from
the Claude Code transcripts. Both drawers ran as `claude-opus-5-5` subagents of the builder.

1. The first drawing, commit 2914392e61 (B1244 slice 2).
2. The redraw of variant b after Tom refused its buttons, merged by Tom's pick as 7f81c7c660.

The proof run gives brief 1 word for word. Brief 2 carries Tom's and doc's review of the first drawing, so the proof
must not need it: a fit without brief 2 is the result B1259 asks for.

Builder-only lines (repo paths, scratchpad, commit rules) are part of the record; the proof run may update a path
that no longer exists, nothing else.

## Brief 1: first drawing (2914392e61)

```text
You continue queue row B1244 in /home/tom/dev/ethlete-sdk (branch `next`, commit directly, no branches/worktrees). Keep your context small - no whole big files.

Context: slice 1 (commit 5fe52cd429) restored the motion keyframe strip and timeline in Studio's System part view: apps/ethlete-studio/src/app/system-view/motion-strip.component.ts and motion-timeline.component.ts. Read /home/tom/dev/ethlete-sdk/.claude/handoffs/agent-results/b1244.md for its notes and remaining steps. Your job is slice 2: draw the strip + timeline in Studio's current look as a design sketch on product `studio`.

Steps:
1. Read the `ethlete-design-exploration` skill (.agents/skills/ethlete-design-exploration/SKILL.md) and the ethlete-design MCP server's `design_guide` topic products-and-sketches. Use the ethlete-design MCP tools (sketch_new, sketch_report before every variant edit, sketch_check, sketch_ready); write commands take `--by claude-opus-5-5`.
2. Look at the product's existing parts first (`et design` / `yarn design` parts list for product studio) and draw from them and SDK components via ng(); never invent a button or field. Colours from the SDK theming tokens.
3. Open sketch `components/motion-timeline` on product `studio` with 2 variants (each with its cost note) - or one variant if nothing is to choose. Real content: a real motion's keyframes (e.g. sdk components/textarea's motion). Cover the strip with keyframes, a selected keyframe, and the timeline with its slider at start and mid.
4. Run `sketch check` until clean, then `sketch ready`. Never run sketch merge/discard/pick, reopen or reject.
5. Commit the sketch files under .ethlete/design/studio/sketches/ (only yours) with `feat(repo): B1244 Draw the motion strip and timeline in the Studio look`, body <= 100 cols, message in a new scratchpad file, `git commit -F <file> -- <paths>` (new files `git add -N` first; NO Co-Authored-By trailer). Do not push. Do not delete the B1244 row (the port still follows). Do NOT touch .ethlete/design/studio/capabilities.json (uncommitted, not ours) or the untracked probe files under apps/ethlete-studio.

Write the result to /home/tom/dev/ethlete-sdk/.claude/handoffs/agent-results/b1244-sketch.md: commit hash, sketch name, variants with costs, your recommended pick and why, a shot path per variant (from the design shot tool), check output, open points. If context passes ~70%, commit what is done and hand back with the remaining steps.

- Wait with `run_in_background` or Monitor (with `description`), never a `pgrep -f`/`pkill -f` loop. A long run gets the Bash `timeout` parameter (max 600000 ms), never the shell `timeout`.
- A refused gate is a finding: stop and report it, never call its internals to pass it.
- Never run a user-only design command (`sketch reopen`, `reject`, `merge`, `discard`, a pick) to get past a block: report the block.
- Run a design check with the CLI `design check --product <p> --part <part>`, never with the ethlete-design MCP tool.
- Run a code generator or migration with `--dry-run` first. If its file list holds a file outside your task, stop and report it.
- Wrap every heavy job (e2e, design check, build, full vitest) in `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>` (light jobs - one part's design check, one spec file, one e2e `--case` - take no slot). Never restart Tom's servers on :4402, :4413, :4221.
- Run prettier only on the files you edited yourself, by name.
- Never `git checkout`, `git restore` or `git reset` a file you did not change yourself. Never `git stash`, in any form.
- No new lint warnings.
- Before the handback, stop your background tasks with TaskStop, then run `yarn agents:stop-own`; never `kill` by hand.
- Your report names the commit hash from `git log -1` and every result file by path.
```

## Brief 2: redraw of variant b (7f81c7c660)

```text
Repo /home/tom/dev/ethlete-sdk, branch next. You redraw variant b of the open Studio design sketch `components/motion-timeline` (product `studio`). Model id for every `--by`: claude-opus-5-5. The design CLI: `node dist/libs/studio/src/bin.js design ...` (already built; rebuild with `NX_NO_CLOUD=true npx nx build studio` only if it warns the build is stale). Variant b is already reported in progress; do NOT run sketch report --reopen, merge, pick, discard or reopen.

Files: `.ethlete/design/studio/sketches/components-motion-timeline/b/components/motion-timeline/motion-timeline.{ts,css}`, shared data `.../components-motion-timeline/shared/motion-data.ts`, `sketch.json`. Touch only variant b (and shared/ only if b needs it without changing a).

Why: Tom refused b: "Was sind das für hässliche Buttons? Das geht so gar nicht." The phone/desktop/Reduziert toggles, the 0.1×–1× speed chips, Abspielen/Pause and the close × are hand-drawn boxes. Every Studio control is the real button part (et-button / SDK button and toggle components, as other merged studio parts use them). Find how merged studio parts under `.ethlete/design/studio/components/` and `elements/` draw buttons, segmented toggles and icon buttons (grep for `et-button`, `ng(`, imports of other parts) and use exactly that — never a hand-styled box. Read the `ethlete-design` MCP server's design_guide topic `products-and-sketches` only if you need the import rules; read the `theming` skill before any colour CSS.

Also fix doc's points on b:
1. Drop the "voll" after "0 / 150 ms" (or name what it means; dropping is preferred).
2. Drop the "Zeit" label left of the slider.
3. Track names must wrap, not clip.
4. Remove the wide empty left gutter before the frame row and the time axis, or align it with the track bars.

Then: `design sketch check components/motion-timeline --product studio` (fix every finding), then `design sketch ready components/motion-timeline --by claude-opus-5-5 --product studio`. Then a fresh `design shot` of variant b in the states timeline-start and timeline-mid (see `design shot --help`; Tom's server :4402 is running — never restart :4402/:4413/:4221). Look at both shots yourself: buttons must be the real part, names wrap, no gutter, no "voll"/"Zeit". Iterate until they do.

Commit only the sketch paths: write the message to a new file in /home/tom/.cache/claude-tmp/claude-1000/s/838670314709/scratchpad, `git commit -F <file> -- <paths>` (`git add -N` new files first). Message: `feat(repo): Redraw motion-timeline variant b with studio buttons`, body ≤100 cols listing what changed and what is verified (shots) / not verified. No Co-Authored-By trailer. Do not push.

Rules:
- Wait with `run_in_background` or Monitor (with `description`), never a `pgrep -f`/`pkill -f` loop. A long run gets the Bash `timeout` parameter (max 600000 ms), never the shell `timeout`.
- A refused gate is a finding: stop and report it, never call its internals to pass it.
- Never run a user-only design command (`sketch reopen`, `reject`, `merge`, `discard`, a pick) to get past a block: report the block.
- Run a design check with the CLI, never with the ethlete-design MCP tool. Design checks run in the background.
- Wrap every heavy job in `node /home/tom/dev/ethlete-sdk/tools/scripts/heavy.mjs run -- <cmd>` (one part's design check takes no slot).
- Run prettier only on the files you edited, by name.
- Never `git checkout`, `git restore` or `git reset` a file you did not change. Never `git stash`. Never `git add -A`. No new lint warnings.
- Before the handback, stop your background tasks with TaskStop, then run `yarn agents:stop-own`.
- Keep your context small - no whole big files.
- Write your report to `.claude/handoffs/agent-results/b-motion-timeline-redraw.md`: commit hash from `git log -1`, the two shot paths, what you changed, what is not verified. Keep the reply brief.
```
