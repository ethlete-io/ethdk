import postcss from 'postcss';

const FORWARD_ONLY = /::?(?:before|after|first-line|first-letter)$|::[\w-]+(?:\([^)]*\))?$/iu;
const ROOT = /^(?::root|html|body)$/iu;
const KEYFRAMES = /keyframes$/iu;
const GROUPS = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style']);

/** `selector` as its compounds, each with the combinator before it (`''` for the first). */
export const compoundsOf = (selector) => {
  const parts = [];
  let text = '';
  let combinator = '';
  let depth = 0;
  let quote = '';
  const push = () => {
    if (text) parts.push({ combinator, text });
    text = '';
  };
  for (let at = 0; at < selector.length; at++) {
    const char = selector[at];
    if (char === '\\') {
      text += char + (selector[++at] ?? '');
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (!depth && /[\s>+~]/u.test(char)) {
      const [run] = /^[\s>+~]+/u.exec(selector.slice(at));
      push();
      combinator = run.trim() || ' ';
      at += run.length - 1;
      continue;
    }
    text += char;
  }
  push();

  return parts;
};

const withoutPseudosOf = (compound) => {
  let out = '';
  let depth = 0;
  let pseudo = false;
  let bracket = false;
  for (let at = 0; at < compound.length; at++) {
    const char = compound[at];
    if (char === '\\') {
      if (!pseudo) out += char + compound[at + 1];
      at++;
      continue;
    }
    if (pseudo) {
      if (char === '(') depth++;
      else if (char === ')') depth--;
      else if (!depth && /[.#[:]/u.test(char)) {
        pseudo = char === ':';
        if (!pseudo) at--;
      }
      continue;
    }
    if (char === '[') bracket = true;
    if (char === ']') bracket = false;
    if (char === ':' && !bracket) pseudo = true;
    else out += char;
  }

  return out || '*';
};

const isStudioTag = (element) => element.localName.startsWith('studio-');

const relativesOf = (element, combinator) => {
  if (combinator === ' ' || combinator === '>') {
    const up = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      up.push(parent);
      if (combinator === '>' && !isStudioTag(parent)) break;
    }

    return up;
  }
  // The rows of a repeat are one element in the markup and siblings of each other on the page.
  let row = element;
  while (row.parentElement && isStudioTag(row.parentElement)) row = row.parentElement;

  return [...new Set([element, ...(element.parentElement?.children ?? []), ...(row.parentElement?.children ?? [])])];
};

const matchesOf = (parts, element, canMatch) => {
  const found = [];
  const visit = (index, current, path) => {
    let hit;
    try {
      hit = canMatch(current, withoutPseudosOf(parts[index].text));
    } catch {
      hit = true;
    }
    if (!hit) return;
    const next = [current, ...path];
    if (!index) found.push(next);
    else for (const other of relativesOf(current, parts[index].combinator)) visit(index - 1, other, next);
  };
  visit(parts.length - 1, element, []);

  return found;
};

const textOf = (parts) =>
  parts
    .map(({ combinator, text }, index) => (index ? (combinator === ' ' ? ' ' : ` ${combinator} `) : '') + text)
    .join('');

const hostedOf = (compound) => {
  const pseudo = FORWARD_ONLY.exec(compound)?.[0] ?? '';

  return `:host(${compound.slice(0, compound.length - pseudo.length) || '*'})${pseudo}`;
};

const rootlessOf = (parts) => {
  let from = 0;
  while (from < parts.length - 1 && ROOT.test(parts[from].text) && /[ >]/u.test(parts[from + 1].combinator)) from++;

  return parts.slice(from);
};

/** The places of one selector: the owners whose stylesheet needs it, each with the selector as that owner's view scopes it. */
const selectorsOf = (selector, { elements, ownerOf, hostOf, canMatch }) => {
  const given = compoundsOf(selector);
  const found = new Map();
  const add = (owner, text) => found.set(owner, (found.get(owner) ?? new Set()).add(text));
  if (ROOT.test(withoutPseudosOf(given.at(-1).text))) return new Map([[null, new Set([selector])]]);
  const parts = rootlessOf(given);
  for (const element of elements) {
    for (const path of matchesOf(parts, element, canMatch)) {
      const owner = ownerOf(element);
      if (owner === null) add(null, selector);
      else {
        let border = -1;
        path.forEach((step, index) => {
          if (ownerOf(step) !== owner || !sameHost(step, element, hostOf)) border = index;
        });
        if (border < 0) add(owner, textOf(parts));
        else {
          const outer = parts.slice(0, border + 1);
          const inner = parts.slice(border + 1);
          const isHost = hostOf(path[border]) === owner && path[border].contains(element);
          if (isHost) {
            const last = outer.at(-1);
            add(owner, textOf([...outer.slice(0, -1), { ...last, text: hostedOf(last.text) }, ...inner]));
          } else if (inner[0].combinator === ' ') add(owner, `:host-context(${textOf(outer)}) ${textOf(inner)}`);
          else add(owner, textOf(parts));
        }
      }
      const hosted = hostOf(element);
      if (hosted !== null && parts.length === 1) add(hosted, hostedOf(parts[0].text));
    }
  }

  return found.size ? found : new Map([[null, new Set([selector])]]);
};

const hostElementOf = (element, hostOf) => {
  let up = element.parentElement;
  while (up && hostOf(up) === null) up = up.parentElement;

  return up;
};
const sameHost = (a, b, hostOf) => hostElementOf(a, hostOf) === hostElementOf(b, hostOf);

/**
 * Splits a page's css over its Bausteine, every stylesheet in the page's rule order. A rule goes to each owner that
 * holds an element it can match, so all rules of one element stay in one sheet and keep their cascade. `ownerOf` gives
 * the Baustein whose template an element stands in and `hostOf` the Baustein it is the host of (null: the page, none).
 * A compound outside the Baustein stays in the selector before its `:host(...)` or in a `:host-context(...)`; a rule
 * for the host alone goes to the page or parent and to the Baustein. `canMatch(element, compound)` says whether an
 * element can match a compound without its pseudo-classes at some time, by default whether it does now. Returns `owner -> css`, `null` for the page.
 */
export function splitCssOf(
  css,
  { document, ownerOf, hostOf, canMatch = (element, compound) => element.matches(compound) },
) {
  const root = postcss.parse(css);
  const context = { elements: [...document.body.querySelectorAll('*')], ownerOf, hostOf, canMatch };
  const sheets = new Map([[null, postcss.root()]]);
  const sheetOf = (owner) => sheets.get(owner) ?? sheets.set(owner, postcss.root()).get(owner);
  const wrapperOf = (owner, chain) =>
    chain.reduce((parent, rule) => {
      const last = parent.last;
      if (last?.splitFrom === rule) return last;
      const wrapper = rule.clone({ nodes: [] });
      wrapper.splitFrom = rule;
      parent.append(wrapper);

      return wrapper;
    }, sheetOf(owner));
  const keyframes = [];
  const visit = (node, chain) => {
    if (node.type === 'comment') return;
    if (node.type === 'rule') {
      const owners = new Map();
      for (const selector of node.selectors)
        for (const [owner, texts] of selectorsOf(selector, context))
          owners.set(owner, [...(owners.get(owner) ?? []), ...texts]);
      for (const [owner, texts] of owners)
        wrapperOf(owner, chain).append(node.clone({ selector: [...new Set(texts)].join(', ') }));
    } else if (node.type === 'atrule' && GROUPS.has(node.name) && node.nodes) {
      for (const child of node.nodes) visit(child, [...chain, node]);
    } else if (node.type === 'atrule' && KEYFRAMES.test(node.name)) keyframes.push({ node, chain });
    else wrapperOf(null, chain).append(node.clone());
  };
  for (const node of root.nodes) visit(node, []);
  // Angular scopes keyframe names per component, so each sheet that animates needs its own copy.
  for (const [owner, sheet] of sheets) {
    const values = [];
    sheet.walkDecls(/^(?:-webkit-)?animation(?:-name)?$/iu, ({ value }) => void values.push(value));
    for (const { node, chain } of keyframes) {
      const used = values.some((value) => value.split(/[\s,]+/u).includes(node.params.trim()));
      if (used) wrapperOf(owner, chain).append(node.clone());
    }
  }

  return new Map([...sheets].map(([owner, sheet]) => [owner, sheet.toString().trim()]));
}
