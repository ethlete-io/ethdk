# @ethlete/studio

## 0.1.0-next.22

### Patch Changes

- The design commands no longer know Studio v2 products: their theme and page link checks, their refusals and the `surfaceLevelMinDeltaE` config key are gone.

## 0.1.0-next.21

### Patch Changes

- The agent's `sample --as-list` wires all records into a part input as one array, and `sample` adds missing fields to an already declared shape.
- The round no longer shows the 320 px check column; the cells are still measured out of sight, so `ready` reports a clip at 320 px to the agent only.
- Studio re-renders a product's cells when a file in its `sample-data/` changes, so a cell that threw on old sample data recovers without a page reload.
- A direction that throws while it first renders leaves only its error in the cell, no unstyled leftover of its host.
- The change sketch of a spacing, radius or typography foundation shows vorher/nachher for every merged part that reads its tokens through `var()`.
- A user cell of a change sketch draws the user part at its own start values (first switch value and first sample record), so a component with a required input renders instead of showing an error.
- The Studio v2 contact sheet of `ready` also shows each switch value a direction does not start with, plus one sample record per drawn kind, so directions that differ only in a new switch value no longer look identical.
- The ready contact sheet frames every cell at the case width, labels each case briefly, gives each direction its own block, and pictures a new switch value on a record where it renders.
- The Studio agent takes the field values of a sample record from the product's own data files and asks the designer for a value no data holds, instead of filling it in from memory.
- `sample` accepts a `--field` value only under the same or an equivalent key in the project's data or a designer note, and values an earlier `sample` call wrote no longer count as data.
- The ready contact sheet leaves out each case picture that equals its direction's start picture and names the case in the start caption; a state whose force never reaches the part is reported.
- A foundation cell whose board is a size container no longer re-renders in a loop, and `describe`/`ready` picture a foundation that shows only its example instead of timing out.
- The colours check also measures each tone's text on its own tint, as the SDK badge draws it, and a cell's warnings sit below its drawing.
- The cell's layout checks (contrast, faded, cut) wait for running transitions and animations to end, so a text that fades in no longer warns mid-fade.
- A sub-sketch of a page part now renders: the host page's required inputs (sample data such as `titles`) are filled from the cell's switch values instead of throwing NG0950.
- Ready's badge contrast hint names only the colour themes and surfaces the part renders, groups equal lines over directions as "(Nx)", and keeps the remedy on the measured colour theme.
- `design sketch new` on a part a Studio v2 product has merged refuses with the `sketch-agent edit` command instead of the "ends in sdk part" refusal or the three-variant demand.
- Studio v2: the inherited SDK view loads each component class once instead of once per theme cell, and refreshes when a merged user part changes.
- The Studio v2 assets view lists a generated size equal to the source once, and labels a sample case by the title of its record.
- `ready` and the other agent commands find the running Studio v2 whatever TMPDIR they run under: the Studio address and layout reports live under `~/.cache/ethlete-studio-v2`.
- `describe` names the type error of a direction that does not load, such as a missing module, the way `ready` does.
- Studio v2: Tailwind utilities in a drawing render with the product's foundation values, no longer with Studio's own.
- Studio v2: a `hover:`, `focus-visible:` or `active:` utility in a drawing applies when Studio forces that state.
- Studio v2: the ready check hints at a literal colour in a template class, such as `bg-[#123456]`, and points to the theme utilities. It never blocks ready.
- Studio v2: the agent guide and the create output name the Tailwind utilities per role first; own styles only where no utility reaches.
- `ready` hints, without blocking, when a decoration layer paints onto text of another section, naming both places.
- The case view's two axis selects show their role ("Zeilen", "Spalten") as a visible label, and an axis with a single choice shows only its label instead of a select.
- Studio v2 opens a sketch with many directions without freezing, and its view log records long tasks.
- Remove `tonalContrastProblemsOf` and the `RenderedTonal` filter of `tonalContrastFindingsOf`; Studio v2 measures badge and chip text in the rendered cell.
- Studio: hints, help and the design guide use generic examples instead of one test product's films and posters.
- Studio v2: the sample hints name the product's own image fields instead of a film's poster, backdrop and title art.
- The sample-text rule takes a part's image fields from the product's sample data instead of guessing them by field name.
- Studio v2 no longer filters or deletes Studio v1 sketch folders and no longer removes the old design server and skill from a project it opens.
- The Studio agent's `sample` command writes a field value no project data holds and prints a hint instead of refusing it; the sample field rule stands once, in the help.
- A surface theme name off the SDK scheme is a hint in `design check`, no longer a finding, and the Studio agent's `surface-names` command is gone.
- Ready reports copies of open sketches on every run, `ready --blocks` refuses a `pages/<x>` block, and `lookup` gives the import line of an open part.
- The lookup-many spec expects an open part among the product hits.
- The sketch-ready spec for open copies typechecks.
- A picked component that draws the same link or button several times waits for a sub-part sketch such as `components/nav-item` before it merges.
- Cells with the same theme share one stylesheet, so the rebuild view fills its 130 cells in about a second instead of about 13 s.
- The part view renders its case rows and rebuild pairs a few per task and reuses a cell's theme rules, so opening a rebuilt part no longer blocks the page with a long task.
- A colour the part view's Akzent picker offers from the product config, with no theme part defining it yet, now draws every cell in a stand-in accent instead of falling back to the default ink after one frame.
- A part's case cells draw at the first width its `definePart` declares, so a horizontal scrollable overflows its cell and scrolls sideways.
- A merged SDK board that has states but no grid (icons, chart, grid, scrollbar) now draws one cell per state in the part view instead of failing every cell with NG0906.
- A drawn case cell without a declared width shares the widest case width like a component cell, and a case that clips its content or holds a modal overlay at its fitted width gets at least the product's smallest width.
- A case cell grows from its fitted or declared width until no text in it is cut, up to the product's largest width, so a table header no longer ends in an ellipsis.
- Cases shown after "Weitere Fälle" take the shared case width and no longer widen it, so a case that shows truncation on purpose keeps its ellipsis.
- A cell stands on the product's first configured surface, never on the colour scheme's default, and a configured surface no theme part registers can be picked and draws.
- A cell the Studio view re-creates (a picked surface or accent) draws in its themes from its first frame, with no one-frame flash in fallback colours.
- Studio v2: the cut check of describe and ready reports only cut text; an image or surface running past the cell edge is bleed and reports nothing.
- Every merged SDK board appears in the SDK navigation, also one with states but no grid (foundations/colors, elevation and about 30 components).
- A drawing in a product with no spacing, radius or theme part yet keeps the SDK spacing and radius and stands on its first configured surface.
- A product without a theme part draws its configured surfaces from the type and elevation an open sketch defines for them, never from their names; a surface no theme defines stands on the neutral surface.
- The contact sheet of `ready` for a foundation sketch also holds each board its cell shows next to the drawing, such as the logo pieces at every size on every surface, so the designer sees every cell Studio shows.
- A picture too tall for one contact sheet is cut into strips of equal height, so no strip is a near-empty tail.
- Studio v2: the SDK catalog `lookup` prints for a part without an SDK match names each component's inputs with their allowed values (`[et-button]: inputs variant: 'filled' | 'outline' | ...`).
- Studio v2: the accent board draws each chosen accent on a surface as the theme that surface swaps in through `colorThemeVariants`; a swap-target theme gets no row of its own.
- Notes Studio writes itself reach the designer as Studio's, not the user's, and a merged logo coloured with product tokens no longer reopens with a colour note.
- The logo board grows a surface panel to the widest mark it holds, so a 128 px mark is no longer cut at the panel edge.
- A logo board in a sketch direction grows its column to the widest mark, so the 128 px mark is no longer cut next to the other direction.
- A product's first page now proposes its missing foundations, and picking that page merges them.
- Ready refuses a first page whose font token names a family neither Studio nor the product loads.
- `lookup` finds an SDK part under another name, such as `hero-carousel` → `components/carousel`. `create --brief`
  names the SDK part for each building block of the brief, and `ready` refuses a direction that rebuilds one.
- Studio no longer shows check hints meant for the designer (dead click targets, clipping, contrast numbers, other ready hints) in the sketch view; `ready` still prints them to the designer.
- Studio no longer shows the "Zu breit für … px" width hint under a sketch direction.
- Studio v2: a merge of a sketch still checking against a merged change says what is open (the agent's adaptation, then "Gesehen, wieder bereit"); the adapt task tells the agent the user confirms before a merge.
- Studio v2: a checking sketch the agent adapted says in its header that "Gesehen, wieder bereit" is the open step and shows that button there, without scrolling to the comparison.
- The AGENTS.md line asks the designer agent for one tool command per Bash call and to write direction files with the Write and Edit tools.
- Studio v2 comparison cells settle: a font loadingdone for faces already loaded no longer re-measures the cases, which looped endlessly.
- Studio v2: right after a merge, a ready or merge of a sketch Studio still compares answers that it compares; the merge waits up to 20 s, so an unchanged render needs no Gesehen.
- `et design check` on a product with a base checks only the product's own and overridden parts, so a product without own parts finishes in seconds.
- The sketch agent no longer prints Node's typeless-package warning for the SDK theme module, so ready's refusal is the first line of its output.
- The change view's before/after verdict waits past a cell that still loads instead of calling it a failed render.
- The Studio agent's `sample --media` also takes a file already in the product's sample data as `media/<file>` or `sample-data/media/<file>`.
- Every Studio sketch agent command starts about 55 ms faster: the Angular compiler CLI, Vite and sharp load only in the step that uses them.

## 0.1.0-next.20

### Patch Changes

- The agent's new `sample` command writes a sample record to `sample-data/`, moves its images out of `assets/` and wires the records to a part input.
- A foundation change round shows the foundation's own board next to its user previews, and `ready` of an icon foundation takes seconds instead of a minute.
- The users of a foundation in a change round render at their own stored widths, no longer labelled "unbekannt" in a narrow cell.
- A foundation's change round shows each user in its own cell at its stored width again, instead of one cell per width that drew the foundation itself.
- A foundation change draws its own board once, and a user's crop stays on the element that lost a renamed icon.
- `ready` of a foundation with many users checks its unchanged users on three pages at once, with one picture per user pair, so `ready` of an icon foundation takes about 8 s instead of 22 s.
- The Studio design guide shows how to define neutral interaction colours with the surface theme fields Studio checks.
- The Studio design guide again tells the designer to read the SDK theming skill before the first colour in a drawing.
- Flow 05's e2e takes its B1533 screenshots only when a shot path is set, instead of failing on `/dev/null`.
- `design check --product <p>` on a Studio v2 product reports each pair of adjacent surface levels of its theme whose backgrounds lie under CIEDE2000 ΔE 5 apart, and Studio shows them on the board of the theme part.
- The theme contrast check no longer swaps the surface accent through a surface's `colorThemeVariants`, matching the core resolver.
- The contrast check flags tone text only for the default accent; the theme board marks other unreadable tint and surface pairs as not usable there.
- `design check --product` reports the tone text of a colour theme a user places on a surface it does not read on.
- `design check --product <p>` on a Studio v2 product reports theme text, on-fill and tone text under their WCAG contrast threshold, and Studio shows them on the theme board.
- A product sets the smallest ΔE between adjacent surface levels as `surfaceLevelMinDeltaE` in `.ethlete/design/config.json` (5 when left out); `design check --product` and the Studio board both use it, and the board draws each adjacent level pair stacked with its ΔE.
- `design check --product` reports a Studio v2 surface theme not named after its type and level (`light`, `light-elevated`, `light-elevated-2`, `light-sunken`) with its new name, and the design guide names surface themes that way.
- `design check --product` lists links on a page that open no page as hints that do not fail the check.
- Studio v2 products: internal links that open no page are found once per path, with the pages that set them.
- A foundation change sketch in Studio draws its users with the spacing, radius and font values of its own direction instead of the merged ones.
- The Studio v2 SDK-root spec expects no inherited icon foundation for a product whose parts use no icon.
- A part created inside a change sketch of a product without a base gets a shell without the SDK import.
- Studio v2 ready checks skip the SDK-only rules (drawn buttons, SDK theming) for a product without the SDK base, and check its own custom properties against the colours foundation.
- The Studio v2 theme checks (surface names, surface levels, contrast) and the foundation board's surface ΔE pairs only apply to a product built on the SDK.
- Studio shells and agent guidance name the SDK buttons and SDK colour placeholders only for a product that builds on the SDK.
- The Studio v2 new-product dialog labels its name field and dims the canvas behind it.
- Studio v2 creates a product from a "+" in the rail with its name and base ("Ethlete SDK" or no base), and shows the base read-only in the product header.
- Studio keeps one list of the SDK-only design rules and one reader for a product's base.
- Studio finds a part's SDK components and icons by construction: an imported SDK class counts only where its selector matches the part's template, inner components (et-select's option) add their icons, and a theme foundation's example is no use.
- Studio lists each SDK component a product's parts use as inherited in the tree, shown in every product theme; inherited components and icons need the SDK base.
- An inherited SDK component's view drops the colour and variant its user pinned, so each theme cell shows the component in that theme; a self-closing usage like `<et-input />` renders with its inputs.
- Studio can override an inherited SDK component as a change sketch; it needs a reason, and the agent may start one only from the user's note.
- Studio v2: a note on an inherited SDK component starts its override, the note's text the reason; an empty note is refused. The override dialog with its own reason field is gone, and open work lists notes on inherited components.
- Studio v2: an untouched SDK override renders like the SDK component, since its direction drops the colour and variant the user's markup pins, as the before view does. A refused part note shows its reason once.
- An untouched SDK override passes ready: tokens the installed SDK defines count as defined, and a colour channel forwarded to a custom property is no misuse. A merged override shows "überschrieben" in the tree and its difference to the SDK.
- Merging an SDK override switches every merged part that used the SDK class to the override, and a sketch started afterwards begins with the override too.
- An SDK override copies the component styles one declaration per line, and ready refuses an added declaration that a later one of the same property in the same rule overrides.
- Studio feeds a part's inputs from the product's sample data: `sample-data/parts.json` maps an input to named records of a shape, each record one case, and a part imports only the shape type from `@samples`.
- Studio refuses a design part or helper that imports a file from the product's `sample-data/`, naming the file and line; fixed assets and `@samples` shape types still resolve.
- The Studio assets view lists a product's sample media under "Beispiel", grouped by records file with the shapes and part inputs `sample-data/parts.json` declares, apart from the fixed files in `assets/` under "Fest".
- `et design task` on a Studio v2 product lists the part's data inputs by shape and tells the app to wire them from its API or CMS, never from sample values.
- Studio v2: the assets counter reads fixed and sample files, named and namespace sample media imports get their records, and `et design task` lists the part's source files.
- The design task tells the agent to port the part's markup and styles into the app component and never import from .ethlete/design.
- Studio v2 keeps its dev server running after a large checkout instead of restarting and dropping the page.
- The assets view shows image files that are sizes of one image as one tile with their pixel sizes, grouped by file name (`-klein`, `-gross`, `-<n>w`, `@2x`) and marked as derived from the names.
- Studio gets a `generateSizes` helper that resizes an image to several widths with sharp, never upscaling.
- An image dropped on the Studio assets view is stored once as a source with generated webp sizes.
- A part imports an image source at a width with `@assets/<path>?w=200`, and `a.png` and `a.jpg` in one folder keep their own generated sizes.
- A sample-data record importing `./media/<file>?w=<n>` gets the generated size of that width.
- A re-drop of an image source removes the stem-named sizes and sidecar an earlier version left in `.generated`.
- `ready` of a foundation no longer lists a user as changed when its before and after crops only sit at different fractional offsets: both crops of a pair are cut at the same pixel size.
- Creating the typography of a new product ends with the typography sketch's next step, after its companion foundations.
- Ready no longer hints to drop ViewEncapsulation.None in an SDK override sketch, whose scaffold needs it.
- The agent no longer handles Studio v1 sketch folders: wait stays silent about them, and create or edit of their part deletes the folder.
- The sample-media spec builds its fixture under the real path of the temp dir, so it passes where tmp is a symlink.
- Register the CONTRAST, DEAD-LINK, SURFACE-LEVELS and SURFACE-NAMES check rules in the rule list.
- `et design task` on a Studio v2 part names the merged parts that use it, the app files that name it and how to compare it in Studio; an open sketch is refused by name with "erst in Studio mergen".

## 0.1.0-next.19

### Patch Changes

- `forceInteractions` no longer imports `node:crypto`, so a browser module can force interaction styles with it.
- `product new` writes the default page widths (phone 390 x 844, desktop 1440 x 900) from one shared list that Studio v2 reads too.
- `design sketch ready` no longer starts the `claude -p` fresh reviewer; a `freshReview` already stored in `sketch.json` still parses.
- `sketch ready` fills the Tailwind class facts of every variant in one run before its gates, not one run per variant.
- The token sheet also shows a `calc()` length in px, so a spacing scale built on one base reads like the other rows.
- `design check --product <p>` refuses a Studio v2 product with one line ("checks run in Studio") instead of reporting its parts as broken v1 parts.

## 0.1.0-next.18

### Minor Changes

- Remove `et design new`: new design work starts as a sketch in a product (`et design sketch new`).
- The sketch view folds states with the same change into one openable cell, and `sketch ready` refuses a round note addressed to agents.
- `sketch ready` hands a new-part or feature sketch to a fresh `claude -p` reviewer that sees only shots, refuses on its
  verdict, and records it with the drawer's model id in `sketch.json`; Studio shows the verdict in the status badge.
- `sketch new` refuses a new part with one variant, and `sketch ready` refuses a new-part sketch with fewer than two live variants: a new part offers 2-4 alternatives. A sketch of a merged part keeps one variant.
- `sketch check` and `sketch ready` refuse a variant whose composing part paints its own markup (`PARTS-ONLY`) or repeats a painted group instead of a part (`PART-REPEAT`); `design check` warns on merged parts.
- A note can target a whole sketch round, and "Neue Runde" asks the agent for one new round that answers every open note; `et design inbox` lists the request.
- `design status --recheck` re-renders ready sketches when an embedded base part changes and keeps them ready after a clean check.
- A ready sketch that a merge rebased, or that was judged under other check rules, is re-checked with `sketch check` by itself (after a merge and when `design serve` starts): it shows `prüft` until the check passes.

### Patch Changes

- Add a comment on a whole sketch variant from its head; the inbox marks a sketch comment without a point as on the whole variant.
- Studio displays sketch targets while their visual comparisons run and updates the comparison marks when results arrive.
- `sketch ready` refuses a round that drops an interaction a variant draws, and hover, focus or active states an edit of a merged part writes outside a grid row beside rest.
- `sketch ready` refuses hover, focus or active states drawn outside a grid row beside rest, and the guide asks picture cards for clearly visible interactions.
- `et design product new --ground <#hex>` starts the colors foundation on that page background instead of pure black or white.
- A failing file-change handler in a design server is logged instead of ending the server.
- The design server's product lock names its holder by pid and thread, and a lock left by a terminated slow-run worker
  thread no longer blocks the server.
- The class checks read a string passed to a local function that only puts it in a data field as data, not as a class.
- A whole-variant sketch comment goes stale only with its variant; an older sketch comment without a point shows on its state at 0,0.
- Studio keeps sketch frames at their settled size when a live preview replaces a picture before its images finish loading.
- A motion that only loops ends after one cycle of its loop, so its keyframes and timeline cover that cycle instead of 0 ms.
- A motion leaves scroll- and view-driven animations out of its tracks, so drawing it no longer throws on them.
- `sketch ready --no-visible-change` leaves the sketch ready for review and an explicit merge in Studio.
- The design check draws a colour switch value under the registered colour theme of that type, so no UNKNOWN-THEME is reported. Past 512 cases it draws a pairwise set and names the dropped count.
- The design check renders every possible switch case of a part under every registered theme, skips impossible cases, and warns with `SWITCH-CASES-CAPPED` past 512 cases. Studio still draws the states only.
- A merge of a part clears the earlier discard reasons of that part.
- The fresh review of a change sketch refuses ready only for findings in what the sketch changes; findings the merged part already has are notes.
- The `sketch ready` checks that a new part offers two live variants and that variants do not draw alike live in one module.
- Fresh design review flags look-alike parts, UI language mismatches, inconsistent visuals for the same role, and frames with excessive empty space.
- Warn in sketch ready and check when a deterministic finding concerns only states the sketch leaves unchanged in a merged part.
- The fresh review no longer refuses an element as an imitation of a part when the variant draws it with that part's own design helper.
- The fresh review's language check no longer counts a part's input names and values (`pressed`, `disabled`, `default`) as another language, and the refusal summary names how many reasons it follows.
- A ready sketch is re-checked only after an edit of a rule module (check rules, rules, render check, G2 reviewer prompt, sketch checks), not after every cli edit.
- The sketch check refuses a part whose first state switches on a conditional prop that another state leaves out.
- `sketch check` and `sketch ready` refuse a variant that imports a part another open sketch still draws, with one line per part, instead of type errors from the other sketch's files.
- The page switch routing no longer imports the frame runtime, so the build emits no CommonJS copy next to it.
- PARTS-ONLY and PART-REPEAT no longer propose a part name from the element's tag or class; the hint asks for a name after the part's job.
- An open change sketch of a merged part no longer fails the design check on PARTS-ONLY findings for hand-built content the merged part already has and the sketch leaves unchanged; content the sketch adds still fails.
- PARTS-ONLY refuses SDK design helper buttons in sketched parts when the product has a button part, and no longer names a suggested part after a utility class.
- A failed pick now names the picked variant as the source of the check findings and points to `sketch check`.
- A pick of a variant with marked sub-parts now merges directly: Studio opens no sub-sketches on a pick any more, and the sketch approve route and the `discardSubSketches` pick option are gone.
- The fresh reviewer at `sketch ready` gets shots of the states a variant draws (its round's asked states, the sketch's cases and the states it adds to the merged part) instead of the part's first states.
- `et design check` drops 17 Studio-only rules, with their config keys (`deniedClasses`, `nativeTitle`, `commandText`, `canvas`) and the `definePart` field `coverage`.
- A sketch runs Erkunden (3 directions), Ausarbeiten (a chosen direction merges nothing) and Mergen (one Übernehmen click merges one sketch and leaves parts with their own open sketch alone).
- A part can list `impossible` combinations of its switch values, each with a reason; Studio leaves them out of the cases it renders.
- `et design check` checks a part's `switches` and `impossible` entries and refuses a theme name in a colour switch: colour comes from the theme types.
- Check sketch sample text from shared modules and image sources, warn instead of block for merged parts, and show only the sketch's own comments.
- Record sketch notes per direction and product width and show them in Studio’s sketch listing and CLI JSON.
- Record a sketch pick per product width with `sketch pick --preset` and the Studio `width-pick` decision. The merge waits until every width has a pick, merges one variant picked at all widths, and refuses picks that differ per width.
- Include switch inputs and the colour theme type in render findings so Studio can reproduce the affected case.
- `sketch new` sends a gap in a base part, or a new component or element, to a sketch on the base unless `--product-only` or `--override` is given.
- `--override` and `--product-only` need a `--reason`, and `sketch target add` and `sketch sub-part` route base gaps like `sketch new`.
- Studio refuses new page drawings and directs new cases to a page switch value or the affected sub-part.
- Studio refuses new page switch values that only change an imported sub-part and names the part that should own the case.
- `sketch ready` refuses a page with several old drawings until `sketch migrate` sorts each one into a sub-part, a page switch value or the checker.
- Show the migration counts of a migrated page in `sketch preview` and the Studio sketch data: the drawings of today, the new switches, sub-parts and checker entries, and where each drawing went.
- The fresh review no longer reports a role as drawn in different ways when its elements share one structure and only some carry optional content such as a secondary line, a badge or a count.
- Require a reason to discard a sketch: `sketch discard --reason <why>` and Studio's Verwerfen refuse a blank one.
- Keep the reason of a discarded sub-sketch as a comment on its parent, let the parent go on without it, and show the reason in `status` and the sketch usage.
- The note a discarded sub-sketch leaves on its parent ends in a next step for the agent: the SDK part to embed instead, or "Ohne <part> weiter".
- The discard proposal after a sub-sketch discard lists the base and SDK parts, so the agent picks one by role.
- A discarded sketch keeps its reason for the next agent on that part, and the note on the parent is German and holds only the reason.
- Print the discard reason and next step of a discarded sub-sketch in `sketch report` and `sketch new` of its parent.
- Sub-sketches open leaves-first with `sketch new --for <parent>`; the parent is not ready and does not merge until each merged.
- A parent sketch shows what it waits on, keeps Übernehmen disabled, and offers "Ohne <teil> weiter" for a discarded sub-sketch.
- A sub-sketch opens as a seed with the parent direction's look; the user picks "So ausarbeiten" or "Erst 3 Richtungen".
- `design status` shows the discard line of a discarded sub-sketch also in a checkout without a git range.
- `sketch ready` and `sketch check` only warn on an `INTERACTION-REPEAT` a change sketch leaves unchanged on the merged part; a repeat on a changed or new state still refuses.
- The commit of `sketch merge` no longer adds the files of a rebased draft sketch that was untracked before the merge; the draft keeps its new files on disk and the merge output names it.
- A sketch typecheck now waits for the typecheck of its base before it settles, so no `tsc` keeps writing into the checkout after `sketch ready` or `sketch check` returns.
- `design serve` starts the re-check of ready sketches only when one needs it, and runs it at low priority. A sketch readied before check rules were recorded takes the current rules without a re-check.
- A sketch.json that lists its sub-sketches as bare `<layer>/<name>` targets loads again: each entry counts as a sub-sketch without a merged hash, so `sketch pick` works on it.
- Stamp the origin on sketches the design check opens for an undrawn app branch.
- Count only the variants `sketch ready` judged as changed since ready, so a worked direction no longer flags its rejected variants.
- A merge names a left-out untracked draft by the product's own path, not its resolved symlink path.
- The sample-data check accepts a product image whose assets folder lies behind a symlink.
- Run the re-check of ready sketches in a memory scope of its own, so its Chromium no longer drives the design server into an OOM kill.
- Record and display the creator session for each sketch round and variant.
- The CLI compiles to ES2022, so functions it sends into a page run there without a missing `__awaiter` helper.
- Draw a state without a colour in the switch equivalence check with no colour input, and map a colour that is no declared switch value to the value of its theme type.
- Add a check that draws every old state of a part against the switch case of its converted sketch and lists each as equal, different with the pixel count, or unmatched.

## 0.1.0-next.17

### Patch Changes

- `et design shot` reads and writes the same disk store of part pictures as the design server, so a shot of an unchanged part is no longer drawn again in each new process.
- The design tool keeps its compile cache in a directory of the current user, so a temp folder another user created no longer switches the cache off.
- With `DE_TRACE_LOG`, a design server traces each sketch listing (start, when its targets and rule check settle, when it answers, and requests that join it) and numbers each traced request with its query.
- A cold sketch listing in Studio answers faster on a slow machine.
- The system listing's rule checks run in their own worker again, so sketch checks no longer wait behind them.
- The resident design process keeps 8 warm pages again; 16 pages no longer made shots faster once shots switch states in place again.
- Studio design servers share the first Tailwind class-facts fill of a product across listing checkers.
- The resident design process keeps 16 warm pages instead of 8, so shooting every state of a part with many states reuses its pages again.
- The design server starts its warm-ups once every product was listed, not after the first listing, so a cold Studio load lists faster on few CPUs.
- With `DE_TRACE_LOG`, the sketch check worker traces its thread CPU time at load and per job, and the wall and CPU time of each phase of an open-sketch listing (rules, each sketch's variants).
- Live frames in Studio are transparent like their pictures: they no longer paint the product surface, and a dark
  product no longer shows Chromium's opaque color-scheme backdrop. A preview opened outside Studio keeps the surface.
- The sketch listing sizes each frame from a picture in one of the product's schemes, so a dark-only product no longer lists the size of an old light picture and its sketch pictures load at their frame size.
- `sketch check` and `sketch ready` compare variants on the product surface, as Studio shows them, so a light button on a dark product no longer counts as alike.
- Show a sketch frame as the design only, without a grey ring or padding around it, and refuse a part root that paints its own surface as `DEMO-BACKDROP` in `sketch check` and `sketch ready`.
- Sketch checks report inline rebuilds inherited from the merged target as notes.
- Sketch check and ready report inner-only state findings inherited from the merged target as notes.
- Keep every requested sketch variant available for review by requiring agents to redraw look-alikes and reserving rejection for the designer.
- An agent's old withdrawal in a sketch.json no longer hides a variant, and `sketch variant` can reuse the key of a withdrawn variant.
- Harness shots of a part taller than the viewport wait until the page has seen the resize before they count settled frames, so an overlay that re-places after the resize is drawn where it rests.
- Studio sketch guidance keeps control styling with its component and anchors redesign previews in the existing look and media.
- `sketch check` refuses a button look set on a wrapper of an SDK button, and a variant called unchanged that differs from the merged part.
- The wrapper button-look check also catches arbitrary-property classes such as `[--et-button-padding:0]` in part markup.
- New `sketch reference` command: a sketch records the look it redraws, and `ready` refuses it when no variant keeps that look unless the round says why.
- Show each design shot on its product surface so light parts remain visible on dark products.
- Sketch check and ready flag interaction states that fall back to the SDK after a variant changes their rest look.
- A full-page shot of a drawing no longer changes the font that `monospace` text draws in for the states drawn after it on the same page.
- The button-look check now treats a product class that a part puts on an SDK button, a native `<button>` or a `role="button"` element as the button, so a product's own button class is no longer refused.
- REFERENCE-DROPPED names the way out: a new variant in a new round that does not keep the reference, recorded with `sketch reference --departs`.
- `sketch check` and `ready` refuse a variant that keeps a reference look but drops an element the reference picture shows, such as a menu icon.
- `REFERENCE-DROPPED` checks only the keeping variants of the running round, so a redraw in a new round is no longer refused for a variant of a lost round.
- `REFERENCE-UNKEPT` counts only keeping variants of the running round, so a new round without a keeper is refused even when a lost round kept the look.
- Shots switch states in place on a warm page again; the per-state page from the font-history fix is reverted because it made the cold sketches list twice as slow.

## 0.1.0-next.16

### Patch Changes

- The kept sketch listing names the sketches a compare of the design server is running for (`comparing`), and Studio's sketch list asks again only while there is one, instead of every 3 s for as long as it is open.
- A kept sketch listing names no unchanged state for a part only the sketch draws, so Studio no longer shows that part as still compared.

## 0.1.0-next.15

### Patch Changes

- Studio's sketch list answers from kept comparisons instead of waiting for fresh ones, and shows a fresh comparison once it is drawn.
- `et design system --json` runs the product rules in a worker thread while the part modules load, so the listing answers faster.
- `sketch check` and `sketch ready` refuse an app shell that draws no state for a scroll behaviour the source design's notes describe, such as chrome hiding on scroll.
- The render check draws a fitted state with a scroll box at its Studio cell height, so a `vh`-capped box that scrolls in Studio fails `SCROLLS`.

## 0.1.0-next.14

### Patch Changes

- A resident design process keeps its compiled modules between commands and forgets them only when a loaded source file changed, so warm `system --json` and `check` answer faster.
- `sketch check` checks the format of all variants in one Prettier run that starts beside the typecheck.
- `design check` starts the installed-base typecheck beside the product typecheck, so a check with installed diagnostics no longer waits for the two one after the other.
- A cold `design` call that starts the resident process sends its command as soon as the resident is ready instead of on the next 200 ms poll.
- `design check --part` runs the static rules as soon as the Tailwind class facts are ready, while the part's typecheck still runs.
- `design check` reads the declared actions of each part once per product tail instead of once for the capability check and again for the action-lost check.
- `sketch check` runs the Tailwind class canonicalization and CSS generation concurrently.
- The Tailwind children of `sketch check` read their request from a file, so they start while the design server starts.
- `sketch ready` no longer stops with "Maximum call stack size exceeded" in a long-running design process when the source design holds a multi-MB inline script.

## 0.1.0-next.13

### Patch Changes

- A built-look shot reads a part's live inputs only after the app page has loaded its data, so a slow design server no longer drops the inputs and fails with NG0950.
- Studio lists the open product first and shows it before the rest of the system listing arrives. `GET /__design/system?names` answers the product names alone, and `?product=` may be repeated to list several products.
- A cold design server answers its first system listing sooner: part modules warm up only after that listing.
- The design CLI turns on Node's module compile cache, so a warm `et design` command starts about 110 ms faster.
- The design CLI loads a command's module only when it runs it, and prints `--help` without loading any, so `et design --help` starts about 40 ms faster.
- Speed up design CLI startup by loading TypeScript only when a command needs it.
- Start pending app specs alongside the static checks for a single part.
- Speed up single-part design checks by selecting app specs through part-specific dependencies.
- `et design system --json` lists through the warm design server of a resident design process that already runs and is idle, instead of starting a Vite server of its own. It never starts a resident.
- Run app specs in worker threads during resident design checks.
- Studio previews use the product’s surface color behind components such as buttons.
- Studio compiles Tailwind classes used only in a sketch, also when the product's app stylesheet limits its sources with `source(none)`; the product stylesheet needs no `@source` line for the design folder.
- Studio also compiles sketch-only Tailwind classes when the project folder is reached through a symlink.

## 0.1.0-next.12

### Patch Changes

- The design server request log records the time to the response headers, and the frame-load-failed e2e prints chunk, page-console and server timing on failure.
- Start the design server's slow-check and open-points warm-up workers after the first system listing is sent, so a cold listing no longer competes with them for CPU.
- `et design shot` draws variant rows in parallel so contact sheets with multiple variants finish sooner.

## 0.1.0-next.11

### Patch Changes

- The design server's first system listing loads a product's part modules while its rule problems run, so a cold start on a busy machine answers sooner.
- The design server logs the phase times of its first system listing: the rules of each product, the part modules, and the total.

## 0.1.0-next.10

### Patch Changes

- The built picture of an auto-sketch keeps the app's own page background behind the part instead of the transparent compare checkerboard, so muted text stays readable.

## 0.1.0-next.9

### Patch Changes

- `design check` opens the auto-sketch of an undrawn branch with the app's built look, as the `design serve` slow runner does.
- Studio motion reports now include SVG animations and capture their keyframes.
- A second `sketch ready` on an unchanged app build reuses the region check's live app shots, so it finishes faster.
- The shots of `sketch ready` (identical, same-states, changes) read and write the shared disk store of part pictures, so an unchanged state is not drawn again.
- The region check of `sketch ready` shoots the merged design and every variant at once on the run's design server, and keeps its design pictures in the shared disk store.
- A design call no longer waits 120 s for a resident that cannot start: a held start lock runs it in-process after 10 s, a resident on another build or one that ends during its start at once.
- The render and undeclared-control checks share one budget of extra Chromium pages per process, so a resident `sketch ready` stays far below its memory limit.
- The undeclared-control check of `sketch ready` reuses the cached drawings of the merged parts.
- The undeclared-control check draws the states of one part on several pages while the run has pages to spare.
- The undeclared-control check of `sketch ready` reuses the cached drawings of the sketch variant while its served files are unchanged.
- Cold `sketch ready` finishes faster, especially when embedded regions keep their geometry.
- Speed up sketch checks by reusing parallel drawing pages and stopping comparisons once two states differ.
- Two render inspections of one run that ask for the same frames at once now draw them once, so a cold `sketch ready` whose variant draws no changed state no longer inspects the sketch twice.
- `sketch ready` no longer inspects or focus-ring-checks a target state the variant draws from the product's markup and styles.
- Render check draws the largest-markup states of a part first, so the slowest load no longer starts last.
- `sketch ready` skips the control check for a part that draws as the product does and draws a run's part pictures on four pages per boot.
- `sketch ready` no longer reads the modules of a part whose stylesheet the variant changed for the undeclared-controls skip, which keeps the warm run as fast as before.
- A sketch merge that removes an action of a part also drops it from the check records of the parts embedding it, so `design check` reports no false ACTION-LOST there.
- The built-in `@ethlete/components` base comes from the installed package (`design/sdk` or a workspace's staged `.design-base/sdk`) and a missing base fails with the searched paths. The one-button stand-in is gone.
- The design action cache no longer stores a result that holds a failed action, so the next run measures it fresh.

## 0.1.0-next.8

### Patch Changes

- `design check` reports why it skipped a part's action checks.
- Design runs no longer wait forever on a lib build reader whose pid now belongs to another user's process.

## 0.1.0-next.7

### Patch Changes

- The render check gives slow-loading fonts the part's render budget before reporting a timeout.
- The render check no longer aborts when one frame of a large page needs more than 15 s to draw on a busy machine; it waits up to the part's budget.
- The action check clicks a point of a target that another element covers at its centre, and the sketches comment draft sample opens below the last row so its card covers no cell.
- `design actions` wheels a control beyond the viewport into view before its fresh-page click, counts a press that sets the declared model to the value it holds, and clicks once more when the first click only closed an open surface.
- The flows harness draws the farn sample flow the design draws, the flows page closes its thread card on the close button, and the action check picks an option of a custom select trigger.
- Uncommitted ready marks now show the required `--by <model id | designer>` argument in the suggested `design ready` command.
- Keep the full declared width when comparing a design component with its app harness.
- Idle drawings use the free draw places while no other drawing waits, so a sketch listing that compares many pictures ends sooner. A waiting low drawing stops the newest idle drawings above the kept few.
- A sketches listing still pending after 50 s, or whose request aborts while pending, logs which part waits: targets, rule check, and the rule worker state.

## 0.1.0-next.6

### Patch Changes

- `sketch cases --not` now also drops hover and focus cases that come from a control of the part, so `sketch ready` no longer asks for a state for them.

## 0.1.0-next.5

### Patch Changes

- `sketch ready` no longer draws an unchanged merged baseline again each round: kept render checks of parts with
  forced interactions now hit in a later run.
- A cropped sketch cell draws a dashed edge only on a side past which the picture draws more; empty page beyond a crop
  gets no edge. A sketch change now carries `drawn`, the box around everything either picture draws.
- Studio API level is 17: the design server has the `/__design/frame-error-location` route.
- Studio shows the source file and line of a render failure in one alert per sketch variant.
- Design commands that the resident server rejects now print its reason and exit with an error.

## 0.1.0-next.4

### Patch Changes

- Forcing the interaction states of a stylesheet rewrites only the top-level blocks it has not rewritten before.
- A design frame asks for the forced stylesheet by its hash and posts the stylesheet only when the server does not hold it yet.
- The render check inspects a switched frame of a page without embedded frames in one round trip to the browser.
- `sketch ready` finishes faster: its shot checks run while the render check still draws.
- `sketch ready` finishes faster: the render check, the type check and lint start before the gates.
- `sketch ready` finishes its render check faster: a part's merged states start drawing while its sketch states are still drawn.
- A change mark in the sketch view wraps the element that changed instead of its changed pixels, so it no longer sits
  a few px off a logo or icon, and a cropped view shows the whole changed element.

## 0.1.0-next.3

### Patch Changes

- `sketch ready` reports the static rule problems of all variants first and runs the per-variant type check only when there are none, so a refused ready no longer pays for tsc.
- The `built` variant of an auto-sketch draws the app picture at the first width the part declares, so a full-width component no longer shrinks to an unreadable strip in its frame.
- The render check keeps each page on one part and opens one page per eight states of a part, switching the page into
  the other states instead of loading it again: the studio-menu round opens 29 pages instead of 64.
- Add the `part-contrast-field` migration of `et update`: it removes the dropped `contrast` field from `definePart` calls in part and sketch files.
- The `part-contrast-field` migration now compiles to CommonJS, so `nx migrate` and `et update` can load it.
- A design part without `describe` now fails its typecheck with "Property 'describe' is missing", not with the `data` and `dataStates` fields of a list part.
- A design run no longer waits forever on the lib build when a reader process has exited but its parent has not reaped it yet (a zombie).
- Merging or picking a sketch variant now approves and commits every part file of that variant, also when the working tree already holds its content.

## 0.1.0-next.2

### Patch Changes

- An edit of the check or compare command no longer redraws every cached render picture.
- The `built` variant of an auto-sketch for an undesigned branch takes the inputs of the component in the running app, not the first design state's sample inputs.
- Studio shows the building view for fresh sketch variants whose relative imports were adjusted during copying.
- Studio shows the building view for a fresh sketch of a part with its own `shared/` folder.
- `design sketch ready` queues behind an active resident command and waits for the result on the same connection.
- The auto-merge forecast of an edit sketch names for `new` only the states whose pixels differ from `old`.
- `sketch ready` counts a state that fails to draw in one variant as a change, so an edit sketch whose new variant adds a state is never held as unchanged.
- `design check` closes untouched auto-sketches when a design state covers their app branch.
- `design shot --variants` of an edit sketch compares `new` with `old`, not with the merged part that `new` is.

## 0.1.0-next.1

### Patch Changes

- Design compare accepts identical screenshots when an in-flow design overlay expands the measured part root.
- Design action checks ignore unmatched hidden app controls and report what blocked a timed-out click.
- A sketch merge drops the rule baseline entries of its merged parts that no longer hit, instead of failing on them in its clean copy of HEAD.
- Auto-sketches use authored inputs when capturing the app, and built variant shots default to the captured state.
- A design picture holds the SVG SMIL animations of a frozen mock at its frozen fraction, so an action check no longer compares a random animation frame.
- Frozen design states also hold SVG SMIL animations at their frame.
- The motion-state check counts SMIL `<animate>`, `<animateTransform>` and `<animateMotion>` as motion.
- A sketch in progress shows "zeichnet" only while its agent changes files, and a live update keeps the chosen round.
- `design lint` flags a sentence of 8 or more words that a foundation's `html` template draws (rule `PROSE-IN-DRAWING`): the drawing keeps short labels, and the variant note holds the explanation.
- `design sketch ready` checks only the variants of the running round, not those of lost rounds.
- A design picture holds each SMIL animation at its start frame, so two pictures of an animated SVG draw the same pixels.
- The `MOTION-STILL` check also reads the local files a part imports, so an SVG `<animate>` in a helper file counts as motion.
- A drawing no longer waits two minutes for a lib build while an `nx run-many` of another target, for example `test`, names the lib.
- `sketch ready` counts a CSS class as used when a file beside another part's entry draws it, for example `busy.ts` next to `logo.ts`.

## 0.1.0-next.0

### Minor Changes

- `product new` records the parts it starts (`seeded` in config.json). Studio's tree tooltip says such a part came from creating the product, with its colours and accent, and that nobody picked it yet.
- `design check` and `sketch check` now print one line, `<product> base: N own tsc errors, skipped`, naming how many type errors an installed base shows on its own and are not counted against the product.
- `sketch merge`, `part remove` and `commit-hunks` record what they wrote to a merged part, `fixtures.ts` or
  `capabilities.json` in `.git/et-design-approved.log`, so a pre-commit guard can refuse a hand edit of those files.
- `definePart` takes `viewports` to draw a state in a short window, and a product's `minWindow` sets the lowest one.
- `design part remove` refuses while a capability place names the part, repoints them with `--repoint <id>=<part>:<action>` (also on an already removed part), and drops the part's rule baseline entries.

### Patch Changes

- Warm design checks run related specs when the checkout is reached through a symlink.
- The sketch typecheck resolves real paths only for part files and fixtures, so shared folders keep their given path under a symlinked temp folder.
- Skip Git-dependent edit checks when serving a design outside a Git worktree.
- A product typecheck in a checkout reached through a symlink no longer fails on an error its installed base shows
  on its own, and prints each error once, relative to the checkout.
- The design server keeps Vite's optimized dependencies across a restart: servers of one build share a package
  snapshot named by its content, so Vite no longer re-optimizes on every start.
- `sketch check` and `sketch ready` require a `hover` and a `focus` state when a part declares a pointer or
  keyboard control, on top of the cases the sketch recorded.
- Round 1 of a `sketch new --override` with several variants draws each variant at rest plus its `--asks` states, and refuses before drawing past the frame budget.
- A lib build reader file holds a design run back only while its pid still has the start time recorded at registration.
- A lib build reader is checked by its process creation time on Windows too, and a reader file without a start time stops blocking after 30 minutes.
- A part frame shrinks back to its content once its web font loads, so its height no longer flips between loads and a
  state mark sits on the element it marks.
- `sketch ready` now typechecks every open variant and refuses a sketch with a TypeScript error, as `sketch check` already did.
- In the first round of a new part, `sketch check` and `sketch ready` name hover and focus cases as round-2 orders
  instead of refusing them, so a rest-only round 1 can reach ready.
- A host part's call to an SDK design function, such as `button()`, draws markup the SDK part of the same name owns,
  so `design check` no longer asks the host for that control's interaction states.
- The live action check wheels an element outside the viewport into view before clicking it, and counts a press that sets
  a model to the value it already holds as its declared change emit.
- `sketch ready` records the actions each variant declares; the merge keeps only the picked variant's in the check
  record, so no stale ACTION-LOST remains. ACTION-LOST names `design ready` as the removal path.
- `design check` and `sketch check` no longer fail on a type error an installed base shows on its own, such as one from
  another release. Errors the product causes still fail, and each kept error shows its detail lines.
- `sketch round --asks` now updates the `atRest(...)` wrap of round 1, so an override sketch draws the states it asks for. The asks of the wrap no longer count as undefined classes.
- `sketch ready` refuses a round-1 override variant that removed the `atRest` wrap the tool added. A source state
  (`pressed`, `scrolled`) maps only for the part's own elements, or any `group-data` variant for an `elements/` part.
- `sketch check` and `sketch ready` require a state for each state the source design styles: `aria-pressed` is
  `pressed`, a Tailwind `data-[x=y]` or `group-data-[x=y]` variant is `y`.
- `sketch check` and `sketch ready` refuse sketch text whose glyphs run out of an unclipped box (`TEXT-OVERFLOW`), and
  count a source label only when a state writes it as a text of its own.
- A sketch variant that changes a token part's stylesheet (for example `foundations/colors`) now counts as changed:
  Studio shows all its states and `sketch check` no longer folds them as equal to Aktuell.
- Sketch check and ready refuse two states as alike only when they render the same pixels, not over a faint tint.
- `sketch check` no longer warns of an unknown colour theme the product's app stylesheet registers, nor of low text contrast on a surface that follows the text colour
- `design check` now checks an action a part declares on an element an embedded part draws, when that embedded part
  does not declare the action itself, and reports ACTION-FAILED when the app never fires it.
- The textless shot of `sketch check` hides glyphs in place instead of emptying text nodes, so a table keeps its layout and icons and TEXT-ONLY only reports states that change their words.
- `design compare` no longer lets a forced hover or press open a delayed tooltip in a state whose design draws no
  overlay pane, so a slow run cannot record and cache a stray `PANES 0 vs 1`.
- `@assets/...` in a part a sketch borrows from another open sketch (for example `foundations/logo`) now resolves to the lending variant's own `assets/` folder instead of failing with "Cannot find module".
- `sketch check` names every overflowing text of a frame, and no longer asks a part to draw the pressed state of a
  control inside it or a group state an outer element switches.
- A layout part is no longer asked to draw a group state the source switches in place on another element, such as the hero's ambient off on the app shell.
- A sketch frame with a declared width hugs the width its part paints, per state, instead of keeping an empty strip at the right.
- The design server no longer closes idle keep-alive connections itself. After its event loop was blocked past Node's
  idle timeout, the close fired before the waiting request was read, and a client that reused the socket got
  ECONNRESET.
- A sketch listing waits briefly for a picture whose draw is already running, so the frame of that state is no longer left out.
- Sketch listings asked at the same time share one `git status` and one `git ls-files` read: a listing
  reuses a read started after it arrived, so it never answers from a working tree older than its request.
- Only the listing of one sketch (`&sketch=`) draws an unsized fitted shot of the product's part; the full sketch
  listing answers without these draws again, and the Studio keeps each shot size the compare of a sketch listed.
- A sketch listing draws a fitted shot of the product's part that has no kept picture and no recorded size, so the
  sketch view always gets its frame size and the frame no longer changes width when the picture arrives.
- With `ETHLETE_DESIGN_LISTING_LOG=1`, a design server logs each sketch listing that leaves a frame out, naming the listed frames and the draw each left-out one waited for.
- A design server started from Studio's bundled design tool no longer reports restart or update while it meets Studio's API level and build time. A newer build of the project's installed cli still asks for a restart.
- Move the helpers cli and design share into the private `libs/cli-core` lib; the published `@ethlete/cli` keeps the same file layout.
- `et design` now needs an installed Ethlete Studio (or `ETHLETE_STUDIO_DESIGN`) and stops with a clear error without one; the cli no longer bundles the design tool.
- `design-exploration` drops its five Studio reference files; agents read that text from `et design mcp` (server instructions and the `design_guide` tool).
- The design tool builds on its own (`nx build design`), and Studio's bundled design runtime now takes its dependencies and source hash from `libs/design`.
- Studio's design runtime builds from the `libs/design` entry (`src/bin.ts`), and the sketch-stylesheets spec names the failed phase and the phase times.
- Move the design tool into the private `libs/design` lib; the published `@ethlete/cli` keeps the same file layout.
- Studio's bundled design tool is built from the `libs/design` entry, no longer from the `@ethlete/cli` build; it carries Studio's version.
- The design server loads vite and @tailwindcss/postcss from the served project first, and falls back to its own copy when the project has none.
- The design server starts when a package file disappears while it takes its snapshot, for example during a rebuild.
- The design server identity no longer reports `installed` and `runsInstalledCli`; `judgeServerIdentity` and the editor tsconfig fallback to `node_modules/@ethlete/cli/design` are gone. Studio API level is 16.
- Drop three design exports only specs used: `writeRuleBaseline`, `journaledPickOf` and `staleSlowPartsOf`.
- The design server no longer serves `GET /__design/thumb`. Legacy calls draw through `/__design/shot`; Studio API level is 15.
- Drop three unused design exports.
- Drop the wireframe kit: `@design-system/kit`, the `WIREFRAME-KIT` rule, the `kitUses` count of a listed part and the
  Wireframes group of the part tree.
- A call variant picture from `/__design/shot` now ends with the drawing instead of filling an 800px viewport.
- `sketch new --cases <state,…>` and `sketch cases` record the cases the source design shows of a part; `sketch check`
  and `sketch ready` refuse a variant without a state for each and name the missing ones.
- `sketch check` and `sketch ready` refuse a variant with two states that draw the same picture in every frame (within
  the judge's tolerance of 12/255), also when one is the other's rest state; this replaces the warning for such pairs.
- On a product drawn from a source design (`product new|set --source`), `sketch check` and `sketch ready` refuse
  a sketch until `sketch cases` records its cases.
- A refused `sketch new` or `sketch add` names the open sketch that already targets the part.
- A `design check --part` in the resident design process settles the part's slow rules on the harness build the
  process keeps up, instead of a full build of the harness app per check.
- The `APP-SPEC` slow rule of `design check` runs only the related specs that did not pass on the files they reach
  today; which specs passed on which files is kept under `node_modules/.cache/ethlete-design/app-specs`.
- A design server start hashes the cli files again only when one of them was added, removed or written, so a
  process that starts servers repeatedly no longer reads every file each time.
- A resident `design check` keeps the spec ledger and file hashes in memory and walks the reach of all specs in one pass, so the slow spec step is fast both warm and cold.
- `design check` and `design serve` run the APP-SPEC specs of the slow rules beside the harness compare once the
  harness app is built, instead of after it stopped.
- The resident design process keeps one vitest per spec config up between checks, so the slow spec run of
  `design check --part` no longer starts vitest and compiles unchanged files each time.
- `sketch ready` runs its picture checks together on one shared shooter, and the region check uses the
  resident's watch-built harness: about a third faster on a part or page sketch.
- A resident `design check` that stays silent past the silence limit no longer drops to the in-process path while the
  resident process still lives; the limit now only catches a resident that is gone.
- `sketch ready` starts the region check of a page sketch together with the other picture checks, and
  the live compare shoots the live states of a page together instead of one after the other.
- A resident `design check` no longer walks the same app files again on each check.
- `sketch ready` skips drawing states whose markup a merge leaves unchanged, so sketches of widely shown parts get ready much faster.
- The action and compare shots freeze an app's infinite animations at the design's frame also when the app builds the frozen mock with its own classes instead of the design's block class.
- A sketch that merges by itself with no visible change merges about twice as fast: app specs run only for changed sources and stylesheets, and the merge typecheck reuses the last merge's state.
- `design task --verify` accepts `@theme` entries in the app stylesheet that only reference the product's foundation tokens and the SDK `--et-surface-*` tokens.
- `design sketch ready` refuses a variant that drops a control state a completeness rule requires, naming the state and the rule.
- `design task --verify` verifies one part on its own when every hunk of the commit only swaps identifiers (a token rename, read from the diff); the files outside the part are listed as a note instead of refusing.
- A bare `design task --verify` passes over a commit that only restores a part's earlier content (a wiped tree's restore, a revert) and verifies the commit that wrote it.
- `design sketch merge` no longer writes a `shared/` file that no merged part imports into a target when another part's
  `shared/` already holds the same file byte for byte; the copy is dropped.
- `design sketch ready` checks for dropped required control states without drawing the parts their controls name, and
  reads the merged part from the completeness cache.
- `design compare` shoots a harness host whose content is inline-level at the box of that content, so the strut of the
  line box an `inline-flex` root sits on no longer makes the app picture taller than the design.
- `yarn et:design --working-tree` builds the design tool with the studio build script, so it finds `source-hash.js` and runs.
- A no-visible-change auto-merge left uncommitted now records its part files as approved, and `design commit-hunks merged.json --part <p>` commits the part's files with its entry when they hold the recorded hash.
- The focus probe now flags a ring clipped by one pixel, and `sketch ready` accepts a variant that frees a clipped focus ring as its change, though it moves no pixel at rest.
- Require Studio overlay components to have a design part and include overlay and route targets in design coverage checks.
- `design check --rules` fails on a view that no design part implements.
- Studio checks interaction states where controls are owned and flags drawings that duplicate an embedded part's states.
- Design checks now detect clipped focus rings on embedded controls in rest frames.
- `sketch check` and `sketch ready` let a variant drop the interaction states of a control the part does not own.
- The render check flags a scrolling box whose end has less inset than its start (`END-INSET`), and `design shot --states` shows each scrolling state at its end.
- `design check` raises a `missing-state` open point on a part that draws a box made to scroll vertically but lists
  no state in `scrolls`, so its scrolled end is drawn and END-INSET can check it.
- Compare counts a pane mock drawn inside another but reaching outside its box, such as a submenu, as a pane of its own.
- The design server no longer hangs silently at its memory limit: its scope has no MemoryHigh, so it is killed at
  MemoryMax. Its warm spec runner, spec runs and harness builds each run in a scope of their own.
- `sketch merge` with a variant argument now says so, keeps the `--note` text in its suggested command and points to `sketch pick`; `sketch pick --help` says that pick merges at once.
- The design server logs one line for each event-loop block over 1 s: its length, the main thread's CPU time, run-queue wait and major page faults, the GC pauses, the open requests and the phases that ran in it.
- A change to a part file, such as a merge, now names the part and every part that embeds it in the `parts` event and lists the new imports, also when no frame drew the part yet
- A full `design check` right after the resident design process restarted reuses its drawn results again: a module
  Vite answers with 504 while its dependency optimizer starts is fetched again instead of counting as a change.
- `sketch ready` refuses a variant that draws no state with a source design label such as a `3D` badge; `sketch cases --not` dismisses one.
- The warm spec vitest of the resident now notices a file rewritten with an unchanged mtime, so a check no longer passes a spec on the file's old content.
- Run warm design-check specs with the Vitest CLI test environment and include SDK error details in APP-SPEC findings.
