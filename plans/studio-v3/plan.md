# Studio v3

Studio v2 is stopped: its autonomous designer loop split a product into many separate sketches and produced
duplicate parts (Hörbar rehearsals 12–15: 2–5 episode parts per run), while a plain code agent on the same brief
built one clean part system (scratchpad experiments, 16.12.). v3 is a new app; it copies only v2's technical
base (rendering, SDK link, `.ethlete/design` folder format) and changes the build method.

## Decisions (Tom, 16.12.)

- v2 is not developed further. Its CI job goes now (B1746), the uncommitted B1730 files are discarded,
  `apps/studio-v2` is deleted once v3 part 1 works; until then v2 is reference for the technical base only.
- Build method: every slice ends in something Tom clicks through in v3 himself, the size of one prototype step
  (e.g. "pick colours with live preview"). Built only while Tom is present; Tom accepts a slice before the next
  starts. No unattended feature builds, no builder session pair.
- The human flow is guided step by step with a recommendation per step, never a one-shot dump. Start cases
  (nothing / has a logo / Figma migration) all converge on foundations: logo, colours, font, spacing, icons.
- `parts.md`-style system overviews are agent-internal, not shown to the human.
- No agent bloat in the UI: no "new / reused / on mobile" text; the design shows it.
- Responsive: preview shows desktop and phone side by side by default, free width as second mode. Nothing may
  vanish on a width without a replacement unless the agent marks the omission with a reason; a tool check flags
  unmarked omissions; the only route to a page or action may never vanish.
- Variants: all listed directly (suggestion marked), grouped by round with the round's note as heading, older
  rounds collapsed; "continue from X" and "don't like any" (free text) start the next round.
- Comments belong in every flow: a pin captures part, section, dataset and width; the agent answers with a
  variant round of the part.
- "Where is it used" is a find-usages list from an index (counts per app/page), never renders pages; one page
  renders on click.
- API data needs a visible sample-data mechanic with edge-case datasets (loading, empty, error).

## Prototypes (flow reference; details do not matter)

1. Guided start, case 1: https://claude.ai/artifact/XmEHMTf6xYRXMTGowpVJsd
2. Start page (full draft first, then section by section): https://claude.ai/artifact/32chW2TAjHy9cUGNNkEz32
3. Changes (rounds, replace, reorder, part board with states, sample data, comments):
   https://claude.ai/artifact/GC5bBwUDC1GNSuRAVSWRMC

## Open

- Scope of the first v3 version. Recommendation: case 1 end to end (prototype parts 1 → 2 → 3, incl. board,
  sample data, comments); later: live editing on the board, find-usages, start cases "has a logo" and "Figma".

## Tom's UI/UX feedback

Tom gives feedback on Studio UI/UX that bothers him; each point lands here and feeds the v3 slices.
