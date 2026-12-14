# Studio v2 plan

Tom stopped B1259 and the old Studio on 07.12. (full stop). This plan replaces it. Decisions below are Tom's (07.12.);
an open point is marked OPEN.

## Scope gate (read at every session start, also on resume)

- Build only what a flow in this plan names. A finding from an agent run that no flow needs goes to "## After the flows" below, not to the queue.
- Function first: a look finding goes to "## After the flows", unless it hides a state Tom must see for the step. An e2e asserts no colour or pixel value (Tom 08.12., Q1); it may assert that the shell does not change a cell, for example that the product's button sizes stay distinct (F17).
- No new check, refusal or gate until every flow runs on tomflix. The only checks are the two in "bereit": lint and the switch combinations.
- A step counts as done only with a shot from Studio v2 on a copy with real product data and green CI; Tom checks nothing in old test runs, his next fresh test run is the check (Tom 13.12.). An e2e fixture shot is not enough.
- One plan step = one message to the running builder: the step text plus this gate. The builder keeps its session; no restart per step (Tom 07.12.: a restart per task is waste).
- The doc session checks each step in a real Studio v2 on a tomflix-clean copy and then starts the next step itself. Tom does not approve single steps; he reviews a finished flow (Tom 07.12.).
- Flows run back to back without Tom (Tom 08.12.): when the doc session has verified a flow live and made its replay, it starts the next flow in the order. Tom reviews all finished flows in one pass. A product question no plan line answers parks that step; the builder takes the next step or flow that does not depend on it. At 95 % of the weekly limit, both sessions finish the running step, write a handoff and go on under `~/.claude-second` (`agent-sessions restart <name> --process --config ~/.claude-second`) up to 95 % there.

## Steps

Each step below, together with the Scope gate above, is the whole message that starts the step in the running builder. A step names
its goal, the files it may touch, what Tom sees in Studio v2, and when it is done. Done always means: the flow-01 and
flow-02 e2e are green, `nx lint studio-v2` is green, and the doc session has a shot from Studio v2 on a tomflix-clean
copy. The doc session deletes a step here when it is done and starts the next one with
`node tools/scripts/start-step.mjs <id>`, which sends it to the builder without a restart.

## After the flows

Open since 09.12. (Tom: all flows verified, go on with this list). Queue rows B1297–B1303 group the function items; look items stay out of the queue (Tom 09.12.), unless one hides a state Tom must see. New checks are allowed now (the Scope gate condition "every flow runs on tomflix" holds). Device simulation stays later; a "Suspect" stays until it is seen again.

- Foundations (Tom 09.12.): on create, a product sets typography (family = a web font, plus a size and weight scale), spacing and radius, the same way it sets colors. With the SDK as base, the product inherits colors and surfaces (SDK theming; the product registers its themes), elevation, icons and the focus ring; inherited values are defaults, never fixed, and the product may override any one of them (own theme, radius, icon). Motion (duration, easing) comes last. The logo is always product-owned. SDK side: B1293. Like Tailwind 4 (Tom 09.12.): spacing is one base `--et-spacing` that every value multiplies; radius is named steps.
- Logo finds the colours (Tom 11.12.): a logo drawn before the colours are merged is where the colours are found; each logo direction proposes its own colours and draws with them, and the picked direction seeds the `foundations/colors` sketch, which Tom merges. B1448 placeholders stay for other parts drawn before the colours. Row B1283 finding (2).
- Base (Tom 11.12.): Studio ships the SDK project as a base a product picks at create ("Ethlete SDK" or none). The base decides the rule set: SDK rules (theming tokens, `et-button`, surface ΔE) only with the SDK base. A base is read-only for a Studio user: foundation first, else an override sketch with a required reason (tree shows "geerbt"/"überschrieben", only used parts); a gap is solved in the product. The Flow 03 SDK change sketch exists only where the base belongs to the own checkout (the SDK repo). Rows B1556, B1557. How a user reports a base gap to us: later. No-base colours (Tom 11.12., Q1 ok): the colors foundation declares plain product CSS variables, which ready reads; theme switching only with the SDK base; the no-base case gets worked out further later, low priority.
- Sample vs fixed (Tom 11.12., Q2 ok): every asset and data source is either sample (comes from API/CMS in the real product: posters, Contentful FAQ, match card, bracket) or fixed (logo, own illustration, font). Samples live only in the product's sample data and reach a part as an input of a named shape; a part never imports a sample image directly. The assets view groups both; `et design task` names each shape as a data input of the app component and forbids copying samples. By construction, not a check. Row B1558.
- Already built beyond the plan, kept (Tom 07.12., Q1): F8 theme tokens by role in create, F9b ready refuses clipped content, F10 create refuses a second open sketch, create --parent refuses merged or SDK names (1444f7fffa).
- saitenatelier site-header, Mobil row (b1493 shot, 11.12.): the cell cuts the menu icon at its right edge.
- Assets view (b1558-s3 shot, 11.12.): an opaque raster sample (poster) shows twice on the dark/light backdrop that only transparent assets need; a sample tile's long file name wraps into 7 hyphen-broken lines, the record ("1917") would be the better title.
- Suspect (11.12., builder): flow-01 flakes with "Target page closed" while waiting for "Runde 2 tomflix e"; vite logged "Expected } but found EOF" just before. The fake agent writes direction e non-atomically while vite compiles it. Seen twice. Open question: does a real agent's half-written file also take the Studio page down? If so, it is a Studio defect, not only a fixture one.
- Assets view (b1572 shot, 11.12.): a small poster without generated sizes says "Quelle + 0 Größen"; the count line repeats what the empty list shows.
- Suspect (B1574, 11.12.): an override scaffold differs from vorher only when a user is listed but `sdkUsageMarkupOf` returns null (`elementOf` gives `<button et-button>`, `overrideSourceOf` gives `<et-${name} />`); no tomflix data reaches it.
- A cell error in the desktop cell is scaled down with the cell and unreadable; its prefix "Error:" is English in the German UI (b1558-s2 shot, 11.12.).
- The merged part view shows a label chip with the part name right under the same name as title (f10m-06, 09.12.).
- F3: the play-button cell says "Abgeschnitten: 3 Elemente". Suspect, not reproduced on tomflix-review (09.12.): on tomflix-s2c the et-button contents sit inside the root.
- tomflix rating-badge large: "/10 · 12.481 Stimmen" is near-invisible on the accent fill (s6f2-5 shot).
- Change view header starts at x≈624, not at the canvas left: sticky `left-[calc(inset+space-5)]` adds to the 280px container padding (app.component.ts ~85/208).
- Flow 03 ready view: 12 before/after pairs make about 7700px; "vorher" and the description repeat for every pair (s5real-3, 08.12.).
- The canvas dot grid shows through the header row and outlined buttons (stray dots, doubled separators).
- Function (doc 12.12.): flow-08 logs NG0912, a component ID collision
  between two `StudioSdkUse` components (sweep4 on 2673864471). Find the cause and fix it, no console filter;
  passing flows do not make it fine.
- Function (B1591d, 13.12.): the change view waits for fonts only after the first case; a font face used only by a later case can still load mid-run and shift its fingerprint.
- Tom, tomflix-r3c, 08.12.: the cell frame draws a square border around the rounded card.
- The consumer AGENTS.md runs `node node_modules/.ethlete-studio/sketch-agent.mjs`, a machine-local launcher Studio writes on start (B1297).
- tomflix pages/start, desktop direction a and combined d: the hero title "Die letzte Fahrt" overlaps the rating chip and the meta line (agent output, f5dv, 09.12.).
- At 1600 px the wide "nachher" board of a page change sits mid-canvas, and the case and sort rows sit left of the header (f8replay-step4-ready, 09.12.).
- Rebuild round grid: each direction's text and "Aufwand" repeat in every scope row; once per column would do (f7c4 shot, 09.12.).
- radwerk-2 (plans/rehearsals/2026-12-14-radwerk-2.md, 14.12.): Studio asked for an extra `toggle` sub-part for a row click (designer made the card the clickable part); auftrags-detail is collapsed by default, so the page preview never shows it open.
- Device simulation for a page (Tom 08.12., later): a real device frame and browser, for example iOS Safari on a
  foldable phone, outer and inner screen, portrait and landscape.
- Suspect, not reproduced in 8 cases (s5h, 08.12.): on tomflix-flow the typography cells kept system fonts after an edit to a ready direction until a hard reload. Reopen when Tom sees it again.
- Flow 07 B2 pair view (f7b2, 09.12.): the vorher and nachher columns do not line up; each picture repeats the same case caption under vorher and nachher; recordStudioUrl now writes localhost for a ::1 server, with no bite.
- Flow 09 run (f9w, 09.12.): the merged logo has no size input, so ready refused the header as cut off and the agent used `zoom: 0.17`; the agent's editor says "Cannot find module '@design/foundations/logo'" while Studio renders it; after the discard, the unpicked directions b and c still show the capsule.
- fd1 run (09.12.): after a failed vite dependency scan, every direction cell rendered empty, with no message in the cell. Tom would see blank cells and no reason.
- New product from zero (blog, 09.12.): no product-create step, so config.json, package.json and install are by hand; a product in config.json alone is no product (the agent says "Products: none" until the folder `.ethlete/design/<p>` exists); an empty Studio shows only "SDK" in the rail and no hint what to do first; `ethlete-agents sync` installs the old ethlete-design MCP and the ethlete-design-exploration skill, Studio strips the MCP but the skill stays and contradicts the tool line.
- Layout hints (8425a2650a, 09.12.): the hint line under a cell ("Mit … gekürzt: 1 Element") looks like the meta lines ("Aufwand: …") and does not read as a hint.
- B1308 pair view (09.12.): the pairs share subgrid rows across all users, so a film-card row is as tall as the tallest cell of any user (pages/catalog 1376px) and leaves about 350px of empty canvas.
- Flow 04 live run (f4live, 09.12.): the round-1 agent wrote /tmp/rb_gen.py outside .ethlete/design; in step 5 the board ("Auf der Filmkarte" small pills) shows a different badge than the users render.
- Studio v2 has no discard: a stray sketch (tomflix-flow foundations-colors, made by `create` on a merged name, 08.12.) could only be deleted by hand.
- Flow 03 ready view: under the before/after pair, the round block repeats the same pair once more (typography edit, 08.12.).
- Carrying an SDK merge into `libs/components` is open.
- Page structure (flow-71 on tomflix pages/home, 08.12.; Tom's goal: the tool makes the agent build the right
  structure without Tom). The merged page had only header, event-card and footer as pieces; text link, tag, hero,
  next-event card, events grid and course CTA were loose markup, with no media queries, no hrefs and uneven spacing.
  Candidate (1) runs as text only in s5pages. The rest are checks or gates and wait for the scope gate: (1) `create` on the pages layer asks for a part
  list and a `lookup` per visible block before any markup; (2) ready names styled or repeated blocks that are no piece
  as sub-sketch candidates; (3) pictures at 375, 768 and 1280 px, with overflow named; (4) a state strip for hover and
  focus; (5) `<a>` without href and click targets that are no button or link; (6) a short self-review list at ready.
- s5pages r3 (08.12.): the agent skipped the block list, looked up 6 guessed names and named other blocks in
  `ready --blocks`; a gate that refuses blocks never looked up waits for the scope gate. New directions draw plain
  HTML buttons and search, no SDK component. Sub-sketches of a picked page all land on the components layer.
  The pick hands out a create --parent line for every declared block, also one that only another direction uses
  (progress-tile); no name rule finds a direction's blocks, so a fix needs `--blocks` per direction (s6s, 08.12.).
- After "So ausarbeiten" the header shows no agent step until the agent writes (s5w, 83c2b3e6ee, 08.12.).
- Flow 03 page before/after (s5close, 08.12.): each cell is 1224px wide, so the after cell needs a viewport of about
  2600px; the after frame starts about 45px lower than the before frame; the sticky header covers "Notiz zur Runde".

- Suspect (Codex, s5copy, 08.12.): a round copy a->d keeps `<et-piece-a />` and `et-piece-a.css` when a direction has its own piece.ts with a CSS import. Reproduced only on hand-built files; no tomflix-clean or tomflix-flow sketch uses that layout. Reopen when a real sketch does.

- C1 review edge cases (Codex, 2a4659cf98, 08.12.; see `.claude/handoffs/agent-results/c1-review.md` while it lives): a
  selector change while the cell is loaded; a deleted helper stays cached; a `?child=` path can leave the folder (local
  dev only); a commented or type-only import resolves; the tag regex also renames attribute values; `export default`
  Board by name; `templateUrl` hosts; an old v1 folder sorts first; a separate SDK checkout as host.
- Plausible (Codex C1b review, 08.12.): an older child sketch without `createdAt` lets a later edit take its host
  (sketch-actions.mts ~540).
- Look (Flow 07 A, 09.12.): the old v1 button drawings ignore the surface background, so surface-2 is hard to see in
  the matrix.
- Look (Flow 04 C, 09.12.): the user grid repeats the user labels in every direction row; one column header would do.
- Look (Flow 04 D, 09.12.): each user cell shows "gewählt" twice.
- Suspect flake (Flow 04 D, 09.12.): flow-03 failed once with ENOENT on a `.tmp` file and passed on the rerun.
- Flow 09 rerun F1 (09.12.): lookup said the capsule is missing and named "SDK component or create --parent", but the
  agent drew it inline; only Tom's parent note made it a sub-sketch. A stronger lookup line waits.
- Refused gate (Flow 09 rerun F2, 09.12.): ready refuses while the picked direction's description is older than a
  discard. Waits for the scope gate; the text fix ships instead.
- Refused gate (Flow 09 f9r2 F-B, 09.12.): ready refuses a child direction whose tag differs from the one the parent
  uses. Waits for the scope gate; the text fix (round lines name the tag to keep) ships instead.
- Flow 09 f9r2 F-A (09.12., Suspect): for "rechts eine Suchkapsel" the agent drew the capsule inline without lookup;
  the sub-sketch also needs a parent pick first, which the plan's step list does not name.
- Flow 09 f9r2 O2 (09.12.): right after a discard, lookup still offers "or create --parent"; a catalog hit gives no
  import line, so the agent greps `node_modules`.
- Flow 09 fo1 B (09.12.): a discard rewrites or stubs the parent's import of the discarded child, so the parent
  draws without it at once; today the cell names the missing child until the agent redraws.
- Look (Flow 06 f5c6r F2, 09.12.): each grid row has two "Notiz zur Richtung" buttons (whole direction and this
  width); the per-width one could read "Notiz zu <width>".
- Flow 07 f7b4 D1 (09.12.): a rebuild of an SDK part maps the SDK colour `danger` to the product theme `error`;
  offering the old part's own colour themes in the rebuild is a feature no flow names.
- Look (Flow 08 f8mx, 09.12.): tomflix components/rating-badge wraps inside itself when its row squeezes it
  ("8,2 / 10" on two lines); a change needs a sketch.
- Flow 09 f9fb O5 (09.12., Suspect): `addressed --round 2` said "No open round request" while `wait --once` still
  listed round 2.
- Flow 09 f9r2 O3 (09.12.): the harness refuses chained or `sed` agent commands; the agent's working directory drifts.
- B1307 (09.12.): a part with no case widths and no users (tomflix hero-banner) gets an "unbekannt" column; measure it
  at the product widths instead.
- B1303 (09.12.): the rail shows the product avatar "Sd" right above the "SDK" checkouts button; two near-identical
  labels side by side.

## Decided

- New app in the repo. The old Studio app and `libs/studio` are frozen: no fixes, no features, kept only to look things up.
- Look: copy only the components of the old app that flow 01 needs, file by file. No import from the old app or lib.
- Function before look (Tom 07.12. 14:15): flow 01 works end to end first. Look refusals that do not block a step go to the look pass after flow 01; they are listed, not built now.
- Variants are real Angular components, rendered live in the app. No headless Chromium, no checker in the MVP. One exception (Tom 07.12.): `ready` returns pictures of
  the agent's own cells, taken from the running Studio app, so the agent never describes a render it did not see.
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
3. Each sub-sketch starts with the look of the parent's picked direction. Tom chooses per sub-sketch "So ausarbeiten" or "Erst 3 Richtungen": three new directions b, c, d beside a, which stays as the page's look for comparison (Tom 09.12.), then flow 01 rounds inside it.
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
4. Then the change of the product part: the agent reads Tom's note and draws at once, with no pick first: a clear fix goes into a, an undecided note gets several directions beside a (Tom 09.12.), so before and
   after differ from the start (Tom 09.12.); "So ausarbeiten" / "Erst 3 Richtungen" come after it, never as a required click before.
   If the part has only its base case, there is nothing to work out: Studio skips "So ausarbeiten" and shows
   before/after with "Mergen" at once (Tom 08.12., typography edit).
5. "Bereit" shows only the cases that change as before/after; the rest is confirmed as equal.
6. One click merges. No open sketch remains.

Doc defaults (Tom may change them):

- Cases: tomflix "Filmkarte bekommt den Merkliste-Knopf" (uses the merged `elements/watchlist-button`) and Farn
  "Produktkachel zeigt ausverkauft".
- Build order: the product change without an SDK change (steps 1, 4-6) first, then the SDK change (2-3).
- Tests: the same rule as flow 02, in one `flow-03.e2e.mjs`.

### S5 follow-ups (S5 itself is done, 08.12.)

- s5pages (Tom 08.12., Q4b: measure before any check): `create` on the pages layer tells the agent to list the visible
  blocks first, run `lookup` per block, and make each block that is no SDK part its own part. Text only, no check or
  gate. Done: flow-71 rebuilds tomflix pages/home on a fresh copy; report the loose blocks (baseline 6: text link, tag,
  hero, next-event card, events grid, course CTA) and a shot. Page-structure candidates (2)-(6) stay parked until
  every flow runs.
- SDK rules (11b18844fa, Tom 08.12.): an SDK hit is an offer; the product's `base` switches every SDK rule off; it
  changes with `et design product set <name> --base`.

### S6 Flow 03 steps 2-3: a change that touches an SDK component

- Goal: after Tom's note on a merged part, the agent first looks up whether the change touches an SDK component. If it
  does, an SDK change sketch starts with today's component plus the change, in the look of Tom's note: 3 directions,
  Tom picks one, flips its states, merges; then the product change of S5 follows with the new SDK state.
- Part 1, measure only, no source edit (may start while S5 runs): on a fresh tomflix-clean copy and on Farn, find a note
  case that touches an SDK component (Farn "Produktkachel zeigt ausverkauft" first), what `lookup` and `edit` print for
  it today, and how the `sdk` product in `.ethlete/design/sdk` can hold the change sketch. Report the case, the gap and a
  build proposal with its files.
- Files (part 2): `apps/studio-v2/agent/sketch-agent.mjs`, `apps/studio-v2/server/*`, `apps/studio-v2/src/app/*`,
  `apps/studio-v2/e2e/flow-03.e2e.mjs`.
- Tom sees: a note on a merged part opens an SDK change sketch first, then the product change with before/after.
- Done: shots of the SDK sketch with 3 directions, of the merged SDK change, and of the product before/after, on the
  copy. Part 2 starts after S5.
- Where the SDK change sketch lives (Tom 08.12., Q3: "like Studio v1"): in the `sdk` product of the SDK repo
  (`.ethlete/design/sdk`), not in the consumer. Studio v1 reached it through `libs/studio/src/lib/design/system/reachable-files.ts`
  (`sdkDesign`); read it there, do not import it. Build proposal: `.claude/handoffs/agent-results/s6m.md`.
- Part 2 build (doc OK 08.12.): the SDK checkout is a second root named by env `STUDIO_V2_SDK`; the server reads only
  v2 sketches of its `sdk` product. `edit`, `wait` and the work-out line name the part's SDK components and offer
  `sdk-change`, which opens `components-<name>` (3 directions) in the SDK root with `sdkFor`; the product change
  `waitsFor` it, and "So ausarbeiten" stays disabled until then. The SDK merge writes `merged-v2/components/<name>/`
  and leaves v1 data byte-equal; the after cell imports it, the before cell keeps the installed SDK. Bite: a Farn case
  in flow-03 with a temp SDK root. Live: tomflix-clean copy + a copy of `.ethlete/design`, never this checkout's data.
- Known lookup gaps from s5y (1ab40de59a), for part 2: an exact name match only ("tabs" finds nothing), and a
  symlinked `libs/components` without `types/` gives "missing".

## Flow 09 (after Flow 03, Tom 08.12.)

Flow 09 = `plans/studio/b1259/flows/09-verwerfen.html` "Keine Richtung passt". Example: tomflix catalog bar waits for
its sub-sketch "Suchkapsel". Steps as a state Studio must reach:

1. A sub-sketch shows 3 directions in the real parent; Tom's note "alle zu laut" and his "Neue Runde" click start round 2.
2. Round 2 is quieter; Tom sees he wants no capsule at all.
3. "Verwerfen" asks for the reason; Tom's last note is already filled in.
4. The parent shows the reason and is drawn without the capsule; the agent proposes how to go on.
5. The agent proposes a magnifier as an SDK button (from lookup), not a new part.
6. The parent goes on with the magnifier; the tree no longer lists the capsule.

Studio v2 has no discard today (see "After the flows").

## Flow 04 (after Flow 09, Tom 08.12.)

Flow 04 = `plans/studio/b1259/flows/04-geteilter-part.html` "Geteilter Part in mehreren Seiten". Example (Tom 08.12.):
tomflix rating-badge, used in film-card and in at least one more merged part. The test copy must hold such uses. Steps as a state Studio must reach:

1. Tom opens the merged shared part. The part view shows it first inside each merged part that uses it, not alone. His
   note starts a change.
2. The agent looks up where the part is used and what the SDK has. A user part gets no sketch of its own.
3. Round 1 shows each direction inside every user: one row per direction, one column per user. Tom picks one.
4. The worked-out direction shows the switches with the use fanned out: each user, then the part alone.
5. Before the merge, Studio shows every user part before and after the change.
6. One merge changes the part, and every user part shows the new look. No sketch stays open.

Out of scope (Scope gate): the background checker with "Zeigen" from the prototype's step 4.

Case element copies (B1413, Tom 10.12., named here 11.12.): after an element merges, one change replaces its copied
rule in every merged part (`use-element`), drops part restyles of an SDK button (`drop-restyles`) and keeps a
product-wide button style in one part (`share-style`); Tom sees one merge with the before/after of each user.

Build slices (Codex slice plan 08.12.; users scan and lookup "Used by" done in 9946556982, 86df20b034; seed 7643231dde):
A the merged part view shows the part inside each user first, then note, wait, lookup, edit. B a shared part's change
offers 3 directions first. C round grid: one row per direction, one column per user (C1 render). D the pick works out
only the picked key. E the use axis (each user, then alone) and the child's own switches (C1 review #14). F a
before/after pair per user in the ready view. G one merge; open users refresh live. Starts after C1b. Doc calls: a user
is a merged part of the same product that imports the part directly, never a type-only import; indirect users come with
Flow 10 slice A. One user gets the same 3 directions. A user's real input values stay; a switch changes every instance in
that cell only. A direction that breaks a user shows the error in that cell, no gate. The pairs show without an extra
click.

## Flow 07 (Tom 08.12.)

Flow 07 = `plans/studio/b1259/flows/07-button-matrix.html` "Button-Matrix". It applies to every part with many variants
and states, in every product: a product part (tomflix genre-chip, rating-badge) as much as an SDK part. Nothing in it is
specific to the button. Example: the SDK part components/button, today a matrix of 65 drawings, checked on a tomflix
copy that embeds the button (Tom 08.12.). Steps as a state Studio must reach:

1. Tom writes a note on one cell of the part, for example "tonal im Fokus zu schwach" on tonal × focus-visible.
2. The agent first rebuilds the part after the part's own real inputs: the base form is one input, every other input is
   a switch for each base form, and the colour comes from the theme. The before and after view shows every old drawing
   as unchanged.
3. Round 1 shows three directions on every base form. It shows only what the note touches.
4. The worked-out direction is one render: the base form, the switches, the theme. Two axes are fanned out, and Tom
   picks which axis gives the rows and which the columns, also the theme.
5. Before the merge, Studio shows only what changes, before and after, and each part that embeds this part (Flow 04).
6. One merge. The part is one render with switches, no longer a matrix of drawings.

Out of scope (Scope gate): the background checker with "Zeigen" from the prototype's step 4.

Build slices (gap check 08.12.): A note on one cell keeps case id and theme and reaches `wait --once`. B rebuild:
each old case maps to the new inputs and theme, with a before/after pair per case before round 1. C round 1 on every
base form at the noted state. D work-out grid, rows and columns = any input or the theme. E merge preview inside the
real users (Flow 04 users scan, C1 import). F one merge, the users update in place. E needs C1; C and F need the
mergedDirectionOf fix. Doc calls: "unchanged" is shown, never a gate; the agent sets what the note touches and Studio
shows it, Tom changes it with a note (no scope editor); users = Studio parts in configured products, never raw package
imports; every old case is mapped first, a split into a new part waits for "After the flows".

## Flow 05 (Tom 08.12.)

Flow 05 = `plans/studio/b1259/flows/05-seite-breiten.html` "Seite in Breiten". It applies to every page in every product:
a page is always drawn in every width of its product, never in one. The widths come from the product (default: phone
390 × 844, desktop 1440 × 900); a desktop app lists only desktop, a phone app only phone (Tom 08.12.). Example: the tomflix start page. Steps as a state
Studio must reach:

1. Tom creates a page and writes what it is for.
2. The agent looks up the product's widths and what already exists.
3. Round 1 shows three directions, each in every width. A note belongs to one direction × width. A line marks the end of
   the screen; below it the page scrolls.
4. In round 2, Tom picks per width, for example desktop j and phone h, with a note. The agent makes one direction of both
   picks; the page stays one page.
5. The agent shows the combined direction. Tom works it out, or asks for one more round.
6. The worked-out direction fans out the widths. "frei" drags the page to any width, and the slider marks each width
   where the layout changes.
7. Before the merge, Studio shows the page in every width of the product, in full, with the screen-end line.
8. One merge. No sketch stays open.

Out of scope (Scope gate): the background checker for the widths in between and its "Zeigen" from the prototype's
step 6.

Build slices (gap check 08.12.): A product widths in config (default phone 390 × 844, desktop 1440 × 900), one list for
agent and Studio. B create with a brief, shown in open and wait. C direction rows × width columns, fixed-width cells,
screen-end line, a note keeps the width. D pick per width plus note gives one combined direction. E combined round:
work out or one more round. F worked view with the widths fanned out and "frei" with ticks. G review in every width,
one merge. Replay: a fresh pages/overview on a tomflix copy. Doc calls: create stays agent-led as in Flow 01 (no
Anlegen form); cells are sized and the agent draws with container queries; Studio measures the "frei" ticks by
rendering the page across 320-1920 and marking where the layout changes, never from a width list the page declares;
a product with one width keeps the normal single pick.

## Flow 06 (Tom 08.12.)

Flow 06 = `plans/studio/b1259/flows/06-container-breiten.html` "Container-Breiten". It applies to every part that lives
in containers of different widths, in every product. Here a width is the container's width, not the window's. Example:
tomflix film-card in the widths of the parts that embed it. Steps as a state Studio must reach:

1. Tom writes a note on a merged part: how it should look small and large. It starts a change sketch (Flow 03).
2. The agent looks up the containers the part lives in (Flow 04 users). Their widths become the part's widths, and the
   switch points become part of the design.
3. Round 1 shows three directions, each in every container width. Notes and picks work per width, as in Flow 05.
4. The worked-out direction fans out the containers. "frei" drags the container to any width, and the slider marks the
   switch points.
5. Before the merge, Studio shows each embedding before and after, only what changes. One merge.

Out of scope (Scope gate): the background checker and its "Zeigen" from the prototype's step 4.

Build slices (gap check 08.12.): A change note and the users lookup, with two real embeddings. B direction × container
width cells with notes per cell. C picks per width and work-out of the combined direction. D fanned containers and
"frei" at a fixed window width. E review of each embedding and one merge; the users update in place. Replay: a tomflix
copy with film-card used by two merged parts at a narrow and a wide slot. Doc calls: the widths are the named direct
merged placements, an unknown use is shown as unknown; the "frei" ticks are the Flow 05 measurement on the part's
container; picks that all agree give that direction, mixed picks one combined direction; "changed" uses each user's real
inputs and theme, an unsure compare is shown as unknown and never blocks.

## Flow 08 (Tom 08.12.)

Flow 08 = `plans/studio/b1259/flows/08-grosse-seite.html` "Große Seite". It applies to every page and every large part
in every product. Example: a page with many drawings, for example Studio's pages/sketches with 48. Steps as a state
Studio must reach:

1. Tom writes a note on a large page, for example "Das muss lesbar werden". It starts a change sketch (Flow 03).
2. The agent sorts every drawing: a case of a sub-part, a switch value of the page, or a combination.
3. The sub-parts come first: each gets its states from the page and is merged alone, leaves first (Flow 02). The look
   stays the same; the before and after view shows it.
4. The page is one drawing with switches. One axis is fanned out, and Tom picks which one.
5. A new case is a switch value, or it belongs in a sub-part. Studio adds no second drawing to a page.
6. Before the merge, Studio shows the old drawings and where each one went. One merge.

Part rule (Tom 08.12.): a block of any size becomes its own part when it has a job its name says, or when a second place
needs it. Without either, it stays inside the whole and is built from real parts. When a second use comes later, the
agent moves the block out into a part then, and Tom sees both places before and after (Flow 04). The agent never guesses
a later reuse.

Out of scope (Scope gate): the background checker for the combinations.

Build slices (gap check 08.12.): A note and the sorted list of every old drawing with its destination. B sub-part work
under the open change, leaves first. C the old drawings kept as before, pairs per sub-part. D one axis fanned. E a new
case as a note: a switch value on the page or a case in the sub-part, never a second drawing. F review old drawing →
destination, one merge. Replay: a tomflix copy with a merged pages/catalog of about six old drawings, phone and desktop.
Doc calls: the old drawings are the listed drawings of the merged base, never discarded alternatives; width is the
default fanned axis; an unsorted old drawing shows in the list for the agent and Tom, no new gate.

## Flow 10 (last flow, Tom 08.12.)

Flow order (Tom 08.12.): 09, 04, 07, 05, 06, 08, 10. Flow 10 is last: its step 3 is a check, and the Scope gate
allows a new check only after every other flow runs.

Flow 10 = `plans/studio/b1259/flows/10-basis-geaendert.html` "Basis geändert". Example: an open tomflix sketch that uses
the merged genre-chip is ready, and a Flow 03 change of genre-chip is merged. Steps as a state Studio must reach:

1. An open sketch that uses a merged part is ready. Tom has not merged it.
2. A change of that part is merged. Each open sketch that uses the part drops from "bereit" to "prüft".
3. Studio renders every case of these sketches again with the new base and names the changed cases. A sketch with no
   changed case goes back to "bereit" by itself.
4. With a changed case, the agent adapts the sketch. Tom sees the cases before and after the adaptation before the
   sketch is ready again.
5. The sketch is ready again with the new base. The merge works as always.

Build slices (gap check 08.12.): A users scan with indirect users. B save the cases of a ready sketch. C merge drops
users to "prüft" and renders again; an equal sketch goes back by itself. D the agent adapts, before/after per changed
case. E one "Gesehen, wieder bereit" action, then Mergen. Replay: a tomflix copy, genre-chip with film-card (changed
case) and pages/catalog (equal). Doc calls: the cases are the ready direction with its inputs, themes and widths; the
events are Studio merges, also of an indirect base, never package upgrades; a render failure stays unresolved, never
"bereit".

## Tom review pass (prepared 09.12., after Flow 10 step 5)

Per the Scope gate Tom reviews every finished flow in one pass, in Studio v2 on a tomflix copy he can open. The builder
prepares that copy so each flow's state is reachable without a scripted mid-state; the doc session lists per flow what to
open and what Tom should see.

| Flow                 | What Tom checks                                                                                                         | Caveat                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 01 Neuer Part        | already confirmed 07.12.                                                                                                | -                           |
| 02 Teile fehlen      | a new part whose parts all miss: sub-sketches first, then the parent                                                    | -                           |
| 03 Part ändern       | a change of a merged part as a one-variant sketch, also one touching an SDK component                                   | confirmed 08.12.            |
| 09 Verwerfen         | no direction fits: discard, the waiting parent goes on                                                                  | -                           |
| 04 Geteilter Part    | rating-badge change shows every merged user                                                                             | verified on seed users only |
| 07 Button-Matrix     | a part with many variants and states as one matrix                                                                      | -                           |
| 05 Seite in Breiten  | a page drawn in every product width                                                                                     | -                           |
| 06 Container-Breiten | a part in containers of different widths, case view at two widths                                                       | -                           |
| 08 Große Seite       | a page with many drawings stays usable                                                                                  | -                           |
| 10 Basis geändert    | a merged genre-chip change drops genre-strip to "prüft", before/after per changed case, "Gesehen, wieder bereit", merge | -                           |

Also open for Tom: case label shown once (cdd3bcb25b) has no live shot yet; it rides on this pass.

Copy (09.12.): `/home/tom/dev/tomflix-review`, SDK copy `/home/tom/dev/tomflix-review-sdk`. Start Studio v2 from the SDK checkout with
`STUDIO_V2_PROJECT=/home/tom/dev/tomflix-review STUDIO_V2_SDK=/home/tom/dev/tomflix-review-sdk npx vite --config apps/studio-v2/vite.config.mts --port 8320`,
the agent with `cd /home/tom/dev/tomflix-review && claude`. Rebuild: `bash .claude/handoffs/agent-results/review-setup.sh`, then pick
genre-strip a. Prompts per flow:

- 02: „Zeichne eine Besetzungsleiste für die Filmseite: Schauspieler-Fotos mit Name und Rolle.“
- 03: „Die Filmkarte braucht den Merkliste-Knopf.“ SDK touch: a note on rating-badge asking a change of its et-button.
- 09: „Zeichne eine Trailer-Vorschau mit Play-Overlay.“ Then discard every direction of a sub-sketch.
- 04: note on components/rating-badge „Nur die Note, ohne Stimmenzahl“ (users film-card, hero-banner, catalog).
- 07: „Zeichne den Abspielen-Knopf in allen Varianten (primär, sekundär, Symbol) und Zuständen (normal, hover, gedrückt, deaktiviert, lädt).“
- 05: „Zeichne die Filmdetailseite.“
- 06: note on components/film-card „Bei schmaler Breite Poster links neben dem Titel“ (cases 960/320).
- 08: note on pages/catalog „Die Liste als Raster“.
- 10: note on components/genre-chip „mehr Innenabstand“, merge it; genre-strip drops to „prüft“, then „Gesehen, wieder bereit“, then merge.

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

- A wide direction cell runs past the board's right edge with no scroll hint: the catalog-bar search field is cut (b1298a-green, 09.12.).
- Agent CLI wishes (Fable scan 09.12.): a `status`/`open --all` list of every open sketch with round, directions and state; `describe` for several directions in one call; `addressed` for a part note that needs no change (a question).
- Agent CLI small (same scan): CLI errors English, server refusals German; first typography `create` prints the full output three times; `ready --blocks` stored for non-page sketches without a word; `open` ends with "use the open notes above" after "No open round requests or notes.".
- Prevent at creation instead of hinting (B1598, 13.12.): shell/foundation generators emit the tokens, vars and SDK host markup so fixed-foundation-value, drawn-foundation-scale, logo-colours, unset-piece-var and sdk-host never fire; `sample --part --input` constructs the image src (empty-image hint); create refuses own width frames. Today these are hints.
- Container view (B1593 shot, 13.12.): a component sketch shows its plain cell and then "Container 390 px", which repeats the plain cell at the same width; the container cells also ignore the switch values.
- Contrast message (B1599 verify, 13.12.): one finding names its label once per measured cell, so "Wartet" appears three times in one message.
