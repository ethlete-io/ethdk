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
blocks nothing; "out" = deleted with v1; "construction" = the v2 generator or types make it impossible.

### Product and file layout (v1 layout only)

| Rules                                                            | Catches                                     | Points failed                                   | Verdict                                                  |
| ---------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| PART, PRESETS, SCHEMES, HARNESS, LOAD, BASE, IMPORT (85 ms cold) | v1 folder/config shape, missing asset files | 1 (v1 layout), 3 (v2 server writes the layout)  | out; IMPORT's missing-asset part: port (2: broken image) |
| UPWARD-DEPENDENCY (10 ms)                                        | a layer importing a higher layer            | 3 (the v2 `@design/*` path map could refuse it) | construction: tsconfig paths per layer                   |
| ORPHAN-PART, UNUSED-EXPORT, UNUSED (3 ms)                        | dead parts and exports                      | 2 (user sees nothing)                           | hint                                                     |
| TOP-LEVEL-AWAIT (6 ms)                                           | WebKit hang on frame removal                | -                                               | port (2: app hangs)                                      |
| FORMAT                                                           | unformatted sketch source                   | 2                                               | out (the server formats on write: construction)          |
| TYPE-ERROR, NO-TYPE-CHECKER                                      | type errors                                 | -                                               | merged into v2 type error                                |

### Colour, token, class

| Rules                                                                                                                     | Catches                                              | Points failed                                                                   | Verdict                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| HARD-CODED-COLOUR (46 ms), UNDEFINED-TOKEN (15 ms), ACCENT-PRIMARY                                                        | as v2                                                | 6 (duplicate of v2)                                                             | merged into v2 rows                                                                                                                           |
| CANONICAL-CLASS (13 ms)                                                                                                   | non-canonical Tailwind class                         | 2                                                                               | hint (autofix on write)                                                                                                                       |
| CLASS-UNDEFINED, UNDEFINED-CLASS, CLASS-GLUED-INTERPOLATION                                                               | class with no CSS                                    | -                                                                               | port as one rule on the Tailwind class facts (2: element unstyled)                                                                            |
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

Verdicts on false-hit rates (point 5) are from reading the rule, not from measured hits: tomflix has 0 hits on
every static rule except COMMENT (2).

Counts: v2 checks 11 (9 stay, 2 become construction). v1 ids 142: about 14 port (as 8 plugins), about 12 merge into
v2 rows, about 10 become hints, the rest go with v1.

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
3. **Hot parts native**: CSS block parsing and colour/token scanning (today regex in JS) and class-fact lookup as
   one Rust/Wasm module; tsgo is already native. Measured cost today is small (all static rules 45 ms warm), so
   this is only for the render-fact diff of large pages; first version stays JS, with a per-plugin time budget
   printed when exceeded.
4. **One severity**: a plugin either blocks `ready` (points 1-6 all y) or is a hint shown in Studio. No baselines,
   no skips, no "was there before".
5. **Order of the build** (after Tom's OK): runner + facts with the 9 staying v2 checks moved in (no behaviour
   change, e2e flows stay green), then the merged layout plugin, then the ported v1 rules one per slice, then
   delete the v1 rules marked out together with v1 `design check` for v2 products.

## Open points for the doc session

- v1 `design check` on a v2 product reports false PART blockers. Recommend: it refuses v2 products with one line
  ("Studio v2 product: checks run in Studio") until the base system lands, instead of 27 false blockers.
- IMPLEMENTS-* / VIEW-COVERAGE need the app link of a product; recommend a row of its own after the base system.
