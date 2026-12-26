import postcss from 'postcss';
import { classesOf } from './split-tree.mjs';
import { unescaped } from './tailwind-css.mjs';

const LOOK = 'aussehen';
const TAG = /<[a-z][\w-]*(?:[^<>"']|"[^"]*"|'[^']*')*>/giu;
const CLASS = /\sclass=(?:"([^"]*)"|'([^']*)')/u;
const HOST_CLASS = /^\s*host: \{.*?'?\[?class\]?'?: ("[^"]*"|`[^`]*`)/mu;
const CHOICE = /^([\w$]+)\(\) === '([^']*)' \? '([^']*)' : /u;
const PLACING =
  /^(?:margin|scroll-margin|inset|flex-(?:grow|shrink|basis)$|grid-(?:column|row|area)(?:-|$)|(?:align|justify|place)-self$|(?:flex|order|top|right|bottom|left|z-index|float|clear)$)/u;
const SIZE = /^(?:min-|max-)?(?:width|height|inline-size|block-size)$/u;

/** Whether a declaration says how the parent lays the element out, or whether it shows it at all, and nothing of how it looks. */
const isPlacing = ({ prop, value }, isAtRest) => {
  if (PLACING.test(prop)) return true;
  if (prop === 'position') return /^(?:absolute|fixed|sticky)$/u.test(value);
  if (prop === 'display') return value === 'none';
  if (prop === 'translate') return isAtRest;
  if (!SIZE.test(prop)) return false;

  return (
    /%|^(?:stretch|-webkit-fill-available)$/u.test(value) || (prop.startsWith('min-') && /^0(?:px)?$/u.test(value))
  );
};

/** Tells of a class name whether it only places its element: every declaration it brings in `css` or as a utility does. */
export const placingTestOf = ({ css, utilityCssOf = () => null }) => {
  const page = postcss.parse(css);
  const known = new Map();
  const read = (name) => {
    const found = [];
    const add = (rule, isAtRest) =>
      rule.walkDecls((one) => {
        if (one.parent.type === 'atrule' && one.parent.name === 'property') return;
        if (!one.prop.startsWith('--tw-')) found.push(isPlacing(one, isAtRest));
      });
    const utility = utilityCssOf(name);
    if (utility)
      add(postcss.parse(utility), !/(?<!\\):(?!where|is|root|host)[a-z]/u.test(utility.replace(/\{[^{}]*\}/gu, '')));
    page.walkRules((rule) => {
      if (
        unescaped(rule.selector)
          .split(/[^\w-]+/u)
          .includes(name) &&
        rule.selector.includes('.')
      )
        add(rule, true);
    });

    return found.length > 0 && found.every(Boolean);
  };

  return (name) => {
    if (!known.has(name)) known.set(name, read(name));

    return known.get(name);
  };
};

/** The host class in the source of a component as `{ input, looks: [{ word, classes }] }`, the first look without a word; null without one. */
export const hostLookOf = (source) => {
  const written = HOST_CLASS.exec(source ?? '')?.[1];
  if (!written) return null;
  let rest = written.slice(1, -1);
  if (written.startsWith('"')) return { looks: [{ classes: rest }] };
  const looks = [];
  let input;
  for (let own; (own = CHOICE.exec(rest)); rest = rest.slice(own[0].length)) {
    input = own[1];
    looks.push({ word: own[2], classes: own[3] });
  }

  return input && /^'[^']*'$/u.test(rest) ? { input, looks: [{ classes: rest.slice(1, -1) }, ...looks] } : null;
};
/** The text of the host class in the decorator of a component, as `hostLookOf` reads it. */
export const hostClassTextOf = (source) => {
  const written = HOST_CLASS.exec(source ?? '')?.[1];

  return written ? `${written.startsWith('"') ? 'class' : "'[class]'"}: ${written}` : null;
};

const withLook = (source, { input, looks: [first, ...more] }) => {
  const chain = more.map(({ word, classes }) => `${input}() === '${word}' ? '${classes}' : `).join('');
  const entry = more.length ? `'[class]': \`${chain}'${first.classes}'\`` : `class: "${first.classes}"`;
  const at = source.search(/^export class /mu);
  const line = new RegExp(`^  public readonly ${input} = input<.*\\n`, 'mu');
  const body = more.length ? source.slice(at).replace(line, '') : source.slice(at);
  const typed = more.length
    ? body.replace(
        '{',
        () => `{\n  public readonly ${input} = input<${more.map(({ word }) => `'${word}'`).join(' | ')}>();`,
      )
    : body;
  const head = source.slice(0, at);
  const kept = head.slice(0, /^@Component\s*\(/mu.exec(head)?.index ?? head.length);

  return `${kept}@Component({\n  host: { ${entry} },\n})\n${typed}`;
};

const markOf = (tag) => /\sstudio-component-([\w-]+)/u.exec(tag)?.[1];
const classesIn = (tag) => {
  const [, double, single] = CLASS.exec(tag) ?? [];

  return classesOf(double ?? single ?? '');
};
const withClasses = (tag, classes) => {
  const text = classes.length ? ` class="${classes.join(' ')}"` : '';
  if (CLASS.test(tag)) return tag.replace(CLASS, () => text);

  return text ? tag.replace(/\sstudio-component-[\w-]+/u, (mark) => `${mark}${text}`) : tag;
};
const wordIn = (tag, input) => new RegExp(`\\s${input}="([^"]*)"`, 'u').exec(tag)?.[1];

/** Known components with the look of the components they place on its tag, as a cut reads and compares them. */
export const taggedOf = (known) => {
  const looks = new Map(known.map(({ id, source }) => [id, hostLookOf(source)]));

  return known.map((one) => ({
    ...one,
    html: one.html.replace(TAG, (tag) => {
      const look = looks.get(markOf(tag));
      if (!look) return tag;
      const word = look.input && wordIn(tag, look.input);
      const { classes } = look.looks.find((own) => own.word === word) ?? look.looks[0];
      const bare = word === undefined ? tag : tag.replace(new RegExp(`\\s${look.input}="[^"]*"`, 'u'), '');

      return withClasses(bare, [...classesOf(classes), ...classesIn(tag)]);
    }),
  }));
};

const sameClasses = (one, other) => String(classesOf(one).toSorted()) === String(classesOf(other).toSorted());

/**
 * A split whose components carry their own look: the classes on the tag of a place that do more than place it stand at the host
 * of the component. The look of the first place is what it has by itself, each other one is a word of an input.
 * `looked` are the components of `known` that stay as they are but for a new look, as `{ id, source }`.
 */
export const withHostLooksOf = (split, known, isPlacingClass) => {
  const made = [...split.components, ...split.widened];
  const sources = new Map([...known, ...made].map(({ id, source }) => [id, source]));
  const looks = new Map(known.map(({ id, source }) => [id, hostLookOf(source)]));
  const isFirst = new Set(split.components.map(({ id }) => id));
  const changed = new Set(split.widened.filter(({ id }) => looks.get(id)).map(({ id }) => id));
  const moves = (name) => !/["'`\\]/u.test(name) && !isPlacingClass(name);
  const placed = (html) =>
    html.replace(TAG, (tag) => {
      const id = markOf(tag);
      if (!id || (!isFirst.has(id) && !looks.get(id)) || /\s\[(?:class|ngClass)\]=|\sclass=["'][^"']*\{\{/u.test(tag))
        return tag;
      const all = classesIn(tag);
      const own = all.filter(moves).join(' ');
      let look = looks.get(id);
      if (!own && look && !isFirst.has(id)) return tag;
      if (!look) {
        look = { looks: [{ classes: own }] };
        looks.set(id, look);
        changed.add(id);
      }
      let hit = look.looks.find(({ classes }) => sameClasses(classes, own));
      if (!hit) {
        const isFree = (name) => !new RegExp(`\\b${name}\\b`, 'u').test(sources.get(id));
        look.input ??= [LOOK, `${LOOK}Aussen`, `${LOOK}Rahmen`].find(isFree);
        hit = { word: `${LOOK}-${look.looks.length + 1}`, classes: own };
        look.looks.push(hit);
        changed.add(id);
      }
      const bare = withClasses(
        tag,
        all.filter((name) => !moves(name)),
      );

      return hit.word
        ? bare.replace(/\sstudio-component-[\w-]+/u, (mark) => `${mark} ${look.input}="${hit.word}"`)
        : bare;
    });
  const drawn = (one) => ({ ...one, html: placed(one.html) });
  const next = {
    ...drawn(split),
    elements: split.elements.map(drawn),
    components: split.components.map(drawn),
    widened: split.widened.map(drawn),
  };
  const sourced = (one) => {
    const look = looks.get(one.id);

    return changed.has(one.id) && look && (look.input || look.looks[0].classes)
      ? { ...one, source: withLook(one.source, look) }
      : one;
  };
  const isMade = new Set(made.map(({ id }) => id));

  return {
    ...next,
    components: next.components.map(sourced),
    widened: next.widened.map(sourced),
    looked: known
      .filter(({ id }) => changed.has(id) && !isMade.has(id))
      .map(({ id, source }) => sourced({ id, source })),
  };
};
