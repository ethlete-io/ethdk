# Studio v2 plan

Tom stopped B1259 and the old Studio on 07.12. (full stop). This plan replaces it. Decisions below are Tom's (07.12.);
an open point is marked OPEN.

## Scope gate (read at every session start, also on resume)

- Build only what a flow in this plan names. A finding from an agent run that no flow needs goes to "## After the flows" below, not to the queue.
- No new check, refusal or gate until every flow runs on tomflix. The only checks are the two in "bereit": lint and the switch combinations.
- A step counts as done only with a shot from Tom's live Studio v2 on tomflix-clean (or a copy he can open). An e2e fixture shot is not enough.
- One plan step = one fresh session whose first message is the step text plus this gate; no handoffs inside a step (Tom 07.12.).
- The doc session checks each step in a real Studio v2 on a tomflix-clean copy and then starts the next step itself. Tom does not approve single steps; he reviews a finished flow (Tom 07.12.).

## Steps

Each step below is the whole first message of one fresh session, together with the Scope gate above. A step names
its goal, the files it may touch, what Tom sees in Studio v2, and when it is done. Done always means: the flow-01 and
flow-02 e2e are green, `nx lint studio-v2` is green, and the doc session has a shot from Studio v2 on a tomflix-clean
copy. The doc session deletes a step here when it is done and starts the next one with
`node tools/scripts/start-step.mjs <id> --session <builder tmux session>`.

### S1 The shell keeps the SDK of this repo (F16b)

- Goal: only importers inside the product's design folder resolve the product's own SDK; the Studio v2 shell always
  uses this repo's SDK. Remove the `sdk-tokens` layer and the theme initializer of ad1dcea54c.
- Files: `apps/studio-v2/vite.config.mts`, `apps/studio-v2/src/main.ts`, `apps/studio-v2/src/styles.css`.
- Tom sees: on a tomflix-clean copy (tomflix owns an older SDK) every shell button has its border, and a disabled
  "Mergen" looks dimmed.
- Done: a shot of the sketch view on the copy with a disabled "Mergen".

### S2 Flow 02 steps 1-5 on a tomflix-clean copy

- Goal: the part lookup and sub-sketches work on a real product that owns its own `node_modules`, not only in the
  e2e fixture. Case: tomflix "Filmdetail-Kopf" (play button, watchlist button, cast list missing).
- Files: `apps/studio-v2/agent/part-lookup.mjs`, `apps/studio-v2/agent/sketch-agent.mjs`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: the parent with 3 directions and one picked; one sub-sketch per missing part, each with the parent's look;
  one sub-sketch worked out with switches; the sub-sketches merged leaves-first, one click each.
- Done: the copy stays on disk for Tom. Its path and the names of the real parts on it go into the report.

### S3 Flow 02 step 6: the worked parent

- Goal: after the last sub-sketch merges, the agent works out the parent with switches over its real inputs. Tom
  flips the switches and merges it with one click. No open sketch remains (e2e assertion).
- Files: `apps/studio-v2/agent/sketch-agent.mjs`, `apps/studio-v2/src/app/sketch/`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: on the S2 copy, the worked "Filmdetail-Kopf" with its switches; after "Mergen", the tree shows it merged
  and no sketch open.
- Done: a shot of the worked parent and one of the tree after the merge.

## After the flows" below, not to the queue.

- No new check, refusal or gate until every flow runs on tomflix. The only checks are the two in "bereit": lint and the switch combinations.
- A step counts as done only with a shot from Tom's live Studio v2 on tomflix-clean (or a copy he can open). An e2e fixture shot is not enough.
- One plan step = one fresh session whose first message is the step text plus this gate; no handoffs inside a step (Tom 07.12.).
- The doc session checks each step in a real Studio v2 on a tomflix-clean copy and then starts the next step itself. Tom does not approve single steps; he reviews a finished flow (Tom 07.12.).

## Steps

Each step below is the whole first message of one fresh session, together with the Scope gate above. A step names
its goal, the files it may touch, what Tom sees in Studio v2, and when it is done. Done always means: the flow-01 and
flow-02 e2e are green, `nx lint studio-v2` is green, and the doc session has a shot from Studio v2 on a tomflix-clean
copy. The doc session deletes a step here when it is done and starts the next one with
`node tools/scripts/start-step.mjs <id> --session <builder tmux session>`.

### S1 The shell keeps the SDK of this repo (F16b)

- Goal: only importers inside the product's design folder resolve the product's own SDK; the Studio v2 shell always
  uses this repo's SDK. Remove the `sdk-tokens` layer and the theme initializer of ad1dcea54c.
- Files: `apps/studio-v2/vite.config.mts`, `apps/studio-v2/src/main.ts`, `apps/studio-v2/src/styles.css`.
- Tom sees: on a tomflix-clean copy (tomflix owns an older SDK) every shell button has its border, and a disabled
  "Mergen" looks dimmed.
- Done: a shot of the sketch view on the copy with a disabled "Mergen".

### S2 Flow 02 steps 1-5 on a tomflix-clean copy

- Goal: the part lookup and sub-sketches work on a real product that owns its own `node_modules`, not only in the
  e2e fixture. Case: tomflix "Filmdetail-Kopf" (play button, watchlist button, cast list missing).
- Files: `apps/studio-v2/agent/part-lookup.mjs`, `apps/studio-v2/agent/sketch-agent.mjs`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: the parent with 3 directions and one picked; one sub-sketch per missing part, each with the parent's look;
  one sub-sketch worked out with switches; the sub-sketches merged leaves-first, one click each.
- Done: the copy stays on disk for Tom. Its path and the names of the real parts on it go into the report.

### S3 Flow 02 step 6: the worked parent

- Goal: after the last sub-sketch merges, the agent works out the parent with switches over its real inputs. Tom
  flips the switches and merges it with one click. No open sketch remains (e2e assertion).
- Files: `apps/studio-v2/agent/sketch-agent.mjs`, `apps/studio-v2/src/app/sketch/`,
  `apps/studio-v2/e2e/flow-02.e2e.mjs`.
- Tom sees: on the S2 copy, the worked "Filmdetail-Kopf" with its switches; after "Mergen", the tree shows it merged
  and no sketch open.
- Done: a shot of the worked parent and one of the tree after the merge.

### S4 Step starter

- Goal: `node tools/scripts/start-step.mjs "<step id>"` cuts the Scope gate and the named step out of this file and
  starts a fresh builder session with them as its first message.
- Files: `tools/scripts/start-step.mjs` only.
- Tom sees: nothing in Studio. The doc session uses the command to start each next step.
- Done: `start-step.mjs <id> --dry-run` prints exactly the gate and the text of that step, for every step in this file.

## After the flows

- Already built beyond the plan, kept until Tom decides (Q1, 07.12.): F8 theme tokens by role in create, F9b ready refuses clipped content, F10 create refuses a second open sketch, create --parent refuses merged or SDK names (1444f7fffa).
- F15 long merged names are cut in the tree.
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
