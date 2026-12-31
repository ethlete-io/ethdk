# Studio v3

Studio v2 is stopped: its autonomous designer loop split a product into many separate sketches and produced
duplicate parts (Hörbar rehearsals 12–15: 2–5 episode parts per run), while a plain code agent on the same brief
built one clean part system (scratchpad experiments, 16.12.). v3 is a new app; it copies only v2's technical
base (rendering, SDK link, `.ethlete/design` folder format) and changes the build method.

## Principles

In [principles.md](principles.md), the only place for them. Every v3 feature is checked against them before it is built.

## Decisions (Tom, 16.12.)

- v2 is not developed further. Its CI job goes now (B1746), the uncommitted B1730 files are discarded,
  `apps/studio-v2` is deleted since 29.12. (91489082c2); git holds it.
- Build method: every slice ends in something Tom clicks through in v3 himself, the size of one prototype step
  (e.g. "pick colours with live preview"). Built only while Tom is present; Tom accepts a slice before the next
  starts. No unattended feature builds, no builder session pair.
- The human flow is guided step by step with a recommendation per step, never a one-shot dump. Start cases
  (nothing / has a logo / Figma migration) all converge on foundations: logo, colours, font, spacing, icons.
- v3's UI is designed fresh: neither v1 (`apps/ethlete-studio`) nor v2 is a UI reference; the three
  prototypes below fix the flow only, never the look. Only the v1 logo stays (`shell-logo`).
- Built straight in code as `apps/studio-v3`: Electron + Angular, SDK components wherever they fit (et-button,
  fields, overlays); the look comes from SDK theming. Styling is Tailwind utilities in templates, no component
  CSS files (saves agent tokens; Tom 16.12.).
- Performance is a first-class goal (Tom 16.12.): use Electron's native options wherever they pay off (native
  modules / Rust via napi or Wasm, worker threads, utility processes, offscreen rendering) for indexing,
  rendering, shots and checks; every perf claim is measured. No more HTML prototypes for v3.
- `parts.md`-style system overviews are agent-internal, not shown to the human.
- No agent bloat in the UI: no "new / reused / on mobile" text; the design shows it.
- Responsive: preview shows desktop and phone side by side by default, free width as second mode. Nothing may
  vanish on a width without a replacement unless the agent marks the omission with a reason; a tool check flags
  unmarked omissions; the only route to a page or action may never vanish.
- Variants: all listed directly (suggestion marked), grouped by round, headed "Runde N · <section name>" (the note stays in the chat; doc 18.12., B1858), older
  rounds collapsed; "continue from X" and "don't like any" (free text) start the next round.
- First version: case 1 (nothing exists) end to end: prototype parts 1 → 2 → 3, incl. part board, sample data
  and comments. Later: live editing on the board, find-usages, start cases "has a logo", "Figma migration" and "existing website" (Tom 17.12.).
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

## First slice: frame exploration (Tom 16.12.)

How the flows fit into one coherent UI is open, so v3 starts abstract: the empty app (Electron, Angular, SDK
components, v1 logo) with three clickable frame sketches and placeholder content (boxes and labels for start,
start page, changes), switched by a toggle. (a) Guided: project overview, each flow full screen step by step.
(b) Preview-centred: the big live preview always in the middle, flows, variants and comments in a side panel.
(c) Conversation-centred: a thread with the agent, each decision a card with a preview. Tom clicks all three
and names what works; the next round mixes them. No real agent, data or views yet.

## Slice 1: guided start, case 1 (start, questions, direction)

Inside frame (f): "Neues Produkt" opens the guided start of prototype 1, steps Start → Ein paar Fragen →
Richtung. Start offers the three cases, only "nothing exists" active. The questions and each step's
recommendation sit in a right-hand panel (Figma's properties side). Richtung shows three moods as variant frames
of a round on the canvas, each frame a sample site in that mood (SDK theming); pick by frame click, "übernehmen"
in the bottom toolbar, and the chosen mood becomes "Aktuell". Static data, no agent yet.

## Start page flow (prototype 2)

After Logo the guided start goes on to the start page. Model, decided by the doc session (technical): the agent
writes JSON only, as in every step; Studio renders. The page is `pages/start/page.json`: an ordered list of
sections, each `{ id, type, layout, content, why }`, `type` from a fixed catalog Studio renders with the adopted
foundations (header, hero, benefits, products, reviews, faq, newsletter, footer), `layout` one of the type's
layouts, `content` German sample copy from the brief, `why` one sentence. Sections the agent proposes to leave out
for now (e.g. reviews without real voices) are listed in the reply, not drawn. Real page: desktop + phone frame
pair.

- Slice A (draft, B1791): after Logo the agent writes the full draft in one turn; the explorer gets "Seiten" →
  "Startseite"; the canvas shows the page as desktop + phone; the chat says what it built and that the walk goes
  top to bottom next.
- Slice B (section walk, B1792, Tom 17.12.): replaced by "No section walk, on every page" (Tom 19.12., Q3 = A)
  below. Still valid: a section's alternatives are a round of that section alone (desktop + phone each); dropping
  or adding a section only through the chat, no buttons. The parts list (which parts are used where) comes with the components stage, once
  sections are built from real parts.

## Tom's UI/UX feedback

- Frame round 1 (16.12., e4a118ad40): none feels right. (b) preview-centred is closest (maybe biased by v1's
  sidebar), but has no way to navigate: no explorer, no way to another page. The tool must not be a strict
  linear story (inefficient); learning a tool is fine, but no Premiere/Maya-style complexity.
- Round 2 (16.12., 26f505f09f): anchor is Figma: designers know it, so its conventions should carry over. (e)'s
  canvas is interesting, but not everything in one canvas: at fifa.gg scale it would crash, and working on a
  button wants focus, not the whole product around it. Hunting for the frame to click before setting
  something is clunky.
- Round 3 (16.12., d01999a1d2): (f) is the direction. Unclear: why round 2 frames are small and what the frames
  above them are; what "Variante A/B/C" in the panel are (not visible on the canvas). Explorer: back to a tree.
  Pick a variant by clicking its frame; the merge button sits in a bottom-centred toolbar, which also holds the
  comment mode etc.; canvas controls bottom right. "Gefällt mir alles nicht" can live on the canvas. The
  "Nächster Schritt" line goes too.
- Round 4 (16.12., 507fb9bc6e, ec9e015de3): good enough to start real work; (f) round 4 is the frame. The wide
  Startseite at 22% zoom and the truncated phone chips are not judged yet.
- Slice 1 (16.12., d0f322cdda): clicked through. The questions in "Ein paar Fragen" should allow several
  answers (multiple choice).
- Next (Tom 16.12.): Richtung's mood frames readable (now 37% zoom, tiny text) and desktop + phone side by side,
  as the responsive decision says; then step "Farben".
- Slice 2 (16.12., 875ad6fd4b): Richtung is a direction, not a real page, so a phone frame makes no sense
  there. Desktop + phone pairs only for real pages; directions, foundations, parts and the guided start show
  one frame.
- Guided start (16.12.): too much jumping left (steps) ↔ right (panel) ↔ canvas; "Neues Produkt" probably wants
  a wizard later. The agent chat should come in now, not later.
- Agent chat (Tom 16.12.): the chat replaces the right-hand panel; the guided steps become agent messages with
  answer chips inline, the left step list stays as progress (the chat is the wizard; a full-screen wizard only
  if the jumping still bothers). Real agent from the first chat slice: Tom's OK for model calls from the v3
  chat; it runs `claude` with `CLAUDE_CONFIG_DIR=$HOME/.claude-second` (Tom's `claude2` account) in the
  product's `.ethlete/design`. Order: readable desktop + phone frames first, then the chat.
- Real data only (Tom 16.12., leaving): build the chat while he is away so he can test the whole flow with
  real dynamic data when back; testing with fake data makes no sense, so the fake data goes (Laufclub tree,
  fixed products, the three fixed moods, the Frischling sample). Products come from an opened project folder;
  the agent asks the questions, proposes the directions and writes the results into the product folder.
- Agent tone (Tom 16.12.): serious and factual. No praise or enthusiasm about the idea ("klingt toll"), no
  exclamation marks, no small talk; say what was done and what comes next.
- No UI polish yet (Tom 16.12.): the current v3 UI is a placeholder and will be replaced; no slices or
  questions on layout details (spacing, overlap, alignment). The bottom toolbar stays centred. Answered question
  block: collapses to one line with the picked answers, no repeated user bubble (Q1 ok).
- Foundations in one go (Tom 16.12.): Tom tests the whole foundation setup of case 1 in one run, not step by
  step. The slices Richtung → Farben → Schrift → Abstände → Icons → Logo are built one after the other without
  his click-through in between; each still ends with a shot the doc session judges. Every step: the agent
  proposes with a recommendation in the chat, the canvas shows the live result on the chosen direction, the
  result lands in the product's foundations. Then Tom clicks the whole flow at once.
- Agent context (Tom 16.12.): each step starts a fresh agent that reads only the brief and the adopted
  foundations from the product folder (handoff/resume style); anything discussed but not in a file, the agent
  writes as a short note into the product at the end of a step. No single agent process across all steps.
- Foundations run (Tom 16.12., B1766): clicked through Start → Logo. "Gefällt mir alles nicht" goes (the chat
  does that). After Übernehmen he expected the rounds and rejected variants to vanish. Abstände lacked the
  prototype's two sliders (direct control instead of one of three); fine for now, belongs to live editing later.
  Decided: the tile goes; above the chat input the agent writes 2-4 reply chips per round, a click sends it at
  once (Tom 16.12. after B1780, was: only fills the input; B1783). After Übernehmen the canvas shows only the adopted result; rounds stay as files in the product
  folder, not shown in Studio for now, the agent can go back to them on request.
- Canvas logic (Tom 16.12.): v1's canvas logic (apps/ethlete-studio) is mature; reuse it where it fits
  (zoom, label spacing, layout). This is logic, not look: v1 stays no UI reference.

Tom gives feedback on Studio UI/UX that bothers him; each point lands here and feeds the v3 slices.

- Reply chips (Tom 16.12., after B1774): Studio always shows a fixed first chip "Nichts davon" (short, so more
  chips fit on the line); the agent adds 1-3 chips about the step's dimension only; no approval chips ("Passt
  so": Übernehmen does that) and nothing about the sample site's copy (B1779).
- Explorer (Tom 16.12.): the left step list goes; the left side is an explorer tree: Foundations (Farben,
  Schrift, Abstände, Icons, Logo), later components and pages. During setup the foundation nodes fill one by
  one (that is the progress); a click on a finished node shows its Aktuell on the sample site, "Daran
  weiterarbeiten" starts a new round there (B1780).
- Explorer groups (Tom 19.12., Q1): the tree gets "Teile", "Bilder" and "Daten" under the product, beside
  Foundations and Seiten; a click opens that board view; the "Teile" button in the toolbar goes (B1875).
- Question choice (Tom 16.12., test after B1780): "Wer soll die Seite nutzen?" was multiple choice although
  "Nur ich selbst" excludes the other answers, and two options carried "Empfehlung". Multiple choice only when
  every option combines with the others; otherwise single choice or reworded options (B1781).
- Own answer last (Tom 16.12.): "Eigene Antwort" is always the last option, right above its text field;
  "Weiß ich nicht, empfiehl mir was" sits above it and clears the other choices in multiple choice (B1782).
- Chip click sends (Tom 16.12.): a reply chip click sends its text to the agent at once, also "Nichts
  davon"; it no longer only fills the input (B1783).
- Studio actions in the chat (Tom 16.12.): messages Studio writes on an action (adopt, "Daran weiterarbeiten")
  show as a muted centred event line, not as Tom's bubble; typed text and chip clicks stay bubbles (B1784).
- Foundation screens (Tom 16.12., test after B1780): every foundation step shows the same sample site, and an
  earlier step's Aktuell shows older state (Icons still has the temporary logo from before Logo). The Logo step
  shows the whole site frame, which is impractical. Better: a dedicated screen per foundation; a logo is also
  more than a word mark (same for the other foundations). Tom: maybe fine for now; priority is reaching the
  next flows (prototype 2, start page). Decided (Tom 16.12.): dedicated foundation screens come later, as the next foundations
  stage (they also end the stale Aktuell). Next: the five test rows B1781-B1786 without acceptance in between,
  then the start page flow of prototype 2 (full draft first, then section by section), with Tom present.
  Tom 23.12.: this stands, do not ask again. The fixed sample page (link bar, heading with button, three boxes) goes; no
  sample page drawn by the agent replaces it. Built after group 2 (B2029).
- Start question (Tom 16.12.): "Was hast du schon?" (Figma, logo, nothing) offers "Weiß ich nicht, empfiehl
  mir was"; that makes no sense there, "Noch nichts" covers it. The don't-know option only where a
  recommendation can answer the question (B1786).
- Continue without direction (Tom 16.12.): "Daran weiterarbeiten" on the adopted logo made new variants without
  context. The agent may always ask back instead of building something wild-west style. Decided (Tom 16.12.): the
  button goes; click the finished node and write the change in the chat; the chat shows which frame is in
  context (above the input); a request without direction gets a question with chips, not a round (B1788).
- Comments (Tom 16.12.): a handled comment's pin came back on the adopted logo (B1789). Comments should be
  collected and sent together: with one send per comment the agent starts building at the first one, though
  Tom wants to note several things on a screen. Decided: a comment is a draft with its pin (editable,
  deletable) and starts nothing; the chat's send button sends all drafts plus the input text in one message,
  labelled e.g. "3 Kommentare senden"; with drafts the input may be empty (B1790).
- Recommendation only on choices (Tom 17.12.): "Was hast du schon?" marked "Noch nichts" as Empfehlung, which
  is nonsense: a question about facts (what exists, who the person is) gets no recommendation; only questions of
  taste or decision do (B1794).
- Existing website (Tom 17.12.): "Was hast du schon?" also offers "Eine bestehende Website"; like logo and Figma
  it starts from scratch for now, the case itself comes later (B1794).
- Light or dark (Tom 17.12.): the question offered only Dunkel/Hell; "Beides" (both, with a switch) is missing.
  The same question had no "Eigene Antwort" although B1782 puts it last on every question (B1795).
- No taste rules in Studio checks (Tom 17.12.): found when "Buttons voll rund" + "Karten eckiger" failed on an
  invented radius order in spacing.mjs. Do not fix that one case (the step gets rebuilt soon): a step's checks
  reject only what cannot render (missing value, broken unit), never an order, cap or pairing the person did
  not ask for (B1796). Studio limits must not become design advice to the person.
- No fixed section catalog (Tom 17.12.): every product got the same header/hero/cards/list/footer, so Tomflix
  looked like the toothpaste test. The 8 hard-coded section types with 2-3 layouts each go: the agent builds the
  sections a page needs. Test case: a fifa.gg public start page (floating pill header, a pill with a match list
  below it, carousel + short news hero, next-up competition cards with matches, latest news, a competition section
  with a Twitch stream, footer). Fine for now while the general flow is hardened; built after that (B1797).
- Pin on the phone frame (Tom 17.12., Startseite Runde 1 Produkte): a comment placed on a variant's Mobil frame
  showed its pin on the desktop frame of the same variant. A pin stays on the frame it was placed on (B1798).
- Row bleeds to the screen edge (Tom 17.12., Mobil Produkte): the horizontal row is cut by the section's padding;
  it scrolls to the screen edge, first item aligned with the content (B1799; after the flows, with B1797). The agent answered the comment
  with "Studio legt den Anschnitt fest, keine neue Runde": a wish the catalog cannot express is a Studio gap, one
  more case for B1797.
- Pages after the start page (Tom 17.12.): after "Die Startseite ist fertig." Tom asked for the library page; the
  agent said other pages are not part of the guided start. After the start page the person can ask for any
  further page in the chat, built section by section like the start page on the adopted foundations (B1800).
- Assets (Tom 17.12., raised before): designing Tomflix needs images (covers, posters, stream stills). The page
  uses placeholder assets until real ones exist, with the production vs placeholder/dummy split Studio v2 had;
  the person sees which is which and can swap a placeholder for a real asset. After the flows, with B1797 (B1801).
- Ask for pictures (Tom 22.12., B2023): when pictures matter for the next design and the product has none, the designer agent
  asks for them, so the person adds them in the natural flow. Today the only way in is swapping one placeholder at a time
  in Teile (`swapImage`, B1801). Q1 ok: asked once right before the start page, on a further page only when it needs new
  pictures; the person may drop files or a folder into the chat at any time. Q2 ok: "Ohne Bilder weiter" starts at
  once with neutral labelled placeholders in the right aspect, never coloured gradients.
  Found 22.12. (B2022s3b4): on a split page a missing picture is a coloured gradient without its drawn label
  (`pictureOf` in studio-media-markup.mjs emits a plain `<img>`); B2023b fixes both, with placeholder-label.test.mjs
  moved to a split page.
  Tom 23.12. (Q1 ok): built before his next test. Slices: neutral labelled placeholders, drop into the chat, the question.
- Designs can draw (Tom 24.12.): all test designs put their weight on pictures as assets, never on large signs of their own or
  illustrations. Not every design needs one, but the capacity must exist. Doc: a capacity in the prompt and the format, no rule
  or count that asks for drawings; the picture question is only for what must be a real photo. Built in slice il1 (B2027).
  Tom 24.12.: a test case for it is a League of Legends fan page (copper, oxidised copper, hextech art deco) with a simple champion
  library. A test product only, run once after il1 (il2); its pictures stay outside the repository.
- General, not Tomflix (Tom 22.12., "roter Alarm", "das ist illegal"): Tomflix is only one test product. No wording, field, picture
  kind, question, example or assignment rule in a prompt, format or code of Studio may come from it. Which pictures matter, what they
  are called and what they belong to, the agent derives from this product's brief (a shop, a craftsman, a club and
  a tool all differ, and some products need none). A slice is proven on several unlike products, never on Tomflix alone.
- Dummy data (Tom 17.12.): content that later comes from a server (match lists, news, titles in the library) is
  placeholder data in the design, with the dummy-data system Studio v2 had: marked as server data, swappable for
  real data later, never presented as fixed copy. After the flows, with B1797 and B1801 (B1802).
- Thinking label (Tom 19.12., Q1; B1868): the chat shows a label that grows with duration and token estimate,
  then the duration; never the thinking text.

## Explorer (Tom 23.12., Q1 to Q3 ok with changes; replaces every earlier explorer decision that differs)

Built in slices, each one step to click. Closes G9, G29, G30, G32.

1. **Sections, like the VS Code sidebar.** The explorer is a stack of sections: Foundations, Seiten, Komponenten, Daten,
   "Aufbau", and on demand "Eingaben" and "Verwendet". Each has a head, folds, scrolls on its own and is resized by dragging the
   border between two. Studio remembers height and folded state per product. A section without an entry is not shown.
2. **"Aufbau"** is a section of its own, no longer under the page row. It shows what stands on the canvas (a page or a component
   opened alone), for one device: the one clicked last, with a switch Desktop / Mobil in its head.
3. **Rows.** A nameless box is no row, its children take its place. A repeat is one row with its count and lists its entries by
   their own words. A component on a page is a leaf: a click inside it marks the whole component; its inside is seen by opening it.
4. **Open follows the mark.** Start: the page's sections only. A mark opens the way to its row and closes the way the mark
   before had opened; what the person opened by hand stays.
5. **Every row in "Komponenten" opens a component screen, SDK components too** (Button, Menu); a click there never only marks
   things on a page. An SDK component's screen shows it the way the product uses it, each different use once. SDK rows carry
   an icon of their own.
6. **"Eingaben" and "Verwendet" are extra sections below "Aufbau"** and never replace it. They appear only while a component is
   open and go when it closes. "Eingaben": fields from the component's own inputs, a trial that writes no file, "Zurücksetzen".
   "Verwendet": its places; a click opens the page with the place marked.
7. **No Desktop / Mobil distinction for components**, no device mark in "Komponenten": a component is one thing for both sizes.
   Only the switch at "Aufbau" knows the device.

## Wishes instead of a page list (Tom 25.12., Q1 ok; test 14, H26 and H27; replaces the page list of B1879-4b)

Built after test 14. The brief keeps what people want to do in the product, not a list of further pages. Where something lives is a
design decision of the agent like every other; Studio names no form for it and has no rule about it. After each step the agent
records which wishes are met, and "Womit wollen wir weitermachen?" offers the open ones. Studio compares no page names.

## What opens belongs to the part that opens it (Tom 25.12., Q1 ok; test 14, H29 and H31)

Built after test 14, with the wishes above. What a person opens is a row of its own in "Aufbau", under the part that opens it.
Marking the row shows the frame with it opened, and a round about it is drawn opened, over
the whole page and never cropped to its owner (H33). It holds for everything that opens; Studio
names no kinds. A page that was never picked goes when its wish is met elsewhere, with undo. A new round is always
shown: when it lands at another place than the one on the canvas, the canvas goes there or the chat names the place as a link.

## Open variants have a place (Tom 25.12. 23:49, Q3 ok; test 14, H31 and H47)

- A click on the empty canvas clears only the mark. The variants on the canvas stay until the person opens something else.
- Marking a section, also one of "Aktuell", is no opening: the open variants of the page stay (Tom 26.12., Q1 ok; H73).
- In "Aufbau" the open variants are a row of their own under the part they are for; a click on it shows them.
- In "Seiten" a page shows that variants are open on it, also while another page is open.
- The row and the sign go when the variants are picked or discarded. The link in the chat (above) comes as well.

When the page changes while variants are open (Tom 25.12. 23:52, Q4 ok; H48), without a question or a warning:

- Something else on the page: the variants show it at once.
- The same part: the agent works the change into each open variant too, so a pick loses nothing.
- The part is gone: its open variants go with it; undo brings both back.

## Inspector (Tom 25.12., Q1 and Q2 ok; test 14, H25)

Built after test 14, in two steps. A plain click stays as it is: it marks the whole component.

1. **Ctrl + hover and Ctrl + click.** Ctrl + hover outlines the innermost element under the pointer and shows its name and size.
   Ctrl + click marks its row in "Aufbau", opens the way to it and makes it the context of the chat. Inside a component, the
   component's row unfolds in place on the page and folds again with the next mark; this is the one exception to "Explorer" rule 3.
   Ctrl + wheel stays zoom.
2. **Values, read only.** A small field at the marked element shows type, colour and spacing by the names of the product's
   foundations, not raw numbers. Changes still go through the chat.

Doc decisions (25.12., told to Tom): a page being operated keeps every click; a value without a foundation name shows
"eigener Wert" without a number; Ctrl + click on a draft picks the draft as today.

## Agent choice (B1836, Tom 18.12.)

- Today the agent is fixed to `claude` with `CLAUDE_CONFIG_DIR=~/.claude-second` (studio-ipc.mjs:618). That folder is a
  case of Tom's machine and leaves the code. Default: plain `claude` with the user's environment and the CLI's default
  model; `CLAUDE_CONFIG_DIR` is set only when the person gives a path.
- One setting per machine, not per project: `studio-v3-agent.json` in Electron `userData`, owned by main, get/set over
  IPC. "Agent-Einstellungen" in the sidebar header, reachable before a project is open: CLI (Claude Code or Codex),
  model per CLI (optional), config folder (Claude only, optional). A change applies to the next turn.
- Codex runs through an adapter onto the same events as stream-json (`text`, `thinking`, `tool`, `tool-result`,
  `turn-end`) with the same agent instructions: one `codex exec --json` per send, `resume <thread>` after; a file
  change maps to Write/Edit so a new product still binds. Resume ids are scoped by product, step, CLI and account.
- "Nicht angemeldet" names the chosen CLI and its login command (`/login` in claude, `codex login`), no fixed path.
- Slices: (1) Claude defaults and the settings UI, `~/.claude-second` gone; (2) Codex transport and parser from a
  captured real JSONL fixture, then the selector turns Codex on; (3) resume and product binding across a CLI or
  account switch, chat history kept. Groundwork: agent-results/codex-b1836-groundwork.md.

## Free sections (B1797, Tom 17./18.12.)

- The 8 section types, their layouts, `SECTION_NAMES` and slot-based part naming go. A section is
  `{id, name, purpose, why, html, css}`, written by the agent; a round alternative carries a whole section body.
  Every section has a readable name from the agent; the id never shows in the UI (also fixes B1839's labels).
- Studio parses the markup into supported elements plus references (`<studio-part ref="…">`, logo, icons, media) and
  renders it with its own Angular renderer and real SDK hosts; scripts and arbitrary URLs are refused; CSS is scoped
  to the section in its frame, with container queries and the foundation tokens. A section controls its gutters, so
  a row can run to the screen edge with the first item aligned (B1799).
- Parts are named records in `parts.json` the agent plans and reuses; usage counts come from the parsed tree, one per
  rendered occurrence; a pin hits the innermost part host (`data-part-id`), else the section. A part round can change
  radius, icon and border of a part through its SDK variables (B1840).
- SDK products get the v2 markup rules (drawn button, bare SDK-equivalent tag, missing SDK host, rebuilds, unknown
  `--et-*`) as a lean finished-page check, no Ready gate (B1804's markup part).
- Walk, replace, move, drop, rounds and adoption keep their flow; only the payload changes. Old fixtures and Tom's demo
  products are reseeded in the new format (no migration, v3 has no users).
- Slices, each clickable: (1) render and walk a fixture page (floating pill header, match list); (2) Teile and pins on
  shared parts across sections; (3) change a finished page (replace, Nichts davon, move, drop); (4) agent authoring
  plus SDK markup checks on both product bases; (5) acceptance: the fifa.gg start page brief in an original design,
  and Tomflix from its own brief. Groundwork: agent-results/codex-b1797-groundwork.md.
- The old catalog stays until slice 4 switches agent authoring to the new format, then it is deleted; nothing new
  builds on it (doc 18.12.).
- Canvas isolation (Tom 19.12., Q1 = A; B1871): ONE iframe for the whole canvas, a small Angular app of its own
  with the SDK styles and the product's foundations, bridged to Studio for zoom, selection, pins and keys. Never one
  iframe per frame (v1 had big problems with that). The page inherits nothing from Studio's UI text (`html
{ font-size: 62.5% }`, fixed body line-height). Rule "Frame = Viewport": sections use `@container` and
  `cqw`/`cqh`, never width `@media` or `vw`/`vh`; a frame has containment so `position: fixed` stays inside it; the
  finished-page check flags width `@media` and `vw`/`vh`. Each frame gets its own `provideBreakpointObserver`
  (libs/core/src/lib/providers/breakpoint-observer.ts:155) that answers from the frame width.
- Operate the design (Tom 19.12., Q2; B1876): hover works on the canvas at all times; a "Bedienen" mode, started by a
  double click on a frame, lets the page scroll, click and move its carousel; Esc ends it; outside the mode a click
  selects as today (Figma "Present", v2 live frames B698). Builds on the canvas iframe.
- Selection is no layout (19.12., B1878): selecting a section and its server-data hint never change size or position.
- SDK hosts (Tom 19.12., B1797 part 5 finding): a free section uses the SDK component wherever the SDK has one
  (carousel, picture), not only `et-button` and `et-card`.
- Page layout is a choice (Tom 19.12., Q2 = A; B1879): every start page had the same top bar, bands and footer,
  because the page model is a top-to-bottom section list, a direction carries no layout and the draft has no
  alternative. The page model gets layout areas (top, side, floating, main, bottom) beside its sections; the first
  start-page draft comes as 2-3 whole pages with real content from the brief and clearly different layouts (e.g. a
  side bar, a floating pill, a classic top bar); the person picks one. Built after B1871 (floating parts need
  "Frame = Viewport").
- No section walk, on every page (Tom 19.12., Q3 = A; B1879): the picked page is adopted at once. The person refines
  only where they want: select a section, say what is wrong in the chat or a comment, and a round for that section
  alone follows; Studio keeps the layout and every other section unchanged by construction. The agent proposes no
  change unasked. A further page (B1800) comes the same way as 2-3 variants; doc assumption: the frame areas of the
  start page (navigation, top, bottom) hold on every page, so a further page's variants differ in its main area.

## Round quality (test-4, Tom 20.12.; B1945, B1946, B1948)

Test-4 showed three layout variants a person should never see: no shared grid, broken on the phone, weak design.
Findings are grouped into mechanisms, never single fixes (Tom 20.12.). Today `round-check.mjs` reads markup only; it
never renders. All three rows need the same new base, so they build on it in this order:

1. Rendered round check (B1946 base): after a worker writes its variant, Studio renders it headless in the canvas
   app at the desktop frame width and the mobile frame width and measures it. Findings go back to that worker in the
   same turn, as today's markup findings do; one repair, then the variant is shown with what remains. Never its own
   round or question (Principles).
2. Mobile (B1946): the rendered check reports horizontal overflow, text cut off (ellipsis, clamp, clipped box), a
   card or a header row below its minimum width, and a fixed/floating area that covers or clips content. Measured,
   not predicted: no Studio default for how anything looks on the phone.
3. Shared grid (B1945): the agent states the page's content frame (max width, side margin, section gap) once per
   variant, from the Abstände tokens; sections render inside it and may break out to the edge on purpose (a row to the
   screen edge, B1799). The rendered check reports a section whose content edge misses the frame edge without a
   breakout, and section gaps that are not a token. The frame values are the agent's, so brutalism stays possible;
   Studio only checks that the page keeps its own grid (Tom 20.12., Q2 ok: the agent states the frame, Studio checks
   it; no Studio content frame).
4. Design judgement (B1948, Tom Q1 yes): the worker gets a shot of its variant, desktop and mobile, from the same
   render, before it hands back, and may revise once. Its prompt asks it to judge the shot against the direction and
   brief, not against a rule list.

Slices (Tom 20.12., Q3 ok: start now): (1)+(2) one slice, proven on the test-4 recording (the mobile header and cards it reported); (3) next;
(4) last. Each costs worker time: the report names the added seconds per round (target: under 20 s per variant for
the render, the shot round within the worker's own turn).

- 20.12. Tom: the r2 run is not judged; Tom tests on fresh sessions (test-4 on). B1797 and B1800 close with their
  built parts; what a fresh run finds becomes new rows (test-4: B1945-B1949).

- 20.12. test-5 round 1 (Tom: "absolutes desaster", "unabhängig von den Bildern ging das gar nicht"): the three
  variants were one page three times (same sections, same order, hero = title-art box on a cover box), "Seitenleiste"
  without a sidebar, broken boxes on desktop and phone. Suspect (recording 2026-12-20T16-02-16Z-b5e9d79b): the main
  session wrote all three layout files itself, so steps 1-4 above never ran on Tom's path (B1958). A mechanism counts
  only once it runs on the person's real chat path, proven on a recording of it.
  Tom 20.12. ~17:50: "something in Studio pushes the agent to this; a plain Opus without guardrails asked for 3
  variants of my website would be worlds better." Measured: agent-prompt.md is 637 lines / 6,741 words with 51
  never/must/always lines; a variant is a 15-16 KB JSON file with CSS in strings; seitenleiste.json states "a glass
  sidebar holds navigation and genres", the rendered round shows an empty left column (Studio lost what the agent wrote).
  Tom 20.12. ~17:55: "totaler uninspirierter müll, 0 kreativität" (test-5 round 1).
  Tom 20.12. ~17:40: fix all of B1954-B1958 first, in any order; no retest before that.

- 20.12. Tom (Q1 B1961, "ja absolut. das was opus da gebaut hat ist kreativ."): the plain Opus baseline is the bar
  for a layout round (agent-results/b1961/variant-{a,b,c}.png: three different page ideas, real hierarchy, real
  images). Studio removes what stops the agent from reaching it; its checks stay for broken things (overflow,
  clipping, missing images), never for taste. Slices from the B1960 analysis, in order:
  (a) B1963 prompt cuts: agent-prompt.md, the brief-writing step, sdk-parts-prompt and layout-fan-out lose the rules
  that turn a round into a wireframe (fixed section list in the brief, "SDK parts for every button and card",
  "write each variant as soon as done", one-gutter alignment rule, the 3:1 title-art box, workers inheriting
  shared parts). Net effect: the prompt gets shorter. Proven by a real round on a copy of test-6, shots beside B1961.
  (b) B1964 renderer allowlists: @keyframes, inline SVG, <picture>, video in sections.
  (c) B1965 format: grouped data and a distinct lead item in a repeat; sibling variants compared rendered side by
  side (focal point, grouping, browsing pattern) instead of by JSON equality.
  B1959 (Studio loses the sidebar the agent wrote) after (a), re-measured on the new round.
- 20.12. Fable review (Tom: "gleich die sachen bitte mit fable ab"; agent-results/fable-b1963-review.md) corrects
  the order: the brief is not the brake (Opus got the identical brief; the section list is Tom's own answer). The
  prompt defines "different" as a different shell (regions/columns), so test-5 had 4+ byte-identical sections across
  variants. Bigger brakes than the JSON format: workers get Read/Glob/Grep only and emit the whole variant as one reply
  (Opus: Write/Edit, 49 turns); a closed vocabulary (16 icons without play/film/tv/search, no `style`, no lead item).
  New order: (0) B1967 ablation, Opus on the B1961 inputs writing Studio variant JSON with only the format section,
  then with the full prompt: decides format vs prompt+loop; (1) B1963 re-briefed (b1963b): "different" = page idea,
  cut the frame-edge/gap findings, no brief change, item 8 out; (2) B1959; (3) vocabulary (icons B1966, per-row value
  as a CSS custom property, own controls); (4) worker loop: each worker writes a scratch file per variant with
  Write/Edit, Studio converts it to today's JSON (picking, data binding, tokens, checks stay); (5) B1965 reduced to
  lead item + list; (6) variant-own parts, then B1964 reduced to @keyframes. The rendered sibling comparison is a taste
  gate and goes away. Success of each: a round Tom opens in Studio on a test-6 copy, with 0 byte-identical sections.
- 20.12. B1967 result (agent-results/b1967-result.md, shots b1967/run-{1,2}): Opus with B1961's tools (Read, Write,
  Edit, Glob) writing Studio variant JSON gives the same tame round with only the format section (run 1) and with the
  full prompt (run 2): all six variants open with the same Shawshank hero over stacked shelves; B1961's free HTML had
  three heroes and three page ideas. B1963's real round (80a99b4aac, 0 of 22 identical sections) looks the same. So the
  prompt rules and the worker loop are not the main brake; the variant format is. Step (4) as written (scratch file,
  converted to today's JSON) would not help on its own. Open for Tom: what the format gives up (Q in the doc session).
- 20.12. Tom (Q1 after B1967, "Ok" to A): a layout variant is a free HTML/CSS page, as in the Opus baseline. Studio
  checks only broken things (overflow, cut text, missing images, covered content on the phone), never taste. Doc
  decisions (technical): the worker writes one HTML file and one CSS file per variant with Write/Edit; each top-level
  part of the page carries `data-section="<id>"` so selecting, commenting and a later section round keep working;
  images come from the product's assets as today; the adopted foundations are offered as `--et-*` variables, not
  enforced. Breaking that page into parts and data happens only after the pick, in a later slice. Slice 1 (B1968):
  the layout round on Tom's real chat path makes 2-3 free pages, the canvas renders them desktop + phone, the pick
  adopts the page. This replaces B1964 and B1965 (format loosening); B1959 is re-measured on B1968's round.
  Tom 20.12.: breaking the picked page into parts must not change it visibly; no other components come out of it.
  The adopted free page stays the source of truth; the later slice extracts parts from its own markup and CSS (no
  redraw), and a shot diff of the page before and after must show no visible change, else the extraction is refused.
  Tom 20.12. (correction): the SDK is always the foundation, but nothing goes into the SDK just because the program
  wants it. Where the SDK has the thing (button, badge, carousel, picture, menu, field ...), the part uses that SDK
  component and reaches the page's look through the SDK's own API, by the AGENTS.md styling ladder: inputs, public
  `--et-*` variables, one product-wide rule, custom slots (e.g. a carousel with its own navigation), and headless
  only when the anatomy differs; never a rebuilt button, badge or carousel. A product-specific composition the SDK
  has no counterpart for (tomflix: the genre shelf card with stacked posters) is a valid new product component in
  the product, built from SDK pieces inside where they fit. The tier-3 default look is never enforced. The
  no-visible-change shot diff holds for every swap.
  Tom 20.12. (Q1-Q3 ok): extraction runs automatically right after the pick, without a question; every section
  becomes an element, every structure repeated at least twice on the page becomes a component, single buttons or
  texts are not lifted out; the explorer gets one list "Bausteine" under the page (name and where used, no extra
  text), each opens on its own, and a comment on a part counts for every place it is used.
  B1979 plan: agent-results/b1979-plan.md (5 slices). Tom 20.12. (Q1, Q2 ok): hero slides beyond the drawn one are
  filled from the product's data (checked for broken things only, no shot diff); a refused extraction is one short
  chat line and the page stays free. Tom 20.12. (Q1 ok): a Bausteine row shows the place only when the part is
  used on another page too; components show their use count ("Titelbild 3×"); rows stay single-line.
  Tom 20.12.: no more redrawing the start page for tests. His picked page in test-9 ("Kinosaal mit Auswahl", saved as
  ~/dev/studio-3-tests/ref-startseite) is the reference for the following topics; every retest starts from a fresh
  copy of it. So the planned "extraction also on product open for an adopted free page without Bausteine" is built
  next (it is how a retest re-runs the split without a new round).
- 20.12. Tom on b1968-run1 beside B1961: "sieht schon deutlich besser aus", but "wie die von frei Opus, nur durch
  die Bank weg schlechter. Überall visuelle kleinere Dinge, die im freien passen und im Studio eben nicht." Also all
  three Studio variants lead with the same title (B1961: three). B1969 measures which remaining input (model/effort,
  prompt, offered foundations, worker split, tools) causes the drop, by one-input ablation runs; the fix slice follows.
- 20.12. B1969 result (agent-results/b1969-result.md): the biggest gap is the root font size. Foundations are rem on a
  10px root; the free-page frame kept the 16px browser root, so a page with rem and no own 62.5% rule renders 1.6x too
  big (buehne). Opus with Studio's full prompt (ablation run 1) showed no drop, so the prompt is not the brake. Doc
  decision: a free page renders on the 10px root everywhere it is drawn or checked (B1969a). Smaller glitches (no left
  gutter, grids ending at 2/3 width, short sidebar, kicker on title art) and the same lead title: B1969b.
- 20.12. B1969b result (agent-results/b1969b-result.md): Studio's own share is the missing `body{margin:0}` in the
  free-page document (8px white edge) and the layout brief carrying only a structure, so each parallel worker leads
  with highlights row 0; one agent alone varies the lead. Doc decision (B1969c): the frame resets the body margin, and
  the brief gives each variant its own lead title, shown to every worker in the list of the other variants. Gutter and
  grid-width bugs are the pages' own CSS (B1961 has them too): left to the broken-things check, no prompt rule.
- 20.12. Tom on b1969-run1 (fixes in): "besser, aber wo ist die Kreativität hin?" B1961 c has ideas (5 highlights,
  Merkliste fan, ranked recommendations), B1961 a a really good hero; Studio's heroes look corporate (hard edge from the
  ambilight into the next section), then nearly only identical poster shelves. Same model and brief, so the suspects
  are Studio's split (planning turn reduces an idea to one sentence, one worker per variant) and the shot-repair turn.
  B1969e measures them by distinct section kinds per variant; the fix follows the measurement.
- 20.12. Tom: in b1969-run1 buehne the hero sits pushed up under the nav. A covered-frame check for it (B1969f) was
  stopped: "viel zu spezifisch", a single edge case (process.md rule). The general question is why the agent's own
  eye misses it and why the ideas thin out: B1969e. The per-variant `lead` field (5801afcb97) also predicts a layout
  (a lead title) against "Studio never predicts a layout"; it goes once B1969e names the general cause.
- 20.12. B1970 audit of the day's 77 commits (agent-results/b1970-result.md, verified against HEAD): two layout
  predictions remain, the `lead` field and agent-prompt.md's example skeleton "(header, hero, a shelf, the footer)"
  (matches the identical poster shelves); variant sessions still get the old section rules (no img/svg/style/vw/@media,
  sideways rows must be `carousel`/`scrollable`), contradicting free pages; the shot-repair prompt brings its own taste
  criteria. Proposed: revert `lead`, drop the skeleton example, drop the old section rules from free-page sessions;
  the split and repair turn wait for B1969e. Awaiting Tom's OK.
- 20.12. B1969e result (agent-results/b1969e-result.md, verified): distinct section kinds over 3 variants: B1961 19,
  one agent + Studio prompt 18, Studio 12, B1961 + planning turn and one worker per variant 11, plus repair turn 11.
  Cause: the planning turn (LAYOUT_BRIEF_INSTRUCTION) squeezes each idea into one `structure` sentence; the planner
  spends the variety on the first screen and writes "waagerechte Reihen in der Reihenfolge aus dem Brief" for the
  rest, which workers draw literally. The repair turn only polishes; it stays. Fix options for Tom (speed vs ideas):
  (a) one agent draws all variants, no planning turn (18 measured; slower, no parallel drawing); (b) keep parallel
  workers, drop the planning turn: each worker gets the full brief and invents its own page, the planner only names
  distinct directions without layout words (unmeasured). Recommendation: (a), measured, and it removes code.
- 20.12. Tom: both fix the problem and both make sense; (b) matters for later multi-model design (one model per
  variant, e.g. Opus a, another model b). Decision: build (b) now (B1972), after B1971; accept it when a proof round
  reaches the one-agent level (~18 distinct section kinds over 3 variants). The worker contract stays model-neutral so
  a later slice can hand each variant to another model.
- 20.12. B1971 3091275957 (lead revert, no skeleton, free pages skip section rules) and B1972 e603df5b46 in. B1972 proof
  ~/dev/studio-3-tests/b1972-run1: 16 distinct section kinds (B1961 19, old planner 12); first screens now differ.
  Remaining gap (suspect): parallel workers do not see each other's section forms, so the brief's groups become the
  same poster shelf in every variant; all three heroes also pick the same title. Awaiting Tom's verdict before a
  further slice. Tool row: the studio-v3 e2e tests default to port 4713, which a running Studio holds; they must take
  a free port (B1973).
- 20.12. Tom (test-8): while the layout round draws, the chat shows only "Zeichnet 3 Aufbauten · 7 s". Decision (Tom
  OK): under it one line per variant: its name and direction, and its state (zeichnet / prüft / fertig) with time. No
  per-variant tokens, no tool log (B1974).
- 20.12. Tom (test-8): two comments on the free-page variant Stöbern (Kopfzeile, Titelbild) are stored with sectionId
  and sectionY, but the canvas shows no pins on free-page frames (B1968b did not carry pins over): B1976.
- 20.12. Tom (test-8, round 2 after two comments): Studio shows a variant as soon as its html lands; the css follows
  a minute later, so the frame shows a raw unstyled page ("alles ist zerlegt"). A variant shows only once its html,
  css and json are all written; until then its frame keeps the previous state or a drawing placeholder (B1977).
- 20.12. B1976 7601a93ffd: pins show on free-page round frames (frameHoldsTarget matched no step-round frame). Open
  follow-up B1976b: openPinsOf derives a free-page pin's target from sectionId, so a later step round never counts as
  its answer; the pin stays open after the agent answered it.
- 20.12. Tom: show the token activity line ("Überlegt · 7 s · ↓ 750 Tokens", "Bearbeitet · …") only for the active
  turn; finished turns drop it (B1978). Lands only when Tom's test Studio is not running (renderer HMR).
- 20.12. Tom on icons: "eigene icons sind fine ... das sdk shipped ja sogar auch eigene icons ... sollte nicht die
- 20.12. Tom's verdict on B1972 (test-8): "der Look ist nun relativ gut"; plain Opus still had some better ideas, which
  may be natural variance. B1968/B1969 done; Tom merged a start page. The console "Blocked script execution" per
  srcdoc frame appears only when DevTools opens (Tom confirmed): DevTools probing the sandboxed frames, harmless (B1975
  closed, no change).
  einzige [Option] sein und auch nicht die kreativität beeinflussen". Today the Icons step offers only shipped icon
  libraries (agent-prompt.md "## Icons": `set` from a fixed list) and a variant may only use `<studio-icon>` names
  from the adopted set. Drawn icons become a first-class option: the Icons round may propose a drawn set (the agent
  draws SVGs in the direction's style) beside libraries, and a layout variant may draw an icon the set lacks.
  (B1966; inline SVG in sections comes with B1964.)

### Creativity scan 2 (Fable 21.12., agent-results/fable-creativity-2.md; Tom 21.12.)

- Q2 ok: a comment round may hold one variant when the comment asks for exactly one change; two or three only when
  the comment leaves a real choice.
- Q3 ok: the agent writes its own copy in the product's voice; hard facts (prices, names) stay from the brief only.
- Q4: model and effort stay the CLI default; Tom sets them in Studio's agent settings.
- Doc decisions (technical): first-screen shot at full size plus up to 3 re-render passes instead of one full-page
  look; the planner varies page ideas, not audience or feel; workers get a slim prompt, not the guided-start prompt;
  picture placeholders without image files. One row after B1979, not one row per finding.
- Q1 ok (Tom 21.12.): behaviour on a page comes from live SDK components, never the agent's own JS. Free pages
  (also composed ones after a split) render in the canvas Angular app like free sections, not as HTML in a nested
  sandboxed iframe (free-page-site.component.ts, free-page.ts), so `<studio-part>` works on a page. B1983, the next
  B1979 step before Tom's test.
- Tom 21.12. (correction of Q1 above): "behaviour only from the SDK" is as wrong as "components only from the SDK".
  Product-specific presentation logic belongs in the design.
- Tom 21.12. (decision): no own framework. Bausteine become real Angular standalone components (input/output, own
  presentation TS, SDK components, directives and utils where they fit), and free pages are Angular too; being
  Angular must not cost creativity. Studio's own template syntax (text props, flags B1994b, outputs) is not grown
  further; B1994b is dropped. No iframe per frame (decided before, refused again). First a feasibility check
  (B2002), then the rebuild slices.
- Tom 21.12. (constraint): the design stays in ONE iframe, the canvas iframe (B1871). The Angular pages and
  Bausteine render inside it; no rebuild slice moves the design out of it into Studio's own document.
- Tom 21.12. (decision): design components are styled with Tailwind utilities in their templates, as in v1 and v2;
  component CSS only where Tailwind cannot do it. Doc defaults: Tailwind v4 in the canvas generates the classes from
  the product's design folder; the agent writes ordinary breakpoints (`md:`), the slice-3 rewrite turns the generated
  media queries into frame container queries; the product's foundations (SDK theming colours, spacing base, fonts,
  radius) are the Tailwind theme; the canvas rem base stays 10px. Slice 3a below wires it; slice 6 and the layout
  round prompt ask for Tailwind.
- B2002 result (21.12., agent-results/b2002-result.md, b2002/point3.md, point5; Fable cross-check b2002x-result.md):
  GO-WITH-CONDITIONS from both. Facts: canvas.html is already a Vite entry with `@oxc-angular/vite`, no new compiler;
  120-124 ms cold per page, 11-52 ms per edit with state kept; 6 variants x 2 devices 36 MB. Hand-converted reference
  page and its split into input() Bausteine are pixel-equal to today's render (only `:root`/`body` moved). One real
  worker run compiled first try, 0 repair turns, 221 s vs 110-124 s today (one sample). All 19 existing agent pages
  compile unchanged as templates. The compiler is transpile-only: unknown element/input/member pass silently.
  Conditions (doc decision): Studio scaffolds each variant's TS and `imports`, the agent writes HTML+CSS and touches
  TS only for its own logic, `CUSTOM_ELEMENTS_SCHEMA` refused; import allowlist and a ban of window/document/parent/
  fetch in design TS; the design iframe gets its own origin or `sandbox` (same-origin today reaches all studioV3 IPC,
  an endless loop freezes the window); data-section/data-name/data-only stay in the rendered DOM; the B1983 revert
  layer stays. ~3,800 lines that read the design source (page.mjs sections, free-section*.ts, composed-page.mjs,
  extract.mjs) move to the rendered DOM or go; test-10 gates split quality.
- Q1 ok (Tom 21.12.): a design Baustein is a drawing in real Angular, not the product's component. The app takes
  its structure, inputs and CSS as the template through the `implements` link; app lint, tests and rules do not apply
  in the design.
  The step that hands a picked design to an app does not exist yet; it is planned after Tom's next test (Tom 24.12., Q2 ok).
  Rebuild slices (Q2 ok, Tom 21.12.: start with slice 1 = B2003):
  1. Spike (1 day): one fixture page as scaffolded component, 2 variants x 2 devices; cold/edit time, throw in one
     frame, `while(true)` in same-origin vs sandboxed vs cross-site iframe in Electron.
     B2003 spike done (agent-results/b2003-result.md, b2003/electron-measure.md, prototype.patch, scaffold/): cold
     45-47 ms median per frame, edits 21-31 ms, heap 65 -> 67 MB for 4 frames, same in every iframe setup. `for(;;)` in a
     same-origin canvas freezes the whole Studio window (1/100 shell ticks, 0 IPC); sandboxed, custom-protocol and
     localhost canvases get their own renderer process (100/100 ticks, IPC <= 1 ms) and a re-added iframe is ready in
     330-550 ms. Throws stay in their frame in every setup. Same-origin design code reaches parent.studioV3, the shell
     DOM and storage; the others block it. Every setup can read files under Vite fs.allow and postMessage the shell.
     Doc decision: build the one canvas iframe on a custom privileged protocol (`protocol.handle` -> net.fetch to Vite):
     full isolation, storage works, no CORS opening, ~+100 MB working set; sandbox alone needs CORS for origin null
     and has no storage. One canvas ApplicationRef, no app per frame.
  2. Loader + scaffold: per frame import `?t=`, createComponent, first detectChanges in try/catch, attachView; errors
     mapped to their frame (mount try/catch, per-frame handler, canvas ErrorHandler by variant folder); .ts via
     `studio:design-changed` with the plugin reload muted, .html/.css via native component update; unique class name
     and selector per variant (NG0912). Studio scaffolds the TS head and `imports` from the template
     (b2003/scaffold/scaffold.mjs, parseTemplate + SelectorMatcher), the agent owns the class body.
  3. `freePageCssOf` as a Vite transform on design CSS (scope per instance, @media -> @container, vh, vw).
     3a. Tailwind in the canvas for design templates (@source on the product design folder, product foundations as
     theme, generated CSS through the slice-3 rewrite); fixture variant in Tailwind only, parity shot.
  4. Safety: canvas on the custom protocol, canvas<->shell bridge on postMessage (canvas-bridge.ts,
     canvas-frames.component.ts:196-222, canvas.component.ts chooseFrame/revealSection/openComment become async,
     main.mjs guardNavigation lets the canvas origin in), heartbeat watchdog re-adds a hung iframe, every canvas
     message untrusted data, file-read fence (only project + SDK paths), import allowlist and globals ban in design TS.
  5. Free page as scaffolded component; section list and data-only from the rendered DOM; pins/marks/hit tests kept.
  6. SDK use: `<studio-part>` becomes the real SDK tag, generated `imports`, unknown elements refused before render.
  7. Data: `@for` over injected data sets, per-device rows by a frame provider, runtime asset resolver.
  8. Split into Angular Bausteine (input(), ng-content), pixel compare kept, findings on the rendered DOM.
  9. Section move/drop/replace and rounds on the split page's element list; further pages on the same model.
  10. A/B on 3 briefs vs today's path; then delete free-section*.ts and Studio's template syntax.
- Tom 21.12.: slices 5-7 run while he is away; 8 and 10 with him. Slice 4 safety is finished properly: every
  review row (own HMR socket/token, header allowlist, bridge rows) is built, not dropped. Codex builds slices too.
- Doc 21.12. (B2014n6): the canvas is a third-party frame of the shell, so its storage sits under the shell's site;
  `start()` clears the whole session's web storage (not cookies) per run. The shell therefore must not keep state in
  web storage; persist shell state through main. A canvas `dns-prefetch` link resolved a real host past the CSP, so
  the app runs with `host-resolver-rules` mapping every host but 127.0.0.1/localhost to NOTFOUND; the cost (no
  spellcheck dictionary download) is accepted, network work runs in main's Node or the agents.
- Doc 21.12. (slice 6 cut, agent-results/b2019a-result.md): "real SDK tag" means Studio expands `<studio-part ref>`
  into the SDK markup through the generator that writes the host branches, inputs bound at runtime from an injected
  parts provider; parts.json, part rounds, Teile and `data-part-id` keep working, a part-round pick needs no
  recompile. The agent writing SDK tags itself comes with slice 8. Runs: 6-1
  expander + provider (default tier), 6-2 headless tier, trigger shapes, part hit test, 6-3 unknown element/ref and
  role errors refused, 6-4 prompt (Angular template, Tailwind) with one real worker run in Tom's test. Slice 6 starts
  after B2016a3 lands; 6-1 owns one module of handled studio tags and injected tokens that slice 7 adds to.
- Doc 21.12. (slice 7 cut, agent-results/b2020a-result.md): "per-device rows" = a per-frame provider giving only
  `{device, width}`; both devices get the same rows and the template cuts them (`@for`/`slice`, Tailwind); no new
  data-set field. Runs: 7-1 `injectStudioData()`/`injectStudioFrame()` per frame with live row edits (beside 6-2),
  7-2 `studio-repeat`/`studio-field` -> `@for` on the Angular path (after 6-3), 7-3 runtime asset resolver (beside
  6-3), 7-4 prompt merged into 6-4.
- Doc 21.12. (B2021b): splitting a page into Bausteine refuses a page with Angular bindings ("Bausteine tragen nur
  festes HTML"); slice 8 revisits. An unoperated design frame takes no pointer input, like a free page (B2016g).
- Doc 21.12.: a `studio-part` on a free page outside every section (static or bound `data-section`) is refused like
  an unknown element (frame error + round-check finding), since every free page element belongs to a section.
- Status 21.12. evening: slice 5 done (B2016, pushed up to 79af4dbde5); 6-1, 6-2 (headless tier, triggers, part hit
  test, studio-icon/-logo) and 7-1, 7-3 committed; 6-3 refusal module landed, wiring runs (B2019m); Codex review
  R1221 fixes run (R1221a-c). Open: 7-2 (after 6-3), 6-4 + 7-4 prompt with Tom, then his one full test.
- Status 21.12. late: 6-3 wired, 7-2 done (B2020f f82ef72e0c) incl. repeats inside trigger parts (B2020g c3c364081d);
  R1221 findings 2-8 fixed, 9 closed as unreachable (a product switch empties the canvas first); gate fixes
  431917c4b0; gate-1221g green, pushed up to 431917c4b0. Frames take clicks only in operate mode (double-click,
  Esc leaves): by design. Open: 6-4 + 7-4 prompt with Tom, then his one full test.
- Tom 21.12. late: "one full test" never means Tom clicking a prepared test project; the click test is dropped.
  Tom judges the result of a real agent run (6-4/7-4) in Studio; scripted checks stay with headless agents.
- Doc 22.12. (slice 8 cut, agent-results/b2022-result.md): order 8-1 picked page stays Angular, 8-2 Baustein scaffold, 8-3 mechanical
  split into elements, 8-5 Teile and Explorer, 8-4 components by an agent turn, 9-1 rounds and moves on a split page, 9-2 further
  pages. 8-2 landed (bfef007815, 15eb6477a3), off until page.json has `split`.
- Tom 22.12. (Q1 refused): the split into Bausteine must not fail; a half-done split (sections shown, components missing) is a
  failure of Studio, since nobody can go on with a half-broken design. No fallback level, no error for the person to handle.
  Doc decision that follows: Studio does the whole split itself in code, sections and components, from the page's markup and rendered
  rows, so every step is pixel-equal by construction. The agent only names Bausteine and says which places are the same thing, as small
  data; it writes no split code, and a missing or wrong answer leaves Studio's own result, which is complete. 8-3 and 8-4 merge.
  Gate before the switch-on: every page real runs have drawn so far splits completely, compared with bausteine-acceptance.md.
- Tom 22.12. (00:50): finish the Angular rebuild (slices 8, 9, 10) first; the picture question (B2023b) and everything else come after it.
  Doc: only B2023a (one cleanup pass) runs beside it. Slice 10's compare is the one round of real runs (three briefs, at least two unlike
  products); then the old path is deleted and Tom tests, also when the runs show weaknesses.
- Tom 22.12. (00:55): slices 8 to 10 and the real runs may be built overnight. He wants control over the project back after the large
  rebuild, of which he has seen nothing. He tests only the finished rebuild, never a state where work was stopped to meet a time ("Ich will
  nichts testen wo wir einen Baustopp forcen mussten"): no deadline, his test starts when slice 10 is done and the gate is green. Before it he
  gets one short German overview (what Studio does now per step, what was rebuilt and why, what the doc decided without him, what is
  unproven). After the test nothing is built until he has said what comes next.
- Tom 22.12. (Q2 ok): a new whole-page round may replace the picked start page; the previous page stays saved.
- Tom 22.12. (Q3 ok): header, footer and phone bar of the start page stand on every further page, changed in one place. Some pages may
  want a different header later; not built now, but the page keeps its own list of Bausteine so it stays possible.
- Doc 22.12. (slice 9 cut, agent-results/b2022k-result.md): five runs: 9-1 pins and whole-page rounds, 9-2 a section round is shown,
  9-3 pick, new, move, drop, 9-4 a further page in the start page's frame, 9-5 draw and pick a further page. Deleting a section another
  one depends on is allowed; one chat sentence says what no longer works. No refusal, no extra dialog.
- Doc 22.12. (slice 10 cut, agent-results/b2022s10-result.md): S1 no silent old renderer, S2 a pick splits or changes nothing, then the real
  runs, then S3 to S8 delete the old path. Studio's own tags (`studio-part`, `studio-repeat`, ...) stay: Studio expands them to Angular; the agent
  writing SDK tags itself is a prompt change of its own with real runs, not part of the deletion.
- Doc 22.12.: product Tailwind utilities apply on every free page, except class names the page's own CSS declares. No guess by
  content, no flag.
- Q2 ok (Tom 21.12.): the SDK registry (sdk-parts.ts, 4 families) grows to the families of ordinary pages, after
  B1983. First a rebuild with the 4 existing rows: inputs and allowed values read from the SDK components by a
  script, one file per family with a short index, the prompt lists only name plus one sentence per family and the
  check names wrong values. Then tabs, accordion, chip, badge, avatar, divider, breadcrumb, pagination; more as
  runs need them. B1984.
- Tom 21.12.: the gate for B1984/B1985 is Tom's test-10: the split of a real page must yield sensible Bausteine
  (sections as elements, real repeats as components with fitting names). If it does not, that is the next work.
- Tom 21.12. night (Q1 ok): B1984 starts without waiting for test-10; B1985 still waits for it.
- Tom 21.12. night: phone variants are the desktop page squeezed; almost no hamburger/menu sheet or bottom bar.
  Studio breaks visibly when phone has a different structure than desktop, yet that is needed (desktop top nav,
  phone bottom bar). B1989: the page format, split, areas, look compare and render must carry a per-breakpoint
  structure (elements shown only on one breakpoint, a nav that moves), and behaviour such as a menu sheet comes from
  SDK parts in the registry. Cause scan first (agent-results/b1989-mobile-scan.md), then slices.
- Tom 21.12. (Q3 ok): acceptance criteria for Bausteine plus the tomflix Startseite reference list in
  `bausteine-acceptance.md`; every split result is compared against both.

## After test 12 (Tom 22.12., "ok los gehts")

Findings with Tom's words: test-12-findings.md. Order: group 1 (output is plain Angular with the SDK, B2025), then
group 2 (Bausteine and the two trees, B2026), then group 4 (changing and talking, B2028). Group 3 (creativity, B2027)
starts with two trials beside group 1, each on two unlike products: an open question for what the person pictures,
and one session that draws all variants and sees every round as a picture. The doc proposals of groups 1 and 4 hold.

- F24 replaces the doc decision of 22.12. that Studio's own tags stay: `@for` and `{{ }}` over the data set, real
  imports for SDK parts; placeholder picture, icon and logo stay as real Angular components.
- F25: state and values passed between sections are signals; no Baustein is `Eager`.
- F23: utilities cover the whole range, CSS only for the rest; a deterministic conversion runs at the pick.
- F26: SDK surface and colour themes only for a product with the SDK base.
- One kind of change round, for a component (Tom 22.12., Q1 ok): a change to a component holds wherever it stands; an SDK
  tag that belongs to no component changes with its section. Part rounds, `parts.json` and `studio-part` go.
- A product without the SDK base uses native HTML controls, and the SDK only headless for hard behaviour (menu, dialog,
  carousel) (Tom 22.12., Q2 ok); no priority now, so the prompt block for it waits.
- Creativity (Tom 22.12., Q3 ok, without waiting for the weekly limit): neither trial is built in; the next trial runs the
  same task with strongly shortened rules on two unlike products. The look at its own shots stays as a fault finder.
- Creativity, trial 3 (Tom 22.12., about 19:22: "die short rules versionen sind aber auf jeden fall generell besser"): the rules of
  the page draft are shortened for good; taste, structure, phone patterns and sample copy go, "use the SDK parts" stays. Then
  check runs: two other unlike products, plus the film product with the brief of the free Opus pages word for word, to see
  whether the rest of the gap is the person's own words (his guess: "dass es schlicht nur noch vom prompt abhängt").
- Group 2 (Tom 23.12. was worried that it breaks the principles): cards, slides and nav items are only examples of what test 12
  showed. The one rule is general: the same build at least twice on the page is one component, wherever it stands, also
  inside an SDK part or a loop. No code, prompt, check or fixture rule names a kind of element ("card", "slide", "nav");
  Studio predicts no layout. Proof on at least two unlike products that are not the film product, and a test per rule that
  changes only names, texts and tag kinds of a page and expects the same split.
- F19, F20: a clear small wish is done directly with undo; a round only for a real choice or on request; a wish for one
  screen size leaves the other as it is.

- Foundations stay before the first page (Tom 24.12., Q1 ok): variants of the first page do not bring their own colours,
  type or spacing for now. Judged again after the next real agent run, by whether the variants hold different ideas.

## Principles, the product's memory (B1956, Tom 20.12. Q1 ok)

A new session knows the brief, the adopted direction and the foundations; what the person says later in a chat
dies with that session. The brief gets a short list "Grundsätze": at most 7 one-sentence items, shown to the
person in Studio, each removable by the person. A session proposes an item only when the person states a lasting
preference, and it joins only after the person says yes; a one-off correction of a variant never does. A full
list takes a new item only after an old one goes. Every session gets the list like the brief. No free-form memory
file.

## Assumptions for Tom's question round

Tom 19.12. (Q4): Tom is asked only about assumptions he sees in Studio; the technical ones count as decided.
Tom 19.12. (Q5-Q11 ok): frame on every page, page chips, empty groups hidden, placeholder image with drawn label,
text blocks as paragraphs in one bubble, event-line repeat hidden. Q12: the B1887 floating reserve is refused
(Studio must not make a design decision), see B1892. The `floating` area itself stays: a generic layout pattern
like top, side and bottom (Tom 19.12.).

The doc session works the queue without Tom (Tom 19.12.) and lists every assumption it takes here, one line each:
date, row, the assumption. Tom goes through them in one question round; a confirmed line moves into Decisions.

- 19.12. B1879/B1800: the frame areas of the start page (navigation, top, bottom) hold on every page, so the
  variants of a further page differ only in its main area.
- 19.12. B1871: inside the canvas iframe the root font-size is the product's rem base, 62.5% (1rem = 10px) for an
  SDK-based product, because every SDK component assumes it; the designer prompt names the base. Only Studio's fixed
  body line-height and UI text styles stay out. The already drawn test-3 page keeps its too-small text until redrawn.
- 19.12. B1871: the canvas iframe body font-size is 1.6rem (16px), so unsized page text is 16px under the 62.5% root;
  Studio's own 1.4rem UI text stays out (31fe216d92).
- 19.12. B1871: a frame box is `@container` (inline-size) with `contain: layout`, an inner div scrolls, so
  `position: fixed` stays in the frame; heights in rem, not `cqh`; sections inside a frame are no size containers,
  their `@container` queries answer from the frame width (c65506f267).
- 19.12. B1871: the viewport findings (width `@media`, `vw`/`vh`) also show on non-SDK products (c65506f267).
- 19.12. B1871: the SDK breakpoint observer of a frame answers width queries from the frame's clientWidth (phone
  388px), other media queries from the window; no libs/core change (c65506f267).
- 19.12. B1871: Studio fixes the text size scale, `--font-size-xs` ... `--font-size-4xl` = 1.2 to 4.8rem (8 steps,
  about 1.25 around 16px); the agent does not pick it and the Schrift step does not show it; the canvas has it on
  every frame at once, typography.css gets it at the next adoption of Schrift (58527a1def).
- 19.12. B1869: the settings form keeps explicit choices apart from CLI defaults; "CLI-Standard" inherits again; a
  change of the Claude folder drops the old model and effort choice; Claude offers sonnet, opus, haiku plus the
  folder's models, Codex the cached list (66e29f9b32).
- 19.12. B1872: the logo image in a free section is `h-full w-auto max-w-none`; a holder without a definite height
  shows the logo at its natural size instead of 0 (40741ef083).
- 19.12. B1880 (observation, not changed): a comment pin on an inherited part (test-3 `karte-tipp`) asks for an SDK
  deviation reason before "Hinzufügen" works; a plain comment may not need that reason. Only the test changed
  (76310ce4ac).
- 19.12. B1867: Logo is the first node under Foundations in the explorer; before Schrift exists, logo text without a
  weight is drawn at 700; the Farben to Icons frames do not show the adopted logo; the logo draft reads only the
  direction and the brief (4e4b6dfac9).
- 19.12. B1881 (incident for Tom): during the B1867 suite runs a test started the real `claude -p` twice; the
  subagent stopped both; a model call is possible, not proven. Fix in B1881.
- 19.12. B1868: the thinking label rises "Überlegt" → "Überlegt weiter" (5 s or 200 tokens) → "Überlegt
  gründlich" (15 s or 600 tokens); after it ends a muted line "Überlegt · 12 s" stays in the chat history; Codex
  with only a completion event shows "ca." (3ba758545b).
- 19.12. B1881: a project switch counts as a stop: a turn or a resume fallback still starting then starts no agent
  in either project (B1848's test changed from "stays bound to its project"); a turn belongs to the generation
  in which its handler started (360d64dd0d).
- 19.12. B1874: no new step in the guided start for material: the direction's material (surface alpha, blur, edge)
  is written as foundation tokens with Farben; placeholders get a stable hue per asset and a small corner label.
- 19.12. B1874: a placeholder hue comes from a hash of the asset id (two assets can land close, test-3 neu-cover and
  filmabend-szenenbild); all rows of a repeat share one colour; the material sits in the palette's `colors` as
  optional `material` (old rounds render opaque); the Farben step does not show the material values; test-3 shows
  glass only after a new Farben round and a redraw (5b8874f001, 0a61c87686).
- 19.12. B1873: the covered-text check measures text leaves in the canvas iframe per frame; Studio placeholder
  lettering is excluded, so the test-3 "Serien" title over a placeholder label is no finding; the finding reaches
  the agent and shows in the chat (bba5825b7d). Codex ran out of credits before its report: the doc session read
  the logs (red 0/1, green 1/1, suite 552/0).
- 19.12. B1875: Teile in the explorer lists the parts a page uses; an image is named by its label, else its id; a
  selected item gets `aria-current` and a scroll, no extra highlight (d0dccf0883).
- 19.12. B1876: the Bedienen mode also ends on a click elsewhere on the canvas, a switch to the comment tool or a
  step change; Ctrl+wheel inside the operated frame still zooms; a wheel over an operated frame with nothing to
  scroll does nothing; page buttons keep `tabindex="-1"`, so Tab never walks into the canvas; the mode works on
  every frame kind, also direction frames; the mode shows only the selection outline (fc802cfc60). Not proven on
  a real case: vertical frame scroll (no test-3 frame scrolls).
- 19.12. B1878: the server-data hint lies over the top edge of its repeat block (absolute, moved up by its own
  height), so it can cover a line of the content above; hint and dashed line show only on the selected section
  (c7cb374df7).
- 19.12. B1882: on a board view with a selected item, the header shows the item as a third crumb
  ("Tomflix / Bilder / Cover des Highlights"), same look as the other crumbs (01bf70c1ba).
- 19.12. B1879: cut into slices: (1) page model gets layout areas, the renderer and the frame draw them; (2) the agent
  writes the first start-page draft as 2-3 whole pages with clearly different layouts, the person picks one; (3) no
  section walk: the picked page is adopted, a round runs only for the section the person names; (4) further pages
  (B1800) come the same way, with the start page's frame areas kept.
- 19.12. B1879-1 (8f2a8e7d10): a section names its `area` (top, side, main, bottom, floating; none = main), a
  floating one an `anchor` (top|bottom-start|center|end, default bottom-center), the page a `side` edge and width
  (default start, 24rem); below 768px frame width the side area becomes a full-width bar between top and main; on
  desktop it spans the page height, not sticky; floating parts at one anchor stack; a page keeps at least one main
  section; move up/down stays inside the area, no move between areas; the explorer stays a flat list; the
  covered-text check skips floating parts. Open for Tom: the desktop frame is as tall as its content, so a bottom
  pill sits at the page end over the footer and floats only in a frame shorter than its page (phone); Suspect: a
  floating layout needs a desktop frame of viewport height that scrolls, to look as on a real screen.
- 19.12. B1879-2 (37d4d21890): a variant's layout is worked out from its sections' areas, side edge and floating
  anchors, with no own `layout` field; two equal layouts refuse the round; the agent writes
  `pages/start/layouts-round-N.json`; layout rounds show only while no start page exists, a second pick is refused;
  the pick reuses the frame selection and "Übernehmen"; the agent writes the first section round only after the pick.
- 19.12. B1879-3: Studio records the section a message or comment names in `asked` (pages/<id>/changes.json); a
  round for a section not in `asked` and an alternative that changes `area`, `anchor` or `id` are refused; only
  Studio writes page.json; adding a section stays possible as a round for a new section at a named place (after the
  selected section), Studio inserts the pick; markup findings show right after the pick. Cut into 3a (walk goes,
  pick = Fertig) and 3b (`asked` guard, add round).
- 19.12. B1879-3a (6e8208cbe5): every section adopt hides the reply that only repeats the event line; after the
  layout pick the agent says one sentence, "Die Startseite ist fertig.", so B1800's cue still fires; a pin on a part
  inside a section targets the part round; page chips without a marked section keep the per-page key; adding or
  dropping a section by the agent rewriting page.json stays until 3b; the proof (page-adopted.test.mjs) empties
  pages/start in its test-3 copy and draws the layouts again, because the copy still holds old walk files; the
  fake agent reacts to "(Abschnitt serien)" in the turn. Open for Tom: the sidebar label "project" is English
  (shot v3-b1879-3a-adopted.png).
- 19.12. B1879-3b1 (532e9a74f1): a section is asked when the person sends a message with it as context or a pin with
  its `sectionId` (the pin's page, else the shown page); an adopt removes it from `asked`, so a second round on the
  same section needs a new message; without `asked` no round passes; a refused round shows the generic red lines
  "Studio hat eine Datei des Agenten nicht übernommen …" in the chat, not the reason (shot v3-b1879-3b1-refused.png).
- 19.12. B1879-3b2 (0e8f0aefa9): a new section comes as `pages/<page>/new-after-<sectionId>-round-N.json` with 2-3
  alternatives, each a whole section with its own new id; the inserted section takes the area and anchor of the
  section it follows; dropping a section stays "Weglassen". Refused by the doc on the shot, fixed in 3b3: the round
  title, the event line after the pick, and round numbers shared with the followed section.
- 19.12. B1879-3b3 (35f4db545d): a new-section round is titled "Runde N · Neuer Abschnitt nach <Name>", the pick
  writes "„<Neu>“ nach <Name> eingefügt.", it has its own frame ids and round numbers; while a round of the other
  kind is open, the followed section stays asked; a comment pin on a new-section frame belongs to no round. The
  e2e was red on 0e8f0aefa9 only at the first new-round step, the title and event-line asserts were not run red
  one by one.
- 19.12. B1879-4a (7757746936): a further page comes as `pages/<id>/layouts-round-N.json` with a top-level page
  name and 2-3 variants of main sections only; two variants with the same main html and css are equal; the
  composed page is the start page's top sections, then the variant's main sections, then the other frame
  sections; a page folder with rounds but no page.json is a pending page, listed in the explorer and shown when
  it appears; without a start page the round is refused; the pick line names the page ("Sammlung „Liste mit
  Filter“ übernommen."). Refused by the doc on the shot, fixed in 4a2: the frame was copied, not shared.
- 19.12. B1879-4a2 (9d6e5d6d85): a further page's page.json holds only its name and main sections; Studio builds
  the shown page from them plus the start page's frame each time it reads the state; the page list keeps the
  main-only pages, so the Teile board counts only a page's own sections; a click on a frame section on a further
  page selects nothing; without a start page a further page shows without a frame.
- 19.12. B1879-4b (doc): the brief step records the further pages in `start/brief.json` `pages`; after a page pick
  Studio itself (not the model) shows one chip „<Name> bauen“ per brief page without a folder yet, a click sends
  „Bau die Seite <Name>.“; the done reply names the next pages. Data, not a prompt rule alone, so the real model
  cannot forget the second page again.
- 19.12. B1879-4b (40da51b0de): a page counts as existing once `pages/<id>/` exists, also with only a pending
  round; the chips show only once the start page exists, beside the reply chips of the section, part or page.
- 19.12. B1883 (doc): an empty explorer group („Teile“, „Bilder“) does not show at all, heading included, instead
  of a German filler text; it appears with its first entry.
- 19.12. B1884 (7f55bcd09e): each further text block of one agent message is its own paragraph (a blank line)
  inside the one bubble of that message, not a bubble of its own.
- 19.12. B1885 (0b8cd3bf43, tooling): the Windows mirror on rack runs with `gc.auto 0`, so it grows until a manual
  `git gc`; each rack slot keeps its own local mirror (one more mirror copy of disk); the old shared
  `~/rack-linux/mirror.git` is unused and may be deleted.
- 19.12. B1887 (c19d5d757d): the page grid reserves the tallest floating group at its edge plus the 1rem edge offset
  plus `--space-4`, at the top and the bottom; the reserve sits on the whole grid (also over a top or side area);
  the pill still floats over the content when the page scrolls.
- 19.12. B1797-5c (fd70eca920): an image is a `picture` part (`et-picture`, fit cover), a carousel, slider or sideways
  row is a `carousel` part (`et-carousel`); the markup check hints `hand-carousel` on every `scroll-snap` row and
  `bare-image` on an image outside a picture part; the placeholder is an image file with the B1801 colour and the
  label drawn in (the old badge is gone, `et-picture` has no slot for it). Trade-off: carousel rows no longer run to
  the frame edge, which takes back B1799 (row B1889, waits on Tom: needs a public SDK variable).
- 19.12. B1892 (ff0aa8ee55): the renderer reserves no space under a floating part (c19d5d757d reverted); the
  covered-text check covers floating parts too, so a pill over page text is a notice the agent solves in its design.
  If the real run (B1797 part 5) shows false hits, the floating exception comes back.
- 19.12. B1893a (3eab84aae0): the agent prompt names no concrete layout (no sidebar, pill, top bar, 24rem); a start
  round accepts two variants with the same areas (the area-signature refusal is gone); a further page's
  identical-content refusal stays.
- 19.12. B1893b (decided by doc, Tom's principle "Studio never predicts a layout"): Studio renders each area as a
  wrapper with a stable class, in source order, with no layout CSS of its own (no grid, no 768px switch, no side
  width or edge, no floating anchor, stack or z-index); a section keeps only `area`; `anchor` and the page `side`
  fields go away; the agent writes the page's layout CSS (also for the phone frame) once with the start layouts round,
  and further pages keep it. With no layout CSS the areas just stack in source order.
- 19.12. B1893b done (fbee20e399): field `layoutCss` on the page, scoped and checked like section CSS (`&` stays
  refused, so the agent targets `.page-areas`); viewport notices on it read „Seitenlayout“; floating is one wrapper,
  not one group per anchor; a further page's own `layoutCss` is ignored, the start page's wins.
- 19.12. B1894 (91724fb902): every electron e2e stops the app with fixtures/stop-app.mjs, which waits until the whole
  process group is gone (SIGKILL after 15 s) before the copy is deleted; canvas-frame test 2 runs on a copy, not on
  the real case. Not verified on real Electron: the proof is a synthetic helper test (Suspect stays).
- 19.12. B1890 dropped (doc): „project“ over the product choice is no English label but the checkout folder name
  (studio-shell.component.ts:389, `current.name`, path as title); the e2e copies live in a folder named `project`.
  On Tom's checkout it reads e.g. „test-3“. For Tom: keep the folder name there.
- 19.12. B1891 (de667e8525): a refused agent file shows one red line „Studio hat … nicht übernommen: <reason>“ with the
  validator's reason (file path and section prefix cut); the same line shows once per file and product; the give-up
  line after 3 asks stays a second line. For Tom: the reason can name a field (`"why"`) as the validator writes it.
  Not reproduced: the "up to 8 red lines" of the 4b shots (Suspect: several distinct refusals plus give-up lines).
- 19.12. Real run r1 (fifa.gg, claude-opus-5-5, /tmp/r1-fifagg): brief to „Die Startseite ist fertig.“ in 24 min and 12
  turns; layouts round 6 min; no section rounds, as decided in B1879-3 (a round runs only for a section the person
  names); findings B1896-B1900.
- 19.12. B1896/B1897 (e5f3dacc37): the renderer emits `<studio-media>` and `<studio-logo>` as custom elements, so the
  agent's CSS on those tags applies; fallbacks only when the agent sets nothing: a video is 16:9, a logo 4rem high; a
  video takes an optional `aspect` like an image.
- 19.12. B1899 (a15f6991e9): layout rounds load the icons of their variants before the adopt; a Claude turn shows one
  „Bearbeitet · N s“ from `result.duration_ms`, a thinking block under 1 s shows no label; the product select falls back
  to the first product; Escape closes Agent-Einstellungen also with focus in its input. Assumptions for Tom: the turn
  label is Claude only (Codex has no turn duration and keeps „Überlegt · N s“ per block); the label is stored in
  chat.json as a `thinking` item. Not reproduced: the 60 s turn of r1 with „< 1 s“ (fix follows the audit).
- 19.12. B1901 (05a7a433e7): free-video-logo.test.mjs builds its case from fixtures/video-logo-project (product
  `product-a`, client name removed) and runs in every suite. Doc: /tmp/r1-fifagg stays until B1898 and B1900 are done,
  their proof needs the r1 case.
- 19.12. Doc assumptions B1898 for Tom: the markup-notice repair after „Übernehmen“ stays automatic, but its reply shows
  as one chat line, so a look change is never unseen; the notice for an unknown `--et-*` colour names the real variable
  (`--et-tone-fill-rest` holds the primary colour, direction-theme.ts:73; `--et-tone-text-rest` is ink, not primary).
- 19.12. B1898 (76059ea505): the notice for an unknown `--et-tone-*` colour names `--et-tone-fill-rest` (and
  `--et-tone-on-fill-rest` for text on it); the prompt names it as the product primary in free sections; the markup
  repair after „Übernehmen“ stays automatic, and when it writes a file its last reply shows as one chat line (shot
  v3-b1898-chat: „Ich habe die Punkte und Kicker wieder auf das Markengrün gesetzt (--et-tone-fill-rest).“).
  Assumptions for Tom: the shown line is the agent's text unfiltered, so it can name a CSS variable; the palette
  `--accent` is not bound for free sections (no case asked for it).
- 19.12. B1900a (8beaefa659): the sample page takes 2-4 nav words from the brief (`sample.nav`, optional); without them
  it shows no nav labels, never filler; the Icons preview puts no icon on nav links (button arrow and card icons stay).
  Shot v3-b1900a-sample („Zutaten · Verpackung · Geschichte“). Not verified on r1 itself (generic fixture).
- 19.12. B1900b (5c3cc30af9): the covered-text path also reports text cut by a clipping ancestor (scroll or carousel
  edge, >2 px, partly visible); r1 live pill on the phone: „In Live-Pille (Mobil) ist der Text „Kanal 7 FC“ am Rand von
  .pill abgeschnitten.“; prompt: text cards fit their content, layout drafts differ in structure, not band order.
  Assumptions for Tom: the notice names the clipping element by its CSS class (`.pill`); the covered-text retry went
  from 20 to 100 tries of 25 ms (Suspect: under suite load the check gave up; not a cause fix). Doc on shot
  v3-b1900b-notice: the shot fixture lacks data files, so 6 red refusals show; Suspect: the product select text shows
  behind „Neues Produkt“ (overlap at the top left), check on the next shot.
- 19.12. B1900c (9623db68e1): a direction without nav words round-trips (`nav: []` parses); the sample-nav e2e runs the
  Icons step with icon data and asserts no icon in the nav. Row B1900 done; rest of the cut-text check in B1903.
- 19.12. B1895 (9cfb96747f): Cause (bite red 7 turns vs 4): re-adopting the direction rewrote start/direction.json in
  place while the Logo turn's afterTurn check read it. direction.json, colors, typography, spacing, icons, logo and
  adopted.json now go through `writeAtomic`; agent-session test 10/10 on tank. Assumptions for Tom: answers.json, the
  settled-questions copy and the rollback writes stay in place (no reader race found); the test seam `useTextWriter`
  is an export of studio-ipc.mjs.
- 19.12. B1902 (6e884d3a06): the repair turn compares a size+mtime snapshot of the design root at send and at turn
  end, so a change by any tool (also Bash) shows its line; every unknown `--et-tone-*` names the known `-rest` tones
  with an `on-` pair (no keyword table); the tests fail with `quiet: false` and on 76059ea505. Assumptions for Tom: a
  repair queued behind an open turn also counts that turn's changes; a same-content rewrite with a new mtime counts as
  a change; the snapshot covers the whole `.ethlete/design` root.
  Doc on the Codex review: the snapshot walk took 3-9 ms on a 924-file root (Codex measured); no perf row.
- 19.12. B1903 first builder (Opus, no commit, context low): Cause of the empty scan (measured once on tank): emitStart
  polls at once; the bridge comes at ~391 ms, both frames at ~717 ms, the first scan with results at ~800 ms, so 20
  tries ran out under load. Doc decision (assumption for Tom): text in a looping carousel slide counts as cut only if
  it is still cut at its own snap position; the desktop „Südkurve Gaming“ case is reachable (probe shot shows it
  whole), so it is no cut. Rest goes to B1903b.
- 19.12. B1903b (98dbb60f17): the canvas iframe scans once per content change after both frames have layout and fonts
  loaded and sends the result on `canvas:covered-text`; no retry loop; afterTurn waits at most 5 s. Text in a scroll
  container counts at its slide's snap position; non-scrolling clippers report text fully beyond the edge; clippers
  under 2 px are skipped; the notice names no CSS class. Bites red on the old check and on the old trigger. Shot
  v3-b1903-notice: Ticker and Live-Pille (Mobil) notices, no Kurz-gemeldet false hit. Assumptions for Tom: a slide
  wider than its track is judged at its snap position, so on phone the Live-Pille notice lists 5 team names (all cut at
  the right edge in the shot); text past the frame's own width is not checked. Doc: stale refusals in the shot → B1906;
  suite flake → B1907.
- 19.12. B1904 (e9fdf0b834): the rollback restores through temp file and rename; `questions.settled` and answers.json
  go through `writeAtomic`; the B1895 bite releases the held write on the first `project` event (no 300 ms wait); new
  watched-writes.test.mjs holds the answers.json write during `product:watch`. Bite 3 is red with an in-place
  direction.json write. Assumptions for Tom: bite 2 on the old code fails by a 3 s "not staged" timeout (the old write
  bypassed the seam), not by a half read; the rollback has no bite; the settings file stays in place (read at start
  only); the `project` event counts as proof that afterTurn read. Doc: the builder stopped a hung run with `pkill -f`
  (against the brief); no harm found.
- 19.12. B1905 (23f0ccd66c): an unknown tone names the nearest real variable first (`--et-tone-rest-text` →
  `--et-tone-text-rest`), then the fill pair; the snapshot skips Studio-written files (config.json, _.tmp,
  start/{chat,agent-sessions,answers,adopted,direction}.json, questions.settled, comments/_, pages/_/changes.json) and
  hashes content; a repair turn takes its baseline when the previous turn ends. Bites for gaps 1, 2, 4; not for 3
  (the test fails only because `turns.base` is missing) and 5 (not run on the old test) → B1909. Assumptions for Tom:
  the denylist of Studio-written files; a Studio write to page.json, parts.json or data/_.json during a repair still
  counts; no send hold for Claude.
- 19.12. CI red on 18b177b6a0: tools/scripts/remote-run.spec.mjs:971 (rr_stage, from B1885) got 0 bytes. Suspect (doc):
  `$$` in the temp name is the parent shell PID, so forked writers share one temp file. Slice ci-rrstage runs.
  ci-rrstage (b22e451053): `rr_stage` takes its temp name from `mktemp "$1.XXXXXX"`. Not verified: 0 of 200 local
  runs failed before and after; the commit says `fix` anyway (doc slip). If CI fails again here, the cause is open.
- 19.12. B1906 (ec3996b166): Cause: emitStart forgot a refusal that no longer applied, but the chat reducer only
  appended `error` items. Now emitStart sends `resolved` with the refusal's chat line, and the reducer removes the
  matching error. Bite refusal-resolved.test.mjs red/green; shot v3-b1906-chat: the data refusals are gone. Assumptions
  for Tom: a resolved refusal disappears (chat errors have no resolved style); match by exact line text. Doc: the
  fixture still lacks start/logo-round-1-*.svg, so three logo refusals remain in shots (fixture gap, no product defect).
- 19.12. CI green on a18b436d88 (incl. rr_stage); pushed through 309a7fdd7f, CI green. Codex review ec3996b166: three
  real cases → B1910, one timing edge parked (B1910b).
- 19.12. B1907 (7184516494, `test`): the cut-text test waits for `covered-text-settled` per start revision instead of
  6 s, and records launcher exit code, signal, stderr and page/browser close events in its failure. 6 suite runs, no
  failure, so the cause stays Suspect (parked B1907b). New flake agent-resume.test.mjs :362/:585 → B1911; Codex found
  the Cause (busy: false before the thread-id write).
- 19.12. B1908 (a08bddab6f): covered-text waits moved to covered-text-waits.mjs; a wait ends only on a scan of its own
  revision (also a data edit mid-scan), no wait when the product has no visible page, nothing kept after settlement
  or teardown, snap position subtracts `scroll-padding`. Bites: old logic fails all 5 unit tests; e2e fails with the
  old snap math. Shot v3-b1908-notice. Item 5 (layout recovers without scan, scan at loop start) not measured →
  parked B1908c. Assumptions for Tom: a product counts as visible once the canvas reported its newest revision with a
  page, so the first start after launch does not wait; the test counts the notices the user sees in the chat; only
  `scroll-padding` counts, not `scroll-margin`.
- 19.12. Codex review a08bddab6f: two real cases (blank draft leaves the old product visible; e2e checks settlement
  only on a detached page) → B1912; four constructed cases parked (B1912b).
- 19.12. B1909 (40e86e0f63): new atomic-write.mjs holds writeAllAtomic/writeAtomic/replaceAtomic; data-sets, comments,
  images and sdk-base write through it, temp file removed on error. B1905 gap 3 test checks behaviour (no
  `turns.base`), gap 5 bites unchanged; B1904 tests wait for afterTurn's direction.json read and bite. 633 tests, 0
  fail. Windows rename: code holds no handle open on Linux, untested on Windows; rollback abort on a second error →
  parked B1909b. No shot (no UI change). Assumptions for Tom: the "no extra turn" check keeps a 300 ms settle.
- 19.12. Codex review 40e86e0f63: image swap order, font/icon copy in place, two non-biting tests → B1913; session-id
  write in place added to B1911; permissions and directory-at-target parked (B1913b).
- 19.12. B1910 (2f87b41be2): the round-folder watcher reports every changed file under the product (ROUND_FOLDERS
  filter removed); startStateOf also parses layout rounds of pages with a page.json; the give-up error is resolved
  with its refusal (announcedGiveUps). Bites: refusal-resolved e2e (one file into an existing data/) and new
  refusal-own-file.test.mjs red on the old code. Shot v3-b1910-chat: data refusal gone. Assumptions for Tom: a refused
  file that is deleted counts as resolved; part rounds at or below the settled number stay uncovered; an invalid old
  round file on a page with page.json can now show a new error. heavy.mjs routed the electron e2e to a host without
  a working Electron → B1914.
- 19.12. Codex review 2f87b41be2: give-up cleared by a changed message, double scans and mid-turn publish, layout
  test without a scan wait → B1915; two constructed cases parked (B1915b).
- 19.12. B1911 slice 1 handed back partial: steps 1 and 3a uncommitted in the tree (studio-ipc.mjs session.idSaved,
  fixtures/write-gate.mjs, agent-resume test, bites), blocked by stale b1909 claims; doc released them with
  `release b1909` (no --force) → tool row B1916.
- 19.12. B1911 (1c83efd9ba): `busy: false` after a turn waits for the pending thread-id save (session.idSaved), then
  re-checks that the session is current and idle; storeSessionIds writes through writeAtomic. Bites: gated-write
  fallback test (red with the deferral off) and a half-done write test of agent-sessions.json (red with writeFile).
  Full electron suite on tank 621/0. Assumptions for Tom: a save that already settled keeps `busy: false`
  synchronous; no shot (no UI change).
- 19.12. Codex review 1c83efd9ba: reopen during a pending save leaves the chat busy, a failed save counts as saved,
  new draft and Codex crash report idle before the write → B1917; two-process lost keys (old) and a test gap
  parked (B1917b).
- 19.12. B1912 (db80cbb68b): a canvas report with `revision: null` (new empty draft) clears `visible` and settles the
  hidden waits. Bites: unit test (red without the fix) and free-cut-text e2e that holds the scan with a visible page
  (red with the wait off). Suite on tank 622/0. Assumptions for Tom: a canvas that shows a started page never reports
  a null revision; the test finds the canvas iframe by `canvas.html` in its URL.
- 19.12. Codex review db80cbb68b: product switch and a board over Startseite keep the wrong `visible`, e2e and unit
  test do not bite → B1918; the moving 5-s timer is already parked (B1912b).
- 19.12. B1913 (50f6075110): swapImage writes images.json before it removes the old file (rollback deletes the new
  one); font and icon re-adopt use writeAtomic with the source Buffer; atomic-write test reaches the second rename;
  markup-repair gets a unit test with the old baseline logic inlined. Suite on tank 626 pass, 0 fail, 16 skipped.
  Assumptions for Tom: the B1913 row's "early-reply test" means the repair-baseline case; the old integration test
  stays as it is.
- 19.12. Codex review 50f6075110: overlapping and same-extension image swaps, an adopt test that misses copyFile, an
  image swap counted as a repair change → B1919; cleanup retry, half-adopted icon set and binary rollback parked
  (B1919b).
- 19.12. B1914 (971e78de6c): heavy-route `jobStartsElectron` pins a job that starts Electron (headless.mjs, a spec
  that launches Electron, an `electron/` glob) to tank; an explicit `--on` still wins. rack timed out on CDP, the Mac
  did not answer. Spec bite seen only as a missing export.
- 19.12. Tom: review rows chained without product progress (194 v3 commits in 4 days, 110 fix, tests 19.5k lines
  vs 16.7k source). B1915, B1917-B1919 parked; no Codex review per commit; process.md rule. Q2 open: read-only scan
  of v3 against the principles.
- 19.12. Scan of v3 (agent-results/v3-scan.md, Opus, read-only): no v1/v2 code or sketch machinery; breaks: check
  output shown to Tom, five checks instead of one, ~650-1,000 source lines and ~3,550 test lines without a user job.
  Tom Q3 ok: cleanup B1920-B1923 in that order, ahead of B1797/B1800. Tom Q4: the layout question was settled at noon
  ("Studio never predicts a layout", areas stay as structure); the further-page frame waits for B1800.
- 19.12. B1920 (doc decision): when the silent repair gives up, one plain chat line per item stays, so a file Studio
  did not take is not silent; everything before that goes only to the agent.
- 19.12. Doc decisions for the cleanup (technical): the covered-text scan stays, only its waits go; the file splits
  of studio-ipc, studio-bridge and studio-shell come after B1923; the two-chat product claim is checked, not assumed.
- 19.12. B1920 (188d5f454e): markup findings, refusal lines with dedupe/resolve and vanished-round lines left the
  chat; findings reach the agent's repair as before; a give-up line „Studio hat X nicht übernommen; es bleibt, wie es
  war.“ stays. Net −402 lines (src −125, tests −277). Suite on tank 623/0. Shot v3-b1920-chat: no red line after a
  repaired round. Assumptions for Tom: the parse-error line for start/questions.json stays (no give-up path there);
  palettes that fail the SDK rules stay hidden, only the line about them is gone.
- 19.12. B1921 (f7c348edde): covered-text waits, revisions and `covered-text-settled` removed; a scan result goes
  into `markupForAgent` and rides the next repair turn; no turn waits. Net −282 (src −129, tests −153). Suite on tank
  617/0 (first run: one free-cut-text flake, "Target page closed", 4/4 solo). Assumptions for Tom: a scan after a
  finished turn waits for the next turn, an idle chat starts no turn for it.
- 19.12. B1922 (6fe913917b): turn-check.mjs holds the one after-turn check (one tracker, one silent repair turn,
  give-up lines); sdkStep, the two trackers, tree hashing and repair-reply detection are gone; a repair reply never
  reaches the chat. Net −377. Suite on tank 598/0. Assumptions for Tom: up to 3 asks per item, counts reset on each
  of Tom's turns; the SDK colour check runs every turn inside the same repair turn.
- 19.12. B1923 (b495957963): tests of constructed races deleted (4 whole files, 7 trimmed; list with reasons in
  agent-results/b1923-result.md); one atomic-write test (failing rename) stays. Net −1,650. Suite on tank 548/0.
  Cleanup B1920-B1923 total: about −2,700 lines (src about −370, tests about −2,340), no click path changed.
- 19.12. B1916 (eece793ba4, changeset 615b38136e): a claim path that was never edited counts as landed once any
  path of the same claim has a commit after the claim. Cause: b1909 claimed files it never touched. Assumption: the
  claim ends at the commit, not at a handback signal (no handback hook exists). Open edge: a path another slice left
  dirty still holds the claim until that slice commits.
- 19.12. Tom (Q1-Q3 ok): (1) further pages (B1800) keep the start page's frame (header, footer, areas); only main is
  new: now a decision, no longer a doc assumption. (2) Split studio-ipc.mjs along v3-scan.md §4 as B1924; shell and
  bridge splits wait. (3) B1925: check whether the UI allows more than one new-product draft; if not, remove the
  multi-draft claim, and drop the unused `text` of markup findings; no further question to Tom.
- 19.12. Tom (Q4 ok): Studio keeps several new products in parallel ("Neues Produkt 2"); no guard. Tom (Q5 ok): B1926
  before the B1800 r2 run: frame sections (header, footer) act on the start page from any page (mark, pin, round
  shown on the page in view); the prompt names the frame's taken section ids (agent-results/fable-b1800-defects.md 1-4;
  item 5 checked by the slice first).
- 19.12. Tom (Q6 ok): B1927 after B1924: a project switch clears every finding and queue of the old project.
- 20.12. Tom (Q7 ok): B1928 after B1926, before the B1800 r2 run: scroll, zoom and pan are kept per page, not per
  step; "Teile" stays in the explorer while a new page shows only its variants (agent-results/fable-b1800-canvas.md
  1-3; item 4 is watched in r2, no row).
- 20.12. Tom: no hint rule per SDK component (hand-carousel, bare-image style). Wanted: one general mechanism; "use an
  SDK component" is not always right, a look far from the SDK takes the headless tier. Design scan running
  (agent-results/fable-sdk-twins.md), decision to Tom.
- 20.12. Tom (Q8 ok): B1929 before the B1800 r2 run: markup hints also check the variants of a layout round, so the
  agent fixes them in the same round (today they fire only on the adopted page.json, and the repair message asks
  for a write the prompt forbids); the prompt names every refusal Studio makes (`@keyframes`, `@font-face`,
  `@layer`, backslash, `aria-*` on studio-part and studio-icon, `replies` on further pages)
  (agent-results/fable-prompt-vs-checks.md 1, 4). Items 2-3 (hints name SDK components the parts do not allow;
  unknown icon renders as a solid square) wait on the general SDK mechanism; item 5 is watched in r2.
- 20.12. Tom (Q9 ok): B1930 after B1928, before the B1800 r2 run: SDK components through one registry, no hint rule
  per component (agent-results/fable-sdk-twins.md). One data row per component family, four content shapes; the
  renderer branches and the prompt's component list (default and headless per family) are generated from it. A look
  far from the SDK takes the headless tier: the agent names a role, Studio hosts the headless directive with the
  agent's markup and CSS. Every image renders as `et-picture`. One behaviour check (scroll container or
  `cursor: pointer` outside any SDK host) gives one hint: "built by hand: take the SDK component or its headless
  version". Parts: (1) registry and generated renderer; (2) generated prompt list, merged with the refusals table
  of agent-results/fable-refusals.md; (3) image always `et-picture`; (4) headless path, carousel first; (5)
  behaviour check, then delete `hand-carousel`, `bare-image`, `REBUILDS`, `drawn-button`, `sdk-host`, the hand
  branches and their prompt lines. A new family is then one data row.
- 20.12. B1926 (3c7282b59f) and B1928 (07e5d8f301) done; B1924 split studio-ipc.mjs (a19cfada9b..0cf5f5612f, 251
  lines left); B1925 (54891b9714); B1930 part 1 registry (7e61bf0b25, render pixel-identical).
- 20.12. Tom (Q10 ok): B1931 one rule table replaces B1929's case list (agent-results/fable-refusals.md §4): each rule
  has id, scope, severity (refuse / drop / hint), owner, prompt sentence, message, allowed fix; parsers call
  `fail(ruleId)` and collect every error of a file; the prompt's rule lists are generated; about a quarter of the
  refusals become "drop" (the bad piece goes, the round stays, the agent is told); a broken section costs only its
  own variant. Runs after B1930 (both generate prompt text). Tom (Q11 ok): no silent repair of an adopted page;
  variants are checked before the pick; a hint left on an adopted page shows to the person as a chip "Beheben" that
  starts a normal round (part of B1931).
- 20.12. Tom (Q12 ok): B1932 one session per variant (agent-results/fable-r1-time.md brake 1): a short shared turn
  fixes data, parts and how each variant differs, then one parallel session writes each variant's file; after B1931.
- 20.12. Tom (Q13 ok): B1933 r2 runs as a script: it takes the recommendation at each step, takes the shots, stops on
  a refusal or error line; Tom judges the result once.
- 20.12. Tom (Q14 ok): B1934 real runs become tests (agent-results/fable-replay.md): a recorder (`STUDIO_V3_RECORD`,
  outside /tmp and git) before r2; replay of r1 from agent-results/r1-agent.jsonl ("what does today's Studio say
  about this real output"; recordings are never edited, only `expected.json` with the row id of each accepted
  change); the 9 older real-run logs (agent-results/v3-*-agent.jsonl) become must-flag cases for B1930 part 5.
- 20.12. Tom (Q15 ok): B1935 the v3 electron suite runs in CI (today no workflow runs it); the cut-text test's fixed
  3000 ms sleep becomes an event wait; then CI speed: the publish build gets a working cache, the decouple probe
  its own parallel job (agent-results/fable-suite-speed.md).
- 20.12. Tom (Q16 ok): B1930 part 3: every image renders as `et-picture`; the `picture` part kind and the `image`
  shape go entirely (one way for images); the placeholder look changes on purpose
  (agent-results/fable-b1930-plan.md, part 3).
- 20.12. Tom: r2 (and every later real run) runs headless by the B1933 script without him; its model calls are ok.
  The findings of a run are grouped by cause; only a general mechanism over a group becomes a row, a single edge
  case is dropped, and the question before the next run is whether the product moved forward as a whole (v1 and v2
  died in a run → fix → run loop of too specific fixes). Rule in docs/process.md.
- 20.12. Tom: the agent must work right the first time; v1 and v2 built freely, called ready, then reworked
  everything. No refusal → repair loop as the normal path. Fable scan agent-results/fable-right-first-time.md
  (brief fable-right-first-time-brief.md) measures the repairs in r1 and judges B1931, B1930 part 5 and B1932;
  B1931 waits for it.
- 20.12. Tom (Q17 ok): the silent repair of an adopted page goes; the chip "Beheben" only when a real case needs it.
- 20.12. Tom (Q18 ok): a round counts as shown only after its check; meanwhile Studio may render intermediate states,
  clearly marked as "in Arbeit", with every action on them disabled.
- 20.12. Tom (Q19 ok): the agent does not look at shots of its own variants for now; count the design defects no rule
  sees again in r2 and decide with two runs. Tom: research a pipeline that cuts the image tokens if it comes.
- 20.12. Order (from fable-right-first-time.md): B1930 part 4 → part 5a (deletions) → B1931a → B1932 step 1 → r2;
  then r2's numbers decide B1931b, B1930 part 5b, B1932 step 2. r2 logs repair turns and Studio's messages; target
  0 repairs after a pick.
- 20.12. Tom (Q20 ok): the canvas keeps every click outside operate mode; a carousel arrow works after a double
  click on the section (B1936 closed, test canvas-operate.test.mjs).
- 20.12. Tom (Q21): the stray card at a slider's left edge suggests the wrong element: a row of cards is not a
  carousel. Find which SDK component carries a scrollable card row and when the agent picks `et-carousel` (B1939).
- 20.12. Tom (Q22 ok): r2 moved the product forward. B1931b and B1930 part 5b are dropped (r2: one refusal, no
  hand-built control); B1932 step 2 (one parallel session per variant) is built next. B1934 closes with the
  recorder and the r1 replay; the old runs as cases fall away with B1930 part 5b.
- 23.12. Tom runs test 13; findings in plans/studio-v3/test-13-findings.md (G1: empty "Aktuell" frame on a step with nothing adopted
  yet). He allowed work beside his test (11:30); G1 is being repaired.
- 23.12. Tom (Q1 ok): B2030, the SDK colour system for a product with the SDK base (extends F26; without the base the plain
  variables stay). Order: (1) the product holds its SDK surface and colour themes as a file, the one source for Studio's
  frames, the pages and the app; the own names in `colors.css` go; (2) the colour step shows the surface levels on each
  other with text, border and tint, and each colour with its states; (3) the agent sets the levels itself and uses them on
  the pages (`etProvideSurface`), named in the prompt. Right after B2023b. Details: test-13-findings.md G2.
- 24.12. Tom (Q1 to Q3 ok), after the League run looked flat against its model; all three hold for every product and come
  before his next test: (1) a video is material like a picture: into the chat, and it runs on the page (B2023b;
  since 26.12. only in the prototype, on the canvas it rests, H52);
  (2) the design agent looks at a named example online before it proposes directions, only to look at; foreign pictures
  never enter the design, and it never rebuilds the source 1:1 unless the person asked for that (B2027); (3) the
  direction says in the agent's own words what things are made of, how light falls and what moves, and the pages carry
  it; deliberately flat stays valid, no fixed list (B2027). Then one comparison run: the same case with videos and one
  unlike product, old and new side by side.
- 24.12. Tom judged the League comparison run (cr1, eight shots): "die Designs schauen gut aus". The step from the flat run
  is accepted (B2027); his own next test follows after the push.
- 24.12. Dropped after a real round (le6): the variants of a section wish drawn by one parallel session each. 433 s against
  344 s with one session, and two of the three came out nearly alike; one session that draws all sees what it drew before.

## The first page sets the foundations (Tom 25.12., Q4 and Q5 ok; test 14 H4 and H5)

Replaces "Direction sets the foundations" of the same day and the step "Richtung" (16.12.): an abstract direction screen before
the first page is strange. The model is v2's "Grundlagen kommen aus der ersten Seite" (B1631, Tom 14.12.), the rule only.

- The guided start is questions → logo → first page. There is no direction step and no direction screen.
- An own logo comes through the chat, never by a button (Tom 26.12.): who picks „Ein Logo“ at the start question is asked in the
  chat for the file and drops it there like any other file. It becomes the logo, and the logo round is left out.
- The logo comes with its colours, drawn from the answers, and stays as picked. Every first page shows it unchanged (or its
  inverse drawing where the ground needs it).
- The first page comes as two to three whole pages with real content. They differ in layout and in look: each carries its own
  colours, type, spacing and icons.
- The pick sets the page and all four foundations at once and stays as picked; the agent derives the missing values itself.
- The look of one page with the layout of another is a wish in the chat and gives a new round, never two separate picks.
- What a direction said in words (material, light, movement; a named example looked at online) now belongs to these pages.
- Each foundation can still be changed in its own view or in the chat; alternatives come only when the person asks.
- To check while building, on two unlike products: logos drawn before any page are not more generic, and pages around one logo
  still differ clearly in layout and in look.

## The frame of a variant (Tom 25.12., Q1 ok)

What counts is where the person works, never what kind of part it is.

- A component opened alone: its variants show only the component, each frame as tall as its content. This is the one exception
  to "a variant is always the whole page".
- A wish on the page (click or comment): each variant is the whole page in a frame one device screen high that stands at the
  changed place and scrolls through the whole page.
- A round for a whole page: full height, as before.

## What a page starts with (Tom 25.12., Q2 ok, after the two real runs b2036-r1)

The direction of the runs is right: variants differ in idea. One correction, in the agent prompt and the agent's own look at its
round: the first screen gives what the person needs first on this page by the brief, not the best picture idea. Sizes of type and
space come from the foundations, no area stays empty without a job, and a further page takes the parts the product has. No second
round of runs for it; Tom's next test shows it.

## The start state is not animated (Tom 25.12., test 14 H15)

A page stands in place when it opens; elements never slide or grow into their start state. Movement answers an action or a
change. An entrance the design wants on purpose stays free (principle 1). One general sentence in the agent prompt, no
check. Built after test 14.

## Order after test 14 (Tom 25.12., Q1 ok, after three Fable scans)

Details and findings per step: test-14-findings.md, last section. (0) Small: every change of a foundation keeps the undo; the
number of variants follows the wish; the agent judges the whole page and decides the phone per section. (1) A turn appears once,
when it is finished; until then the last finished state stays, marked "in Arbeit"; only the first page round has empty frames.
No live view of single edits. (2) One record per message of what it led to and where: undo in the chat, handled comments go,
the way to a new round, met wishes. (3) A variant is always the whole page, never a crop ("The frame of a variant"); then see what "What opens belongs to
the part that opens it" still needs. (4) Components: SDK parts, names, duplicates. (5) "The first page sets the foundations", then
the "Inspector".

## Praise on several variants (Tom 25.12., Q2 ok; test 14, H16)

"This is good" on a variant says what the next design holds. When the liked parts lie on several variants of a round, the agent
draws a new round of one page that joins them and works in the other wishes; the old round stays. A prompt sentence, no check.
Built with B2032, after the slice on the number of variants.

## A turn appears once: how (Tom 25.12., Q3 ok; B2033)

- Studio keeps a second folder per product with the last finished state; the canvas and the shell read only that one. The agent,
  checks and looks work in the product folder, which stays the only truth.
- A message sent while the last turn is still checked waits until that turn has landed; it stands in the chat at once. Each wish
  has its own checked result and its own undo.
- When the agent breaks off in the middle of a turn, Studio shows what stands, with the error line (doc session, told to Tom).

## Stop, undo, redo, history (Tom 25.12.)

- Q4 ok (B2038): while the agent works, the send button is a stop button, Escape in the chat does the same. Studio then drops what the
  agent wrote for this message, the text goes back into the input field; a waiting message can be taken back the same way.
  Picks, comments and outside edits made meanwhile stay; the agent learns that its work was dropped.
  Exception (Tom 26.12., Q3 ok; H64): an outside edit saved while a shell command of the agent runs goes with the stop.
- Q5 ok (B2038, together with the stop): Studio keeps the whole state of the product after every finished message and every pick. Undo
  and redo (two buttons, Ctrl+Z and Ctrl+Shift+Z) step state by state, foundations too, and Studio goes to the page concerned. The
  history is the chat, no list of its own: each message of the person offers "Zurück zu diesem Stand". Going back and then
  working on differently loses nothing: the later states stay reachable from the chat. Stop is the same mechanism.
  Today undo.mjs keeps 20 changes, only on the page of the change, only while its files are untouched, and has no redo.
  Tom 25.12. (Q2 ok): the old "Rückgängig" in the chat line goes once "Zurück zu diesem Stand" stands; two ways for one job is one too many.
  Doc session, told to Tom: "Zurück zu diesem Stand" means what came out of that message, not what stood before it; undone messages
  stay in the chat, paler, with the button. An edit from outside becomes a state of its own. No limit on the number (about
  16 MB for 200 states of test-14, estimated).
  Files Studio writes by itself (names, for example) are no undo step.
  Tom 25.12., after his test of undo and redo ("scheint zu klappen auf jeden fall"): also a list of the states that he can show
  when he needs it, like the history in Photoshop. This replaces "no list of its own" above. Doc defaults: hidden until opened, one
  line per state in the words of the chat line, the current one marked, undone ones paler, a click goes there. It reads the
  same states as the two buttons and "Zurück zu diesem Stand", no second store. Built after "Zurück zu diesem Stand".

## Order after the Fable check (25.12., doc session; agent-results/fable-order.md)

- One store of states carries the shown copy, stop, undo, redo, history and the record per message: a state is a list path to hash,
  the shown copy is the newest one, the record is the difference to the state before. B2034 is part of B2038. No further fix in undo.mjs.
- Studio writes a product only through `replaceFiles`; one test forbids another way (B2033 slice 2).
- One definition of "somebody works" for landing and undo. A hanging check has a time limit, before slice 3 lands.
- Order: B2033 1b, 2, 3, the waiting of 6, 4; B2038 with B2034; B2036; the inspector last. Beside it: B2035, "The first page sets the
  foundations", small independent repairs.
- B2036 is a deletion first: a later page round uses the product's own sections and components and writes only what is new, instead of
  typing the page again. The rule against rebuilt SDK parts already stands and failed; no further sentence of that kind.
  Doc session (B2036): a component changed inside a page variant changes only on that page; opened alone, it changes everywhere. An
  old draft that was not picked shows today's parts.

## A view appears when it is finished (Tom 26.12. 00:05, Q1 ok; test 14, H20, H49, H50)

- The next view is prepared unseen in the same canvas and takes the place of the old one in one step: frames, names, zoom and
  place together. Until then the old view stays and the clicked row shows that something loads.
- The same holds after that for a change by the agent: the last good version stays until the new one is finished.
- It replaces the single holds and waits that each covered one finding; they are deleted, not kept beside it.

## A component is drawn itself (Tom 26.12. 00:05, Q2 ok with a change; test 14, H51; B2041)

- An opened component is drawn on its own, no longer as a crop of a page that uses it. Its places stay under "Verwendet". This
  replaces "each different use once" in "Explorer" rule 5.
- What its screen shows is open. All variants and colours in every state, cases with other content and several widths are Tom's
  examples, not the list ("das ist nur ein beispiel. wir können es daher nicht auf immer diese 3 punkte fest machen"). So Studio
  has no fixed sections, tabs or kinds for it: it knows only drawings of the component, each with its own conditions, and the order
  and names they were given. What is worth showing follows from the component and from what the person asks for in the chat.
- Format (doc session, 26.12., from the measurement h51-probe): an Angular template beside the component; each top-level element
  with `data-drawing="<name>"` is one drawing, its markup is the condition, Studio reads only names and order. A list with fields
  was dropped: every new condition would need a new field in Studio.
- Order: (1) the component carries its own look, only the placing stays on its tag in the page; (2) an opened component shows its
  drawings, without a file one drawing with the values of its first use; (3) browser conditions (hover, focus, pressed, reduced
  motion) as an attribute; (4) each drawing has its own width; (5) the agent writes the drawings when the person asks.

## The canvas is for looking, the prototype is for using (Tom 26.12. 00:20 and 00:27, all ok; test 14, H52)

Replaces "Operate the design" of 19.12. (hover at all times, "Bedienen" by double click).

- **Canvas:** the design rests. No hover, no click into the page, no double click mode. The pointer marks, moves and zooms; the
  wheel always zooms.
- Nothing moves by itself on the canvas either (Tom 26.12. 00:32, his own words: entry animations play "nur noch im proto. da können
  sie dann ja auch richtig funktionieren"): every frame shows the finished picture, also of what appears only on scrolling. In the
  prototype all motion runs as designed, from the start each time it is opened.
- That holds for motion a page makes with its own timers too, a number that counts up for example: the canvas skips it (Tom 26.12.,
  Q2, against the proposal to accept it; H74). How is measured first, it must not need to know what the code does.
- **Prototype:** a button "Prototyp" at the top of the canvas opens the page or variant that is open now, in place of the canvas.
  The chat stays beside it, the left column folds in. The same button or Esc leads back. One page at real size with a real screen
  edge: hover, clicks, scrolling and fixed parts work as in a browser, links lead to the other pages. When it does not fit, it is
  scaled down and the percentage is shown.
- Width and height are dragged freely; a few sizes (phone, tablet, desktop) are only shortcuts for two numbers.
- Later, not now: devices, for example one that folds.
- Order: (1) the view with button, sizes and one working page; (2) links to other pages, variants; (3) the interactive mode and
  hover on the canvas go.

## A new component shows its states unasked (Tom 27.12., Q1 ok, "wenn er denn daran denkt"; test 15, H100)

- After the person took a page, the agent draws the states of each new component of its own, in the background. It derives them from
  the component; Studio has no list of states and names none. A component without any gets none.
- Two independent sources (Tom 27.12. 00:3x): what it can stand for (its inputs and data give it another look, also when nothing in
  it can be operated) and what a person does to it (only when it, or something in it, can be operated). A component can have none,
  one or both; when it becomes a link or a button later, the second kind is added. His example, not the rule: a timeline with
  finished, running and upcoming points is static, and gets hover and focus only when the points are links or buttons.
- States stand at the component whose look changes, not again at each one around it. Studio itself draws each value of an input
  that is a union or a boolean times the states of the browser, derived from the component (Tom 26.12., A2).
- It must not depend on the agent's memory: Studio names the new components in the request and asks again, once and unseen, for
  each one the answer leaves out. "None" is an answer. The person gets no message, question or gate.

## No bar for a marked section (Tom 27.12., test 15, H102)

- "Nach oben", "Nach unten", "Weglassen" and "Durch etwas anderes ersetzen" leave the canvas. The person marks the section and writes
  what they want; the agent moves, drops or replaces it. No other button takes their place.
- Moving and dropping by hand belong to a later edit mode, designed as a whole; nothing is built ahead for it.
- Edit mode, later, open (Tom 27.12. 00:4x): it must feel as good as a design tool (drag, move and more), on a real web page and not
  on an own renderer; Figma has it easier, everything there is absolute by default and auto layout came on top. Idea of the doc, not
  decided: the browser is the renderer, so a drag reads the real layout of the parent and changes order, gap or size in it;
  free placing only on purpose. To settle in a round of its own: rows that come from data, one component in many places, desktop
  and phone, who writes the source.
- Way (Tom 27.12.): step by step, the basics first, then more; the hard cases above are not all of them.
- Decided (Tom 27.12. 11:3x, after the clickable prototype edit-proto; not built yet):
  - Rows that come from data can be dragged too; Studio then reorders the data ("fühlt sich komisch an, wenn wir das nicht erlauben").
    Only static data, which goes live as it is, is dragged freely; the new order holds on every page that shows it, and Studio shows
    where while dragging. Data that stands in for a server is demo only, so its rows are not dragged and Studio says why.
  - Dragging in edit-proto "fühlt sich gut an" (Tom 27.12. 12:2x, with a real mouse). Selecting works as in Figma: a click marks the
    outer piece, each double click goes one level deeper, also into a component that stands inside another.
    The prototype is approved as a whole (Tom 27.12., "funktioniert wie expected").
  - The dragged piece stays visible in full outside its page and its list too, not only its outline (Tom 27.12., edit-proto clips it
    there). Part of step 1, with the real look: same size, fonts, colours and backgrounds as in its place.
  - A drag never changes the size of anything that scrolls: no new scrollbar, no longer scroll range (Tom 27.12., in edit-proto a row
    dragged sideways out of its list gives the list a horizontal scrollbar). Same cause as the clipping: the piece still moves
    inside its list. So while dragged it is drawn above everything, and only its empty place stays in the list.
  - Free space belongs to the row, not to the piece (Tom 27.12. 12:3x, ok). In edit-proto a piece at the left edge with
    `margin-right: auto` was dragged to the right end and all pieces stood packed on the left. Studio reads before the drag where
    the row is open, and writes margins or gaps so that it stays open there: a piece that moves from one edge to the other gets the
    space on its inner side, dropped between others the space stays at the edge it left. Read from the layout, no list of cases;
    shown live while dragging.
  - A drag always inserts, it never swaps two pieces (Tom, ok). A swap may come later as a gesture of its own.
  - One order for every screen size. An own order per screen would mean sorting several times and forgetting one; a size differs only
    on purpose.
  - The inside of a component is not edited on the page. "Go to component" (context menu) opens it, there a change holds everywhere;
    dragging the whole component on a page changes only that page. After "Go to component" a button leads back to where the person came
    from, until they navigate themselves.
    This jump and the way back are built before the edit mode (Tom, ok), as slice component-jump.
  - Studio writes the source itself on release; the agent only where the place in the source is not clear.
  - The way in (doc 27.12., Tom not asked yet, he judges it in his test): no switch and no mode of its own. A click marks as today;
    whoever presses on the marked piece and pulls, drags it. A pull that starts anywhere else moves the view as today.

## Motion editor, later, open (Tom 27.12. 00:4x)

- Wanted by Tom, "wichtig": a good editor for everything that moves, whatever the technique: transition, animation, SVG animation "oder
  was auch immer man heute nutzen kann".
- Idea of the doc, not decided: Studio reads the running motion from the browser, not from a list of techniques, and shows it on one
  time axis: play, slow down, stop at any moment, drag start, duration and curve; the source is written on release. CSS transitions,
  CSS and script animations and scroll-driven ones come from `getAnimations()`, SVG's own from the time of its `<svg>`. Motion
  that a script computes frame by frame can be played and stopped, its values are changed by the agent.
- To settle in a round of its own: where it opens (the canvas rests all motion, the prototype runs it), one motion used in many
  places, values from the foundations, reduced motion. v1 had a keyframe strip and a timeline: only the model may be taken (principle 9).
- Decided (Tom 27.12. 11:3x, after the clickable prototype motion-proto; not built yet):
  - It belongs to the edit mode, for a page and for a component alike, not to the prototype: the prototype is a read-only preview.
  - Only the chosen motion runs, and only on play; the rest of the page stands still.
  - One motion used in many places: a change holds for all, Studio marks them; one place alone only on request.
  - Durations and curves snap to the values of the foundations, a free value stays possible.
  - Reduced motion: a switch in the same bar shows that version, with values of its own.

## The prototype in its own window, links that lead somewhere (Tom 27.12. 00:5x, wishes)

- Window: the prototype can also be opened in a window of its own (Tom: "es wäre cool"). Slice after proto-shift, proto-resize and
  page-open have landed.
- Links, his wish: while it builds a page, the agent checks which existing pages it could link to. No ready rule as in v1.
  Facts: the prompt asks for a target only in shared parts (`data-page`); test 15 holds 135 `href="#"` in all its files, old
  variants included, and 8 links with a page. A link without a target does nothing in the prototype.
- Way (Tom, 27.12. 00:5x: "cool ist dann halt dass man im proto dann die seite quasi nutzen kann durch die links ... quasi schon eine
  richtige web page nur eben ohne das brain dahinter"; read as the ok to Q2): (1) the request names the pages that exist, the agent links where the content means one of them; (2) a new
  page also connects the links on older pages that meant it; (3) a link whose page does not exist yet names what is meant, and
  a click on it in the prototype offers to build it. Nothing blocks, nothing is counted.

## Studio gets its look with Studio, later, open (Tom 27.12. 00:5x, wish)

- Wanted by Tom: once the features stand, Studio gets a clean look, designed in Studio itself. His point: "studio ist ein programm,
  keine website".
- Facts: the flow speaks of a start page, sections that stand one above the other, and new sections at a place in that order
  (agent-prompt.md). Not tried: a product that is one window with areas side by side, each with its own scrolling and many states.
- Way (proposal of the doc, Tom 27.12.: "klingt solide"): no "program" mode and no set of window layouts (principle 1), Studio reads what the agent drew. First a
  run with an unlike program, to see where the flow assumes a website; only general causes are fixed. Then Studio itself.
- First run (Tom 27.12., ok to the night runs): one of the two products of the next real runs is a program.
- To settle in a round of its own: start from the existing app or from nothing, and how the result gets into Studio's code.

## A page in several states (Tom 26.12. 00:32, Q1 and Q2 ok; test 14, H53)

- A page has any number of named states ("Zustände"). Each is the same real page drawn under other conditions, never a copy, so a
  change to the page shows in all of them. Modals, signed in or out and roles are Tom's examples, not a list.
- One format with the drawings of a component (above): Studio knows only names and order, the condition is the markup.
- A state comes only from what was designed or wished. When the agent designs something the normal page does not show, it adds the
  state that shows it. Studio proposes no list and draws no combinations.
- All states of a page stand together on the canvas: the normal page on top, below it each state with its name, desktop and phone.
  On the left they unfold under the page; a click goes there. "Prototyp" starts in the marked state.
- "What opens belongs to the part that opens it" stays; its row in "Aufbau" leads to the state that shows it.

## Server data has more than the loaded case (Tom 26.12. 00:37, Q1 and Q2 ok; test 14, H54; B2041)

- Data from a server is asynchronous. What can happen to it (Tom's examples, not the list: loading, refreshing, next page, empty,
  error, next page failed) the agent derives from each data set; Studio has no list of cases and names none.
- The agent draws these cases unasked, right after the person took a variant. The variants show only the loaded case. A look the
  product already has for such a case is reused (principle 3).
- They are drawings of the part that shows the data, in the format of "A component is drawn itself": opened, all stand side by side.
- A page gets a state for it only when the page as a whole looks different.
- Exception to "A state comes only from what was designed or wished" in "A page in several states": it holds for all but these cases.
- A section can be opened from "Aufbau" with the same view as a component (Tom 26.12., Q1 ok): most lists stand in a section, and their
  cases stand there.
- Order: after the drawings of a component (B2041 slice 2) and the states of a page (H53); the prompt sentence after sm32 and r1-prompt.

## One entry, many places (Tom 26.12., Q1 and Q2 ok; test 14, H56)

- The model belongs to the data, never to a component: a component keeps plain single inputs and fits everywhere.
- "Eingaben" has a choice "Eintrag" on top. It fills every input that the place binds to the same row; single fields stay free, so
  mixed values can be tried on purpose. Studio reads what belongs together from the markup of the place. Comes after h55.
- The agent writes each entry once with all its fields; a list holds only which entries it shows, their order and what belongs to
  the list itself (a rank, for example). A change to an entry shows in every list. Holds for any product and any kind of entry.
- Order: the second point after the drawings of a component (B2041). Studio v3 has no users: no migration, no second old format.

## The waiting time while the agent draws (Tom 28.12., Q1 ok: "die ideen sind alle gut"; test 16, H110; B2046)

- (1) While a round is drawn, the agent asks in the chat what the next step needs, two or three questions the person may skip; the
  answers go into that step. No loop: it asks once per round, and nothing waits for an answer.
- (2) A desktop notification without sound when a round is there and Studio is not in front.
- (3) A trial he looks at: in the first page round, where the frames are empty anyway, the page builds up in its frame while the agent
  writes it, marked "in Arbeit", nothing clickable. Everywhere else a view still appears in one step (B2033, B2041).
- (4) A wish with several independent pieces is planned briefly and its pieces are drawn at the same time (Tom 28.12. 18:12, Q1 ok;
  H116: one wish took 212 s, nearly all of it one agent thinking and writing piece after piece). The agent decides what is
  independent; Studio names no kinds of pieces. It stays only if it is clearly faster on that wish and looks as good.
  Measured 28.12. on copies of that wish, two runs each: 168 s without, 174 s with, so not built. The first piece could start only after
  about 100 s, because the agent first thinks and builds the shared part.
- Order: 2, 1, then 3 (4 is measured and dropped). No tips and no animations to fill the time.

## Nothing hidden that nobody asked for (Tom 28.12., Q2 ok with a change; test 16, H120; B2048)

- Tom: "nichts einfach so bauen was ich erst durch zufall finden muss. eher markieren als todo intern fürs tool damit er weiß da muss
  noch was hin". The agent builds nothing the person would find only by chance, such as a thing that opens on a click.
- Where a wish needs a place of its own, the control stands on the page and leads nowhere yet. The agent keeps a note for itself that
  something still belongs there; the person sees no todo list of the tool (principle 8).
- That wish stays open until its place is designed; the open wishes Studio offers already are the way there. What opens comes when the
  person asks for it.
- Suspect: `meets` in agent-prompt.md pushes the other way, it counts a wish only when it works on the page itself. Change the
  sentence there instead of adding a rule beside it (principle 6), and look first at "Links ohne Seite", which may already be the note.

## Real runs of 28.12. (a plant nursery shop, a tool for a fire brigade; both with Claude)

- Judged as a whole: both look designed for their owner, and the variants of a round differ in idea, not only in colour. No step was
  impossible. Not run: the last wish of the shop and its pick.
- The growing first page (B2046): the drawers follow the new order; the first content stands after 182 to 352 s. Two of six pages went
  empty again for two to three minutes, because the finished file held a fault. That breaks what was agreed (the last good state
  stays), so it is fixed before Tom's test.
- SDK parts (B2048): the agent looked the parts up and used the SDK carousel in both and the SDK overlay in the tool.
- The look after a change (B2049): 4 to 53 s, it repaired something in 5 of 7 messages and ends with a sentence in the chat.
- H9 (B2040), one product, one run: a further round drawn by one agent takes as long as three drawers (560 and 565 s) with 41 % of the
  tokens and no less variety, but its first picture comes at about 500 s instead of 202 s.

## Test 17 (Tom, 28.12. 23:30, a new product from zero)

- H122 (23:41): the question beside the drawing asked who owns the list of marked titles; he answered in his own words that there will
  be a login later, and nothing followed. Cause: by design. The agent asks once per round, Studio only stores the answer
  (`chat:answer-beside`), and the agent reads it with the next message. Nothing in the chat says so. Tom, Q1 ok: the
  agent reads the answer at once; it asks back only when the answer opens something new that it cannot decide itself, else it says in
  one sentence what it noted. The new thing becomes an open wish. Everything stays skippable, the running drawings do not change. In the
  first page round the lead agent is free for this; where it draws itself, the follow-up may come after the round.
- H123 (23:45): only one of three first pages grew. Cause, replayed on the first files of all three: the class of the other two held
  a browser global that Studio refuses (`defaultView`, `window`), both only to ask for reduced motion, so every draft was held until the
  repair after the turn. The prompt names no such limit. Decided: the prompt says it and names the allowed way for reduced motion; then
  replay the first files of recorded real drawers and list what else holds a draft from the first step on.
- H124 (23:46, "prüft. aber nichts zu sehen und prüfen dauert ewig"): the check phase took about 2 minutes per page: two to three repair
  turns with 20 to 40 single edits each. All three pages got the same kinds of refusals: a forbidden browser global, "the class looks
  for … in it", and a part whose expression mixes inner and outer names. After the first repair the page drew (shots exist), but its
  frame stayed empty until every part rule held. Decided: a page that draws stands in its frame, marked, while the rest is repaired; and
  the drawer prompt names these limits before it draws, measured on the recorded real drawers.
- H125 (23:50, "puh das geht so gar nicht in das was ich mir vorgestellt hätte. ich dachte eher richtung streaming dienst aber mit
  kreativen smarten sections. kein einheitsbrei."): all three first pages missed what he pictured. Cause, read in the transcripts: in
  three question rounds nobody asked what he pictures; the feeling question offered four places as options, he answered in his own words,
  and the brief kept only "modern, creative, ambilight". So the page ideas were guesses. Suspect: his "kein streaming, nur durchforsten"
  was about the function, but all three directions forbid a player look; and "a different idea each" gives one metaphor per
  page instead of a page of several strong sections. Earlier: the open question was planned as a trial on 22.12. and not built (Q3).
  Tom, Q1 ok: an open, skippable question about what the person pictures replaces the feeling question; the words go
  unchanged to every drawer; one page stays close to them, the others may depart. Built after the test, proven on two unlike products.
- H126 (23:55, "komisch dass man effektiv die runde ja ablehnt aber so lange sich nichts ändert. er baut ja schon aber sehen tut man
  nichts"): after he turned round 1 down, the canvas showed only round 1, with "Empfehlung" and "Übernehmen", while round 2 was being
  written since 23:52. Cause: by design (B2033, Tom 25.12.): only the first page round shows frames before it is finished. Tom, Q1 ok:
  every new round shows its frames as soon as the agent starts to draw it, the view goes there and the pages grow as in the first
  round. The round before steps back, loses "Empfehlung" and can still be picked. Until the drawing starts, the chat says in one
  sentence what the agent understood and that it plans a new round. A direct change of a page still appears in one step.
- H127 (29.12. 00:00, "overlays bekommen iwi nicht den font sondern nutzen times new roman"): the list of an open select stands in the
  browser's default font. Cause, read in the code: an overlay opens in the page's body and inherits from it (B2035, 79e6f7d7dc), but
  `canvas.css` resets that body with `all: initial`, so the product's font on the host around it is lost. The page looks right only
  because the prompt has the agent set `font-sans` on every top-level part, which never reaches an overlay. The product's own
  `typography.css` sets the font on `body`, so an app gets it right. F26 had fixed this on 22.12.; B2035 brought it back, and
  `frame-themes-e2e.test.mjs` was changed to expect the inherited font for select and dialog. Decided: the page's body in Studio carries
  the product's font as in the app; the prompt line about `font-sans` goes; that test expects the product's font in every overlay again.
  To check when building: the same page after a pick, and the text colour, which the reset takes away as well.
- H128 (29.12. 00:01, "rechts hat der scrollable button margin links aber nicht zum viewport"): in a row that runs to the edges of the
  screen the left scroll button touches the edge, the right one stands 4 px off it. Cause, read in the code: an SDK fault, not the page.
  `scrollable-buttons.component.css` places the end button by an assumed box of icon button size + 0.4rem
  (`--et-scrollable-buttons-extent`), but the button is only its own size (`icon-button.component.css`); the start button is placed at
  the offset, default 0. The same 0.4rem puts both buttons 2 px too high. The docs name `extent` as a workaround. Decided: the box is
  the real button size, and the default offset is 0.4rem, so both sides stand 4 px off the edge and the right one stays where it is. To
  check when building: consumers that set `extent` or `offset`, the vertical direction (its offset default changes too), rtl, all sizes,
  the docs table and Studio's own SDK page, a changeset.
- H129 (29.12. 00:18, "was geht hier ab mit den gestrichelten linien gerade"): after he picked the start page, two sections stood in a
  dashed box and both frames said "in Arbeit", while nothing on the page changed. Cause, read in the transcript and the code: after a
  pick the agent derives, unasked, what each part shows while its data loads, is empty or fails, and writes it as a direct change per
  part (`agent-prompt.md`, "Reply which layouts you offer"). Studio marks every place whose files change (`workMarksOf`, B2033), but the
  loaded page stays as it is. The chat says nothing of it, and its line "Zeichnet eine Alternative" is wrong: any file in a round
  folder gets it (`agent-status.mjs`), also a direct change. Decided: work nobody asked for leaves the page unmarked and usable; the
  mark stays for a place the person's own message changes; the agent says first, in one sentence, what it prepares; the status line
  names a direct change as a change. Suspect, to check when building: the line under the header is a box of its own although only the
  section below was being written.
- H130 (29.12. 00:20, a shot without words): he opened the component "Statushinweis" and got an empty view, "Keine Seite zeigt diese
  Komponente gerade", although "Verwendet" names three places and "Eingaben" is filled. Cause, read in the files and the code: Studio cut
  the component itself out of the failure and empty cases of H129, so it has no `.drawings.html`; without one the view takes it from the
  page as it loads, where these cases never show. It breaks B2041 (an opened component is drawn itself). Decided: a component without
  own drawings is drawn by itself with the inputs of the places that use it, one drawing per different set of inputs; the message goes
  where a place gives the inputs. To check when building: inputs bound to values of the page, which the markup alone does not give.
  Seen in the same shot: Studio names the cut inputs by number ("Anlass", "Aussehen 3"), which tells the person nothing; and the chat
  repeats the name in each line ("Großes Filmbild: Großes Filmbild zeigt Laden, …"), work nobody asked for (H129).
  Correction (00:23, file times): the empty view was a gap in time. The states of the new components (H100) were written at 00:20:50,
  after his shot; "Statushinweis" has six drawings since then. So the case left to fix is the time until they are there: the component is
  drawn with the inputs of its places instead of the message, as decided above.
- H131 (29.12. 00:21, a shot without words): below the start page stand 16 states of it ("Filmbild lädt", "Neu hinzugefügt mit Fehler", …);
  those in the shot say "Wegen eines Fehlers wird hier nichts gezeichnet" and show the normal page under it. Cause, read in the code and
  the files: Studio sets a value of a part with `.set()` (`frame-condition.ts`), the parts take theirs as `input()`, which has none, so
  the frame fails with "Nicht zu setzen: zustand (…)" and the page stays as it loads. All 16 set such an input. The e2e tests set only
  members with a `set`. Second cause: the 16 should not exist. The agent had drawn the cases at the parts, as decided (H54: a page gets
  a state only when the page as a whole looks different); then the look told it "Die Seite sieht damit aus wie vorher … zeichne
  die Seite in `zustaende.drawings.html`" for all six changes (`round-look.mjs`), and it wrote them. Decided: Studio also sets an input
  of a part, the way the inputs of an opened component are tried out (`component-trial.ts`); that hint stays silent when the drawings of
  the part show the change. To check when building: an input the page binds as well; why the agent was not told of the failed drawings
  (Suspect: they are not looked at after a direct change); the note says "nichts gezeichnet" while a page stands under it.
  Again 29.12. 00:31, his words: "wir hatten es besprochen dass wir NICHT einfach stumpf 20 mal die fast gleiche seite rendern". True: 26.12.,
  "Server data has more than the loaded case". So the first part to build is that they do not arise, not that they draw. Proof: after a
  pick with server data the cases stand at their parts, and the page has no state that differs from it in one part only.
- H132 (29.12. 00:21, he sent the console warning "[et-icon-button] Content without the etIcon attribute is not sized by the icon
  button"): not the cause of H131. The agent writes `<studio-icon>` into an icon button as the prompt says, sized by
  `--studio-icon-size`; the SDK knows only `etIcon`. Decided: Studio's icon in an icon button takes the size of the button and the
  warning goes, without a new rule for the agent. To check when building: a size the agent set on purpose still wins.
- H133 (29.12. 00:26, "keine ahnung wer dachte das überfahren ein guter name ist oder das der hover gut aussieht"): the component
  "Titeleintrag" turns light grey under the pointer, its white name is hard to read and the year is gone; the drawing is called "Überfahren".
  Cause of the look, read in the files: the agent wrote `hover:bg-(--et-surface-tint)`. The prompt gives it this variable by name only
  (`theme-tokens`), without its meaning: a colour to be mixed in weakly, the SDK takes 6 to 28 % of it. Round 3 has it in both pages.
  Cause of the name: `states-prompt.mjs` asks for "a short name in the language of the product's texts". Suspect: nobody looks at the
  drawings of the states after they are written, so a state nobody can read reaches the person. Decided: the prompt gives each variable
  its use, not only its name, and the tint a form that is right as written; a state of the browser is named with the word designers
  use ("Hover", not "Überfahren"); the one look after a change also sees the drawn states and repairs before the person sees them, no
  round of its own (principle 6). To check when building: which other variables are used against their meaning in the recorded drawers.
  Seen in the same shot: inputs named "Posterwert" and "Bezeichnung 2" (as in H130).
- H134 (29.12. 00:27, "button stelt mehrfach in komponenten und render immer den gleichen sinnfreinen nicht abgestimmten screen", "form field ist
  auch doppelt einmal für input einmal select", "wieso ist lechtposter ein kind von scrollable? macht auch null sinn nur weil das poster darin
  genutzt wurde einmal"): two causes, read in the code. The list: `component-tree.ts` puts a part below every part it stands in on a page
  (H24, b482cc6021), so one part gets a row per surrounding, and a component of the product goes below an SDK part that only holds it. It breaks
  "each once" (bausteine-acceptance.md, "The two trees"). The screen: an SDK part still shows its uses cut out of the pages (`sdk-screen.ts`), the
  same for each of its rows, without names or order. B2041 ("an opened component is drawn itself", for every component) and H100 were built
  only for components of the product. The empty box, Suspect: the button of a component that shows it only on hover. Decided: an SDK part is
  drawn itself too, in the look of the product, its drawings named and in order. Tom, Q1 ok: every component has one row; below
  another it stands only when it is used nowhere else, and a component of the product never stands below an SDK part.
  To check when building: why "Variant" and "Size" are empty in "Eingaben".
  Why it was missing (Tom asked, 29.12.): his decision H51 (26.12., "alle varianten in allen farben bei hover, focus active disabled",
  for every component) stands, but the doc session's brief b2041-2i of 26.12. left SDK components out ("SDK components are not part of this"), and
  neither the plan nor the queue row said so to him. This part is built first after the test; its proof is his own sentence: Button
  shows its variants, colours and states at the same time, sorted, in the look of the product.
- H135 (29.12. 00:26, "wieso so große schwarze frames"): the drawings of "Filmplakat" are 768 px wide around a 200 px component. Cause, read in the
  files: the agent wrote `w-[768px]` and the page's ground on the box around the component, in both small components looked at. The prompt gives
  one width two jobs: "a width in px there also sets what its media queries and vw see", so a component drawn as on a wide screen needs a wide
  frame. Suspect: that is why it took 768, the first width of `md:`. Decided: the screen a drawing is seen on and the size of its frame are two
  things; the frame fits the component with a small even margin, a wide frame stays only where the component itself fills it.
- H136 (29.12., "wieso dauert es knapp 5 sekunden diese paar buttons zu rendern"): not measured on his project. Cause, read in the code: each
  button is a frame of its own that mounts the whole start page and hides the rest (`sdkLayoutOf`, `baustein-alone.ts`); a use the page does
  not draw, such as one in a failure case, is tried on desktop and then on the phone, and the screen waits for all answers
  (`areFramesAnswered`). Decided: goes with H134, drawn itself no page is mounted; measure before and after on this project.
- H137 (29.12. between 00:31 and 00:37, "unschön dass man beim drag drop den serverdaten platzhalter sieht"): while he drags a marked section, the empty place it
  came from still shows the dashed box and the label "Serverdaten · Titel der Sammlung". Cause, read in the code: a marked section outlines its
  data blocks (`dataBlocks` in `design-component-site.component.ts`), and nothing there looks at whether it is being dragged. Decided: while
  dragging, these outlines and labels are gone in every frame and on the dragged piece; they come back at the new place after the drop.
- H138 (29.12. between 00:31 and 00:37, "unschön dass da andauernd neu reihgenfolge geändert erscheint"): every drop writes its own line "Reihenfolge geändert." into
  the chat, six in a row, none of which says what moved. Decided: what the person does by hand on the canvas writes no line in the chat;
  they see it there, and undo and the history hold each step. The agent still learns of it with the next message.
- H139 (29.12. between 00:31 and 00:37, "studio laggt mega nach einem drag n drop eines elements"): Suspect, his own too, not measured: the start page and its 16
  states (H131) stand on the canvas on two devices, 34 full pages, and a drop makes the canvas draw the page anew (`pieces:order`,
  studio-ipc.mjs). Decided: H131 first, then measure a drop on a copy of this project with 1, 4 and 17 page views, before and after; if one
  page alone still lags, or the time grows with the number of views, a drop must redraw only what changed and is in sight.
- H131, second source (ground check, 29.12.): `agent-prompt.md:451-457` sends whatever does not show at first into drawings of the page, also in
  the direct change with the server cases, and `agent-session.mjs:386` forbids writing where the cases belong. The fix covers all three places.
- H140 (29.12. between 00:31 and 00:37, "wieso geht drag drop nicht für sdk komponenten wie hier zb die inputs"): read in the code and the files, not tried: it is
  not the SDK. The three fields are rows of a loop over `felder`, a `computed` list in the page's class; `row-order.mjs` reorders only a list
  that stands in a `signal`, so the drop is refused. Tom's decision of 27.12. (static data that goes live as it is, is dragged freely)
  covers this list: only the values in it are computed, its order is written down. Narrowed without telling him. Decided: a list whose
  entries stand in the source is reordered wherever it stands; only an order that really comes from a server or a sort stays fixed, and then
  Studio says so at the piece when it is pulled, never a silent refusal. To check: also through an input of a part, and SDK parts outside a loop.
- H141 (29.12. between 00:31 and 00:37, three shots, "die sections haben noch immer hard baked in spacings die keiner logik folgt"): G20 came back (23.12.,
  6248acc68a, only a sentence in the prompt). Read in the files: every section brings its own outer space, each another: "Neu hinzugefügt"
  0 above and `--space-5` below plus a fixed `pb-14` inside for the glow, "Vorgemerkt" `--space-5` on both sides, "Schriftzüge" `--space-6`.
  "Neu hinzugefügt" has 0 above since it was drawn below the big picture; moved, its title sticks to the edge. The spacing foundation has a
  step for the gap between sections (agent-prompt.md:218), nothing makes a page use it. Decided, replaces the doc decision of G20 "with its own
  space inside": the distance between sections belongs to the page and stands there once, from the foundation; a section carries none for its
  neighbours. Space inside it is only what its own ground or content needs, even on both sides; a glow takes no room. Which rhythm a page has,
  also none or an uneven one, stays the agent's design (principle 1). Not by a prompt sentence alone: the look at the page before the person
  sees it also reads these distances. Proof: move each section of this page to every place, the distances stay right.

## Wish audit and ground check (ordered by Tom, 29.12. 00:2x and 00:3x)

What Tom wanted or a principle asks for, and the code of today does not do. Sources: agent-results/wish-audit-_-result.md and
ground-check-_-result.md; "checked" means the doc session read the place itself. "Told" is about Tom.

Cut or left half built by the doc session, not told:

- A1 One entry written once, lists refer to it (H56, his Q2 ok). h56a-brief.md took "first two points only", the row said "Gebaut". Checked.
- A2 An overview of variants, colours and states also for the product's own components: "The two kinds are not multiplied" (H100) stood
  among his decisions but was the doc session's. Checked. Belongs to H134.
- A3 Several widths of a component (H51 c) are drawn only on request. Checked. No fixed list, the agent asks itself (principle 1).
- A4 "nichts einfach so bauen was ich erst durch zufall finden muss" (28.12.) holds only for wishes that need a place of their own. Checked.
- A5 What a click opens is not looked at in the first page round (H115). Named in the queue as open, never told. Checked.
- A6 Marking a section that has variants of its own still swaps the canvas (his Q5 ok, 26.12.: "Markieren öffnet und schließt
  nichts"). `placedAt` in explorer-tree.ts, pinned by a unit test. Checked.
- A7 The mark "überschrieben" with a reason for SDK parts (17.12.) went with the part board (29bfd50a64). Checked. Tom decides if he still wants it.
- A8 The check of the page's own grid (his Q2 ok, 20.12.) was removed the same day (80a99b4aac), the one for squeezed cards and headers on the
  phone on 22.12. (3698558ad1, by the audit). Checked in the finding kinds. Not to be rebuilt as checks: the look at the page covers
  both (principle 6, H141). Tom is told.
- A9 A variant that cannot be repaired is handed back: "Bitte wähle eine andere" (against 22.12., "no error for the person"). Checked.
- A10 Research into fewer image tokens (20.12.): its condition came true, nobody did it.

Told, but in no list, so nobody would have built it:

- A11 "Beides" (light and dark with a switch, 17.12.): the question offers it, the prompt builds one. Told once on 17.12. Checked.
- A12 The step that hands a design to an app (24.12., "after the next test").
- A13 While a data row is dragged, Studio does not show where else the order holds (Q9 ok, 27.12.). Told 28.12. 15:39. Checked.
- A14 A component that fills its row opens as a wide bar (26.12.). Told 26.12. 23:58. Checked.
- A15 Opening a page under 1 s, then under 0.3 s: last known figures miss it, not measured since the last two speed-ups.
- A16 Open variants cannot be dropped without a pick. The plan says "or discarded", the wording is the doc session's.

Against the principles, all found in the code:

- P1 Leaving out a section re-lays out its neighbour (`lone-column.mjs`). Checked. Goes, the css stays as drawn.
- P2 A first page without a shared section is a finding once further pages exist (`no-shared`). Checked. Goes.
- P3 The only overlay example the agent gets is a navigation as a sheet, from below on the phone (`navigation-sheet`). Checked. Becomes neutral.
- P4 A finding the agent could not fix becomes the person's job, always with the same advice "dunkler und kräftiger". Checked. With A9.
- P5 File names, ids and "Liest eine Datei" in the chat; a "passt" line after a change Studio already names.
- P6 Cut or overflowing type counts as broken, with no way to say it is meant. Suspect for the effect.
- P7 A round for one change of the picked logo needs at least two logos. Checked. One to four, as the other foundations.
- P8 A colour option below the SDK contrast rule is hidden from the person (against 17.12., no taste rules). Checked. Tom decides.
- P9 The prompt sends the person to "Teile", a place that is gone (two lines). Checked. The old step "Richtung" is dead code.
- P10 Images are no `et-picture` (Q16 ok, 20.12.). Checked. `studio-media` came later without his word; Tom decides.

Built without a question: A1 to A6, A9, A13, A14, P1 to P7, P9 and the measurement A15.

Decided by Tom (29.12. 10:41):

- A7: the mark "überschrieben" at SDK parts comes back, without a required reason.
- A11: "Beides" builds light and dark with a switch.
- A12: handing a design to an app comes only when everything else here works ("das kommt erst wenn hier sonst alles läuft").
- A16: open variants can be dropped without a pick, a small action at the variants.
- P8: a colour option with weak contrast is shown, with a mark.
- H56 at SDK components: the choice "Eintrag" stays away, their drawings show all values already.
- P10: `studio-media` stays, Q16 (`et-picture`) is dropped.
- A first page round in which every draft fails is not drawn again by itself: the chat says so, the next message starts anew.

Decided by Tom (30.12. 08:2x):

- After an undo the view stays on the page at the undone section: in sight, nothing moves; out of sight, the view goes to it there, never to the reopened round. Replaces the agent's proposal at H57 point 6 (B2033).
- An offered wish (card or chip) goes to the agent without the place that is open; what the person types keeps its place (f90ba9cf81, B2034).

## Test 18 (Tom, 31.12. 13:51, a new product from zero)

- H142, a question set that is answered (his shot: a chat in which only the typed message has a box): "vllt sollten meine antworten auch
  als blaue box kommen". Replaces "Answered question block: one line, no repeated user bubble" (16.12., Q1): question and answer run together as one
  grey text today, so his own words read like the agent's. Goal: the question stays the agent's text, each answer stands
  in the box of the person's messages, also a picked option and also after a restart; a pick in the canvas stays an event line.
- H143, the question for pictures after he chose 42 files: "muss nun noch mit bildern weiter drücken... weis nicht vllt besser wenn
  wir auto senden...? mhm weiß nicht...". Two "Dateien" and two filled buttons stand there, and what he chose is listed at the message
  field, away from the question. Tom, Q1 ok
  (31.12.): nothing is sent by itself. Before a choice the question shows "Bilder auswählen" (filled) and "Ohne Bilder weiter"; after
  it a row of small previews, "Mit 42 Bildern weiter" (filled), "Weitere hinzufügen" and "Entfernen". The choice no longer stands at
  the message field then, and "Senden" is not filled as long as nothing is typed.
- H144, an open question ("Wie stellst du es dir vor?"): "hier war das auch komisch mit so einem doppel input einmal der optional text udn
  darunter mein normales textfeld und co...". Tom, Q2 ok (31.12.): an open question has no field of its own, the message field
  answers it (placeholder "In deinen Worten", pictures may go along), and the question carries "Überspringen". Questions with
  options stay as they are: a small field only at "Eigene Antwort". In the same shot the agent's sentence ends with the question and the
  question stands again below it: the sentence before a question no longer repeats it (technical, no question).
- H145, the steps under a drawing variant: "korrekt so?" (122 s and 14k tokens on top, the steps below add up to 91 s and 10.1k). The
  sum on top is right, the list is not whole: a step without a name of its own ("Arbeitet …", here about 30 s of looking at the chosen
  pictures) is left out when it ends (`closeStep`, agent-status.mjs). Goal: every step stands in the list with a name, looking at pictures
  too, and the steps add up to the sum; equal steps in a row are one line. Also seen: each of the three drawers opens some 30 to 40 pictures
  one after the other, about 25 s before it thinks about the page (perf candidate, not decided).
- H146, while a page is drawn: "beim bauen flasht immmer kurz ne fehler meldung auf in graumen text anstelle vom design ein paar ms". Goal: while a
  variant is drawn its last good state stays; no message of Studio takes its place. Suspect: a half-written file (the error or loading text of
  design-component-site.component.ts); not measured. In the same shots the first frame grows upwards and pushes the round title out of view.
- H147, BLOCKS the test: "Licht im Raum" and "Von Szene zu Szene" ended as "abgebrochen" after 283 s and 321 s and their pages were deleted, "Poster öffnen
  sich" carries the same error. Cause for "Licht im Raum" (transcript, rebuilt file, Studio's own parser): its list repeated fields that its entry already
  has; Studio refused with the first error only ("Feld "titel" steht schon am Eintrag"), the agent took them out of "fields", and the
  second check found the next error of the same list ("Bildfeld "szene" fehlt in "fields""). MAX_REFUSAL_REPAIRS was used up, so the page was
  deleted. Goal: a repeated declaration is no error, one refusal names all errors of the data at once, and a drawn page is not thrown away
  for an error the agent was never told.
  Tom (31.12. 14:08): "jep alles failed. hier kann ich nicht weiter testen." The test is paused until the repair is in and Studio runs again.
- H148, after all drafts of the start page failed the chat ends with a red box "Die Entwürfe der Startseite sind nicht gelungen." over an
  empty canvas: no reason, no next step. Typing "Zeichne die Startseite noch einmal." does start a new round (layout-fan-out-failed-end.test.mjs),
  but nothing says so. Goal: the box offers "Noch einmal zeichnen", which starts the same round again with the answers and pictures kept, and says in
  one plain sentence that these are kept; the same for a later page and for alternatives of a section when nothing of them came out.
  Tom (31.12. 14:1x), on hearing that the three drawn pages were deleted: "studio hat die entwürfe gelöscht???" So a drawn page that Studio
  refuses is not deleted (today: `rm` of the round folder in layout-fan-out.mjs): its files stay until the person starts over or picks, and
  "Noch einmal zeichnen" lets the agent repair them first instead of drawing from zero. Replaces "none of its files stays" (0bf29535a2).
  Tom (31.12. 14:16): "du ignorierst unsere grundsätze". Principle 6: a slip in the data is no gate. After its one repair the page stands and shows
  what can be read; no counting of refusals, no further repair rounds. This replaces "one more repair" in H147's repair.
