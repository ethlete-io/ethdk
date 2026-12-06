# @ethlete/studio

## 0.1.0-next.18

### Patch Changes

- Add a comment on a whole sketch variant from its head; the inbox marks a sketch comment without a point as on the whole variant.
- Studio displays sketch targets while their visual comparisons run and updates the comparison marks when results arrive.
- `sketch ready` refuses a round that drops an interaction a variant draws, and hover, focus or active states an edit of a merged part writes outside a grid row beside rest.
- `sketch ready` refuses hover, focus or active states drawn outside a grid row beside rest, and the guide asks picture cards for clearly visible interactions.
- `et design product new --ground <#hex>` starts the colors foundation on that page background instead of pure black or white.
- A failing file-change handler in a design server is logged instead of ending the server.
- The design server's product lock names its holder by pid and thread, and a lock left by a terminated slow-run worker
  thread no longer blocks the server.
- A whole-variant sketch comment goes stale only with its variant; an older sketch comment without a point shows on its state at 0,0.
- Record and display the creator session for each sketch round and variant.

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
