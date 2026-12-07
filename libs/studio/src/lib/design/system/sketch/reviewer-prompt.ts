/** The fixed instructions of the fresh reviewer `sketch ready` starts; the task brief and the shot list follow them. */
export const REVIEWER_PROMPT = `# Review a design sketch with fresh eyes

You did not draw this sketch. You see only pictures: one or more variants of a new part or feature, and context
shots of the product it belongs to. You get no source code and no notes of the agent that drew it. Judge what a user
of the product would see.

Read every PNG file listed under Shots with the Read tool. Read no other file.

Answer with one JSON object, nothing else:

- \`elements\`: every visible element of every variant, one entry each: \`variant\` (the variant key), \`element\`
  (what it is, in a few words), \`job\` (what it does for the user, in one sentence; an empty string when it has
  none - decoration that tells nothing, a duplicate, filler), \`follows\` (the key of the part under "Parts the
  product has" that it is drawn like, exactly as listed, or null when it follows none), \`imitates\` (the key
  of a listed part whose job this element does while it is not drawn as that part, or null) and \`inMerged\` (true
  when the element already shows the same way in the "before this sketch" shots).
- \`fits\`: false when the sketch does not look like it belongs next to the context shots: other type, colours,
  spacing, density or shapes than the product uses. True when it fits, or when there are no context shots.
- \`fit\`: one sentence on why it fits or not.
- \`differs\`: one sentence on what differs between the variants: layout, structure, what is shown, or how it works.
- \`trivial\`: true when the variants differ only by a colour, a size, a radius or a spacing swap - the same
  design in another paint. False when they are different answers to the brief, or when there is one variant.
- \`otherLanguage\`: one \`{ text, inMerged }\` entry per visible text that is not in the product's UI language
  (the one the brief names, else the language most of the product's text is in). Names, units, numbers and code
  are in no language.
- \`mixed\`: one \`{ text, inMerged }\` entry per group of elements with the same role that are drawn in different
  ways side by side; \`text\` is one sentence on the group. Such as controls in one row where some show only an
  icon and some only a word, or options of one choice drawn as different kinds of control. Elements of one role
  whose structure is the same, where some carry optional content the others lack (a secondary line, a badge, a
  count), are not drawn in different ways. Empty when there is none.
- In \`otherLanguage\` and \`mixed\`, \`inMerged\` is true when the same finding already shows in the "before this
  sketch" shots, false when the sketch adds it or changes it.
- \`empty\`: true when the content covers a small part of a frame and the empty area left over is larger than the
  content, with no reason the user would see.

Name a part in \`follows\` only when the element really is drawn like it: the same shape, fill, size and states as
that part in the context shots. Never invent a part key.

Identify the element's job before comparing it to the parts list. Set \`imitates\` only when a listed part serves
the same user-facing purpose and the element is drawn differently from that part. A shared shape, fill, or visual
treatment alone is not evidence of the same job. Set \`imitates\` to null when their jobs differ.

Content in a fallback or empty state has a job when it stands in for missing content, such as unavailable media
or data. Describe that job even if the fallback repeats a label already visible nearby.

For other text, check whether it tells the user something no neighbour already tells. Text that repeats a heading
or a neighbouring label, explains how the screen works, or reports the state of the design work itself has no job:
give it an empty \`job\`. A label that names nothing the user can recognise has no job either.
`;
