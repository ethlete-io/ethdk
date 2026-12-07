# Studio v2 plan

Tom stopped B1259 and the old Studio on 07.12. (full stop). This plan replaces it. Decisions below are Tom's (07.12.);
an open point is marked OPEN.

## Decided

- New app in the repo. The old Studio app and `libs/studio` are frozen: no fixes, no features, kept only to look things up.
- Look: copy only the components of the old app that flow 01 needs, file by file. No import from the old app or lib.
- Variants are real Angular components, rendered live in the app. No headless Chromium, no shots, no checker in the MVP.
- Data: the existing `.ethlete/design` sketch folder format stays.
- The agent never has to obey a text rule for a rule that matters. The tool creates each direction as a fixed Angular
  component; the agent fills template and styles. A variant imports only `@ethlete/components`, the product's merged
  parts and its sample data; anything else is a compile error shown in the cell. "Bereit" is a tool action that refuses
  on a compile or lint error (for example a hardcoded colour). Lint runs only on "bereit", never in the background.
  The compiler path must be fast; use Rust (Tauri side).
- Tom sees the agent's progress as plain steps ("zeichnet a", "fixt Fehler in a", "baut Feedback ein", "startet Runde
  2"), never compiler errors.
- MVP = flow 01 only (`plans/studio/b1259/flows/01-neuer-part.html`): create, 3 directions, note, new round, pick, merge.
  If flow 01 does not work, rethink.
- The flow prototypes specify the flow only. No pixel, colour, layout or word from them goes into the UI.
- MVP test cases, tomflix (`/home/tom/dev/tomflix-clean`), bottom-up, each needs only the SDK and the case before it:
  1. Farben (foundation), 2. Filmkarte (component: poster, title, year, rating), 3. Kopfleiste (element: logo,
     navigation, search). No pages. After Tom himself confirms tomflix, one more product case of a different kind.
- Tests: one e2e that plays the tomflix cases through flow 01 in the real app with a fake agent that writes fixed
  files. Unit tests only for real logic. Red e2e = no commit.
- The old Studio e2e shards leave CI while the old Studio is frozen; the files stay.
- Work: the builder first proves live rendering (max 1 h). Then builder = backend, one Codex agent = app side (a Claude
  agent when Codex is idle).

## OPEN

- Compiler path in Rust: what exactly runs where.
- How the tool stays free of Studio-only and tomflix-only features, and what happens when one slips in anyway.
- How the setup survives agents (doc included) that ignore an instruction.
- The second product case.
