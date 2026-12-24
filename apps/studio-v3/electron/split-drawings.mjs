const isStatic = (value) => typeof value === 'string';
/** What a place may say about a drawing without changing what is drawn. */
const AROUND = /^(?:class|width|height|role|(?:aria|data)-[\w-]+)$/u;
const LITERAL = /^'((?:[^'\\]|\\.)*)'$/u;

/** The drawings that a `@switch` chooses between, `{ name, node }` each; `undefined` for any other block. */
export const drawingsOf = ({ subject, branches }) => {
  if (!subject || !branches.length) return undefined;
  const drawings = branches.map(({ cases, children }) => {
    const [, name] = LITERAL.exec(cases.length === 1 ? (cases[0]?.expression ?? '') : '') ?? [];

    return name && children.length === 1 && children[0].isDrawing ? { name, node: children[0] } : null;
  });

  return drawings.every(Boolean) ? drawings : undefined;
};

/** What two drawings share when they draw the same: everything but the values that a place gives by a binding. */
const signatureOf = (node) => {
  const written = (value) => {
    if (isStatic(value)) return value;

    return value && !value.names?.size && !value.expression?.includes('\uE000') ? { literal: value.expression } : null;
  };
  if (node.kind === 'text') return node.parts.map(written);
  const inside = (node.children ?? []).map(signatureOf);
  if (node.kind === 'block') return [node.shape, node.branches?.map(({ names }) => names), inside];
  const attributes = node.attributes
    .filter(({ name }) => !node.isDrawing || !AROUND.test(name.replace(/^\[(?:attr\.)?|\]$/gu, '')))
    .map(({ name, value }) => [name, written(value)])
    .toSorted(([a], [b]) => (a < b ? -1 : 1));

  return [node.tag, attributes, inside];
};

const labelOf = ({ attributes, children }) => {
  const label = attributes.find(({ name }) => name === 'aria-label')?.value;
  const title = children.find(({ tag }) => tag === 'title')?.children[0]?.parts?.[0];

  return [label, title].find((text) => isStatic(text) && text.trim() && !text.includes('\uE000')) ?? '';
};

/**
 * The different drawings of `places`, each with the `members` (places by index) that draw it and the `nodes` they draw it with. The first
 * place may be a `@switch` that chooses between drawings already: these keep their names.
 */
export const drawingGroupsOf = (places, wordOf) => {
  const groups = [];
  const add = (node, index, given) => {
    const signature = JSON.stringify(signatureOf(node));
    const found = !given && groups.find((one) => one.signature === signature);
    if (found) {
      found.nodes.push(node);
      found.members.push(index);

      return;
    }
    const word = given ?? wordOf(labelOf(node));
    let name = word || `zeichnung-${groups.length + 1}`;
    for (let number = 2; groups.some((one) => one.name === name); number++) name = `${word || 'zeichnung'}-${number}`;
    groups.push({ signature, name, nodes: [node], members: [index] });
  };
  places.forEach((node, index) => {
    if (node.drawings) node.drawings.forEach((one) => add(one.node, index, one.name));
    else add(node, index);
  });

  return groups;
};
