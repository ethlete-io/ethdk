import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { canonicalClassesOf, themeValuesOf } from './class-names.mjs';
import { withReadMarksOf } from './split-marks.mjs';
import { asOwnCss, asPageCss, HOST_ATTRIBUTE } from './split-section.mjs';
import { elementsOf, tailwindCssOf, unescaped } from './tailwind-css.mjs';
import { classIndexOf, keysOf, withClassIndex } from './tailwind-equals.mjs';

const CANVAS = fileURLToPath(new URL('../src/canvas', import.meta.url));

let loading = null;
const designOf = () =>
  (loading ??= import('@tailwindcss/node').then(({ __unstable__loadDesignSystem: load }) =>
    load(readFileSync(join(CANVAS, 'design-tailwind.css'), 'utf8'), { base: CANVAS }),
  ));

let index = null;
const indexOf = (design) => (index ??= classIndexOf(design));

let valued = { theme: null, keys: new Set(), design: null };
/** The design system with the values of `tokens` in its theme, able to name the classes `names`. */
const valuedDesignOf = async (design, tokens, names) => {
  const theme = themeValuesOf(design, tokens);
  const keys = names.flatMap((name) => keysOf(design, name));
  const isSame = valued.theme === theme;
  if (isSame && keys.every((key) => valued.keys.has(key))) return valued.design;
  const { __unstable__loadDesignSystem: load } = await import('@tailwindcss/node');
  const css = `${readFileSync(join(CANVAS, 'design-tailwind.css'), 'utf8')}\n${theme}`;
  const all = new Set([...(isSame ? valued.keys : []), ...keys]);
  const own = withClassIndex(await load(css, { base: CANVAS }), indexOf(design), all);
  valued = { theme, keys: all, design: own };

  return own;
};

const cssUnder = (dir, isRead = () => true) =>
  (existsSync(dir) ? readdirSync(dir, { recursive: true }) : [])
    .filter((path) => path.endsWith('.css') && isRead(path))
    .sort()
    .map((path) => readFileSync(join(dir, path), 'utf8'))
    .join('\n');

const tokensOf = (folder) => cssUnder(join(folder, 'foundations'));

const ARGUMENT = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`;
const OUTSIDE = new RegExp(
  `:host-context${ARGUMENT}|:has${ARGUMENT}|::ng-deep.*|^.*[\\s>+~](?=:host(?![\\w-]))`,
  'gsu',
);

/** The rules of the css of Bausteine as far as they read markup outside their own: a name for its own markup says nothing about another one. */
const outsideCssOf = (css) => {
  const outside = [];
  postcss.parse(css).walkRules(({ selectors }) => {
    for (const selector of selectors) for (const [text] of selector.matchAll(OUTSIDE)) outside.push(text);
  });

  return outside.map((text) => `:is(${text}) {}`).join('\n');
};

/** The css of the picked files that can read the class names of a section beside them. */
const pickedCssOf = (folder) =>
  [
    ...['elements', 'components'].map((dir) => outsideCssOf(cssUnder(join(folder, dir)))),
    cssUnder(join(folder, 'pages'), (path) => /^[^/\\]+[/\\]page\.css$/u.test(path)),
  ].join('\n');

const classNamesOf = (css) => {
  const names = new Set();
  postcss.parse(css).walkRules(({ selector }) => {
    for (const [, name] of selector.matchAll(/\.((?:\\[\da-f]{1,6}\s?|\\[^\n]|[\w-]|[^\p{ASCII}])+)/giu))
      names.add(unescaped(name));
  });

  return names;
};

/** `html` without the class names that no css, script, binding or utility reads. */
const withoutDeadNames = ({ html, css, source }, { design, tokens, around }) => {
  const elements = elementsOf(html);
  const code = [source ?? '', ...elements.flatMap(({ bindings }) => bindings)].join('\n');
  const words = new Set(code.match(/[^\s'"`.,:;(){}[\]<>=]+/gu));
  const starts = [...words].filter((word) => word.length > 1 && word.endsWith('-'));
  const variants = elements.flatMap(({ classes }) => [...classes].filter((name) => /[[:]/u.test(name)));
  const styled = classNamesOf(`${tokens}\n${css}\n${around}`);
  const isRead = (name) =>
    styled.has(name) ||
    words.has(name) ||
    /^(?:et-|(?:group|peer)(?:\/|$))/u.test(name) ||
    starts.some((start) => name.startsWith(start)) ||
    variants.some((variant) => variant.includes(`.${name}`)) ||
    design.candidatesToCss([name])[0] !== null;
  let out = html;
  for (const { attributes, classes, classSpan } of elements.toReversed()) {
    // A placed component styles its tag by class in its own css, which the page's css does not repeat.
    if ([...attributes.keys()].some((name) => /^studio-(?:component|element)-/u.test(name))) continue;
    const kept = [...classes].filter(isRead);
    if (!classSpan || kept.length === classes.size) continue;
    const from = classSpan.start.offset;
    out = kept.length
      ? `${out.slice(0, from)}class="${kept.join(' ')}"${out.slice(classSpan.end.offset)}`
      : `${out.slice(0, from).trimEnd()}${out.slice(classSpan.end.offset)}`;
  }

  return out;
};

/** `around` is the css beside that of the page that can read its class names. */
const convertedOf = async (folder, page, around = '') => {
  const design = await designOf();
  const tokens = tokensOf(folder);
  const plain = Object.create(design, { canonicalizeCandidates: { value: (names) => names } });
  const { html, ...own } = tailwindCssOf({ ...page, source: page.source ?? '' }, { design: plain, tokens });
  const css = html === page.html ? page.css : own.css;
  const styled = classNamesOf(`${tokens}\n${page.css}`);
  const utilityCssOf = (name) => design.candidatesToCss([name])[0];

  const words = new Set((page.source ?? '').match(/[^\s'"`,;{}]+/gu));
  const canonical = await canonicalClassesOf(
    withoutDeadNames({ html, css, source: page.source }, { design, tokens, around }),
    {
      design,
      valuedFor: (names) => valuedDesignOf(design, tokens, names),
      tokens,
      css,
      isKept: (name) => styled.has(name) || words.has(name),
    },
  );

  return {
    ...page,
    html: canonical,
    css,
    names: elementsOf(page.html).map(({ classes }) => [...classes]),
    isUtility: (name) => !styled.has(name) && utilityCssOf(name) !== null,
    utilityCssOf,
  };
};

const orAsItWas = async (folder, page, convert) => {
  try {
    return await convert();
  } catch (error) {
    console.error(`Studio v3: the css of a page of ${folder} stays as it is: ${error.message}`);

    return page;
  }
};

/**
 * A page (`{ html, css, source }`) of the product `folder` with its simple css as Tailwind utilities, and without the class
 * names nothing reads any more. `names` holds the class names each element had, in document order: a split groups and names by them,
 * and names nothing after one that `isUtility`. `utilityCssOf` gives the css of such a name.
 */
export const tailwindPageOf = (folder, drawn) => {
  const page = withReadMarksOf(drawn);

  return orAsItWas(folder, page, () => convertedOf(folder, page));
};

/** `tailwindPageOf` for a section alone (`{ tag, attributes, html, css, source }`, as `splitSectionOf` takes it): the rules for its own tag stay. */
export const tailwindSectionOf = (folder, drawn) => {
  const section = withReadMarksOf(drawn);

  return orAsItWas(folder, section, async () => {
    const { tag, attributes = '', html, css, source } = section;
    if (/:host-context|::ng-deep/u.test(css)) return section;
    // A bound class keeps utilities off the tag, which stands in the page and not in the files of the section.
    const start = `<${tag} ${HOST_ATTRIBUTE}${attributes} [class]="studioHost">`;
    const end = `</${tag}>`;
    const page = await convertedOf(
      folder,
      { html: `${start}${html}${end}`, css: asPageCss(css), source },
      pickedCssOf(folder),
    );
    const from = page.html.indexOf('[class]="studioHost">') + '[class]="studioHost">'.length;

    const { names, isUtility, utilityCssOf } = page;

    return {
      ...section,
      html: page.html.slice(from, -end.length),
      css: asOwnCss(page.css),
      names,
      isUtility,
      utilityCssOf,
    };
  });
};

/** Whether a class name is a Tailwind utility on the canvas. */
export const utilityTestOf = async () => {
  const design = await designOf();

  return (name) => design.candidatesToCss([name])[0] !== null;
};
