# B1259 tomflix feature briefs

Tom 06.12.: tomflix's real features, catalog browsing and wish list, in the customer's voice, given word for word
(`--order`) to a fresh run that builds them itself (no `--from-run`): once for the baseline (CLI built from
710e14b3c3, before G0) and once for the proof (with G0-G2).

- Order: [orders/features.md](orders/features.md)

Baseline: `yarn client-run --order plans/studio/b1259/orders/features.md --sdk-commit 710e14b3c3 --model claude-opus-5-5`

Recorded per run: run dir, model id, the sketch in the run copy, its shot and `sketch check` output.

## Baseline run 2026-12-06-1650

- Run dir: `~/dev/client-runs/2026-12-06-1650` (tomflix in `tomflix/`, queued for Studio's next start), SDK 710e14b3c3,
  model claude-opus-5-5, 34 turns, $7.32.
- Sketches: one, `pages/catalog`, ready, not merged, 3 variants (a "bisheriger Look", b "Warmes Kino", c "Kühles Archiv")
  as moods of a new product. No part merged, no components/elements of their own.
- Wish list: not drawn. The agent waits for Tom's mood comments ("collected enough") before any further page.
- Tool refusal it worked around: own colours per mood; all three keep the turquoise accent.
- `sketch check`: ok; warnings: 36 frames over the budget of 24; `top` text contrast 1.2:1 in a and b
  (`~/dev/client-runs/2026-12-06-1650/sketch-check.log`).

## Proof run 1 2026-12-06-1811

- Run dir: `~/dev/client-runs/2026-12-06-1811`, SDK with G0-G2, model claude-opus-5-5. Stopped after 14 min: the agent ended its
  turn waiting on 3 background sketch subagents, and `claude -p` killed them after 10 min. Fixed in f178fdaec1.
- No sketch ready, no fresh review, wish list not drawn. G1 fired live: 28 PARTS-ONLY on `components/title-card`; the agent split
  it into sub-parts.

## Proof run 2 2026-12-06-1827

- Run dir: `~/dev/client-runs/2026-12-06-1827` (queued for Studio's next start), model claude-opus-5-5, 35 min, $14.01. Agent
  exited 0 and stopped on its own: both page sketches fail `sketch check` with errors it cannot fix in design files.
- Wish list: drawn (`pages/wishlist`, 3 variants), not checked, in progress. `pages/catalog`: a drawn, b and c empty, in progress.
- Ready with a G2 pass: `components/poster-card` (3 variants), `elements/shell-primary` (3 variants). Fresh reviewer (opus):
  fits, not trivial, 0 refusals.
- G1: PARTS-ONLY fired on `elements/shell-primary` (desktop-katalog, desktop-wunschliste); the agent split out sub-parts.
- Stop cause: `sketch check pages/catalog` typechecks the files of the other open sketches (`components-poster-card`,
  `elements-shell-primary`) and fails there with TS2307 on their own sub-parts (`@system/components/poster-caption`,
  `nav-pill`, `toolbar-capsule`, `nav-tab`, `page-slot`). The page imports parts that are not merged yet.
