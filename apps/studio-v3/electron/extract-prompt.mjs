/** The marker line that opens the component turn of a page split. */
export const EXTRACT_MARKER = 'Studio zerlegt die gewählte Seite in Bausteine.';

const placesOf = (group) => {
  const counts = new Map();
  for (const { section } of group.places) counts.set(section, (counts.get(section) ?? 0) + 1);

  return [...counts].map(([section, count]) => `${section} ${count}×`).join(', ');
};

const repeatsOf = (groups) =>
  groups.length
    ? ` Studio found these structures repeated on the page; each becomes a component, used at every one of its places:\n${groups.map((group) => `- ${group.id} (${placesOf(group)}${group.holds ? `, holds ${group.holds.join(', ')}` : ''}), first place:\n\`\`\`html\n${group.html}\n\`\`\``).join('\n')}`
    : '';

/** The one message of the component turn: the repeated structures Studio found in the staged elements under `dir` and how to lift each into a component without changing the page. */
export const extractPromptOf = (groups, dir) => `${EXTRACT_MARKER}
The picked start page is split into elements, one per section, staged in \`${dir}/elements/<id>/<id>.html\`.${repeatsOf(groups)}
For each component write two files with Write:
- \`${dir}/components/<id>/<id>.html\`: the markup of one place, copied from the page with every value that differs between places replaced: text by \`<studio-prop name="<prop>"></studio-prop>\`, an image source by \`studio-src="<prop>"\` in place of \`src\`, any other attribute value part by \`{<prop>}\`, an element only some places have by \`studio-if="<prop>"\` on it. A \`data-only\` attribute stays on its node in the component markup (a value that differs between places is a prop like any other), so each use keeps the device of the node it replaces.
- \`${dir}/components/<id>/<id>.json\`: \`{ "name": "<German name the person reads>", "props": { "<prop>": "text" | "asset" | "flag" } }\`.
Ids of lowercase letters, digits and dashes, different from the element ids. A component's \`name\` differs from every element name and every other component name (case aside): an area inside a section never takes the section's name. Places that differ only in content or in pieces only some have are one component, never two.
Then replace every place in the element files with Edit by \`<studio-use part="<id>" <prop>="<value>" <flag>></studio-use>\`, one attribute per prop the place needs; a flag is present or left out. A structure that holds another one keeps \`<studio-slot></studio-slot>\` where its inner places sit; each place puts their uses between its \`<studio-use>\` tags.
A section made of clearly separate areas with their own job becomes one component per area, used once with its content as it is, also when each area occurs once; uses of other components stay inside it. A navigation group of several links is one area, kept with its links and current state. An isolated text, link, button or image stays in the element, and so does an area of only text (headings and paragraphs, no list, image, control or links); an area with text plus a list or control stays an area, and so does the wrapper around repeated entries when it has its own job (an aria-label, aria-labelledby or role, or a control); a bare wrapper of only a studio-slot without props stays in the element.
Keep everything else byte for byte: Studio composes the page back, renders it and refuses the split if a single pixel changes. Write no css; Studio assigns the css itself. End the turn with one short sentence.`;

/** The repair message of the component turn: what Studio found wrong, to fix with Edit in the same files. */
export const extractRepairPromptOf = (lines) =>
  `Studio hat die Bausteine nicht übernommen:\n${lines.map((line) => `- ${line}`).join('\n')}\nKorrigiere die Dateien mit Edit und beende dann den Zug. Lösche nichts und bitte niemanden, etwas zu löschen: ein Baustein, den die Seite nicht verwendet, wird von Studio selbst entfernt.`;
