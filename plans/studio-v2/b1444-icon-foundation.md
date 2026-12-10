# B1444 Icon foundation board

Every product has `foundations/icons`. Studio shows the SDK icons it inherits as a board with the anatomy of Studio
v1's `iconSheet` (libs/studio/design/icon-sheet.ts), and a file `assets/icons/<icon-name>.svg` in the product replaces
that SDK icon in every cell (`provideIconOverrides`).

Status: in progress (builder, 10.12.).

## Slices

1. Server: `iconFoundationOf(designRoot, product)` lists the SDK's built-in icons (`SDK_ICONS`) with the product's
   override from `assets/icons/<name>.svg`, and `partsOf` adds an inherited `foundations/icons` part when the
   product merged none. Spec for both. Bite: a fresh product lists no `foundations/icons` part at HEAD.
2. Board UI (`icon-board.component.ts`): Größen (16/20/24 px with name), Konstruktion (pixel grid, centre lines,
   padding box), Strichstärke (stroke width per icon; fill vs stroke; outliers named), Ausrichtung zum Text (each icon
   inline with the product font at its text sizes, baseline and cap height drawn). Overridden icons are marked.
   An inherited part shows the board alone, a drawn one shows the board above its drawing.
3. Overrides in cells: each cell of the product gets `provideIconOverrides` from its `assets/icons`; a new or
   changed file reloads the cells. Bite: an override of `et-check` shows in a checkbox cell.
   Done so far: slice 1 (7eff974deb); the board model `src/app/icon-board.mts` (grid, stroke, overrides,
   outliers) with `server/icon-board.test.mts`. Decisions: the SDK icons come from the `@ethlete/components`
   exports whose name is in `ET_BUILT_IN_ICON_NAMES` (the `SDK_ICONS` glob only builds in Vite, not in the server);
   svgs render through `bypassSecurityTrustHtml`; the tree and the header say "geerbt" for an inherited part, not
   "gemergt" / "Gemergt aus Richtung"; Ausrichtung zum Text outlines a `text-box: trim-both cap alphabetic` span
   next to the icon box.
4. Designer guidance: how to override an icon (file name = icon name), and flow-01 asserts the board.
