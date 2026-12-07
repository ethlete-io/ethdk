# B1259 plan

Agreed with doc 06.12. Each gate is its own commit with a bite spec, in this order. Each gate is reported as
"ready for Tom: open <sketch> in Studio" with a sketch that shows it refusing.

## G0 Several variants

`sketch new` for a new part refuses fewer than 2 variants; `sketch ready` refuses a new-part sketch whose variants do
not render differently. Edit sketches of merged parts keep `--variants a`.

Status: done. Both refusals live in system/sketch/several-variants.ts.

## G1 Parts only

Measured in the render through the part marks (part-marks.ts), not in the source.

- A part that composes (its render holds sub-part marks) paints nothing of its own beyond layout: no own text,
  background, border, image or shadow outside a sub-part mark.
- A leaf part may paint, but a painted group drawn 2+ times with the same structure (track rows, list items) is
  always a finding: draw it as its own part first.

`sketch check` reports each finding with the element, its text and `sketch new components/<name>`; ready blocks.
Applies to every layer, pages too. Whether a leaf is one thing is G2's call.

Status: open.

## G2 Fresh reviewer at ready

`sketch ready` starts the reviewer itself as a separate process (`claude -p`, opus, fixed prompt), so it never drew
the sketch. Input: shots only (variant shots, no source, no sketch text files), the task brief, and as context shots of the
product's merged parts and pages, else of its open sketches and foundations; with none, the brief alone, never a
block for missing screens. Output per visible element: element, job, product part it follows; plus what
differs between the variants. Ready blocks when an element has no job, names a part the product lacks, the reviewer
says it does not fit next to the existing screens, or the variants differ only trivially (colour or size swap).
sketch.json stores the drawer's model id and the reviewer verdict side by side; Studio shows the verdict.
Runs for new parts and feature sketches; edit sketches later if slop shows there. Specs stub the reviewer command.

Status: open.

## Proof

Tom 06.12.: the proof runs in tomflix (client test); the Studio baselines are history only. Nothing in G0-G2 may assume
Studio's own parts or screens: a fresh product with few screens must work.

A fresh agent draws timeline and chat (tomflix-briefs.md), word for word, same model id, in a copy of the last client
run. Baseline with the CLI built before G0; proof with G0-G2. Reported as "ready for Tom: open <sketch> in Studio";
Tom judges the fit himself.

## Visible design (V)

Track 2, one designer, against flow-spec.md. Each V is a Studio sketch Tom judges.
Tom 07.12.: no controls in the void. Every V from now on is drawn in place, as a change sketch on the real Studio page
that shows a worked part, with the merged shell, toolbar and canvas around it; the variants differ in where it sits.

- V1 case-switches: one render with the part's real inputs as switches (done to r2 d).
- V2 case-fan: fan one axis as rows, a second as columns (r1 drawn).
- V3 finding "Zeigen": each check finding sets the switches to its case (flow-spec "Worked view").
- V4 merge view of a shared part: only changed cases as label | vorher | nachher, equal cases listed, every embedding
  page vorher/nachher, "ändert sich mit" in the tree (flow-spec "Shared parts").
- V5 widths: pick per width, the worked page "frei" slider with breakpoint ticks (flow-spec "Widths").

## Rule audit

All 113 rules classified (helps any product / Studio-only or single case / redundant once G0-G2 exist), one-line
reason each, listed to Tom via doc. Nothing deleted before his ok.

## Findings

- Q23 (6ac346b38e): the aligned case rows show each case once, at its smallest width, so a part's
  second width (poster-card 176) is no longer drawn in the sketch view, and a comment placed on a shot
  of that width does not show. Doc 06.12.: later, not now.
- Q23: `variantSubPartsOf` in system-tree.ts is unused since 6ac346b38e; left while the held D1 hunk sits
  in that file.
- Tool gap (Q18/Q20, 41287d11e7): pre-commit lints the working-tree file, not the private index
  (GIT_INDEX_FILE), so a private-index commit fails on another agent's uncommitted lint error
  (here B1251's `import type` at render-check.ts:16, auto-fixed and left uncommitted with B1251).
  After the commit, the shared index still holds the old HEAD for the committed paths and shows a
  staged reversion until `git reset -q -- <paths>`; git-safety or a helper should do that step.
- Q20 (41287d11e7): with single-word ids registered (PART, BASE, SKETCH, NOTE), the check summary prints
  count lines like "PART 0" next to the "PART <product> ..." lines. The summary must not print ambiguous
  count lines for single-word ids. Doc 06.12.: not urgent.
- Badge merge (77ed4bf643): a merge that drops states leaves their hashes in implemented.json (16 for
  approved/awaiting-approval/awaiting-sub-parts on components/sketch-status-badge). The merge must drop the
  implemented hashes of states it removes. Doc 06.12.: finding, not blocking.
