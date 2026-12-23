import type { TmplAstElement } from '@angular/compiler';
import { readFileSync } from 'node:fs';
import { parse, type AtRule, type Root } from 'postcss';

/** Lists, on an element of a design template, the classes that the template's own stylesheet declares. */
export const OWN_CLASSES_ATTRIBUTE = 'data-own-classes';

/** The attribute on the outermost elements of a further page's content that the start page's css does not reach. */
export const CONTENT_MARK = 'data-page-content';

const FRAME_ONLY = `:not(:where([${CONTENT_MARK}]`;
const CONTENT_ONLY = `:where([${CONTENT_MARK}]`;

const CLASS_NAME = /\.((?:\\[\da-f]{1,6}\s?|\\[^\da-f]|[\w-]|[^\p{ASCII}])+)/giu;
const LEADING_CLASS = new RegExp(`^${CLASS_NAME.source}`, 'iu');
const STRINGS_AND_ATTRIBUTES = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[[^\]]*\]/gu;
const NEGATION = /:not\((?:[^()]|\([^()]*\))*\)/giu;
const CLASS_BINDINGS = new Set(['class', 'className', 'ngClass']);

const unescaped = (name: string) =>
  name.replace(/\\(?:([\da-f]{1,6})\s?|(.))/giu, (_match, hex?: string, char?: string) =>
    hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : (char ?? ''),
  );

/** The class names the selectors of a stylesheet declare, of those `isCounted` takes. A name only inside `:not()` is a reference, not a declaration. */
export const declaredClassesOf = (css: string, isCounted: (selector: string) => boolean = () => true) => {
  const names = new Set<string>();
  let root: Root;
  try {
    root = parse(css);
  } catch {
    return names;
  }
  root.walkRules((rule) => {
    const selector = rule.selectors
      .filter(isCounted)
      .join(',')
      .replace(/\\./gu, (escape) => (/["'[\]()]/u.test(escape) ? `\\${escape.charCodeAt(1).toString(16)} ` : escape))
      .replace(STRINGS_AND_ATTRIBUTES, '')
      .replace(NEGATION, '');
    for (const [, name] of selector.matchAll(CLASS_NAME)) if (name) names.add(unescaped(name));
  });

  return names;
};

const ownClassesByTemplate = new Map<string, string>();

const NEW_SECTION_PAGE = /\/new-sections-round-[^/]+\/[^/]+\.page\.html$/u;

const stylesheetOf = (template: string) =>
  NEW_SECTION_PAGE.test(template)
    ? template.replace(NEW_SECTION_PAGE, '/page.css')
    : template.replace(/\.html$/u, '.css');

type OwnClasses = { frame: ReadonlySet<string>; content: ReadonlySet<string> };

const ownClassesOf = (template: string): OwnClasses => {
  try {
    const css = readFileSync(stylesheetOf(template), 'utf8');

    return {
      frame: declaredClassesOf(css, (selector) => !selector.replaceAll(FRAME_ONLY, '').includes(CONTENT_ONLY)),
      content: declaredClassesOf(css, (selector) => !selector.includes(FRAME_ONLY)),
    };
  } catch {
    return { frame: new Set(), content: new Set() };
  }
};

const textOf = ({ frame, content }: OwnClasses) => [frame, content].map((own) => [...own].sort().join(' ')).join('|');

/** The classes the stylesheet next to a design template declares for its elements inside marked content and for all others, remembered for `staleTemplateOf`. */
export const templateOwnClassesOf = (template: string) => {
  const own = ownClassesOf(template);
  ownClassesByTemplate.set(template, textOf(own));

  return own;
};

/** The compiled template beside the edited stylesheet `file` whose marked own classes no longer match it, or null. */
export const staleTemplateOf = (file: string) => {
  if (!file.endsWith('.css')) return null;
  const template = file.replace(/\.css$/u, '.html');
  const marked = ownClassesByTemplate.get(template);

  return marked === undefined || marked === textOf(ownClassesOf(template)) ? null : template;
};

/** The own classes an element can carry: those in its static `class` and `[class.x]`, all of them when a binding computes its classes. */
export const elementOwnClassesOf = (element: TmplAstElement, own: ReadonlySet<string>) => {
  if (!own.size) return [];
  const { attributes, inputs } = element;
  if (inputs.some(({ name, keySpan }) => CLASS_BINDINGS.has(name) && !keySpan?.toString().startsWith('class.')))
    return [...own];
  const names = [
    ...attributes.filter(({ name }) => name === 'class').flatMap(({ value }) => value.split(/\s+/u)),
    ...inputs.map(({ name }) => name),
  ];

  return [...new Set(names)].filter((name) => own.has(name));
};

/** Keeps each utility of the design Tailwind sheet off the elements whose own stylesheet declares its class. */
export const withoutOwnClasses = (root: Root) => {
  root.walkAtRules('layer', (layer: AtRule) => {
    if (layer.params !== 'design-utilities') return;
    layer.walkRules((rule) => {
      rule.selectors = rule.selectors.map((selector) => {
        const prefix = '[data-design-host] ';
        const name = selector.startsWith(prefix) ? LEADING_CLASS.exec(selector.slice(prefix.length)) : null;
        if (!name) return selector;
        const end = prefix.length + name[0].length;

        return `${selector.slice(0, end)}:where(:not([${OWN_CLASSES_ATTRIBUTE}~=${JSON.stringify(unescaped(name[1] ?? ''))}]))${selector.slice(end)}`;
      });
    });
  });

  return root;
};
