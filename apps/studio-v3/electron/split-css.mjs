import postcss from 'postcss';

const FORWARD_ONLY = /::?(?:before|after|first-line|first-letter)$|::[\w-]+(?:\([^)]*\))?$/iu;
const ROOT = /^(?::root|html|body)$/iu;
const ROOTS = String.raw`(?::root|html|body)(?![\w-])`;
export const ROOT_SUBJECT = new RegExp(`^(?:${ROOTS}|:(?:is|where)\\(\\s*${ROOTS}(?:\\s*,\\s*${ROOTS})*\\s*\\))`, 'iu');
const PAGE_HOST = /^:host(?![\w-])/iu;
const NAMED_SECTION = /^\[data-section\s*=\s*(?:"[\w-]+"|'[\w-]+'|[\w-]+)\]$/u;
const ANY_SECTION = /^\[data-section\](?::not\(\[data-(?:shared|only(?:=["']?\w+["']?)?)\]\))*$/u;
const KEYFRAMES = /keyframes$/iu;
const GROUPS = new Set(['media', 'supports', 'container', 'layer', 'scope', 'starting-style']);

const PLACING =
  /^(?:margin|inset|grid-(?:row|column))(?:-|$)|^(?:grid-area|flex|flex-(?:grow|shrink|basis)|(?:align|justify|place)-self|position|top|right|bottom|left|z-index|order|float|clear)$/iu;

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

const isNamedPairOf = (parts) => {
  const [previous, subject] = parts.slice(-2);

  return (
    subject?.combinator === '+' && [previous, subject].every(({ text }) => NAMED_SECTION.test(withoutPseudosOf(text)))
  );
};

/** Whether the compounds `parts` pick sections by their neighbours without telling one from another, so the rule holds in every order. */
const isSectionRhythmOf = (parts) => {
  const pair = parts.slice(-2);

  return (
    pair.length === 2 &&
    pair[1].combinator === '+' &&
    pair.every(({ text }) => ANY_SECTION.test(text)) &&
    parts.slice(0, -2).every(({ text }) => /^:host$/u.test(text) || ROOT.test(text))
  );
};

export const isSectionRhythm = (selector) => isSectionRhythmOf(compoundsOf(selector));

export const isNamedSectionPair = (selector) => isNamedPairOf(compoundsOf(selector));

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

/** `parts` below a leading `:host`, with the weight that compound gave the rule; null when they do not start below the page tag. */
const belowPageOf = (parts) => {
  if (parts.length < 2 || !/^:host$/iu.test(parts[0].text) || !/[ >]/u.test(parts[1].combinator)) return null;
  const [, { combinator, text }, ...rest] = parts;
  const pseudo = FORWARD_ONLY.exec(text)?.[0] ?? '';
  const weighted = `${text.slice(0, text.length - pseudo.length)}:nth-child(n)${pseudo}`;

  return { isChild: combinator === '>', parts: [{ combinator: '', text: weighted }, ...rest] };
};

const isPageChild = (element) => relativesOf(element, '>').at(-1)?.localName === 'body';

const withoutHostsOf = (selector, hostMark) => {
  const pseudo = FORWARD_ONLY.exec(selector)?.[0] ?? '';

  return `${selector.slice(0, selector.length - pseudo.length)}:not(:where(${hostMark}))${pseudo}`;
};

/** The places of one selector as `{ owner, text, part }`: the owners whose stylesheet needs it, the selector as that owner's view scopes it, and which declarations go there (`all`, `placing` or `look`). */
const selectorsOf = (selector, { elements, ownerOf, hostOf, canMatch, hostMark }) => {
  const given = compoundsOf(selector);
  const found = new Map();
  let hosts = false;
  const add = (owner, text) => {
    const texts = found.get(owner) ?? found.set(owner, new Map()).get(owner);
    const uses = texts.get(text) ?? texts.set(text, new Set()).get(text);
    uses.add(hosts ? 'host' : 'other');
  };
  const looks = new Map();
  const isPageOwn = [ROOT_SUBJECT, PAGE_HOST].some((root) => root.test(given.at(-1).text));
  if (isPageOwn || isNamedPairOf(given) || isSectionRhythmOf(given))
    return [{ owner: null, text: selector, part: 'all' }];
  const rootless = rootlessOf(given);
  const below = belowPageOf(rootless);
  const parts = below?.parts ?? rootless;
  for (const element of elements) {
    const hosted = hostOf(element);
    hosts = hosted !== null;
    for (const path of matchesOf(parts, element, canMatch)) {
      if (below?.isChild && !isPageChild(path[0])) continue;
      const owner = ownerOf(element);
      if (owner === null) add(null, selector);
      else {
        let border = -1;
        path.forEach((step, index) => {
          if (ownerOf(step) !== owner || !sameHost(step, element, hostOf)) border = index;
        });
        if (border < 0) add(owner, textOf(rootless));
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
      if (hosts) {
        const text = textOf([...parts.slice(0, -1), { ...parts.at(-1), text: hostedOf(parts.at(-1).text) }]);
        looks.set(`${hosted} ${text}`, { owner: hosted, text, part: 'look' });
      }
    }
  }
  if (!found.size) return [{ owner: null, text: selector, part: 'all' }];
  const places = [...found].flatMap(([owner, texts]) =>
    [...texts].flatMap(([text, uses]) => {
      if (!uses.has('host')) return [{ owner, text, part: 'all' }];
      // What a pseudo-element of the tag looks like, its place included, is part of the Baustein.
      const placing = FORWARD_ONLY.test(text) ? [] : [{ owner, text, part: 'placing' }];
      const others = { owner, text: withoutHostsOf(text, hostMark), part: placing.length ? 'look' : 'all' };

      return uses.has('other') ? [...placing, others] : placing;
    }),
  );

  return [...places, ...looks.values()];
};

const hostElementOf = (element, hostOf) => {
  let up = element.parentElement;
  while (up && hostOf(up) === null) up = up.parentElement;

  return up;
};
const sameHost = (a, b, hostOf) => hostElementOf(a, hostOf) === hostElementOf(b, hostOf);

/** `rule` with only the declarations of `part`, nested ones included; null when none is left. */
const partOf = (rule, part) => {
  const clone = rule.clone();
  if (part === 'all') return clone;
  clone.walkDecls((decl) => {
    const isPlacing = PLACING.test(decl.prop);
    const isOwn = decl.parent === clone || decl.parent.type === 'atrule';
    if (part === 'placing' ? !isPlacing : isOwn && isPlacing) decl.remove();
  });
  clone.walkComments((comment) => void comment.remove());
  const prune = (node) => {
    for (const child of [...(node.nodes ?? [])]) {
      if (!child.nodes) continue;
      prune(child);
      if (!child.nodes.length) child.remove();
    }
  };
  prune(clone);

  return clone.nodes.length ? clone : null;
};

/**
 * Splits a page's css over its Bausteine, every stylesheet in the page's rule order. A rule goes to each owner that
 * holds an element it can match, so all rules of one element stay in one sheet and keep their cascade. `ownerOf` gives
 * the Baustein whose template an element stands in and `hostOf` the Baustein it is the host of (null: the page, none).
 * A compound outside the Baustein stays in the selector before its `:host(...)` or in a `:host-context(...)`; a rule
 * for the host itself is divided: what places it (margin, position, grid or flex item) stays with the page or parent, its
 * look goes to the Baustein. `hostMark` is the selector every host matches. `canMatch(element, compound)` says whether an
 * element can match a compound without its pseudo-classes at some time, by default whether it does now. Returns `owner -> css`, `null` for the page.
 */
export function splitCssOf(
  css,
  {
    document,
    ownerOf,
    hostOf,
    canMatch = (element, compound) => element.matches(compound),
    hostMark = '[data-section]',
  },
) {
  const root = postcss.parse(css);
  const context = { elements: [...document.body.querySelectorAll('*')], ownerOf, hostOf, canMatch, hostMark };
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
        for (const { owner, text, part } of selectorsOf(selector, context)) {
          const kind = FORWARD_ONLY.test(selector) ? 'all' : part;
          const key = JSON.stringify([owner, kind]);
          const place = owners.get(key) ?? owners.set(key, { owner, part: kind, texts: new Set() }).get(key);
          place.texts.add(text);
        }
      for (const { owner, part, texts } of owners.values()) {
        const rule = partOf(node, part);
        if (!rule) continue;
        rule.selector = [...texts].join(', ');
        const parent = wrapperOf(owner, chain);
        if (parent.nodes.length) rule.raws.before ||= '\n';
        parent.append(rule);
      }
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
