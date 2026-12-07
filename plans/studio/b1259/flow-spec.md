# B1259 sketch flow spec

Tom walked and accepted all ten prototypes in `flows/` on 06.12. Open `flows/NN-*.html?step=N` in a browser; the dots
are the steps. `NN-*.src.html` + `shell.css` + `engine.js` are the sources, `python3 flows/build.py NN-x.src.html`
inlines them. The prototypes are the spec where this text is short: each step is a state Studio must reach.
They specify the flow only, never the look: colours, layout, controls and wording in them are placeholders. Studio's look
and feel is not decided yet (Tom 06.12.); build the behaviour in the current Studio UI and copy nothing visual from them.

Each rule below becomes a test with a one-sentence comment. Until a rule is built, pick/approve/merge stay as they are;
the old mechanism is removed, not patched.

## Remove first

- The sub-sketch-on-pick mechanism (67b7064474, a30bfbaa15, 8d5eb9a33e, fb82e5259f) and the approve route.

## Lifecycle (flows 01, 02, 03)

- One click = one merge. Every merge is its own click, bottom-up.
- A sketch runs Erkunden (round 1 = exploration, 3 clearly different directions) → Ausarbeiten → Mergen.
- Iteration rounds: a note inside any sketch (on a round, a direction or a single cell) plus "Neue Runde".
- A sketch shows only the part, with real data.
- Every part is looked up in the SDK base (`.ethlete/design/sdk`) first. A general new part goes into the SDK. A gap in an
  SDK part is a change sketch on that SDK part, never a copy.
- Sub-sketches are created leaves-first; each is merged alone before the parent is worked out.
- Each sub-sketch starts with the look of the parent's picked direction; Tom picks "So ausarbeiten" or "Erst 3 Richtungen".
- Conditions (e.g. Update available, CLI changed) are off in the base case.
- Agent progress in the UI = progress bar + the agent's current status line.

## Worked view (flows 02, 07)

- A worked part is one render with switches. One axis is fanned out as rows (⇅); a matrix may fan a second axis as
  columns (⇆). ⇅/⇆ again returns to a single case. Two axes are the maximum; the rest stay switches.
- All combinations are rendered only by the checker, in the background. Impossible combinations are marked
  "kommt nicht vor" and not rendered.
- Each finding has "Zeigen", which sets the switches to its case.
- Switches are the component's real inputs (e.g. button: variant, size, iconAlignment, loading/progress, disabled,
  pressed, interaction state). Grouping: Grundform (the variant) / Bei jeder Variante / Farbe kommt vom Theme.
- Colour is never a variant. It comes from the theme: the SDK knows only theme types (default, error, success, warning,
  surface); names like `danger` belong to the app. The checker also renders every theme a consumer registers.
- Converting old drawings into switches is proven pixel-equal for every old drawing. A component the SDK ships
  separately (e.g. `et-icon-button`) becomes its own part.

Logic slices (track 1). Done = bite on a real part, commit named here.

- S1 a part declares its real inputs as switches and its impossible cases. S2 impossible combinations listed
  (1794796500). S3 the check refuses a theme name as colour (a12c2e7a00). S4 the check renders every switch case and
  theme (229efc9bf1). S6 button@switches sketch with colour cases by theme type, pairwise past 512 (b90be5fbfb,
  684899fe73). S7 every old drawing pixel-equal to its switch case, button 65/65 (7e7a7d8990). All done.
- S5 each check finding of a switch part carries its case as data (input -> value, theme type), so "Zeigen" (V3) can
  set the switches. Done: a finding on button@switches holds the assignment, and setting it reproduces the finding.
- S8 a component the SDK ships separately becomes its own part: `et-icon-button` -> components/icon-button, its cases
  leave button@switches. Done: both parts check clean and S7 stays pixel-equal for every moved drawing.
- S4c the data for widths: picks and notes per product width, stored per direction x width. Its UI is V5.

## Shared parts (flows 03, 04, 10)

- The part view shows real usages first.
- Before merge: only changed cases, label | vorher | nachher, unchanged cases listed as equal; every embedding page
  vorher/nachher. Pages have no own merge; they change with the part (tree: "ändert sich mit").
- Base changed under an open sketch: bereit → prüft, the checker re-renders. No finding = back to bereit by itself.
  A finding = the agent fixes it in the sketch, Tom sees vorher/nachher and clicks "Gesehen, wieder bereit".

## Widths (flows 05, 06)

- Pages are drawn at every product width (from the project's presets, else base). Notes per direction × width.
  Pick per width; the agent merges the picks into one direction.
- Worked page: "frei" = slider with breakpoint ticks; the checker sweeps widths.
- Container-query parts: widths are container widths from real embeddings; switch points belong to the part; size pin
  is a switch.

## Big pages (flow 08) - hard rule in the tool

- A page has exactly one drawing. Studio refuses a new drawing on a page (not a hint to the agent).
- A new case is either a switch value of the page or goes to the sub-part it changes (a case that only changes a
  badge is refused as page switch and goes to the badge part). Combinations live only in the checker.
- Migration of an existing page: the agent sorts every drawing into sub-part / switch value / checker only; sub-parts
  merge first; the merge view shows "Heute N Zeichnungen · Neu 1 Zeichnung, K Schalter" and where each went.

## Discard (flow 09)

- Verwerfen needs a reason (required field). The sub-sketch and its rounds are deleted, nothing merged.
- The reason stays as a note on the parent; the parent stops waiting and is redrawn without it.
- The agent proposes the next step from the SDK (e.g. `components/icon-button` instead of a new capsule) or
  "Ohne … weiter". Every later agent sees the reason.
