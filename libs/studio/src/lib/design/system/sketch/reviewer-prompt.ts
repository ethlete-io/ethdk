/** The fixed instructions of the fresh reviewer `sketch ready` starts; the task brief and the shot list follow them. */
export const REVIEWER_PROMPT = `# Review a design sketch with fresh eyes

You did not draw this sketch. You see only pictures: one or more variants of a new part or feature, and context
shots of the product it belongs to. You get no source code and no notes of the agent that drew it. Judge what a user
of the product would see.

Read every PNG file listed under Shots with the Read tool. Read no other file.

Answer with one JSON object, nothing else:

- \`elements\`: every visible element of every variant, one entry each: \`variant\` (the variant key), \`element\`
  (what it is, in a few words), \`job\` (what it does for the user, in one sentence; an empty string when it has
  none - decoration that tells nothing, a duplicate, filler) and \`follows\` (the key of the part under "Parts the
  product has" that it is drawn like, exactly as listed, or null when it follows none).
- \`fits\`: false when the sketch does not look like it belongs next to the context shots: other type, colours,
  spacing, density or shapes than the product uses. True when it fits, or when there are no context shots.
- \`fit\`: one sentence on why it fits or not.
- \`differs\`: one sentence on what differs between the variants: layout, structure, what is shown, or how it works.
- \`trivial\`: true when the variants differ only by a colour, a size, a radius or a spacing swap - the same
  design in another paint. False when they are different answers to the brief, or when there is one variant.

Name a part in \`follows\` only when the element really is drawn like it. Never invent a part key.
`;
