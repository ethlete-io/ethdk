const MARGIN = /^(!?)(-?)m(bs|be|[xytrblse]?)-(.+?)(!?)$/u;
const SIDES = { l: ['left'], r: ['right'], t: ['top'], b: ['bottom'], x: ['left', 'right'], y: ['top', 'bottom'] };
const LETTERS = { left: 'l', right: 'r', top: 't', bottom: 'b' };
/** Any other variant can stop to match at the new place. */
const SIZE = /^(?:(?:max|min)-.+|sm|md|lg|xl|\dxl|@.+)$/u;
const WHOLE_BINDINGS = new Set(['class', 'className', 'ngClass', 'style', 'ngStyle']);

const UNKNOWN = 'Der freie Platz der Reihe wandert mit, und sein Abstand steht in der Quelle nicht eindeutig.';
const OTHER_SIZE =
  'Der freie Platz der Reihe wandert mit, und derselbe Abstand wirkt an anderer Stelle in eine andere Richtung.';

const variantsOf = (name) => {
  const parts = [''];
  let depth = 0;
  for (const letter of name) {
    if ('[('.includes(letter)) depth++;
    if ('])'.includes(letter)) depth--;
    if (letter === ':' && !depth) parts.push('');
    else parts[parts.length - 1] += letter;
  }

  return parts;
};

const marginOf = (name) => {
  const variants = variantsOf(name);
  const [, before, minus, letter, value, behind] = MARGIN.exec(variants.pop()) ?? [];
  if (value === undefined) return null;
  const nameOf = (side) => [...variants, `${before}${minus}m${LETTERS[side]}-${value}${behind}`].join(':');

  return { variants, value, sides: letter ? (SIDES[letter] ?? null) : Object.keys(LETTERS), nameOf };
};

const isOnMargin = ({ name }) => WHOLE_BINDINGS.has(name) || /^margin/iu.test(name) || marginOf(name) !== null;

const classOf = (element) => {
  const attribute = element.attributes.find(({ name }) => name === 'class');
  const style = element.attributes.find(({ name }) => name === 'style');
  if (element.inputs.some(isOnMargin) || /margin/iu.test(style?.value ?? '')) return null;

  return { attribute, names: (attribute?.value ?? '').split(/(\s+)/u) };
};

const touches = (name, side) => {
  const margin = marginOf(name);

  return Boolean(margin && (!margin.sides || margin.sides.includes(side)));
};

const taken = (names, side, sameTo) => {
  const all = names.filter((name) => touches(name, side)).map(marginOf);
  const isClear = all.every(
    ({ sides, variants, value }) =>
      sides && variants.every((one) => SIZE.test(one)) && (value === 'auto' || variants.length > 0),
  );
  if (!isClear || !all.some(({ value }) => value === 'auto')) return null;
  const left = names.map((name) => {
    if (!touches(name, side)) return name;
    const { sides, nameOf } = marginOf(name);

    return [...sides.filter((one) => one !== side).map(nameOf), ...(sameTo ? [nameOf(sameTo)] : [])].join(' ');
  });

  return { names: left.join('').split(/(\s+)/u), wear: (to) => all.map(({ nameOf }) => nameOf(to)) };
};

const editOf = (html, element, { attribute, names }) => {
  let text = '';
  for (let at = 0; at < names.length; at += 2) if (names[at]) text += (text && (names[at - 1] ?? ' ')) + names[at];
  if (attribute?.valueSpan && text)
    return { from: attribute.valueSpan.start.offset, to: attribute.valueSpan.end.offset, text };
  if (attribute) {
    const { start, end } = attribute.sourceSpan;
    const from = start.offset - /\s*$/u.exec(html.slice(0, start.offset))[0].length;

    return { from, to: end.offset, text: text && ` class="${text}"` };
  }
  const from = element.startSourceSpan.start.offset;
  const at = from + /^<[^\s/>]+/u.exec(html.slice(from))[0].length;

  return { from: at, to: at, text: ` class="${text}"` };
};

export const respacedOf = (html, { pieces, space, ways }) => {
  if (!space?.moves.length) return { html, pieces };
  if (!space.isClear) return { reason: OTHER_SIZE };
  const blocksOf = (at) => (ways.get(pieces[at]) ?? []).slice(0, -1).map(({ node }) => node);
  const isAlwaysDrawnOnce = (at) =>
    pieces.filter((start) => start === pieces[at]).length === 1 &&
    blocksOf(at).every((block) => pieces.every((_, other) => blocksOf(other).includes(block)));
  const changed = new Map();
  const classesAt = (at) => {
    if (!changed.has(at)) {
      const element = ways.get(pieces[at])?.at(-1).node;
      changed.set(at, { element, own: element && classOf(element) });
    }

    return changed.get(at).own;
  };

  const worn = [];
  for (const { from, to } of space.moves) {
    const own = classesAt(from.piece);
    if (!own || pieces.filter((start) => start === pieces[from.piece]).length > 1) return { reason: UNKNOWN };
    const isSame = to?.piece === from.piece;
    if (isSame && own.names.some((name) => touches(name, to.side))) return { reason: UNKNOWN };
    const took = taken(own.names, from.side, isSame ? to.side : null);
    if (!took) return { reason: UNKNOWN };
    own.names = took.names;
    if (to && !isSame && !isAlwaysDrawnOnce(from.piece)) return { reason: UNKNOWN };
    if (to && !isSame) worn.push({ to, names: took.wear(to.side) });
  }
  for (const { to, names } of worn) {
    const own = classesAt(to.piece);
    if (!own || !isAlwaysDrawnOnce(to.piece) || own.names.some((name) => touches(name, to.side)))
      return { reason: UNKNOWN };
    own.names = [...own.names, ' ', names.join(' ')];
  }

  const edits = [...changed.values()]
    .map(({ element, own }) => editOf(html, element, own))
    .sort((a, b) => b.from - a.from);
  const shifted = (start) =>
    edits.reduce((at, { from, to, text }) => (from < start ? at + text.length - (to - from) : at), start);

  return {
    html: edits.reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), html),
    pieces: pieces.map(shifted),
  };
};
