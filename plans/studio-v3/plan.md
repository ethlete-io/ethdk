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
- v3's UI is designed fresh: neither v1 (`apps/ethlete-studio`) nor v2 is a UI reference; the three
  prototypes below fix the flow only, never the look. Only the v1 logo stays (`shell-logo`).
- Built straight in code as `apps/studio-v3`: Electron + Angular, SDK components wherever they fit (et-button,
  fields, overlays); the look comes from SDK theming. No more HTML prototypes for v3.
- `parts.md`-style system overviews are agent-internal, not shown to the human.
- No agent bloat in the UI: no "new / reused / on mobile" text; the design shows it.
- Responsive: preview shows desktop and phone side by side by default, free width as second mode. Nothing may
  vanish on a width without a replacement unless the agent marks the omission with a reason; a tool check flags
  unmarked omissions; the only route to a page or action may never vanish.
- Variants: all listed directly (suggestion marked), grouped by round with the round's note as heading, older
  rounds collapsed; "continue from X" and "don't like any" (free text) start the next round.
- First version: case 1 (nothing exists) end to end: prototype parts 1 → 2 → 3, incl. part board, sample data
  and comments. Later: live editing on the board, find-usages, start cases "has a logo" and "Figma migration".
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

## First slice

App opens in an Electron window with the v1 logo; "New product" starts step 1 of the guided start (case 1):
one decision in the middle with a recommendation, live brand preview on the right. B1746 (drop v2 CI) goes first.

## Tom's UI/UX feedback

Tom gives feedback on Studio UI/UX that bothers him; each point lands here and feeds the v3 slices.
