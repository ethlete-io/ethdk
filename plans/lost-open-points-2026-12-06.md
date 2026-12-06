# Lost open points (B1243, 2026-12-06)

Read only, plus this list. The sweep covered:

- the plan files deleted from `plans/` (all of `git log --diff-filter=D -- plans`);
- the 482 ADRs removed in `665e06be31`;
- the old Studio STATUS/lists/rows/machinery files deleted in `806c94122d`;
- the motion plan (`1a1e623bbd^`);
- the Studio cleanup commits (`8cf715654e`, `b9eeff7a2d` and others).
  `fe4416779c` was a tree wipe that `69556a3ad4` undid a minute later, so nothing was lost there.
  The "after MVP" tool fixes in `plans/studio/archive/findings-2026-11.md` (findings 84-171, lines 1100-1450 and 3108) are the same items as lists.md section B, so they are checked under "Studio lists B-E".

Not swept in depth:

- the bodies of `dx-scan-*`, `components-lib-scan*`, `components-scan_plan-*`, `tree-shaking-*`, `bundle-size*`, the `cdk-port_02..10` and `enhancements_01..12` plans, and most timetrack slice plans. They carry "done" headers.
- the Studio-UI items B36-B106 of lists.md, which were not verified in the Angular code and are marked unclear.

## Still open (only these go to Tom)

Studio: Tom's "later" list. This is section A of `plans/studio/STATUS.md`: added in `fc96dceec0`/`3ffd2679cb` (02.11.), moved to `lists.md` in `2f7bc7ed24`, deleted in `806c94122d` (23.11.) without a QUEUE row.

- A25 chat in Studio: built 31.10., removed in `b9eeff7a2d` (01.11.); no chat in `apps/ethlete-studio/src/app`.
- A35 motion editor: never started. The timeline was read-only, and the viewer itself is gone (B1244).
- A37 design editor (Figma-style editing, click into nested parts, value origin, undo): no editor or inspector code. The text survives in `plans/studio/designer-workflow.md` section 2.
- A38 git in Studio: no git UI, only `libs/studio/src/lib/design/push-status.ts`.
- A39 import of existing frontend code: no code; `plans/studio/existing-code-import.md` survives.
- A34 i18n: resting on purpose (ADR 0406); German labels only.
- A40 new-product form: deleted in `8cf715654e`, and HEAD has no form. Possibly outdated, since an agent now starts a product.

Motion, beyond B1244:

- No check that a motion's last frame equals the `to` state's shot (`check-rules.ts` has no such rule).
- No reduced-mode check: a motion that vanishes, or animates more than opacity without a reason, does not fail.
- No speed control in an active frame or in flow play.
- `play(ctx)` on flow lines still waits for a case.

ADRs and rows dropped in `806c94122d`:

- B580: the repo is still PUBLIC (`gh repo view`), against ADR 0342-0347.
- B666: no Windows Authenticode signing in `.github/workflows`.
- B356: the CEF zoom budget (p95 <= 33 ms) is unmeasured (parked 20.11.).
- B312/B313: the WebKit edge probe needs Tom's `--checks edges`.

Studio lists B-E (the "after MVP" tool fixes), with solid evidence:

- B11: NATIVE-TITLE is not enforced (no `nativeTitle` in `.ethlete/design/config.json`, and the lint rule is off in the studio app).
- B88/B99: no hooks for AskUserQuestion, the memory path or `pgrep -f` loops.
- B90: `et design new` still exists.
- B60: no lint rule against hand-made focus rings or `et-button` innards.
- B416: the warm compare takes 18.8 s against a 10 s target.
- E12: `elements/canvas-frames` is not renamed.
- No rule found for B5, B6, B9, B10, B13, B23, B28 or B84.

SDK and Timetrack:

- selection-list tile variant;
- the components "revisit on demand" backlog;
- scheduler recurrence;
- the `et e2e slices` runner;
- Timetrack: Windows window and call sources, browser reporter (both in the roadmap), auto-pause/resume on standby, `scaleToPresence`, subagent-name hook;
- small Timetrack decisions;
- masked-input IME on a real keyboard;
- polling of a paged stack.
  Details are in the last section.

## Tom's "later" list: Studio STATUS.md section A

The list Tom remembers is **section "A. Studio: was man sieht"** of `plans/studio/STATUS.md`.

- Added: A35 (motion editor) and A37 (design editor, "Komfort wie in Figma") came in with `fc96dceec0` (02.11., "Add the design editor to the Studio status"). A38-A40 came in with `3ffd2679cb` (02.11.).
- Split out: `2f7bc7ed24` (18.11.) moved section A-E to `plans/studio/lists.md`.
- Deleted: `806c94122d` (23.11., "Delete the old Studio plan files for the one queue"). `3060204e04` started the 15-row `plans/QUEUE.md` and carried none of the A items over.
- Full text: `git show 2f7bc7ed24^:plans/studio/STATUS.md` (lines 218-261) and `git show 806c94122d^:plans/studio/lists.md` (lines 10-40).

Items that were still in lists.md when 806c94122d deleted it (source `806c94122d^`):

| Source                   | Point                                                                                                                                                                                              | Status                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 806c94122d^ lists.md A25 | Chat comes back in Studio (agent state, stop/resume, sign-in, link to part/sketch/comment)                                                                                                         | still open. The chat was built on 30.-31.10. (`9d6a2789d5`, `06c986d1e6`, `e902ae12ab`) and removed in `b9eeff7a2d` (01.11., "Remove the Studio chat panel"). On HEAD there is no chat component in `apps/ethlete-studio/src/app` and no QUEUE row. The memory "keep MVP strict: chat crept in" covers the removal, not a drop. |
| 806c94122d^ lists.md A25 | Notes and the top-right buttons come back                                                                                                                                                          | partly built. Flow notes can be added, edited, moved and deleted (`apps/ethlete-studio/src/app/system-view/flow-view.component.ts:72-74`, `host/design-notes.ts`). Part-view notes went in `8cf715654e` (note-form/note-store) and are outdated: comments took their place.                                                     |
| 806c94122d^ lists.md A29 | Inventory as a canvas, assets and overlay lists, entry in the title-bar menu                                                                                                                       | built (canvas `5e9a7bcd2`, panel `d385c7029..642313681`). HEAD has `apps/ethlete-studio/src/app/system-view/inventory-view.component.ts`. The "Alle Produkte" button is unclear.                                                                                                                                                |
| 806c94122d^ lists.md A34 | i18n / translation                                                                                                                                                                                 | still open, resting on purpose. The labels are in `apps/ethlete-studio/src/app/i18n/*-labels.ts`; there is no second language. ADR 0406 parked it until an English-speaking user needs Studio. No QUEUE row.                                                                                                                    |
| 806c94122d^ lists.md A35 | Motion **editor** (editing motions in Studio)                                                                                                                                                      | still open, never started. The timeline was read-only by design ("Editing is out of scope for now", motion.md at `1a1e623bbd^`), and since `8cf715654e` there is not even a viewer (B1244).                                                                                                                                     |
| 806c94122d^ lists.md A37 | Design editor after A35: the designer edits in the sketch with real editor controls, Figma-style click into nested components, value origin (token / inherited / own), undo, interplay with agents | still open, never started. There is no editor, inspector or property panel in `apps/ethlete-studio/src`. The design text survives in `plans/studio/designer-workflow.md` section 2; no QUEUE row.                                                                                                                               |
| 806c94122d^ lists.md A38 | Git in Studio: clone, branch, commit, push, incoming changes and conflicts                                                                                                                         | still open. Studio has no git UI; only push status exists (`libs/studio/src/lib/design/push-status.ts`). Text in `plans/studio/designer-workflow.md` sections 3-4; no QUEUE row.                                                                                                                                                |
| 806c94122d^ lists.md A39 | Import existing frontend code (a view with its deps and fixtures)                                                                                                                                  | still open. No import code on HEAD. `plans/studio/existing-code-import.md` (176 lines, open decisions) survives; no QUEUE row.                                                                                                                                                                                                  |

Items closed in lists.md between 18.11. and 23.11. The commits give no reason. Spot checks on HEAD:

| Source          | Point                                                                                                         | Status                                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2f7bc7ed24^ A1  | Title bar code matches the merged variant C                                                                   | built (`ff698951f`, per B398), closed in `0ee325edf6`                                                                                                                                                                        |
| 2f7bc7ed24^ A6  | Quick switch shows a logo or two letters                                                                      | unclear: closed in `b93dcf8049`, not verified                                                                                                                                                                                |
| 2f7bc7ed24^ A9  | Merge view on the one canvas                                                                                  | outdated: `eb9fbe6f2d` dropped the merge-view endpoints, and merge is a Studio click now                                                                                                                                     |
| 2f7bc7ed24^ A10 | Build-ready live proof of B251b                                                                               | unclear: closed in `0ee325edf6`                                                                                                                                                                                              |
| 2f7bc7ed24^ A14 | Hint on sketches that will likely auto-merge                                                                  | built: `sketch-head.component.ts:41,67` `autoMerge`                                                                                                                                                                          |
| 2f7bc7ed24^ A16 | Open points: stale sketch base, decision open until built                                                     | built: `system-tree.ts:203` `sketchNeedsRebase(staleBase)`                                                                                                                                                                   |
| 2f7bc7ed24^ A18 | Comment pins on merged sketches and resolved comments                                                         | unclear: closed in `b93dcf8049`; comment pins exist (`system-view/comment-pins.ts`)                                                                                                                                          |
| 2f7bc7ed24^ A19 | Inbox: real users, "interrupted" state, real error                                                            | built: `design-parts/inbox/inbox.component.html:16,38`                                                                                                                                                                       |
| 2f7bc7ed24^ A20 | Own tree for flows, sections in the part tree                                                                 | unclear: closed in `0ee325edf6`; no `flow-tree` symbol on HEAD                                                                                                                                                               |
| 2f7bc7ed24^ A22 | Flows: pins, notes (drag, orphan list), jumpTo                                                                | built: `flow-view.component.ts:72-74`, orphan list in `flows-page.component.ts`; closed in `16d1df54d2`                                                                                                                      |
| 2f7bc7ed24^ A26 | Studio menu rest: Settings dialog (Ctrl+,), Shortcuts dialog (Ctrl+/), Help target, About dialog, light theme | unclear: closed in `834f3b7075`, dialogs not verified                                                                                                                                                                        |
| 2f7bc7ed24^ A27 | Server status: reload, stale, restart, stop; Scan                                                             | built: `studio-menu.component.ts:29` `'start' \| 'restart' \| 'rebuild' ...`                                                                                                                                                 |
| 2f7bc7ed24^ A28 | "Exceptions N" popup, old call view                                                                           | built: `system-view/exception-store.ts`; the call view is outdated (Legacy)                                                                                                                                                  |
| 2f7bc7ed24^ A31 | All grid cells look the same with live iframes                                                                | unclear: closed in `dcd6280fb3`                                                                                                                                                                                              |
| 2f7bc7ed24^ A32 | A sketch shows the neighbourhood of a change                                                                  | unclear: closed in `dcd6280fb3`                                                                                                                                                                                              |
| 2f7bc7ed24^ A36 | Explorer: nested parts                                                                                        | built "from use" (ADR 0294), closed in `dcd6280fb3`                                                                                                                                                                          |
| 2f7bc7ed24^ A40 | New product in Studio: a form with name and optional base (ADR 0366)                                          | outdated / unclear. `8cf715654e` deleted `new-product-form.component.ts` and HEAD has no form, only the CLI `product new`. Today an agent starts a product (one real screen in moods), so a form may no longer fit. Ask Tom. |

## Motion tool (`1a1e623bbd^:plans/ethlete-studio/motion.md`)

(a) Planned as later, beyond slices 1-6:

| Source                       | Point                                                                                                                                | Status                                                                                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1a1e623bbd^                  | Timeline editing ("out of scope for now; nothing may rule it out")                                                                   | still open: lists.md A35, see above                                                                                                                                       |
| 1a1e623bbd^                  | Speed control also in an active frame and in the flow play mode                                                                      | still open: no `playbackRate` control in `apps/ethlete-studio/src` (only `thumb.ts` and `frozen-animations.ts` read or freeze it)                                         |
| 1a1e623bbd^                  | Check: the last frame of each motion equals the static shot of its `to` state, at every preset and in both modes                     | still open: `libs/studio/src/lib/design/system/check-rules.ts:30-80` has MOTION-INSTANT/NAME/STATE/STILL/UNREACHABLE-* but no end-frame rule; `git log --grep` finds none |
| 1a1e623bbd^                  | Check: a motion that disappears in reduced mode fails; reduced mode animates only opacity unless an exception with a reason is given | still open: no rule in `check-rules.ts`. `motion-shot.ts:9` has the `'full' \| 'reduced'` shot mode only                                                                  |
| 1a1e623bbd^                  | `play(ctx)` on a flow line, "waits for a case"                                                                                       | still open (waits for a case): `motion-flow.ts` uses View Transitions only                                                                                                |
| 1a1e623bbd^                  | Hard-coded duration or easing outside foundations fails check; MOTION bans setTimeout                                                | built: `HARD-CODED-MOTION` (`check-rules.ts:47`) and `rules/motion.ts:8`                                                                                                  |
| 1a1e623bbd^ (1b open points) | `setup()` of a new state does not rerun after a morph; a toggle needs two rules; kept input values get no handling                   | unclear: limits, not planned work; no change found                                                                                                                        |
| 1a1e623bbd^ (6b open point)  | A shot request that never answers keeps the grid hidden                                                                              | outdated: the grid reveal was rebuilt with the new Studio canvas                                                                                                          |

(b) Built on 30.-31.10. and lost on 01.11. in `8cf715654e` ("Remove the legacy chrome from the Studio System part view"):

| Source     | Point                                                                                                                                                                                                                                                                  | Status                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 8cf715654e | Keyframe strip per motion (`motion-strip.component.ts`), timeline panel (`motion-timeline.component.ts`), in-frame driver (`system-view/motion-drive.ts`), host endpoint (`host/design-motion.ts`), preset and Reduced toggle, focusing the driven frame (`cb415275c`) | still open: row **B1244**. The core and the CLI/MCP shots survive (`libs/studio/src/lib/design/motion-*`). |
| 8cf715654e | Same commit: part-view notes (`note-form`, `note-store`, `note-places`)                                                                                                                                                                                                | outdated: comments replaced them; flow notes exist                                                         |
| 8cf715654e | Same commit: new-product form (`new-product-form.component.ts`)                                                                                                                                                                                                        | see A40                                                                                                    |
| 8cf715654e | Same commit: comment draft and thread components                                                                                                                                                                                                                       | built again: the comment flow is on HEAD (`system-view/comment-pins.ts`, `comment-store.ts`)               |
| b9eeff7a2d | Studio chat panel (`app/chat/*`)                                                                                                                                                                                                                                       | still open: see A25                                                                                        |

## Removed Studio UI with no replacement on HEAD (cleanup commits)

The commits checked are `8cf715654e`, `b9eeff7a2d`, `0bae01869e`, `c5d8b006bc`, `83f313ef64`, `0f6e6682dc`, `243b055fee`, `eb9fbe6f2d`, `4b2383ae26`, `c7aecad391` and `b17d568085`. Features lost with no replacement:

- the motion strip and timeline (B1244);
- the chat panel (A25);
- the new-product form (A40).
  The rest was dead code, or was replaced: the footer status moved to the Studio menu (`83f313ef64`), the merge view became a click, Calls became Legacy, and the wireframe kit was dropped on purpose (memory "wireframes on hold").

## ADRs removed in 665e06be31 (23.11.)

482 ADR files: 424 Studio, 58 Timetrack. Of the Studio ADRs, 286 carry `built: <hash>`, 110 carry `open: none` (process or ruling, nothing to build) and 28 carry `open: B<row>`. The 58 Timetrack ADRs have no frontmatter; they are rulings, not plans. The table lists the accepted ADRs with an open row:

| Source                           | Point                                                                                      | Status                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 665e06be31^ ADR 0201 (B401)      | A new design rule baselines its old hits; each hit opens a sketch                          | see B401 in the lists table below                                                                                                                                                                    |
| 665e06be31^ ADR 0204 (B404)      | The design CLI talks to a self-starting resident process                                   | see B404 below                                                                                                                                                                                       |
| 665e06be31^ ADR 0205 (B405)      | Old implementation drift goes to a shrinking baseline                                      | see B405 below                                                                                                                                                                                       |
| 665e06be31^ ADR 0342-0347 (B580) | The SDK repo goes private: own runner, Verdaccio, own update host                          | still open: Verdaccio steps exist (`.github/workflows/publish.yml`, `ci.yml`), but `gh repo view` reports the repo **PUBLIC**. Row B580 was dropped in `806c94122d`.                                 |
| 665e06be31^ ADR 0374 (B610)      | Consumers get the agent workflow (short names, queue command, plan check) from agent-rules | unclear: no commit names B610; the row was dropped in `806c94122d`                                                                                                                                   |
| 665e06be31^ ADR 0386/0390 (B356) | WebKit zoom budget p95 <= 33 ms measured in the CEF app (Mac, Linux)                       | still open (parked): the Mac measurement was parked in `d476eaa23e` (20.11.); the row was dropped in `806c94122d`                                                                                    |
| 665e06be31^ ADR 0389/0404 (B666) | Windows installer signed in CI (Azure Trusted Signing), macOS signing in one batch         | still open for Windows: no `signtool`/Authenticode/Trusted Signing step in `.github/workflows`. macOS signs with its own identity (`release-apps.yml:125-129`). The row was dropped in `806c94122d`. |
| 665e06be31^ ADR 0399/0416 (B662) | Clean-slate tomflix runs with a fixed customer prompt                                      | built (`bb46abc82f`, `688ae43b93`, client runs continue)                                                                                                                                             |
| 665e06be31^ ADR 0411 (B676)      | Each layer presents its frames its own way                                                 | still open, but covered: parked in `plans/QUEUE.md` ("Geparkt: B676")                                                                                                                                |
| 665e06be31^ ADR 0420/0421 (B685) | Check findings go to the agent, not the human; CLI texts stand alone                       | built (`70ca3688ee`)                                                                                                                                                                                 |
| 665e06be31^ ADR 0422 (B686)      | A sketch stays scoped to its part                                                          | partly built (`3033b608fb`); the tool refusal of a multi-part sketch is unclear                                                                                                                      |
| 665e06be31^ ADR 0423 (B687)      | A scripted customer run gates the clean-slate run                                          | covered: parked in QUEUE.md ("Geparkt: B687")                                                                                                                                                        |
| 665e06be31^ ADR 0424 (B688)      | One queue file and one process page                                                        | built (`3b6f9cc9ba`)                                                                                                                                                                                 |

## Old Studio rows dropped in 806c94122d (`806c94122d^:plans/studio/rows.md`), non-CLI rows

| Source                 | Point                                                            | Status                                                                                               |
| ---------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| rows.md B148           | Writing notes works again                                        | built for flows (`flow-view.component.ts:72-74`); part notes are outdated (comments)                 |
| rows.md B312/B313      | Overscroll lock and canvas isolation: WebKit edge probe          | still open (parked 20.11., `ec3358170c`: the probe over ssh is blind; Tom must run `--checks edges`) |
| rows.md B398/B403/B661 | UI builder second session, tool-gap limit, empty-queue rule      | outdated: superseded by ADR 0424 / the one-queue process                                             |
| rows.md B597           | Sort the plan files                                              | built (`c24e68970a`, `c38217ad3b`, 18.11.)                                                           |
| rows.md B605           | Re-measure the process numbers (due 25.11.)                      | built: `plans/repo/process-review-2026-11-26.md`                                                     |
| rows.md B640           | Control border and hover (Timetrack dark)                        | built (`27db9e5c70`)                                                                                 |
| rows.md B648           | GitHub issues from an SDK user (#3196 warning only, #3197 rest)  | unclear: no commit after 20.11.                                                                      |
| rows.md B673/B679      | Family in the part tree; a new product starts with a real screen | closed in `bd7e666d38`                                                                               |

## fe4416779c ("init", 26.11.)

A spec run wiped the whole tree (17310 files, a bad commit `dbe101ffbb` came before it), and `69556a3ad4` restored it one minute later. Every plan file it deleted is either on HEAD or was deleted again on purpose by `581e6f72f9` (B925, 28.11.). Nothing was lost in this commit.

## Studio lists B-E, machinery.md, rows.md CLI rows (source 806c94122d^)

Method: grep on HEAD (libs/studio/src/lib/design/**, apps/ethlete-studio, tools/scripts, libs/agent-rules/content/hooks, .ethlete/design). `git log --grep='<ID>'` finds nothing useful for B-list IDs (only docs commits), so "built" cites a file, not a hash. Many B items are grep-level only: "unclear" means no decisive evidence. No QUEUE.md row covers any item below (only B1243, this sweep, and B1237/B1244/B716/B715/B1070 which are different topics; B1244 motion UI is the only near-overlap, for A35 not B).

Unswept (thin or none): D has no items. Machinery log lines (Suspect/Cause) were skipped except where they said something open. Rows B404 S3/S4/S7/S8 and B401 only checked by file existence.

### Still open (evidence on HEAD)

- B11 native-title error: `nativeTitle?: 'deny'` exists (libs/studio/src/lib/design/design-config.ts:99) but `.ethlete/design/config.json` does not set it, so NATIVE-TITLE is skipped (rules/native-title.ts:71); `ethlete/no-native-title` exists in libs/eslint-plugin but apps/ethlete-studio/eslint.config.mjs does not enable it. The shell-collapse/zoom-chip parts exist (.ethlete/design/studio/components).
- B10 `data-et-demo` marker: no occurrence in libs/studio, apps/ethlete-studio or the SDK (only in the old findings archive).
- B13 control radius matches filled child: no rule or grep hit.
- B23 corner comparison rule for SDK panels: no rule in check-rules.ts.
- B60 lint for hand-made focus rings / et-button innards in app templates: apps/ethlete-studio/eslint-rules has only canvas-camera-* and overlay-opens-part; eslint.config.mjs has no such restriction.
- B88 builder-role hooks: libs/agent-rules/content/hooks has no AskUserQuestion deny, no memory-path write deny, no 70 % context deny in subagent-model-policy.py.
- B99 pgrep -f / pkill -f hook: background-commands.py denies sleep loops only; no pgrep/pkill -f check; `restart` cleanup of background shells not found.
- B90 `et design new` removal: design-command.ts:240 routes `new` to markLegacy but new-call.ts still builds calls; author check on discard/reject not found. (Direct edits of merged parts are covered: tools/scripts/design-part-guard.mjs.)
- B93 skill cleanup / B83 doc-agent rule "name the owner part before a grill question": not verifiable in skills (builder-studio.md is gone, builder-agent/doc-agent skills exist); treat as open-unverified.
- B84 sort variants by first changed state: only identical-renders.ts computes it; no sorting/marking found in apps/ethlete-studio sketch view; system-tree.ts still orders by merge order.
- B9 one token file per SDK component with override report: no hit.
- B5/B6 scroll-after-reload check and per-canvas resize check: no check found (only remembered-tree-scroll.directive.ts, a UI feature).
- B28 part size must not follow slot content: no rule found.
- B71 rest (cold reload 2.6 s, sketches-tree.e2e.mjs in package.json/CI): apps/ethlete-studio/e2e/sketches-tree.e2e.mjs exists; wiring and timing not verified.
- B405 drift baseline shrink: .ethlete/design/studio/implementation-baseline.json (21 KB) still holds entries; baseline machinery is built.
- B335 remaining half (`yarn commit` refuses without hooks, Husky on Mac): CI commitlint is built (.github/workflows/ci-repo.yml:44); hooks-problem.ts and tools/scripts/check-hooks-installed.mjs exist; Mac Husky not verified -> likely built, one check left.
- B416 warm compare <= 10 s: partial work in git (3fc2811e1a, 04a381013b, c9e58cff8a); QUEUE.md B1073 (parked) tracks the fastest loop at 18.8 s -> still open under another row.
- E12 rename canvas-frames and link to shell-main: `elements/canvas-frames` still exists; no rename.

### lists.md section B (Design-CLI: neue Prüfungen)

| ID   | Point                                                                                          | Status                                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1   | embed a part, one component per part, `--live` checks a part on every page                     | unclear: IMPLEMENTS-*, COMPONENT-COPY, composition.ts, live-rules.ts exist; no `--live` flag text found                                                       |
| B2   | `--live` reports finished parts no page shows                                                  | built: rules/orphan-part.ts (ORPHAN-PART)                                                                                                                     |
| B3   | check at wider window, fixed width in growing area                                             | built: rules/viewports.ts, rules/widths.ts                                                                                                                    |
| B5   | scroll position after reload                                                                   | still open (no check)                                                                                                                                         |
| B6   | resize per canvas                                                                              | still open (no check)                                                                                                                                         |
| B8   | repeated groups need a control                                                                 | built: rules/interaction-repeat.ts (INTERACTION-REPEAT)                                                                                                       |
| B9   | token file per SDK component, local override reported                                          | still open (no hit)                                                                                                                                           |
| B10  | data-et-demo marker                                                                            | still open                                                                                                                                                    |
| B11  | no-native-title + NATIVE-TITLE as error                                                        | still open (rule exists, not switched on)                                                                                                                     |
| B13  | control radius fits child                                                                      | still open                                                                                                                                                    |
| B17  | states with real large data                                                                    | built: rules/data-states.ts (DATA-STATES)                                                                                                                     |
| B18  | press every row variant incl. behind a switch                                                  | built: INTERACTION-REPEAT, rules/interactions.ts                                                                                                              |
| B19  | emit: action checks what the host does                                                         | built: rules/capability-place.ts, ACTION-LOST                                                                                                                 |
| B22  | "reaches state X" also for aria-expanded failures                                              | built: system/reached-state.ts                                                                                                                                |
| B23  | corner rule for SDK panels                                                                     | still open                                                                                                                                                    |
| B25  | `design dom --app` forces hover/active/click                                                   | built: system/dom-command.ts, force-interactions.ts                                                                                                           |
| B28  | part size must not follow slot content                                                         | still open (no rule found)                                                                                                                                    |
| B32  | harness render with empty inputs reports demo text                                             | unclear: SAMPLE-DEFAULT/SAMPLE-TEXT/empty-slots.spec exist, not the exact behaviour                                                                           |
| B33  | inventory.json prettier; forced hover on disabled                                              | unclear: inventory.json no longer exists (.ethlete/design/studio has no inventory.json) -> probably outdated; disabled handling in rules/interactions.spec.ts |
| B35  | sketch check/ready fail on an unchanged scaffold variant                                       | built (likely): sketch/look-alike.ts, identical-renders.ts                                                                                                    |
| B36  | sketch view frame sizes, columns, "new" label                                                  | unclear: Studio UI, apps/ethlete-studio sketches.component changed in working tree                                                                            |
| B37  | notes German, short, no technical values                                                       | unclear                                                                                                                                                       |
| B38  | variant head shows short model name, tooltip                                                   | unclear (no `modelShort` hit; sketches.component.spec mentions model name)                                                                                    |
| B39  | deleted tests must be in "design omits" list or reappear                                       | unclear: option-values/unchanged-states exist, no matching check found                                                                                        |
| B40  | partless entries are open points in Studio                                                     | built (likely): system/uncovered-regions.ts, live-uncovered.ts                                                                                                |
| B41  | hold badge "Pausiert", "keine Aktivität"                                                       | unclear: "Pausiert" only in fixtures/specs; "keine Aktivität" absent                                                                                          |
| B43  | ng() harness registers product colour themes                                                   | built: UNKNOWN-THEME in render-check.ts:401, design-config.ts providers                                                                                       |
| B44  | SDK console warnings reported as warnings                                                      | unclear: harness-shot-app-errors.spec exists                                                                                                                  |
| B46  | sketch in context toggle                                                                       | unclear: only system-tree.ts / mcp-instructions mention                                                                                                       |
| B47  | view stable: no iframe reload on repeated size                                                 | unclear: frame-fresh.ts/frame-fit.spec exist                                                                                                                  |
| B54  | design-check varies inputs, sketch view true size, text warnings                               | unclear                                                                                                                                                       |
| B55  | compare rejects prop without app input; waits for overlays; freeze animations                  | built (largely): settled-panes.ts, frozen-animations.spec, compare-panes.spec, frame-fit; CI re-compare step unverified                                       |
| B60  | lint for et-button innards / focus rings                                                       | still open                                                                                                                                                    |
| B62  | merge view loading, reasons per row, word-break render rule                                    | unclear: sketch/merge-*.ts exist; no word-break rule                                                                                                          |
| B64  | OS chrome beside a part as slot demo content                                                   | unclear                                                                                                                                                       |
| B71  | cold reload 2.6 s; e2e wired                                                                   | still open (unverified)                                                                                                                                       |
| B74  | duplicate of B43 (themes + SDK console warnings)                                               | built for themes (see B43), warnings unclear                                                                                                                  |
| B76  | composition check: rendered part sits in host design part                                      | built: rules/composition.ts (COMPOSITION)                                                                                                                     |
| B78  | compare reruns a DIFF, FLAKY, pane count parity                                                | built (likely): settled-panes.ts, compare-panes.spec.ts; FLAKY marker not found                                                                               |
| B80  | CLIPPED: ellipsis only on inline text, both edges                                              | unclear: CLIPPED still reported (render-check.ts:533,726)                                                                                                     |
| B81  | data-et-pan regions                                                                            | outdated: rule behind it dropped (NESTED-SCROLL and CUT-CONTROL dropped 2026-11-13, 0035ddced3); only compare-cache.spec mentions it                          |
| B83  | doc-agent skill: name owner part before a grill question                                       | unclear                                                                                                                                                       |
| B84  | mark and sort variants by first changed state                                                  | still open                                                                                                                                                    |
| B87  | git hook: no add -A, stash, amend, commit without paths, .ethlete/design commits without merge | built: libs/agent-rules/content/hooks/git-safety.py + tools/scripts/design-part-guard.mjs                                                                     |
| B88  | role hooks (no AskUserQuestion for builder, memory path, 70 % context)                         | still open                                                                                                                                                    |
| B89  | implementations: inputs must be bound, STUDIO_LABELS lint, deniedClasses                       | built partly: SAMPLE-DEFAULT, rules/denied-class.ts; no STUDIO_LABELS lint in eslint-rules                                                                    |
| B90  | CLI limits for sketches                                                                        | still open (see above)                                                                                                                                        |
| B91  | task --verify / ready refuse without component spec on non-fixture data                        | built (likely): system/part-task.ts verifiedTaskPartOf, APP-SPEC rule                                                                                         |
| B93  | skill cleanup                                                                                  | unclear                                                                                                                                                       |
| B95  | check of changed part also renders embedders; no draw at module load                           | built: checkEmbedders (check-system.ts), TOP-LEVEL-AWAIT; define-call.ts:47 detail unverified                                                                 |
| B97  | sketches view without selection, Shift+2 zooms to centre frame                                 | unclear: canvas-camera.ts handles Digit2                                                                                                                      |
| B98  | pages/inbox explained scrolling, ready                                                         | unclear: .ethlete/design/studio/pages/inbox exists; NESTED-SCROLL rule dropped -> largely outdated                                                            |
| B99  | pgrep/pkill -f hook, restart cleans shells                                                     | still open                                                                                                                                                    |
| B102 | start builder with `--role builder`; sync keeps Stop hook                                      | built: agent-sessions SKILL has `--role builder`; hooks-shared.ts has Stop event                                                                              |
| B106 | "States by interaction" only for self-styled elements                                          | unclear                                                                                                                                                       |
| B107 | CONTROL-STATE sketches for zoom-chip reset, shell-main section/product                         | unclear: CONTROL-STATE rule exists; sketches dir empty/none; zoom-chip part exists                                                                            |

### lists.md section C (CLI tempo)

Only Cause/Suspect log lines; all say "gebaut" or "gemessen, nichts gebaut". Open ones:

| ID                   | Point                                                 | Status                                                                                                          |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| C (21.11.)           | `design check --part elements/variant-cell` cold 81 s | unclear: later perf work in git (slow-run, live-shot-cache); QUEUE.md B1234/B1073 cover cold list and loop time |
| C (22.11.)           | merge-commit.ts lock 2.9 s in git hooks               | unclear: nothing built per text; no row                                                                         |
| C (22.11.) CHECKPERF | 141 s source "offen"                                  | unclear: B955 parked row (settle-slow < 15 s) is the follower                                                   |
| C c0/B403            | slow-checks cache stores only hits                    | built per text (4a3dc7efa); slow-checks.ts present                                                              |

### lists.md section D

No items.

### lists.md section E (questions for the human)

| ID  | Point                                                                                                                    | Status                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| E3  | logo button radius on hover/active                                                                                       | unclear: question for Tom, never answered in repo                                                          |
| E4  | quick pick: which two letters, logo source                                                                               | unclear: question                                                                                          |
| E6  | drafts before return of chat, notes, menu, server status, scan, update hint, exceptions N, inventory entry, all products | unclear: update-dialog, inventory page, system-picker parts exist; chat/notes drafts not found             |
| E10 | floating-action normalization or keep fa-page                                                                            | unclear: no part named floating-action in .ethlete (only sdk json hits)                                    |
| E12 | rename canvas-frames, link with shell-main                                                                               | still open                                                                                                 |
| E13 | collected human round after MVP (status/comment counts in tree, warning text, German zoom-chip tooltips)                 | unclear                                                                                                    |
| E15 | Codex agents via tmux mailbox or wrapper (ADR 0369)                                                                      | built (answered): libs/agent-rules/src/lib/codex-agent-runs.spec.ts and ethlete-codex-subagent skill exist |

### machinery.md

Almost all lines are Suspect/Cause logs; most state their own fix or "Unmöglich, wenn". Checked ones:

| ID  | Point                                                                | Status                                                                                               |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| M1  | vitest fs-module-cache serves stale code; stale vite transform cache | unclear: no fix found                                                                                |
| M2  | `lint:no-verify-briefs` scans ignored handoffs                       | built (probably): tools/scripts/check-no-verify-briefs.spec.mjs, pre-push-checks.mjs                 |
| M3  | commitlint rejects scope `timetrack`                                 | unclear                                                                                              |
| M4  | slice-paths hook cannot match `**` globs                             | unclear: hook not found in libs/agent-rules/content/hooks (no slice-paths hook) -> probably outdated |
| M5  | Timetrack dev app dies when subagent relinks target/debug            | unclear                                                                                              |
| M6  | pre-commit hook not setting `built:` on ADR commits                  | outdated (ADR/plan flow replaced by QUEUE.md in 806c94122d)                                          |
| M7  | dbus session death, dbus-watch                                       | unclear: host issue, no repo item                                                                    |
| M8  | agent-sessions spec flaky in multi-run                               | unclear                                                                                              |
| M9  | subagent WIP hot-reloads into Tom's dev app                          | unclear                                                                                              |
| M10 | `yarn commit` stages untracked without paths                         | built: hooks/git-safety.py denies commit without paths                                               |
| M11 | commit-tree bypass of hooks                                          | unclear                                                                                              |
| M12 | pre-push misses classes check / unit specs                           | unclear                                                                                              |
| M13 | worktree isolation fallback                                          | outdated (memory: no worktrees)                                                                      |
| M14 | capability-place.spec skips without dist                             | unclear                                                                                              |
| M15 | CI flakes (Unit tests, studio-e2e, host-signal)                      | covered by parked QUEUE rows B907, B909, B855/B856, B1236 etc.                                       |
| M16 | serve.perf.spec crash behind non-blocking job                        | built (eea951e75 per text)                                                                           |

### rows.md CLI rows

| ID   | Point                                                         | Status                                                                                       |
| ---- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| B256 | stale design-mocks dist: refuse + banner; open: mocks rebuild | built (likely): libs/studio/src/lib/design/stale-cli-dist.spec.ts, stamp.ts build-info.json  |
| B266 | host-page shot real-data run                                  | built (shot half 8b306b96b3); real-data run unverified -> unclear                            |
| B268 | motion-shot settleFrames flaky spec                           | unclear: settle-frames.ts exists; spec flake not rechecked                                   |
| B278 | CAPABILITY-PLACE per part, sendComment                        | built (likely): rules/capability-place.ts, 52cadfcb26, 6d6f79f4e                             |
| B283 | compare at a parent revision                                  | unclear: check-base.spec.ts (`--base`) exists; ethlete-mirror/parent flow not confirmed      |
| B299 | e2e-check hook sha                                            | unclear: no hit for hook-sha plumbing in tools/scripts                                       |
| B300 | TEXT-TRUNCATED                                                | built (renamed): ESCAPABLE_RULES contains TRUNCATED (system/skip-classes.ts:3)               |
| B301 | stale-dist hash over HEAD blobs                               | unclear: stamp.ts/stale-cli-dist.spec.ts exist; HEAD-blob hashing not confirmed              |
| B335 | CI range check                                                | built (mostly): ci-repo.yml:44 commitlint; hooks-problem.ts; see Still open                  |
| B401 | new rule baseline per product                                 | built (baseline): .ethlete/design/*/rule-baseline.json, slow-checks.ts                       |
| B404 | design background process S3/S4/S7/S8                         | built (likely): harness-watch.ts, live-shot-cache.ts, slow-run.ts, resident/*; S8 unverified |
| B405 | drift baseline                                                | built baseline; entries left, see Still open                                                 |
| B416 | warm compare <= 10 s                                          | still open (QUEUE B1073 18.8 s)                                                              |

## SDK lib and Timetrack plans (deleted Aug-Nov)

Coverage: targeted sweep (keyword + explicit later/backlog lists) of the largest and most list-heavy files. Unswept (skim only, mostly as-built, "done" status): all plans_dx-scan-2026-10-02_* (hunt/REPORT/README), plans_components-lib-scan.md body (686 KB) and its per-domain files, plans_components-lib-scan-triage.md, plans_components-scan_plan-_, plans_components-coverage-tasks.md, plans_tree-shaking-_, plans_bundle-size*, plans_bracket-* (all "complete/done"), plans_color-_, plans_command-palette, plans_docs-examples, plans_time-picker-ring, plans_table-api_, plans_fifagg_competition-navigation, plans_git-flow-* (parked by Tom 2026-09-08), plans_cdk-port_02..10, plans_enhancements_01..12 bodies, plans_timetrack_{name-the-ticket,ticket-the-day,ticket-flow,mind-the-break,not-counted-takes-nothing,draw-the-day}, plans_ngrx-toolkit-*, plans_query-consumer-coverage, plans_query-devtools-response-overrides, plans_sdk_theming-revision.
QUEUE.md has no SDK/timetrack row (only studio rows B1234.. ), so every "still open" below is "not in QUEUE.md" unless noted.

### Still open (evidence on HEAD)

1. Selection list `variant="tile"` on `et-checkbox-option` / `et-radio` (picker-grid tile; plans_component-improvements "Selection list: the tile variant that is missing"). No "tile" in libs/components/src/lib/forms; selection-card has only card/plain. Not in QUEUE.md.
2. Components backlog "recorded but NOT planned" (plans_components-research-findings §1), absent on HEAD by grep: stream unified control bar (volume/rate/captions), select mobile bottom-sheet, cascader select-all-descendants, table row drag-reorder of rows / bulk-selection toolbar, grid per-item lock (only grid-wide `readOnly`, grid.directive.ts:156), masonry spanning/virtualization, carousel thumbnail strip, bracket zoom/pan/minimap/export, menubar, tooltip shared delay groups, tabs closable, loader buffer/percentage label, haptics (`vibrate`), OTP resend, RTE word count / text color, switch thumb icons, skeleton auto-shapes, calendar multi-month (only drilling), shared sizing tokens in core. All "revisit on demand"; not in QUEUE.md.
3. Scheduler recurrence (RRULE) engine: parked in plans_scheduler; no recurrence code under libs/components/src/lib/scheduler. (Drag-to-move/resize is built: scheduler-appointment-drag.directive.ts.) Not in QUEUE.md.
4. `et e2e slices` runner (plans_sdk_e2e-failure-triage "Open"): libs/cli/src/lib/playwright has only failure-reporter.ts; no "e2e slices"/run-slices anywhere. Deleted in 581e6f72f9 (B925 "dead tools and stale plans") together with its QUEUE row, so possibly a deliberate drop: unclear, treat as open-or-dropped.
5. Timetrack Windows sources: Windows window source (GetForegroundWindow/GetLastInputInfo), Windows call source (WASAPI), no calls_windows.rs / window_windows.rs in apps/timetrack/src-tauri/src. Tracked in plans/timetrack/roadmap.md:150-152 (not QUEUE.md).
6. Timetrack browser reporter over ingest seam: not built; tracked in plans/timetrack/roadmap.md (M11 row).
7. Timetrack auto-resume / auto-pause on standby (distinct from hard pause): no autoResume/autoPause symbol in libs/timetrack or apps/timetrack. Not in roadmap grep, not in QUEUE.md.
8. Timetrack `scaleToPresence` Tempo-adapter setting ("build when a real invoice needs it"): no symbol on HEAD. Not in QUEUE.md. Conditional.
9. Timetrack subagent-name hook (PostToolUse on Agent tool writing one JSONL line per spawn, joined on agentId, shipped in agent-rules): no such hook in libs/agent-rules/content/hooks (only away-mode.py uses PostToolUse). Not in QUEUE.md.
10. Timetrack, small unresolved decisions: `conferenceUrl` stored whole (libs/timetrack/src/lib/model/event.ts:293, "decision nobody has taken"); "does a break shorten when work lands in it" (band-direction); Q5 working-hours/billability policy; Playwright screenshot comparisons of day timeline and tauri-driver run (e2e-strategy Q2/Q3, "not now"); picker Lucene-escaping finding unverified (needs live Jira); Codex INJECTED_PREFIXES/askedBy 'machine' parked. None in QUEUE.md.
11. Offline-mutation outbox (query-offline-persistence non-goal): no outbox code in libs/query. Deliberate non-goal ("its own plan"); listed for completeness.
12. Masked input dead keys / IME composition on real hardware keyboard (components-coverage-followups "E2E gaps not covered"). Device-only; not in QUEUE.md.
13. query-v3-gap-14: "polling on a paged stack polls every loaded page" noted as known limitation; not verified at HEAD. Unclear/open, not in QUEUE.md.

### plans_component-improvements.md / components-research-findings / triage

| Source                 | Point                                                                          | Status                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| component-improvements | Stat tile                                                                      | built (libs/components/src/lib/stat-tile; squashed in fe4416779c)                                                                                                         |
| component-improvements | Command palette                                                                | built (libs/components/src/lib/command-palette)                                                                                                                           |
| component-improvements | Selection list tile variant                                                    | still open (see 1)                                                                                                                                                        |
| component-improvements | Test harness drivers                                                           | outdated: triage "No public ComponentHarness API"; internal drivers exist in libs/components/src/lib/testing                                                              |
| component-improvements | View Transitions / dialog top layer / Popover / animated-lifecycle replacement | outdated: rejected by Tom (triage "Settled")                                                                                                                              |
| component-improvements | CSS anchor positioning, interpolate-size, field-sizing                         | outdated as work items: watchlist gated on browsers; field-sizing built d0a1826a0                                                                                         |
| research-findings      | Backlog list (§1)                                                              | still open (see 2); menu `loop` opt-out built (menu.directive.ts:104); dropzone crop built (dropzone-crop.directive.ts); color alpha/swatch partly present in color-input |
| research-findings      | touch-target >=44px audit                                                      | unclear (needs device measuring; no row)                                                                                                                                  |
| research-findings      | overlay reduced-motion, foreign timezone, range per-field errors               | built / dropped (struck through in source)                                                                                                                                |
| triage                 | Settled list (chart calls, harness, VT)                                        | outdated (decisions)                                                                                                                                                      |
| coverage-followups     | "Decided: not now" list                                                        | outdated (decided against)                                                                                                                                                |

### plans_cdk-port_*, cdk-deprecation-roadmap

| Source                  | Point                                                    | Status                                                                        |
| ----------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| cdk-port_01-table       | Headless [etTable] directive, select-adapter unification | unclear (headless folder exists with templates/footer; no etTable selector)   |
| cdk-port_01-table       | Per-row `<a>` links                                      | built (rowLink + etTableRowRouterLink, table.imports.ts:139)                  |
| cdk-port_01-table       | Cell editing, CSV export (out of scope then)             | built (table-inline-edit, table-csv-export directives)                        |
| cdk-port_01-table       | Multi-metric cell, data-driven renderer registry         | outdated/deferred "until a consumer needs it"                                 |
| cdk-deprecation-roadmap | `@deprecated` on cdk + docs index                        | built (@deprecated in libs/cdk/src/.../accordion*.ts, apps/docs/cdk/index.md) |
| cdk-deprecation-roadmap | Removal of cdk                                           | outdated (AGENTS.md: nothing depends on cdk, maintenance mode)                |
| cdk-port_90             | Radio native mode                                        | outdated (decided against)                                                    |

### plans_enhancements_*

| Source              | Point                                                                          | Status                                     |
| ------------------- | ------------------------------------------------------------------------------ | ------------------------------------------ |
| enhancements README | Future candidates (multi-month calendar, menubar, tabs closable, ...)          | still open (see 2)                         |
| 07 date-time        | Former backlog (week numbers, markers, ranges)                                 | built (section 8 of source, eight commits) |
| 11 sport-match      | NOT in scope: match detail pages, countdown, head-to-head card, live transport | outdated/deliberate non-goals              |
| 12 bracket          | et-bracket-adaptive                                                            | outdated (dropped, per README)             |

### plans_scheduler*.md

| Source    | Point                 | Status                                          |
| --------- | --------------------- | ----------------------------------------------- |
| scheduler | Drag-to-move / resize | built (scheduler-appointment-drag.directive.ts) |
| scheduler | Recurrence            | still open (see 3)                              |

### Query plans

| Source                      | Point                                                                | Status                                                                   |
| --------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| query-multi-tab-sync        | offline persistence, auth leader on Web Locks, invalidateQueries     | built (per source 2026-07-31/08-01; leader-election.ts)                  |
| query-multi-tab-sync        | cross-tab initial-fetch dedup, cold-entry seeding                    | outdated (explicit non-goals)                                            |
| query-offline-persistence   | maxAge/maxEntries defaults, localStorage adapter                     | unclear/decided in docs (apps/docs/query/persistence.md)                 |
| query-offline-persistence   | failure state carrying cachedResponse                                | built (QueryExecutionStateFailureWithCachedResponse, query-state.ts:137) |
| query-offline-persistence   | offline mutation outbox                                              | still open (see 11), non-goal                                            |
| query-scenario-tests        | seven `it.fails` claims                                              | built: zero `it.fails` left in libs/query/src                            |
| query-test-coverage         | P4 rows: persistence maxEntries, custom features, parseHttpErrorCode | built (persistence/features/error-pipes .scenario.spec.ts)               |
| query-test-coverage         | Legacy v2 interop scenarios                                          | built (legacy.scenario.spec.ts, legacy-state-replay.scenario.spec.ts)    |
| query-v3-gap-14             | Slices 1-6                                                           | built (e4232a1b8 ... 9d103adae)                                          |
| query-v3-gap-14             | optional createQueryGroup rewrite in migration                       | outdated (optional migrations stay out of et update)                     |
| query-v3-gap-14             | paged stack polls every page                                         | still open/unclear (see 13)                                              |
| query-devtools-enhancements | all items                                                            | built; leftovers deliberate omissions                                    |
| legacy-query-interop-issues | interop fixes                                                        | built                                                                    |
| bearer-auth-set-tokens gap  | setTokens sets executionState                                        | built in 5c676cf29d (bearer-auth-provider.ts:909)                        |
| publish-dist-tags           | wrong dist-tags                                                      | outdated: plan removed as settled in 73ffcffb66                          |

### plans_et-update-findings.md

| Source                         | Point                          | Status                                                                  |
| ------------------------------ | ------------------------------ | ----------------------------------------------------------------------- |
| et-update-findings             | Items 1-9, 11, 12              | built (headers say done)                                                |
| et-update-findings             | 10 union rename                | built in 3f23222d41                                                     |
| et-update-findings             | 11, 13-19, 21-27               | built (each "Closed" in text, e.g. 3ade7f27f, 968337761, 0289807a8)     |
| et-update-findings             | 12 wrong creator into signal   | outdated (no migrator fix by design; tsc flags it)                      |
| et-update-findings             | 20 devtools pill in automation | built (showInAutomation in query-devtools-registry.ts; proof 2da18aaca) |
| et-update-findings             | V2QueryClient leftover panel   | outdated (Tom decision: leftover v2 is a migrator defect)               |
| fifagg-sdk-findings-2026-11-06 | 1 legacy state$ stale Success  | built in 3ade7f27f (scenario legacy-state-replay)                       |
| fifagg findings                | other sections                 | outdated ("kein offener SDK-Auftrag")                                   |

### Small gap files

| Source                                                                                                                       | Point                       | Status                                   |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------- |
| select-option-template-typing-gap                                                                                            | typed extra option fields   | built in f2f000efb1                      |
| inject-default-color-theme-gap                                                                                               | injectDefaultColorTheme()   | built in e660b34d6b                      |
| button-size-tokens                                                                                                           | icon-button/FAB size tokens | built in c38c726b9f                      |
| notification-custom-content                                                                                                  | custom content              | built (approved, implemented 2026-10-25) |
| migrations-recommend-done-work                                                                                               | et migrations bug           | built (fixed 2026-10-25)                 |
| migrate-from-cdk-generator-gaps                                                                                              | 3 generator gaps            | unclear (not checked)                    |
| git-flow-draft / git-flow-system                                                                                             | whole system                | outdated: parked by Tom 2026-09-08       |
| agent-rules-guidance-audit, contentful-lib-scan, table-page-sticky..., textarea-field-sizing (d0a1826a0), scroll-restoration | all                         | built (status headers)                   |

### Timetrack plans

| Source                                | Point                                                                       | Status                                             |
| ------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------- |
| timetrack.md Open questions 1,2,3,4,6 | Jira hierarchy, subject field, git-flow nesting, Tempo attributes, ai-title | built/answered (struck through)                    |
| timetrack.md Q5                       | working-hours/billability policy                                            | still open (see 10)                                |
| timetrack.md                          | Calls: macOS, Linux                                                         | built (calls_macos.rs, calls_linux.rs)             |
| timetrack.md                          | Calls: Windows (WASAPI)                                                     | still open (see 5; roadmap.md:152)                 |
| timetrack.md                          | Browser reporter                                                            | still open (see 6; roadmap M11)                    |
| timetrack.md                          | Windows window collector                                                    | still open (see 5; roadmap.md:150)                 |
| timetrack.md                          | Auto-resume/auto-pause                                                      | still open (see 7)                                 |
| timetrack.md                          | Floating mini widget                                                        | built (widget.rs)                                  |
| timetrack.md                          | collector privacy passes, calendar off QUOTABLE_EVIDENCE_KINDS              | built (fixed 2026-09-09)                           |
| timetrack.md                          | conferenceUrl stored whole                                                  | still open (see 10)                                |
| time-and-token-spend                  | scaleToPresence                                                             | still open (see 8)                                 |
| time-and-token-spend                  | subagent-name hook                                                          | still open (see 9)                                 |
| time-and-token-spend                  | other agent CLIs, subscription price mode                                   | outdated/deferred (out of scope)                   |
| security-audit / remediation          | SEC-08 retention                                                            | built (libs/timetrack/src/lib/store/retention.ts)  |
| e2e-strategy                          | Rust cargo CI step                                                          | built (cargo in ci-apps.yml)                       |
| e2e-strategy                          | tauri-driver, screenshots                                                   | still open, "not now" (see 10)                     |
| band-direction                        | Open calls (resize handles, drag ghost, break edit, chrome)                 | unclear (scheduler drag exists; no per-call check) |
| lib-scan-2026-09-28-open              | Lucene escaping, Codex prefixes                                             | still open, needs live data (see 10)               |

## QUEUE.md rows removed without a closing commit

Source: `.claude/handoffs/agent-results/queue-audit-suspects-1206.txt`, row text from `git log -S`, checked against HEAD.

| ID    | Title (shortened)                           | Verdict               | Evidence                                                                                                                                           |
| ----- | ------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| B688  | Replace the process stack                   | built                 | 3b6f9cc9ba, 07b6bec9c3 (hooks removed)                                                                                                             |
| B694  | NG0956 in Studio                            | built                 | ab67b9dea0 (track sketch states by part and name); b3e8a34257 closed the row                                                                       |
| B105  | Harness measures without own size           | superseded            | Parked bullet only; `hostBoxScriptOf` (part-compare.ts) now walks in-flow roots, B1003 8912e8e7b2. First-child crop never done as written          |
| B610  | Consumer delivery (plan order, short names) | unclear               | No commit names it; parked "earliest 25.11."; no plan-order or short-name rule in `libs/agent-rules/content/rules`. Treat as dropped, not as built |
| B707  | Resident hangs after dead caller            | unclear               | Parked on Suspect, no proof; related fixes 224437a5c1, bb7ee294ee (heavy run ends when caller dies) cover another path. No bite for the resident   |
| B709  | Sketch base and stable images               | built, remainder open | Images stable: cd30d8d85. Suspect `writeOld` in `edit-sketch.ts:496` unchanged, no real case                                                       |
| B712  | cli:build cache complete                    | superseded            | Not reproduced 24.11.; `source-hash.js` no longer exists in `libs/cli`; build `outputs` is `tmp/cli-build` only                                    |
| B693  | Sort Timetrack ADRs                         | still open            | `libs/timetrack/docs/adr` still has 58 files; a8078f9a68 marked it filler work, then the row fell out in the 26.11 `init` commit fe4416779c        |
| B685  | Check messages for the agent only           | built                 | 70ca3688ee (fix recorded), 4d8953e1f1 (docs line)                                                                                                  |
| B745  | claude2 from a plain shell                  | built                 | f09949ad15 (human shell runs claude2), verified by c6bed90af7; real start by Tom not verified                                                      |
| B1074 | Nav tabs: no underline without active link  | built                 | 9cf19cb632 (select no link, no underline); d90a222570 later removed `activeUnderline`. Removed in 3e7367bd00 (row rewrite)                         |
| B1098 | tomflix gate findings (overview d-m)        | superseded            | cf4c51e879 (B1088 withdrew the old variants d-l); 9fb4dc914d (tomflix sketches pass check again)                                                   |

Counts: built 5 (B688, B694, B685, B745, B1074), built with an open remainder 1 (B709: `writeOld` suspect untouched), superseded 3 (B105, B712, B1098), still open 1 (B693), unclear 2 (B610, B707).
