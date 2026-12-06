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
