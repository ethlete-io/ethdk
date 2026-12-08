# Studio v2 plan

Tom stopped B1259 and the old Studio on 07.12. (full stop). This plan replaces it. Decisions below are Tom's (07.12.);
an open point is marked OPEN.

## Scope gate (read at every session start, also on resume)

- Build only what a flow in this plan names. A finding from an agent run that no flow needs goes to "## After the flows" below, not to the queue.
- Function first: a look finding goes to "## After the flows", unless it hides a state Tom must see for the step. An e2e asserts no colour or pixel value (Tom 08.12., Q1); it may assert that the shell does not change a cell, for example that the product's button sizes stay distinct (F17).
- No new check, refusal or gate until every flow runs on tomflix. The only checks are the two in "bereit": lint and the switch combinations.
- A step counts as done only with a shot from Tom's live Studio v2 on tomflix-clean (or a copy he can open). An e2e fixture shot is not enough.
- One plan step = one message to the running builder: the step text plus this gate. The builder keeps its session; no restart per step (Tom 07.12.: a restart per task is waste).
- The doc session checks each step in a real Studio v2 on a tomflix-clean copy and then starts the next step itself. Tom does not approve single steps; he reviews a finished flow (Tom 07.12.).

## Steps

Each step below, together with the Scope gate above, is the whole message that starts the step in the running builder. A step names
its goal, the files it may touch, what Tom sees in Studio v2, and when it is done. Done always means: the flow-01 and
flow-02 e2e are green, `nx lint studio-v2` is green, and the doc session has a shot from Studio v2 on a tomflix-clean
copy. The doc session deletes a step here when it is done and starts the next one with
`node tools/scripts/start-step.mjs <id>`, which sends it to the builder without a restart.

### S4 Flow 02 steps 3, 4 and 6: ready and the worked parent on real data

The S2 final run on `/home/tom/dev/tomflix-s2final` (08.12., shots `s2final-*`) passed F1, F4, F9, F17-F20. These gaps
block steps 3, 4 and 6 on real data:

- Goal: (R1) `ready` on the worked parent checks only what Tom merges: today it also refuses the unpicked directions
  b and c (old tomflix-clean data), so the agent rewrites work Tom did not pick before "Mergen" opens.
  (R2) a new sub-sketch's copy of the parent's pick passes its first `ready`: today it keeps
  `encapsulation: ViewEncapsulation.None`, and `ready` refuses it ("teilt Stile mit den anderen Richtungen").
  (R3) a merged part imported into a parent renders the part, never its board: in `s2final-12` the film card shows
  rating-badge's showcase ("Auf der Filmkarte", "Auf der Filmseite") and play-button's size row. Suspect: the tool
  offers the board as the import, and the agent cannot tell (correct by construction, not a text rule).
- Files: `apps/studio-v2/agent/sketch-agent.mjs`, the ready and import code it calls in `apps/studio-v2`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: on a fresh tomflix-clean copy, the play-button sub-sketch is ready without an agent fix; the worked film card
  shows one play button and one rating badge; "Mergen" opens without a rewrite of b or c.
- Done: shots of the ready sub-sketch and of the worked parent, on the copy.

## After the flows" below, not to the queue.

- Function first: a look finding goes to "## After the flows", unless it hides a state Tom must see for the step. An e2e asserts no colour or pixel value (Tom 08.12., Q1); it may assert that the shell does not change a cell, for example that the product's button sizes stay distinct (F17).
- No new check, refusal or gate until every flow runs on tomflix. The only checks are the two in "bereit": lint and the switch combinations.
- A step counts as done only with a shot from Tom's live Studio v2 on tomflix-clean (or a copy he can open). An e2e fixture shot is not enough.
- One plan step = one message to the running builder: the step text plus this gate. The builder keeps its session; no restart per step (Tom 07.12.: a restart per task is waste).
- The doc session checks each step in a real Studio v2 on a tomflix-clean copy and then starts the next step itself. Tom does not approve single steps; he reviews a finished flow (Tom 07.12.).

## Steps

Each step below, together with the Scope gate above, is the whole message that starts the step in the running builder. A step names
its goal, the files it may touch, what Tom sees in Studio v2, and when it is done. Done always means: the flow-01 and
flow-02 e2e are green, `nx lint studio-v2` is green, and the doc session has a shot from Studio v2 on a tomflix-clean
copy. The doc session deletes a step here when it is done and starts the next one with
`node tools/scripts/start-step.mjs <id>`, which sends it to the builder without a restart.

### S2 Flow 02 steps 3-4: what Tom sees in a sub-sketch

Steps 1-5 ran on `/home/tom/dev/tomflix-s2` (07.12.). These gaps stay, each in a step this flow names:

- Goal: (F2) a cell that renders the product's SDK never changes the shell: tomflix next.79 puts its button CSS
  outside `@layer components.sdk`, and every Studio button loses its border, so Tom cannot see the switch value he
  set. (F1) a new sub-sketch shows the parent's picked direction at once, template and styles, not an empty cell.
  (F4) each switch starts at the input's default value, not at the first value.
  (F9) a wide cell never scrolls the page sideways: the header with "Mergen" stays in view (s3-02, 07.12.).
  (F17) the product's SDK styles in a cell never dedupe against the shell's: today the cell drops tomflix's
  `et-button-properties-styles` sheet, so an outline `et-button` renders filled with invisible text (outline.md, 07.12.).
  (F18) the F2 transform also applies when the copy's `node_modules` are symlinks (realpath, not `startsWith`).
  (F19) the F2 scope holds after a second Vite dependency bundling pass: in the s2c run (07.12.) it lost `@scope` until a
  restart with `--force`; suspect: the second pass skips the `studio-v2-product-sdk-scope` plugin.
  (F20) a pressed switch value uses the accent, not grey on grey: grey reads as disabled (s2c-02).
  F17 also covers `size` and `variant` (every size 28px, tonal filled with invisible text in s2c-03).
- Files: `apps/studio-v2/vite.config.mts`, `apps/studio-v2/src/app/direction-cell.component.ts`,
  `apps/studio-v2/src/app/direction-switches.ts`, `apps/studio-v2/src/app/app.component.ts`,
  `apps/studio-v2/agent/sketch-agent.mjs`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: on a fresh tomflix-clean copy, a play-button sub-sketch whose first look is the parent's button; its
  switches start at the defaults, and the set value is visible while the cell shows tomflix's `et-button`;
  an outline `et-button` looks as in tomflix's own app.
- Done: shots of the first look and of the switches after a flip, on the copy.

## After the flows

- Already built beyond the plan, kept (Tom 07.12., Q1): F8 theme tokens by role in create, F9b ready refuses clipped content, F10 create refuses a second open sketch, create --parent refuses merged or SDK names (1444f7fffa).
- F15 long merged names are cut in the tree.
- F3: the play-button cell says "Abgeschnitten: 3 Elemente"; suspect: the inner elements of `et-button` count as clipped.
- `wait` lists the merged parts twice for a worked parent (c65e532416).
- F5: after a merge, a sub-part moves to the top level of the tree, not under its parent.
- D4: a new sub-sketch says "zeichnet a" while a is the parent's copy and the agent waits for Tom.
- Old Studio data (tomflix-clean film card) uses undefined tokens (`--et-surface-text`, `--et-surface-next-background`, `--et-surface-text-muted`), so its sub-sketch copy needs an agent fix before the first ready; ready could name the old token and its theme replacement (S4, 08.12.).
- Flow 03 ready view: 12 before/after pairs make about 7700px; "vorher" and the description repeat for every pair (s5real-3, 08.12.).
- The round row scrolls under the tree panel: a wide direction a sits behind it (`s2final-11`).
- The canvas dot grid shows through the header row and outlined buttons (stray dots, doubled separators).

## Decided

- New app in the repo. The old Studio app and `libs/studio` are frozen: no fixes, no features, kept only to look things up.
- Look: copy only the components of the old app that flow 01 needs, file by file. No import from the old app or lib.
- Function before look (Tom 07.12. 14:15): flow 01 works end to end first. Look refusals that do not block a step go to the look pass after flow 01; they are listed, not built now.
- Variants are real Angular components, rendered live in the app. No headless Chromium, no checker in the MVP. One exception (Tom 07.12.): the agent command `look` returns a picture of
  its own cell, taken from the running Electron app (capturePage), so the agent never describes a render it did not see.
- Data: the existing `.ethlete/design` sketch folder format stays.
- The agent never has to obey a text rule for a rule that matters. The tool creates each direction as a fixed Angular
  component; the agent fills template and styles. A variant imports only `@ethlete/components`, the product's merged
  parts and its sample data; anything else is a compile error shown in the cell. "Bereit" is a tool action that refuses
  on a compile or lint error (for example a hardcoded colour). Lint runs only on "bereit", never in the background.
  The compiler path must be fast; use Rust (napi-rs modules in Node).
- Tom sees the agent's progress as plain steps ("zeichnet a", "fixt Fehler in a", "baut Feedback ein", "startet Runde
  2"), never compiler errors.
- MVP = flow 01 only (`plans/studio/b1259/flows/01-neuer-part.html`): create, 3 directions, note, new round, pick, merge.
  If flow 01 does not work, rethink.
- The flow prototypes specify the flow only. No pixel, colour, layout or word from them goes into the UI.
- MVP test cases, tomflix (`/home/tom/dev/tomflix-clean`), bottom-up, each needs only the SDK and the case before it:
  1. Farben (foundation), 2. Filmkarte (component: poster, title, year, rating), 3. Kopfleiste (element: logo,
     navigation, search). No pages. After Tom himself confirms tomflix, one more product case of a different kind.
- Tests: one e2e that plays the tomflix cases through flow 01 in the real app with a fake agent that writes fixed
  files. Unit tests only for real logic. Red e2e = no commit. A fix's bite is no reason for a new test file or case:
  it becomes an assertion in its flow-01 step, or it stays a log in the report (docs/process.md Proof).
- The old Studio e2e shards, the `libs/studio` unit tests and its dist specs leave CI while the old Studio is frozen; the files stay. A red old-Studio test is never repaired.
- Work: the builder first proves live rendering (max 1 h). Then builder = backend, one Codex agent = app side (a Claude
  agent when Codex is idle).

- Compiler: the Oxc Angular Compiler (`@oxc-angular/vite`, Rust, templates included, HMR). The builder proves it in
  the 1 h slice with the 3 tomflix cases; fallback Angular JIT in the window. Typecheck with `tsgo`, only on "bereit".
  ngp only once it is stable.
- Shell (Tom 07.12.): Studio v2 is an Electron app, not a browser tab and not Tauri. Bundled Chromium is a must (no
  system webview); with Tauri that meant the WIP `feat/cef` branch, so Tauri's main benefit was gone. The Electron
  main process starts the app's Vite server and shows it; the compiler stays the same. Rust stays possible as napi-rs
  modules, as Oxc already runs. Built after the agent path and before Tom's manual test of flow 01. No release,
  signing or updater in the MVP; nothing copied from `apps/ethlete-studio/src-tauri`.
- Progress: the app derives the steps from what happens in the sketch folder (file written in a = "zeichnet a", a red =
  "fixt Fehler in a", note read = "baut Feedback ein", new round folder = "startet Runde 2"). An agent status line is
  only an extra.
- No Studio-only or product-only feature: the e2e plays flow 01 on two real-looking products from the start, tomflix
  and Farn (a plant shop, nothing to do with tomflix). Tool code must not name a product or a product path. Studio is
  no product in its own tool during the MVP. A feature names its step in `plans/studio/b1259/flow-spec.md`; one without
  a step or for one product only is reverted, not patched.
- Second product case after Tom confirms tomflix: Terminbuchung einer Arztpraxis (light, form-heavy).

- Checks live only where something already runs: (1) the compiler on render (allowed imports, type errors, shown in
  the cell), (2) "bereit" (lint, for example hardcoded colours), (3) the one e2e on tomflix and Farn in the normal CI,
  plus one lint rule in the normal lint: no product name in tool code. No new hook, pre-commit step or CI job. A rule
  that fits none of these is marked "trust only" below, and Tom looks there himself. No review agent per commit: doc
  reads each builder commit's file list against this plan and opens a diff only for a suspicious path. A violation is
  reverted; a check is added only if it fits one of the three places.

- Agent entry (Tom 07.12.): Studio writes one line into the opened project's `AGENTS.md` that names a short command
  (`<cmd> --help`); the agent finds the tool from there. No skill, no other text. Tom then only asks for a part.

- Cells apart, no iframes (Tom 07.12., replaces "frames apart"): the app loads each direction by dynamic import
  outside Vite's HMR graph (the plugin returns [] from hotUpdate for direction files and sends its own event; the
  cell re-imports and re-creates). An agent write reloads only that cell, never the app. Per-cell error handling
  shows a broken direction in its cell. No Shadow DOM, no frames, no sizes or shots for cells.

## Flow 02 (next, prepared 07.12.)

Tom confirmed flow 01 on tomflix (07.12. evening, Q3). Flow 02 = `plans/studio/b1259/flows/02-teile-fehlen.html`:
a new part whose parts are all missing. Steps as a state Studio must reach:

1. The agent creates the parent and draws 3 clearly different directions. Tom picks one; nothing merges.
2. The agent looks up each part in the merged parts and `@ethlete/components` first; only a missing part gets a sub-sketch.
3. Each sub-sketch starts with the look of the parent's picked direction. Tom chooses per sub-sketch "So ausarbeiten" or "Erst 3 Richtungen" (then flow 01 rounds inside it).
4. "Ausarbeiten" = every state the part can have, as switches over its real inputs (worked view, flow-spec "Worked view").
5. Sub-sketches merge leaves-first, one click each. Only then does the agent work out the parent.
6. Tom sees the worked parent once and flips switches himself; one click merges it. No open sketch remains.

Decided (Tom 07.12. evening, Q6-Q9):

- Cases: tomflix "Filmdetail-Kopf" (play button, watchlist button, cast list all missing) and Farn "Produktkachel" (quantity picker, care icons).
- Every missing part becomes a sub-sketch in the product. Moving a part into the SDK is a later, separate flow.
- Switches live in the cell; Tom flips them himself. "Bereit" compiles every switch combination once. No background checker.
- Order: first the Arztpraxis case (line above) on flow 01, then flow 02.
- Tests (doc 07.12., from Q8): one `flow-02.e2e.mjs` with the same product loop as flow 01, unit tests only for real logic.
- Build order: sub-sketch link (step 3), leaves-first merge (5), switches (4), lookup (2), worked parent (6). "No open sketch remains" is an e2e assertion, not a new check.

## Flow 03 (next, Tom 08.12., Q2)

Flow 03 = `plans/studio/b1259/flows/03-part-aendern.html`: Tom changes a merged part. Steps as a state Studio must reach:

1. Tom opens a merged part and writes what he misses.
2. The agent looks up first whether the change touches an SDK component.
3. If it does, an SDK change sketch starts with today's component plus the change, in the look of Tom's note: 3
   directions, Tom picks one, flips its states, merges.
4. Then the change of the product part: before and after side by side; Tom lets it work out at once.
5. "Bereit" shows only the cases that change as before/after; the rest is confirmed as equal.
6. One click merges. No open sketch remains.

Doc defaults (Tom may change them):

- Cases: tomflix "Filmkarte bekommt den Merkliste-Knopf" (uses the merged `elements/watchlist-button`) and Farn
  "Produktkachel zeigt ausverkauft".
- Build order: the product change without an SDK change (steps 1, 4-6) first, then the SDK change (2-3).
- Tests: the same rule as flow 02, in one `flow-03.e2e.mjs`.

### S5 Flow 03 steps 1 and 4-6: change a merged part

- Goal: Tom opens a merged part, writes a note, and the agent opens an edit sketch whose cell shows before and after
  side by side; "Bereit" lists only the cases that change; one click merges and no open sketch remains.
- Files: `apps/studio-v2/src/app/*`, `apps/studio-v2/agent/sketch-agent.mjs`, `apps/studio-v2/e2e/flow-03.e2e.mjs`.
- Tom sees: on a fresh tomflix-clean copy, the film card gets the watchlist button through a note on the merged card.
- Done: shots of the note, of before/after, and of the tree after the merge, on the copy. Starts after S4.

## Look pass (after flow 01, not built now)

- Merged-view chip; frame width; place of the note button; double separator "zeichnet a ··".
- Disabled "Mergen" looks active: the SDK filled-disabled button stays teal (f5510f90ce, Tom saw it as active).
- Electron window opens at the default 800x600 (7e0e2bbe0f).
- Directions back on a canvas with zoom and pan (Tom 07.12.); until then the round row scrolls sideways.

## Trust only

- Copy only what flow 01 needs from the old app.
- Nothing from the flow prototypes in the UI.
- A feature names its flow-spec step.

## Slices

1. Builder, max 1 h: a minimal new app renders one variant component of each tomflix case live through
   `@oxc-angular/vite`; an edit of the variant file shows in the cell without reload. Report: time per recompile, peak
   memory, what failed. Fallback JIT only if oxc fails.
2. Parallel (Codex): the old Studio e2e shards leave CI; CI (Next) green; push.

## Manual test flow 01

1. Stop the browser server on :4510, then run
   `STUDIO_V2_PROJECT=/home/tom/dev/tomflix-clean npx nx run studio-v2:app` from the SDK checkout.
2. In a Claude session in `tomflix-clean`, ask Claude to read `node /home/tom/dev/ethlete-sdk/apps/studio-v2/agent/sketch-agent.mjs --help` and create a part.
3. Watch the three direction cells draw.
4. Write a note on one direction and press “Neue Runde”.
5. Watch Claude pick up both through `wait` and edit the direction as the progress line moves.
6. Watch Claude run `ready`; the sketch gets the ready check in the tree.
7. Press “Auswählen” on one direction, then “Mergen”; the part shows in the tree as merged.
