# B1259 plan

Agreed with doc 06.12. Each gate is its own commit with a bite spec, in this order. Each gate is reported as
"ready for Tom: open <sketch> in Studio" with a sketch that shows it refusing.

## G0 Several variants

`sketch new` for a new part refuses fewer than 2 variants; `sketch ready` refuses a new-part sketch whose variants do
not render differently. Edit sketches of merged parts keep `--variants a`.

Status: open.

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
the sketch. Input: shots only (variant shots, no source, no sketch text files), the task brief, shots of the product's
merged parts and pages as context. Output per visible element: element, job, product part it follows; plus what
differs between the variants. Ready blocks when an element has no job, names a part the product lacks, the reviewer
says it does not fit next to the existing screens, or the variants differ only trivially (colour or size swap).
sketch.json stores the drawer's model id and the reviewer verdict side by side; Studio shows the verdict.
Runs for new parts and feature sketches; edit sketches later if slop shows there. Specs stub the reviewer command.

Status: open.

## Proof

A fresh agent draws timeline (timeline-brief.md, brief 1 only) and chat (chat-brief.md), word for word, same model
id. Reported as "ready for Tom: open <sketch> in Studio"; Tom judges the fit himself.
