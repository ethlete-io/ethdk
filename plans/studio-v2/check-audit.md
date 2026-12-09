# Check audit (B1305)

Every existing check of `sketch check`, `sketch ready` and `design check`, against the six points of
docs/process.md "Decisions": (1) holds for every product and user without doc session or builder, (2) catches a
defect the user sees or that breaks the app, (3) construction cannot prevent it, (4) deterministic, no model, fast,
(5) almost no false hits, names place and fix, (6) replaces or merges an overlapping rule. Columns 1-6: y / n / ~.

Measured 09.12. on a copy of tomflix-review (54 resolved parts, CLI build of tomflix-review-sdk):

| Command                                  | Wall                     | What ran                                                                |
| ---------------------------------------- | ------------------------ | ----------------------------------------------------------------------- |
| `et design check --product tomflix`      | 6.8 s                    | static rules + sketch typecheck; render check NOT RUN (27 blockers)     |
| `et design sketch check genre-strip`     | 19.3 s                   | v1 sketch pipeline on a v2 sketch: 1 FORMAT, 1 WARNING, "13 were there" |
| v2 `ready` (agent script, earlier B1296) | 0.8-1.5 s                | `markReady`, tsgo typecheck dominates                                   |
| all 50 static v1 rules, one product      | 360 ms cold / 45 ms warm | per rule below                                                          |

## Finding 0: two check systems, and Studio v2 runs only one

- Studio v2 (apps/studio-v2) never calls `et design`. Its checks are `markReady` (server/sketch-ready.mts) plus
  what the live cell reports (compile red, cut-off content, failing switch combinations) and the recheck after a
  merge (sketch-recheck.mts).
- The 142 rule ids of libs/studio (`CHECK_RULES`) belong to v1 Studio (`et design`, the v1 part layout
  `<part>/<name>.ts`). On a v2 product they are noise: `design check` reports `PART ... holds no colors.ts` for
  every merged v2 part (11 of 27 blockers), TYPE-ERROR for old v1 sketches, and stops before the render check.
  `sketch check` on a v2 sketch reports FORMAT and an "imports nothing" WARNING that are false for v2.
- So for a v2 user today, every v1 rule fails point 1. The verdicts below say what moves into the v2 base system,
  not whether the v1 command keeps it (v1 Studio is not developed further).

## Studio v2 checks (the ones a user meets)

| Check (where)                                 | Catches                                       | 1   | 2   | 3   | 4   | 5   | 6                                                     | Time              | Verdict                                                                                               |
| --------------------------------------------- | --------------------------------------------- | --- | --- | --- | --- | --- | ----------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------- |
| Mode choice first (markReady)                 | ready before Tom chose the way of a change    | y   | n   | y   | y   | y   | -                                                     | <1 ms             | becomes construction: `ready` is not offered before the choice (state machine, not a refusal)         |
| Direction compiles (isRed, live cell)         | a direction that does not build               | y   | y   | n   | y   | y   | -                                                     | live, 0           | stays                                                                                                 |
| Type error (tsgo, typeErrorsOf)               | type errors in direction files                | y   | y   | n   | y   | y   | merges v1 TYPE-ERROR                                  | 0.5-1 s, dominant | stays, one shared tsgo run per check pass                                                             |
| Cut off in Studio (clippedOf, live cell)      | content clipped in a rendered cell            | y   | y   | n   | y   | ~   | merges v1 CLIPPED, TRUNCATED, TEXT-OVERFLOW, OVERFLOW | live, 0           | stays; fold the v1 render rules into this one DOM fact                                                |
| Switch combination fails (switchFailuresOf)   | a switch combination that does not render     | y   | y   | n   | y   | y   | -                                                     | live, 0           | stays                                                                                                 |
| Shared styles (encapsulation None, ::ng-deep) | a direction leaking styles into the others    | y   | y   | y   | y   | y   | -                                                     | <1 ms             | becomes construction: the generator writes Emulated and the template has no slot for it; keep as hint |
| Hard-coded colours (hardCodedColoursOf)       | a fixed colour instead of a theme token       | y   | y   | n   | y   | ~   | merges v1 HARD-CODED-COLOUR                           | <1 ms             | stays; its refusal names the colour, not the line: add the line                                       |
| Copied merged markup (copiedExportsOf)        | a copy of a merged part instead of its import | y   | y   | n   | y   | y   | merges v1 COMPONENT-COPY                              | <5 ms             | stays                                                                                                 |
| Undefined token (tokenProblemsOf)             | `var(--et-x)` the product theme lacks         | y   | y   | n   | y   | y   | merges v1 UNDEFINED-TOKEN                             | <1 ms             | stays                                                                                                 |
| Colour channel var outside rgb()              | `--et-*` channel var used as a colour         | y   | y   | ~   | y   | y   | merges v1 ACCENT-PRIMARY                              | <1 ms             | stays; construction (typed token helper) could replace it later                                       |
| Recheck after merge (takeSketchCases)         | a user part whose render changed by a merge   | y   | y   | n   | y   | y   | merges v1 STALE / IMPLEMENTATION-UNCOMPARED           | one render pass   | stays                                                                                                 |

## v1 rules (libs/studio `CHECK_RULES`), grouped

Static rules run in `design check` and `sketch check`; render rules need the harness and a browser. Times are the
static rule on tomflix, cold / warm. "port" = moves into the v2 base system as a plugin; "hint" = tool hint that
blocks nothing; "out" = not run on v2 products, kept in v1 as a source for later ports (Tom 09.12.); "construction" = the v2 generator or types make it impossible.

### Product and file layout (v1 layout only)

| Rules                                                            | Catches                                     | Points failed                                   | Verdict                                                  |
| ---------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| PART, PRESETS, SCHEMES, HARNESS, LOAD, BASE, IMPORT (85 ms cold) | v1 folder/config shape, missing asset files | 1 (v1 layout), 3 (v2 server writes the layout)  | out; IMPORT's missing-asset part: port (2: broken image) |
| UPWARD-DEPENDENCY (10 ms)                                        | a layer importing a higher layer            | 3 (the v2 `@design/*` path map could refuse it) | construction: tsconfig paths per layer                   |
| ORPHAN-PART, UNUSED-EXPORT, UNUSED (3 ms)                        | dead parts and exports                      | 2 (user sees nothing)                           | hint                                                     |
| TOP-LEVEL-AWAIT (6 ms)                                           | WebKit hang on frame removal                | 1, 2 (no v2 case, see Measured hits)            | hint                                                     |
| FORMAT                                                           | unformatted sketch source                   | 2                                               | out (the server formats on write: construction)          |
| TYPE-ERROR, NO-TYPE-CHECKER                                      | type errors                                 | -                                               | merged into v2 type error                                |

### Colour, token, class

| Rules                                                                                                                     | Catches                                              | Points failed                                                                   | Verdict                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| HARD-CODED-COLOUR (46 ms), UNDEFINED-TOKEN (15 ms), ACCENT-PRIMARY                                                        | as v2                                                | 6 (duplicate of v2)                                                             | merged into v2 rows                                                                                                                           |
| CANONICAL-CLASS (13 ms)                                                                                                   | non-canonical Tailwind class                         | 2                                                                               | hint (autofix on write)                                                                                                                       |
| CLASS-UNDEFINED, UNDEFINED-CLASS, CLASS-GLUED-INTERPOLATION                                                               | class with no CSS                                    | 5 for CLASS-UNDEFINED (18 of 18 false on sdk)                                   | CLASS-UNDEFINED + UNDEFINED-CLASS: fix, then port as one rule on the class facts (2: element unstyled); GLUED: out (no `${}` in v2 templates) |
| UTILITY-CSS, TOKEN-SELECTOR, SDK-ATTRIBUTE-VALUE (109 ms cold), SDK-PRIVATE-VAR, THEME-CLASS, UNKNOWN-THEME, UNSTYLED-SDK | wrong styling channel, private SDK vars, theme names | 2 for UTILITY-CSS and THEME-CLASS (the CSS works; it is a style rule); others - | SDK-PRIVATE-VAR, UNKNOWN-THEME, UNSTYLED-SDK: port; UTILITY-CSS, THEME-CLASS: hint; TOKEN-SELECTOR, SDK-ATTRIBUTE-VALUE: out (v1 token sheet) |
| CONTRAST-PAIR                                                                                                             | low text contrast in a drawing                       | -                                                                               | port (render fact)                                                                                                                            |

### Render (browser) rules

| Rules                                                                                                                 | Catches                                | Points failed                                                                              | Verdict                                                                      |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| CLIPPED, TRUNCATED, TEXT-OVERFLOW, OVERFLOW, WRAP, ZERO-SIZE, HIDDEN-CONTENT, SCROLLS, END-INSET                      | layout defects in a rendered cell      | 6 (overlap among themselves and with v2 clipped)                                           | merge into one "layout" plugin on the shared DOM fact; WRAP, END-INSET: hint |
| FONT-FACE                                                                                                             | a font that did not load               | -                                                                                          | port                                                                         |
| RENDER, RENDER-TIMEOUT, APP-ERROR, SDK-ERROR, EMBED-SCALE, SEE-THROUGH, DEMO-BACKDROP, ARROW-ANCHOR, PLATFORM-MEASURE | render failure or v1 harness artefacts | 1 for EMBED-SCALE, SEE-THROUGH, DEMO-BACKDROP, ARROW-ANCHOR, PLATFORM-MEASURE (v1 harness) | RENDER, APP-ERROR, SDK-ERROR: merged into v2 compile red; rest out           |
| GRID, GRID-COVERAGE, SKIP-CLASS, SKIP-UNUSED, LIVE, VARIANT-INTERACTION-FALLBACK                                      | v1 state grid                          | 1, 3 (v2 cases/switches replace the grid)                                                  | out                                                                          |

### States, controls, motion, interaction (v1 completeness model)

| Rules                                                                                                                                                                                                                       | Catches                                            | Points failed                                        | Verdict                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| CONTROL-* (13 ids), REQUIREMENT-MISSING, ACCESSIBLE-NAME, BUTTON-GROUP, BUTTON-LOOK-ON-WRAPPER                                                                                                                              | undeclared or undrawn interactive controls         | 1 (v1 `controls` declaration)                        | out; ACCESSIBLE-NAME: port (2: a11y, deterministic on DOM); BUTTON-LOOK-ON-WRAPPER: hint                              |
| ACTION-* (5), INTERACTIONS, INTERACTION-REPEAT, INTERACTION-ROUND, COMPOSITION                                                                                                                                              | v1 action/interaction declarations and round rules | 1, 2 (process, not user defects)                     | out                                                                                                                   |
| MOTION, MOTION-* (9 ids), HARD-CODED-MOTION (2 ms), MOTION-STILL                                                                                                                                                            | motion declarations and literals                   | 1, 2 except MOTION (scripted motion)                 | MOTION: hint; HARD-CODED-MOTION: merge with hard-coded colour into one "literal outside foundations" plugin; rest out |
| STATES, STATE-GROUPS, STATE-INNER, STATE-NO-SOURCE, STATE-NOT-IN-COMPONENT, STATE-SENTENCE, STATE-UNDESIGNED, STATUS-TWICE, PLACEHOLDER, PENDING-STATE-MISSING, DATA-STATES, NO-CHANGED-STATE, NO-VISIBLE-CHANGE, OPEN-PART | v1 state model and its prose                       | 1, 2                                                 | out (v2 cases replace states)                                                                                         |
| OPTION-* (5), SWITCH-COLOR-NAME, SWITCH-IMPOSSIBLE, SWITCH-LITERAL, DROPPED-PROP, SAMPLE-DEFAULT, SAMPLE-TEXT, VIEWPORTS, WIDTHS                                                                                            | v1 mock options, samples, viewports                | 1; v2 switches/widths are typed by the generator (3) | out; SWITCH-IMPOSSIBLE is covered by v2 switch failures                                                               |

### Process and review bookkeeping

| Rules                                                                                                                                                                                                                                                        | Catches                                      | Points failed                                                        | Verdict                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| COMMENT, NOTE, STALE-REPLACE (18 ms warm, the slowest warm rule), DIRECT-EDIT-PENDING, PART-REWRITE (38 ms), PART-REPEAT, PARTS-ONLY, PART-UNREVIEWED, SKETCH, SKETCH-BASE-STALE, EDIT-OLD-NOT-DRAWN, EDIT-OLD-NOT-FOUND, COMPARE, IMPLEMENTATION-UNCOMPARED | review records, stale sketches, direct edits | 2 (bookkeeping), 3 (v2 server owns these files)                      | out; COMPARE / IMPLEMENTATION-UNCOMPARED merged into v2 recheck                                                                                         |
| IMPLEMENTS-MISSING, IMPLEMENTS-SHAPE, IMPLEMENTS-UNLINKED, VIEW-COVERAGE, UNCOVERED-REGION, APP-SPEC, FLOW, PRODUCT-LOGO, INLINE-UI, INLINE-UI-IN-PAGE, PAGE-ANCHORED-DIALOG, PROSE-IN-DRAWING, INLINE-SVG, SVG-ASSET, COMPONENT-COPY                        | app-to-design links, drawing hygiene         | 1 for the app links (needs a configured app); 5 for PROSE-IN-DRAWING | IMPLEMENTS-*, VIEW-COVERAGE: port later with the app link (B-row of its own); COMPONENT-COPY merged into v2 copy; INLINE-SVG, SVG-ASSET: hint; rest out |

## Measured hits (point 5)

Run 09.12. Static v1 rules: `design check --product <p> --rules` (0.4-1.4 s per product with startup), rule
baselines included. v2 static checks: the `sketch-ready.mts` functions over every `direction.component.ts`
(sketches and merged parts, no unchanged-line baseline), 7-22 ms per product. sdk, studio and studio-lab hold no v2
direction, so the v2 rows are measured on tomflix: the review copy plus the 12 other tomflix run copies in ~/dev,
54 unique direction files. Source-level port rules (TOP-LEVEL-AWAIT, `--_et-`, glued `${}` in `class="..."`) also ran
over those 54 files, because the v1 rules only walk v1 parts and never read a v2 direction.

| Rule                      | sdk | studio | studio-lab | tomflix (54 dirs)                                                   | False hits | Result                                                                                                                                                                                                                                           |
| ------------------------- | --- | ------ | ---------- | ------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CLASS-UNDEFINED (port)    | 18  | 0      | 0          | 0 (not read)                                                        | 18 of 18   | fix first: it reads every string literal as a class (`'bottom-end'` placement, `'size-sm'` case keys, `'scale-down'`) and ignores the part's own CSS file (`accent-on-light-row`). Port only on class attributes and with the part CSS as a fact |
| UNDEFINED-CLASS (port)    | 0   | 0      | 0          | 0 (not read)                                                        | -          | port with CLASS-UNDEFINED as one rule                                                                                                                                                                                                            |
| CLASS-GLUED-INTERPOLATION | 0   | 0      | 0          | 0                                                                   | -          | v2 templates are Angular (no `${}` in `class`): out, not port                                                                                                                                                                                    |
| SDK-PRIVATE-VAR (port)    | 0   | 0      | 0          | 0                                                                   | -          | port, unproven: 0 hits anywhere                                                                                                                                                                                                                  |
| TOP-LEVEL-AWAIT (port)    | 0   | 0      | 0          | 0                                                                   | -          | hint: no v2 case (see below)                                                                                                                                                                                                                     |
| IMPORT, missing asset     | 0   | 0      | 0          | 0 (not read)                                                        | -          | port, unproven                                                                                                                                                                                                                                   |
| v2 copied merged markup   | -   | -      | -          | 3 (kopfleiste a/b/c copy the `foundations/logo` SVG)                | 0          | stays                                                                                                                                                                                                                                            |
| v2 shared styles          | -   | -      | -          | 4 (`foundations/colors`, filmkarte a/b/c: `ViewEncapsulation.None`) | 0          | stays; all four were drawn before B1283 (0e518fb8e4)                                                                                                                                                                                             |
| v2 undefined token        | -   | -      | -          | 5 (`--et-surface-text` x4, `--et-font-family` x1)                   | 0          | stays; `--et-surface-text` is the old name of `--et-surface-color` (core theme-css has no such var)                                                                                                                                              |
| v2 colour channel var     | -   | -      | -          | 3 (`--et-surface-background`/`-border` as a plain colour)           | 0          | stays                                                                                                                                                                                                                                            |
| v2 hard-coded colours     | -   | -      | -          | 0                                                                   | -          | stays, unproven on v2 data (hex in a TS array, not CSS, is correctly ignored)                                                                                                                                                                    |

Render rules (FONT-FACE, CONTRAST-PAIR, ACCESSIBLE-NAME, UNKNOWN-THEME, UNSTYLED-SDK) were not run: they need the v1
render pass (minutes per product) and their port target is the v2 DOM snapshot, not v1 frames. No rule baseline lists
them. Gate for each: it blocks `ready` only after 0 false hits on tomflix and one v1 product, measured on the
snapshot when the plugin is built; until then it is a hint.

Finding from the run: 5 merged tomflix parts (film-card, watchlist-button, typography, rating-badge, colors) hold
defects today's `ready` refuses. The recheck after a merge renders but does not re-run the static checks, so a part
merged before a check existed keeps the defect. The base system should run every blocking plugin over merged parts
once when a plugin is added, and list the hits as rows.

TOP-LEVEL-AWAIT has no v2 case: the hang is WebKit removing an iframe while its module evaluates (5bec01b893, v1
Studio on WebKitGTK). Studio v2 cells run in Electron (Chromium), import the direction module with a vite `import()`
and use no iframe. A product app does not remove its own frame, and the Angular CLI already refuses top-level await
with Zone.js at build time. So: hint, not port.

Counts: v2 checks 11 (9 stay, 2 become construction). v1 ids 142: about 12 port (as 7 plugins; CLASS-UNDEFINED
only after its fix, render ports start as hints until measured), about 12 merge into v2 rows, about 11 become hints,
the rest stay in v1, unported for now.

## Proposal: one base system, rules as plugins

What exists: v1 `check-system.ts` (static RULES array, part-scoped class rules, `tracedSync` per rule, rule
baseline, skips), `render-check.ts` (one browser pass, 2196 lines, rules inlined), `sketch-checker.ts` /
`sketch-check-worker.ts` / `sketch-check-cache.ts` (v1 sketch pipeline, one worker, cache by hash),
`prefetchPartClassFactsOf` (one async Tailwind run, B1296), v2 live-cell reports (clipped, switch failures) and the
tsgo typecheck. Nothing shares facts between v1 and v2.

1. **Facts, collected once per check pass** and keyed by file hash: source AST (one `ts.createSourceFile` per file,
   shared), template + inline CSS blocks (`cssOf`), Tailwind class facts (the B1296 prefetch), tsgo diagnostics
   (one run for all directions), rendered DOM + computed styles + layout boxes per cell (the live cell already has
   them; it posts one snapshot instead of separate clipped/switch reports), shots.
2. **A plugin** is `{ id, needs: Fact[], run(facts) => Finding[] }`; a finding names file, line or element, and the
   fix. The runner starts every plugin whose facts are ready, in parallel (worker threads for AST/CSS plugins; DOM
   plugins run on the posted snapshot, not in the browser).
   Slice 1 (server/ready-checks.mts): plugins are `{ id, run(directionFacts, passFacts) }` with facts collected
   once per pass; `needs` and worker threads wait until a plugin has an expensive fact (every check is under 5 ms).
   Plugins: type error, clipped, switch failure, shared styles (still blocking until its construction lands), hard-coded
   colour, copied markup, undefined token, colour channel. Of the 9 staying checks, two run outside the runner on
   purpose: compile red is the gate before facts exist (no source, no facts), and the recheck after merge is a render
   pass in sketch-recheck.mts, not a per-direction fact.
3. **Hot parts native**: CSS block parsing and colour/token scanning (today regex in JS) and class-fact lookup as
   one Rust/Wasm module; tsgo is already native. Measured cost today is small (all static rules 45 ms warm), so
   this is only for the render-fact diff of large pages; first version stays JS, with a per-plugin time budget
   printed when exceeded.
4. **One severity**: a plugin either blocks `ready` (points 1-6 all y) or is a hint shown in Studio. No baselines,
   no skips, no "was there before".
5. **Order of the build** (after Tom's OK): runner + facts with the 9 staying v2 checks moved in (no behaviour
   change, e2e flows stay green), then the merged layout plugin, then the ported v1 rules one per slice. No v1 rule
   is deleted: Tom (09.12.) keeps them as a source for later ports, for example contrast.

## Open points for the doc session

- v1 `design check` on a v2 product reports false PART blockers. Recommend: it refuses v2 products with one line
  ("Studio v2 product: checks run in Studio") until the base system lands, instead of 27 false blockers.
- IMPLEMENTS-* / VIEW-COVERAGE need the app link of a product; recommend a row of its own after the base system.

## Tom's OK (09.12.)

Approved as proposed, with one change: the v1 rules are not deleted. They stay in libs/studio, are not run
on v2 products, and are ported over time when a v2 case needs them (contrast first in mind).
