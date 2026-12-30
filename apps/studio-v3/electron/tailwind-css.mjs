import { BindingType, parseTemplate, TmplAstRecursiveVisitor, tmplAstVisitAll } from '@angular/compiler';
import postcss from 'postcss';
import { colorCheckOf, layersOf, longhandsOf, tokensOf, UNREAD_SHORTHAND } from './css-longhands.mjs';
import { namesElements } from '../src/app/free-page.ts';
import { sdkStyles } from './sdk-hosts.mjs';
import { compoundsOf } from './split-css.mjs';

export const ROOT_FONT_PX = 10;
const LONGEST_VALUE = 60;
const PART =
  /::[\w-]+(?:\([^)]*\))?|:[\w-]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?|\[[^\]]*\]|[.#](?:\\[\da-f]{1,6}\s?|\\[^\n]|[\w-]|[^\p{ASCII}])+|\*|[\w-]+/giu;
const ATTRIBUTE = /^\[\s*([\w-]+)\s*(?:(=)\s*(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\s*\]$/u;
const STATES = {
  ':hover': 'hover',
  ':focus': 'focus',
  ':focus-visible': 'focus-visible',
  ':focus-within': 'focus-within',
  ':active': 'active',
  ':disabled': 'disabled',
  ':checked': 'checked',
  ':first-child': 'first',
  ':last-child': 'last',
};
const PSEUDOS = { '::before': 'before', '::after': 'after', '::placeholder': 'placeholder' };
const CLASS_INPUTS = new Set(['class', 'classname', 'ngclass']);
const CHANGING_ATTRIBUTES = new Set(['open', 'checked', 'disabled', 'hidden', 'aria-current']);
/** Tags Studio's own tags can become: a rule for one of them can reach more than the template shows. */
const GENERATED_TAGS = new Set(['img', 'video', 'svg', 'span', 'div', 'path', 'picture']);
const PASSED_PROPS = /^(?:--|mask|animation|will-change$|-)/u;

export const unescaped = (name) =>
  name.replaceAll(/\\(?:([\da-f]{1,6})\s?|(.))/giu, (_match, hex, char) =>
    hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : char,
  );

/** The elements of `html` in document order, with what their classes and bindings say. */
export const elementsOf = (html) => {
  const { nodes, errors } = parseTemplate(html, 'page.html', { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));
  const elements = [];
  let parent = null;
  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(node) {
        const classes = node.attributes.find(({ name }) => name === 'class');
        const element = {
          tag: node.name.replace(/^:\w+:/u, ''),
          parent,
          attributes: new Map(node.attributes.map(({ name, value }) => [name.toLowerCase(), value])),
          bound: new Set(node.inputs.map(({ name }) => name.toLowerCase())),
          boundClasses: new Set(node.inputs.filter(({ type }) => type === BindingType.Class).map(({ name }) => name)),
          classes: new Set(classes?.value.split(/\s+/u).filter(Boolean)),
          valueSpan: classes?.valueSpan,
          classSpan: classes?.sourceSpan,
          at: node.startSourceSpan.start.offset + 1 + node.name.replace(/^:\w+:/u, '').length,
          tagEnd: node.startSourceSpan.start.offset + 1 + node.name.length,
          bindings: [...node.inputs, ...node.outputs].map(({ sourceSpan }) => sourceSpan.toString()),
        };
        element.isSdkPart = sdkStyles(node);
        element.isStudioTag = element.tag.includes('-');
        element.isFixed = [...element.bound].some((name) => CLASS_INPUTS.has(name)) || node.name.startsWith(':');
        elements.push(element);
        for (let outer = parent; outer; outer = outer.parent) outer.hasStudioTag ||= element.isStudioTag;
        parent = element;
        super.visitElement(node);
        parent = element.parent;
      }
    })(),
    nodes,
  );

  return elements;
};

/** The class names that can come and go while the page runs: bound ones, ones a script or handler names in a string, and what only the current link has. */
const changingClassesOf = (elements, source) => {
  const wordsIn = (text) =>
    [...text.replace(/^[^=]*=\s*"/u, '').matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/gu)].flatMap(([, , words]) =>
      words.split(/\s+/u).filter((word) => /^[\w-]+$/u.test(word)),
    );
  const names = new Set(wordsIn(`="${source}`));
  for (const element of elements) {
    element.ownChanging = new Set(element.boundClasses);
    for (const text of element.bindings) {
      const isClass = /^\[(?:class|className|ngClass)\]/u.test(text);
      for (const word of wordsIn(text)) (isClass ? element.ownChanging : names).add(word);
    }
  }
  const links = elements.filter(({ attributes }) => attributes.has('data-page'));
  for (const { attributes } of links) if (attributes.get('data-current')) names.add(attributes.get('data-current'));
  for (const current of elements.filter(({ attributes }) => attributes.has('aria-current')))
    for (const name of current.classes)
      if (links.some(({ parent, classes }) => parent === current.parent && !classes.has(name))) names.add(name);

  return Object.assign(names, { attributes: new Set(elements.flatMap(({ attributes }) => [...attributes.keys()])) });
};

const MAYBE = { isSure: false, states: [], pseudo: '' };

const matchOf = (element, compound, changing) => {
  const found = { isSure: true, states: [], pseudo: '' };
  const parts = compound.match(PART) ?? [];
  if (parts.join('') !== compound) return MAYBE;
  for (const part of parts) {
    if (part.startsWith('::')) found.pseudo = part;
    else if (part.startsWith(':')) {
      if (!STATES[part]) found.isSure = false;
      found.states.push(part);
    } else if (part.startsWith('.')) {
      const name = unescaped(part.slice(1));
      if (changing.has(name) || element.ownChanging.has(name)) found.states.push(part);
      else if (!element.classes.has(name)) return null;
    } else if (part.startsWith('#')) {
      if (element.bound.has('id')) found.isSure = false;
      else if (element.attributes.get('id') !== unescaped(part.slice(1))) return null;
    } else if (part.startsWith('[')) {
      const [, name, equals, ...values] = ATTRIBUTE.exec(part) ?? [];
      const value = element.attributes.get(name);
      const isWritten = changing.attributes.has(name) && !CHANGING_ATTRIBUTES.has(name);
      if (value === undefined && isWritten && !element.isStudioTag && !element.bound.has(name)) return null;
      if (!name || value === undefined || element.bound.has(name) || CHANGING_ATTRIBUTES.has(name)) {
        found.isSure = false;
        found.states.push(part);
      } else if (equals && value !== values.find((one) => one !== undefined)) return null;
    } else if (part !== '*' && part.toLowerCase() !== element.tag.toLowerCase()) {
      if (!element.isStudioTag || !GENERATED_TAGS.has(part)) return null;
      found.isSure = false;
    }
  }

  return found;
};

const isSureScope = (match) => match.isSure && !match.states.length;

/** How `compounds` can match `element`: `null` for never, `isSure` when only the listed states of the element decide. */
const pathMatchOf = (element, compounds, changing) => {
  const [last] = compounds.slice(-1);
  const match = matchOf(element, last.text, changing);
  if (!match || compounds.length === 1) return match;
  if (!/^[ >]$/u.test(last.combinator)) return { ...match, isSure: false };
  let best = null;
  for (let outer = element.parent; outer; outer = outer.parent) {
    const above = pathMatchOf(outer, compounds.slice(0, -1), changing);
    const isGenerated =
      GENERATED_TAGS.has(element.tag) || GENERATED_TAGS.has(/^[\w-]*/u.exec(last.text)[0]) ? outer.hasStudioTag : false;
    if (above) best = { ...match, isSure: match.isSure && isSureScope(above) && !isGenerated };
    if (best?.isSure) return best;
    if (last.combinator === '>') return best ?? (outer.isStudioTag ? { ...match, isSure: false } : null);
  }

  return (
    best ??
    (compounds.some(({ text }) => text.startsWith('[') || text.startsWith(':')) ? { ...match, isSure: false } : null)
  );
};

const weightOf = (compounds) => {
  const count = [0, 0, 0];
  for (const { text } of compounds)
    for (const part of text.match(PART) ?? []) {
      const [, inner] = /^:(?:has|not|is)\((.*)\)$/u.exec(part) ?? [];
      if (inner !== undefined) weightOf(compoundsOf(inner)).forEach((value, at) => (count[at] += value));
      else if (part.startsWith('#')) count[0]++;
      else if (/^(?:\.|\[|:(?!:|where))/u.test(part)) count[1]++;
      else if (part !== '*' && !part.startsWith(':where')) count[2]++;
    }

  return count;
};

const orderOf = (a, b) => {
  const at = a.findIndex((value, index) => value !== b[index]);

  return at < 0 ? 0 : a[at] > b[at] ? 1 : -1;
};

const mediaOf = (params) =>
  params
    .replace(/^\(\s*max-width\s*:\s*([\d.]+)px\s*\)$/u, (_match, px) => `(width < ${Math.ceil(Number(px) + 0.01)}px)`)
    .replace(/^\(\s*min-width\s*:\s*([\d.]+)px\s*\)$/u, '(width >= $1px)')
    .replaceAll(/\s*:\s*/gu, ':');

const mediasAround = (node) => {
  const medias = [];
  for (let outer = node.parent; outer && outer.type !== 'root'; outer = outer.parent) {
    if (outer.type !== 'atrule' || outer.name !== 'media') return null;
    medias.unshift(mediaOf(outer.params));
  }

  return medias;
};

const WIDTH = /^\(width (<|>=) ([\d.]+)px\)$/u;

const excludes = (one, other) =>
  one.some((a) => {
    const [, sign, px] = WIDTH.exec(a) ?? [];

    return other.some((b) => {
      const [, otherSign, otherPx] = WIDTH.exec(b) ?? [];

      return (
        sign &&
        otherSign &&
        sign !== otherSign &&
        (sign === '<' ? Number(px) <= Number(otherPx) : Number(px) >= Number(otherPx))
      );
    });
  });

const conditionOf = (medias, { states }) => [...medias, ...states];
const covers = (wide, narrow) => wide.every((part) => narrow.includes(part));

/** Reads what Tailwind compiles for a class name: its selector, media queries, order and longhands, with theme and `--tw-*` variables resolved. */
export const utilityReaderOf = (design, isColor) => {
  const known = new Map();
  const read = (name) => {
    const [css] = design.candidatesToCss([name]);
    if (!css) return null;
    const root = postcss.parse(css);
    const initial = new Map();
    root.walkAtRules('property', (rule) =>
      rule.walkDecls('initial-value', ({ value }) => void initial.set(rule.params, value)),
    );
    const blocks = [];
    root.walkRules((rule) => {
      const selector = rule.selector.replace(/^:where\((.*)\)$/su, '$1');
      const own = new Map();
      const uses = new Set();
      rule.each((node) => void (node.type === 'decl' && node.prop.startsWith('--') && own.set(node.prop, node.value)));
      const resolved = (value) =>
        value.replaceAll(
          /var\((--[\w-]+)(?:,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/gu,
          (text, variable, fallback) => {
            if (variable.startsWith('--tw-')) {
              uses.add(variable);

              return resolved(own.get(variable) ?? initial.get(variable) ?? fallback ?? '');
            }

            return design.theme.get([variable]) && design.theme.get([variable]) !== text
              ? design.theme.get([variable])
              : text;
          },
        );
      const longhands = new Map();
      for (const node of rule.nodes) {
        if (node.type !== 'decl' || node.prop.startsWith('--')) continue;
        const value = resolved(resolved(node.value));
        const text =
          node.prop === 'box-shadow'
            ? layersOf(value)
                .filter((layer) => layer !== '0 0 #0000')
                .join(', ')
            : value;
        for (const [prop, one] of longhandsOf(node.prop, text, isColor)) longhands.set(prop, one);
      }
      const medias = (mediasAround(rule) ?? ['?']).filter((media) => media !== '(hover:hover)');
      blocks.push({
        compounds: compoundsOf(selector),
        weight: selector === rule.selector ? weightOf(compoundsOf(selector)) : [0, 0, 0],
        medias,
        longhands,
        sets: new Set(own.keys()),
        uses,
        isImportant: rule.nodes.some(({ important }) => important),
      });
    });

    return blocks;
  };

  return (name) => {
    if (!known.has(name)) known.set(name, read(name));

    return known.get(name);
  };
};

const valueNameOf = (value) =>
  value
    .replaceAll(/\s*,\s*/gu, ',')
    .replaceAll(/\s*\/\s*/gu, '/')
    .replaceAll(/\s+/gu, '_');
const holderOf = (value) => (/^var\((--.*)\)$/u.test(value) ? `(${value.slice(4, -1)})` : `[${value}]`);

/** The ways to write one declaration as utilities, the nicest first; the last one always says exactly `prop: value`. */
const waysOf = (prop, given) => {
  const value = valueNameOf(given);
  const tokens = tokensOf(given).map(valueNameOf);
  const plain = `[${prop}:${value}]`;
  const line = (name) => {
    const [width, style, color] = tokens;
    const thick = width.replace(/px$/u, '') || width;

    return [
      name === 'border' && thick === '1'
        ? name
        : `${name}-${thick === '1' && name !== 'outline' ? '' : thick}`.replace(/-$/u, ''),
      ...(style === 'solid' ? [] : ['?']),
      ...(color ? [`${name}-${holderOf(color)}`] : []),
    ];
  };
  const [, box] = /^(margin|padding)$/u.exec(prop) ?? [];
  const sides =
    box &&
    {
      2: [`${box}-block`, `${box}-inline`],
      3: [`${box}-top`, `${box}-inline`, `${box}-bottom`],
      4: ['top', 'right', 'bottom', 'left'].map((side) => `${box}-${side}`),
    }[tokens.length];
  const [, side] = /^border(?:-(top|right|bottom|left))?$/u.exec(prop) ?? [];
  const ways = [
    sides?.map((name, at) => `[${name}:${tokens[at]}]`),
    prop === 'color' && [`text-${holderOf(value)}`],
    prop === 'font-size' && value.startsWith('var(') && [`text-(length:${value.slice(4, -1)})`],
    prop === 'opacity' && [`opacity-${Math.round(Number(value) * 1e4) / 100}`],
    prop === 'box-shadow' && [`shadow-[${value}]`],
    prop === 'backdrop-filter' &&
      /^blur\(var\(.*\)\)$/u.test(value) && [`backdrop-blur-${holderOf(value.slice(5, -1))}`],
    prop === 'font-variant-numeric' && [value],
    prop === 'text-decoration' && value === 'none' && ['no-underline'],
    prop === 'text-decoration' && ['underline'],
    prop === 'transition' && ['transition-none'],
    prop.startsWith('background') && [`bg-${holderOf(value)}`],
    prop === 'outline' && tokens.length > 1 && line('outline'),
    (side || prop === 'border') && value === '0' && [side ? `border-${side[0]}-0` : 'border-0'],
    (side || prop === 'border') && tokens.length > 1 && line(side ? `border-${side[0]}` : 'border'),
    [plain],
  ];

  return ways.filter(Boolean);
};

const UNPAINTED =
  /^(?:[\w-]+\()?(?:0(?:px|rem|em)?|none|hidden|transparent|initial|inherit|unset|revert|0 0 #0000)\)?$/u;
const SHADOW_PART = /^--tw-(?:inset-)?(?:ring-)?shadow$/u;
const isPainted = (value) => value !== undefined && !UNPAINTED.test(value) && !/0 0 0 calc\(0px /u.test(value);
const paintsWith = (own) =>
  [...own].some(
    ([prop, value]) => /^(?:background-(?:color|image)|box-shadow|--.*)$/u.test(prop) && isPainted(value),
  ) ||
  ['border-top', 'border-right', 'border-bottom', 'border-left', 'outline'].some(
    (line) => isPainted(own.get(`${line}-width`)) && !UNPAINTED.test(own.get(`${line}-style`) ?? ''),
  );

/**
 * Tells for the offset of an element (`at`, as `elementsOf` gives it) whether the element paints a box of its own: a background, a
 * border, a shadow or an outline that its rules in `css` or its utilities give it before anyone points at it.
 * `utilityCssOf` gives the css of a class name that is a utility.
 */
export const boxPaintOf = ({ html, css, source, utilityCssOf = () => null }) => {
  const elements = elementsOf(html);
  const changing = changingClassesOf(elements, source ?? '');
  const isColor = colorCheckOf(css);
  const rulesIn = (text, isUtility) => {
    const rules = [];
    postcss.parse(text).walkRules((rule) => {
      const own = new Map();
      let isImportant = false;
      for (const { type, prop, value, important } of rule.nodes) {
        if (type !== 'decl') continue;
        isImportant ||= Boolean(important);
        if (SHADOW_PART.test(prop)) own.set(prop, value);
        else if (!prop.startsWith('--') && !(prop === 'box-shadow' && value.includes('var(--tw-')))
          for (const [name, one] of longhandsOf(prop, value, isColor)) own.set(name, one);
      }
      for (const selector of rule.selectors) {
        if (/::|:(?:hover|focus|active)/u.test(selector.replaceAll(/:not\([^()]*\)/gu, ''))) continue;
        const [, whole] = compoundsOf(selector).length === 1 ? (/^:(?:where|is)\((.*)\)$/su.exec(selector) ?? []) : [];
        const compounds = compoundsOf(
          (whole ?? selector).replaceAll(/(^|[\s>+~]):(?:where|is)\(([^(),]*)\)/gu, '$1$2'),
        );
        if (compounds.at(-1)?.text.startsWith(':host')) continue;
        rules.push({
          compounds,
          own,
          isAlways: mediasAround(rule)?.length === 0,
          weight: [isImportant ? 1 : 0, isUtility ? 0 : 1, ...weightOf(compounds)],
        });
      }
    });

    return rules;
  };
  let pageRules = null;

  return (at) => {
    const element = elements.find((one) => one.at === at);
    if (!element) return false;
    pageRules ??= rulesIn(css, false);
    const names = [...element.classes, ...element.boundClasses];
    const matched = [...names.flatMap((name) => rulesIn(utilityCssOf(name) ?? '', true)), ...pageRules]
      .map((rule) => ({ ...rule, match: pathMatchOf(element, rule.compounds, changing) }))
      .filter(({ match }) => match)
      .toSorted((a, b) => orderOf(a.weight, b.weight));
    const isSure = ({ isAlways, match }) => isAlways && isSureScope(match);
    const always = new Map(matched.filter(isSure).flatMap(({ own }) => [...own]));

    return paintsWith(always) || matched.some((rule) => !isSure(rule) && paintsWith(new Map([...always, ...rule.own])));
  };
};

const isSimple = ({ prop, value, important }) =>
  !important &&
  !PASSED_PROPS.test(prop) &&
  !UNREAD_SHORTHAND.test(prop) &&
  value.length <= LONGEST_VALUE &&
  !/[_\\"!]|url\(/u.test(value) &&
  (prop === 'transition-property' || layersOf(value).length === 1);

/**
 * Moves the rules of a page's css that say nothing more than Tailwind utilities can to the elements of its html.
 * `source` is the code of the page's component, `design` the loaded design system (`__unstable__loadDesignSystem`), `tokens` the css with
 * the product's custom properties. The html keeps its own class names. A rule moves whole or stays; it moves only when
 * Tailwind compiles the same declarations and no element gets another winner in any state.
 */
export function tailwindCssOf({ html, css, source = '' }, { design, tokens = '' }) {
  const isColor = colorCheckOf(`${tokens}\n${css}`);
  const utilityOf = utilityReaderOf(design, isColor);
  const elements = elementsOf(html);
  const changing = changingClassesOf(elements, source);
  const root = postcss.parse(css);
  const rules = [];
  root.walkRules((rule) => {
    const medias = mediasAround(rule);
    if (rule.parent.type === 'atrule' && /keyframes$/u.test(rule.parent.name)) return;
    const isNested = rule.nodes.some(({ type }) => type === 'rule' || type === 'atrule');
    const decls = rule.nodes.filter(({ type }) => type === 'decl');
    const standard = decls.filter(
      ({ prop, value }) =>
        !(prop.startsWith('-webkit-') && decls.some((one) => one.prop === prop.slice(8) && one.value === value)),
    );
    const parts = rule.selectors.map((selector) => {
      const compounds = compoundsOf(selector);
      const weight = weightOf(compounds);

      return { compounds, weight, scoped: weight.map((value, at) => (at === 1 ? value + compounds.length : value)) };
    });
    const isUtilityName = parts.some(({ compounds }) =>
      compounds.some(({ text }) =>
        (text.match(PART) ?? []).some((part) => part.startsWith('.') && utilityOf(unescaped(part.slice(1)))),
      ),
    );
    const targets = elements.flatMap((element) =>
      parts.flatMap((part) => {
        if (element.isSdkPart && !namesElements(part.compounds.at(-1).text)) return [];
        const match = pathMatchOf(element, part.compounds, changing);

        return match ? [{ element, part, match }] : [];
      }),
    );
    rules.push({
      rule,
      at: rules.length,
      medias: medias ?? ['?'],
      decls: standard,
      targets,
      canMove:
        medias !== null &&
        !isNested &&
        !isUtilityName &&
        standard.length > 0 &&
        standard.every(isSimple) &&
        new Set(standard.map(({ prop }) => prop)).size === standard.length &&
        parts.every((part) => targets.some((target) => target.part === part)) &&
        targets.every(
          ({ element, match }) => match.isSure && !element.isFixed && (!match.pseudo || PSEUDOS[match.pseudo]),
        ),
    });
  });

  const entriesByElement = new Map(elements.map((element) => [element, []]));
  for (const one of rules)
    for (const { element, part, match } of one.targets)
      one.decls.forEach((decl, declAt) => {
        for (const [prop, value, isReset] of longhandsOf(decl.prop, decl.value, isColor))
          entriesByElement.get(element).push({
            one,
            decl,
            prop,
            value,
            isReset,
            pseudo: match.pseudo,
            isSure: match.isSure,
            when: conditionOf(one.medias, match),
            rank: [decl.important ? 1 : 0, 1, ...part.weight, one.at, declAt],
            scoped: [decl.important ? 1 : 0, 1, ...part.scoped, one.at, declAt],
          });
      });

  const utilityEntriesOf = (names, element, own) =>
    names.flatMap((name) =>
      (utilityOf(name) ?? []).flatMap((block) => {
        const match = pathMatchOf(element, block.compounds, changing);
        if (!match) return [];

        return [...block.longhands].map(([prop, value]) => ({
          name,
          block,
          prop,
          value,
          isOwn: own,
          pseudo: match.pseudo,
          isSure: match.isSure,
          when: conditionOf(block.medias, match),
          weight: [block.isImportant ? 2 : 0, 0, ...block.weight],
        }));
      }),
    );

  const variantOf = (medias, { states, pseudo }) => {
    const names = medias.map((media) =>
      media === '(prefers-reduced-motion:reduce)' ? 'motion-reduce' : `[@media${media.replaceAll(' ', '')}]`,
    );
    const [, sign, px] = medias.length === 1 ? (WIDTH.exec(medias[0]) ?? []) : [];
    const named =
      sign && ['sm', 'md', 'lg', 'xl', '2xl'].find((name) => design.theme.get([`--breakpoint-${name}`]) === `${px}px`);
    if (sign) names[0] = named ? `${sign === '<' ? 'max-' : ''}${named}` : `${sign === '<' ? 'max' : 'min'}-[${px}px]`;

    return [...names, ...states.map((state) => STATES[state] ?? `[&${state}]`), ...(pseudo ? [PSEUDOS[pseudo]] : [])]
      .map((name) => `${name}:`)
      .join('');
  };

  /** The class names for one declaration on one element, or `null` when no way of writing it compiles to the same. */
  const classesOf = (one, decl, { element, match }) => {
    const wanted = longhandsOf(decl.prop, decl.value, isColor);
    const when = conditionOf(one.medias, match);
    const around = entriesByElement.get(element).filter((entry) => entry.pseudo === match.pseudo);
    const isFree = (prop, value) =>
      ![
        ...around,
        ...utilityEntriesOf([...element.classes], element).filter((entry) => entry.pseudo === match.pseudo),
      ].some((entry) => entry.prop === prop && entry.value !== value);
    if (decl.prop === 'content')
      return /^(['"])\1$/u.test(decl.value) ? [`${variantOf(one.medias, match)}content-['']`] : null;
    for (const way of waysOf(decl.prop, decl.value)) {
      const names = way.map(
        (name) => design.canonicalizeCandidates([`${variantOf(one.medias, match)}${name}`], { rem: ROOT_FONT_PX })[0],
      );
      const blocks = names.map((name) => utilityOf(name));
      if (blocks.some((block) => block?.length !== 1)) continue;
      const isSamePlace = names.every((name) => {
        const [entry] = utilityEntriesOf([name], { ...element, classes: new Set([...element.classes, name]) });

        return entry && entry.pseudo === match.pseudo && covers(entry.when, when) && covers(when, entry.when);
      });
      if (!isSamePlace) continue;
      const got = new Map(blocks.flatMap(([block]) => [...block.longhands]));
      got.delete('content');
      got.delete('-webkit-backdrop-filter');
      const isZeroLine = (prop) =>
        /^border-\w+-style$/u.test(prop) && got.get(prop.replace(/style$/u, 'width')) === '0';
      const isSame =
        wanted.every(
          ([prop, value, isReset]) =>
            got.get(prop) === value || (isReset && (!got.has(prop) || isZeroLine(prop)) && isFree(prop, value)),
        ) && [...got.keys()].every((prop) => wanted.some(([name]) => name === prop));
      if (isSame) return names;
    }

    return null;
  };

  const moving = new Set(rules.filter(({ canMove }) => canMove));
  const added = new Map();
  for (const one of moving) {
    const byTarget = one.targets.map((target) => [target, one.decls.map((decl) => classesOf(one, decl, target))]);
    if (byTarget.some(([, lists]) => lists.includes(null))) moving.delete(one);
    else added.set(one, byTarget);
  }

  const orders = new Map();
  const placeOf = (names) => {
    const missing = names.filter((name) => !orders.has(name));
    if (missing.length) {
      const all = [...new Set([...orders.keys(), ...names])];
      for (const [name, order] of design.getClassOrder(all)) orders.set(name, order === null ? -1 : Number(order));
    }
  };

  const resultOf = (element) => {
    const css = entriesByElement.get(element);
    const own = new Set();
    for (const one of moving)
      for (const [target, lists] of added.get(one))
        if (target.element === element) lists.flat().forEach((name) => own.add(name));
    const old = [...element.classes].filter((name) => !own.has(name));
    const oldEntries = utilityEntriesOf([...element.classes], element);
    const isDead = (name) => {
      const entries = oldEntries.filter((entry) => entry.name === name);

      return (
        entries.length > 0 &&
        utilityOf(name).every((block) => !block.isImportant && !block.sets.size && block.compounds.length === 1) &&
        entries.every((entry) =>
          css.some(
            (one) =>
              moving.has(one.one) &&
              one.prop === entry.prop &&
              one.pseudo === entry.pseudo &&
              covers(one.when, entry.when),
          ),
        )
      );
    };
    const kept = old.filter((name) => !isDead(name));

    return { css, own: [...own], kept, oldEntries };
  };

  const conflictsOf = (element) => {
    const { css, own, kept, oldEntries } = resultOf(element);
    if (!css.some(({ one }) => moving.has(one))) return [];
    placeOf([...own, ...kept, ...element.classes]);
    const full = { ...element, classes: new Set([...element.classes, ...own]) };
    const ranked = (entry) => [...entry.weight, orders.get(entry.name)];
    const ownEntries = utilityEntriesOf(own, full);
    const found = [];
    for (const entry of ownEntries) {
      const movers = css.filter(
        ({ one }) =>
          moving.has(one) &&
          added.get(one).some(([target, lists]) => target.element === element && lists.flat().includes(entry.name)),
      );
      const hasContent = css.some(
        ({ prop, value, pseudo, when, isSure }) =>
          prop === 'content' && value === "''" && pseudo === entry.pseudo && isSure && covers(when, entry.when),
      );
      const isOther = css.some(
        ({ prop, value, pseudo }) => prop === 'content' && value !== "''" && pseudo === entry.pseudo,
      );
      if (/^::(?:before|after)$/u.test(entry.pseudo) && (!hasContent || isOther)) found.push(...movers);
      for (const other of [...own, ...kept].filter((name) => name !== entry.name))
        for (const block of utilityOf(other) ?? [])
          if (
            [...block.sets].some((name) => name !== '--tw-content' && entry.block.uses.has(name)) ||
            [...entry.block.sets].some((name) => name !== '--tw-content' && block.uses.has(name))
          )
            if ([...block.longhands.keys()].join() !== [...entry.block.longhands.keys()].join()) found.push(...movers);
    }
    const others = oldEntries.filter(({ name }) => kept.includes(name));
    for (const entry of css.filter(({ one }) => moving.has(one))) {
      const names = added
        .get(entry.one)
        .filter(([target]) => target.element === element)
        .flatMap(([, lists]) => lists[entry.one.decls.indexOf(entry.decl)]);
      const now = ownEntries.find(
        (one) =>
          names.includes(one.name) &&
          one.prop === entry.prop &&
          one.pseudo === entry.pseudo &&
          covers(one.when, entry.when) &&
          covers(entry.when, one.when),
      );
      const rivals = [...css, ...others].filter(
        (rival) =>
          rival !== entry &&
          rival.prop === entry.prop &&
          rival.pseudo === entry.pseudo &&
          rival.value !== entry.value &&
          !excludes(rival.when, entry.when),
      );
      for (const rival of rivals) {
        if (!rival.one) {
          if (rival.block.isImportant) continue;
          if (!now || orderOf(ranked(now), ranked(rival)) < 0) found.push(entry);
          continue;
        }
        const before = orderOf(entry.rank, rival.rank);
        if (before !== orderOf(entry.scoped, rival.scoped)) {
          found.push(entry);
          continue;
        }
        if (before < 0) continue;
        if (!moving.has(rival.one)) {
          found.push(entry);
          continue;
        }
        const rivalNames = added
          .get(rival.one)
          .filter(([target]) => target.element === element)
          .flatMap(([, lists]) => lists[rival.one.decls.indexOf(rival.decl)]);
        const rivalNow = ownEntries.find(
          (one) =>
            rivalNames.includes(one.name) &&
            one.prop === rival.prop &&
            one.pseudo === rival.pseudo &&
            covers(one.when, rival.when) &&
            covers(rival.when, one.when),
        );
        if (rivalNow && (!now || orderOf(ranked(now), ranked(rivalNow)) < 0)) found.push(entry);
      }
    }

    return found;
  };

  for (let isStable = false; !isStable;) {
    const found = new Set(elements.flatMap((element) => conflictsOf(element).map(({ one }) => one)));
    for (const one of found) moving.delete(one);
    isStable = !found.size;
  }

  const edits = [];
  for (const element of elements) {
    const { own, kept } = resultOf(element);
    if (!own.length) continue;
    placeOf([...own, ...kept]);
    const names = [...new Set([...kept, ...own])].sort((a, b) => orders.get(a) - orders.get(b)).join(' ');
    if (element.valueSpan)
      edits.push({ from: element.valueSpan.start.offset, to: element.valueSpan.end.offset, text: names });
    else edits.push({ from: element.tagEnd, to: element.tagEnd, text: ` class="${names}"` });
  }
  let out = html;
  for (const { from, to, text } of edits.sort((a, b) => b.from - a.from))
    out = `${out.slice(0, from)}${text}${out.slice(to)}`;

  const isGone = (node) => !node || node.type === 'comment';
  for (const { rule } of moving) {
    const { parent } = rule;
    const comment = rule.prev();
    const next = rule.next();
    rule.remove();
    if (comment?.type === 'comment' && isGone(next)) comment.remove();
    if (parent.type === 'atrule' && parent.nodes.every(({ type }) => type === 'comment')) parent.remove();
  }
  const rest = root.toString().trim();

  return { html: out, css: rest ? `${rest}\n` : '' };
}
