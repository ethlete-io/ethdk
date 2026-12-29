# Studio v3: changes on a finished page (prototype 3)

Prepared 17.12. night for Tom's next test. Prototype: https://claude.ai/artifact/GC5bBwUDC1GNSuRAVSWRMC
(Frischling). The flow fixes behaviour only, never the look.

## Why Tomflix looked like the toothpaste test

The section catalog in `page.mjs` / `agent-prompt.md` (header left/center, hero split/center/full, benefits
cards/list, products grid/row, newsletter inline/card, footer simple/cols) is the Frischling toothpaste
prototype's `SECS`/`OPTS` table, taken over one to one in B1792. Every product gets the toothpaste page's
skeleton. B1797 removes it.

## What the prototype asks for, and what v3 has (Codex gap read, 17.12.)

| Capability                                                                           | v3 today                                                                                                                                                            | Reuse                                                   |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Change mode after the walk                                                           | none: after the last section the agent says "fertig"; chat with a selected section works, but the canvas shows rounds only for `walk.current` (null after the walk) | explorer selection, Im Kontext                          |
| Open a section in the preview, rounds with "weiter an X" / "Nichts davon" + note     | partly: preview click selects the whole frame; "Nichts davon" sends without a note                                                                                  | section ids, desktop/phone round rendering, adopt by id |
| Replace a section by another kind                                                    | missing: rounds are validated against the current kind; adopt keeps the kind                                                                                        | single-choice chat UI with Eigene Antwort               |
| Move up/down, drop                                                                   | partly: drop via chat only; no controls; leftover rounds of a dropped section fail validation                                                                       | ordered `page.json`, id-keyed `walk.json`               |
| Part board (variants x states) + where used                                          | missing: page template uses SDK buttons directly, no part records or usage index                                                                                    | explorer highlight for the jump                         |
| Sample data with datasets (normal, one, many, long, no image, empty, loading, error) | missing: content is inline literal items                                                                                                                            | `sectionViewOf` render boundary                         |
| Comment pin -> round of the part, changes it everywhere                              | partly: pins carry frame, section name, coords, desktop/phone; no part id, dataset, width; agent answers with a round of the step                                   | pin hit-test, draft/send                                |

v2 reference for B1801/B1802 (in git before 91489082c2): `apps/studio-v2/server/product-assets.mts` (Fest vs Beispiel: `assets/` fixed
files vs `sample-data/media/` for API/CMS records), `product-samples.mts` + `sample-data/shapes.ts` + records
(`parts.json` binds part input -> shape, records, cases), edge states `definePart({ dataStates })` in
`libs/studio/design/define-part.ts`. Take the model (fixed vs sample, records with cases), not the code.

## Proposed slices (each one clickable step; Tom accepts before the next)

1. **C1 Free sections (B1797, B1799).** The agent composes each section from SDK components and the
   foundations instead of a catalog entry; round alternatives may change the kind. Rows run to the screen edge.
   Test: a new fifa.gg-like page (pill header, match list, carousel + news hero, competition cards, Twitch
   section, footer) and the Tomflix start page redrawn.
2. **C2 Change mode.** After the walk the page stays open for changes: click a section in the preview opens it,
   rounds as in the walk ("weiter an X" with note, "Nichts davon" with note), move up/down, drop, "Durch etwas
   anderes ersetzen" (agent proposes 3-4 sections that fit the brief, plus Eigene Antwort). Leftover rounds of a
   dropped section are ignored, not errors.
3. **C3 Sample data and assets (B1802, B1801).** Server content (Tomflix titles, matches, news) is sample
   records with a field list and switchable cases incl. loading, empty, error; images are Fest (product assets)
   or Beispiel (record media); placeholders visible as such and swappable by upload.
4. **C4 Comment -> part round.** A pin captures part, section, dataset and width; the agent answers with a round
   of that part, and adopting changes it on every section that uses it.
5. **C5 Part board + where used.** One part with variants x states, usage counts per page/section with a jump.
6. **B1800 Further pages** after the start page, built with C1-C3 in place.

## Order (Tom 17.12.)

Flows first: the changes flow is hardened on the current catalog before the catalog goes. C2 (change mode,
incl. replace by another catalog kind) runs first, then C4. C1, C3 and B1800 follow after the flows, as the
plan already says for B1797, B1799, B1801 and B1802. The night proposal (C1 first) was wrong.

Decided (Tom 17.12.): C2 starts now on Tomflix; C5 (part board) comes right after C4, still inside the flows,
with today's SDK buttons and cards as its parts.

Decided (Tom 17.12., Q1): "Erbt vom SDK" comes with C5 (row B1804). At create the product picks "Erbt vom SDK"
(default) or "Eigenständig", as in v1/v2. Parts show "geerbt" or "überschrieben"; overriding an inherited part
needs a reason (a C4 pin on an inherited part asks for it). With the SDK base the SDK rule set applies (surface vs
tint theming, theming tokens, et-button, surface ΔE); without it, it does not. v2 reference: plans/studio-v2/plan.md
"Base (Tom 11.12.)".

Decided (Tom 17.12., Q2/Q3): from v2's SDK-only rules v3 takes all but unused-sdk-import (lint covers it) and
the auto-listed unused SDK parts (a part exists only when used). B1804 with C5: base choice, geerbt/überschrieben
with reason, theming rules (sdk-theming, SURFACE-NAMES, CONTRAST; SURFACE-LEVELS went on 25.12.: surfaces should
stand apart, but the agent manages that itself, Tom). With C1 (B1797): markup rules
(drawn-button, bare-tag-hits-sdk, sdk-host, hand-built-control, sdk-rebuilds, installed `--et-*` vars only). Both as
agent prompt rules plus one lean check of the finished page; no ready gate, no rounds from findings. v2 source:
`libs/studio/src/lib/design/system/sdk-base.ts`, `apps/studio-v2/server/ready-checks.mts`.

Decided (Tom 17.12., Q5): one file is both the part records (C4) and the agent's parts plan; from C1 the agent
adds a new section's elements there and matches them to existing parts before it writes markup.
