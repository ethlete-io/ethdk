import { readdirSync, readFileSync, statSync } from 'fs';
import { homedir } from 'os';
import { extname, isAbsolute, join, resolve } from 'path';
import { loadTypeScript, ts } from './lazy-typescript';

export type SourceFile = { path: string; text: string };

const MARKUP_FILES = new Set(['.html', '.htm']);
const SCRIPT_FILES = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx']);
const NOTE_FILES = new Set(['.md', '.markdown', '.txt']);
const MAX_FILE_BYTES = 8_000_000;
const MAX_FILES = 400;
const MAX_LABEL_LENGTH = 24;
const MAX_LABEL_WORDS = 3;
const MAX_ALIAS_DEPTH = 4;
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>|[^<]+|</gu;
const HOLE = /\uE000(\d+)\uE000/gu;
const ENTITIES: Record<string, string> = { amp: '&', nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·' };

type Hole = ts.Expression;

const decoded = (text: string) =>
  text.replace(/&(#\d+|[a-z]+);/giu, (whole, entity: string) =>
    entity.startsWith('#') ? String.fromCodePoint(Number(entity.slice(1))) : (ENTITIES[entity.toLowerCase()] ?? whole),
  );

/** Whether `text` reads as a short label: one to three words, at most 24 characters, not a bare number or date. */
export const isShortLabel = (text: string) => {
  const label = text.replace(/\s+/gu, ' ').trim();

  return (
    label.length >= 2 &&
    label.length <= MAX_LABEL_LENGTH &&
    label.split(' ').length <= MAX_LABEL_WORDS &&
    /[\p{L}\p{N}]/u.test(label) &&
    !/^[\p{N}\s.,:;·/+–-]+$/u.test(label) &&
    !/[<>{}=;"`$\\\uE000]/u.test(label)
  );
};

const nameTokensOf = (attributes: string) => {
  const tokens: string[] = [];

  for (const [, name, value] of attributes.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gu)) {
    const key = (name ?? '').toLowerCase();

    if (key === 'class' || key === 'classname' || key === 'id')
      tokens.push(...(value ?? '').split(/\s+/u).filter((token) => token !== '' && !token.includes('\uE000')));
    else if (key.startsWith('data-')) tokens.push(key.slice('data-'.length));
  }

  return tokens;
};

const matchesName = (attributes: string, words: string[]) =>
  nameTokensOf(attributes).some((token) => {
    const segments = token.toLowerCase().split(/[-_]/u);

    return segments.some((_, start) => words.every((word, index) => segments[start + index] === word));
  });

/**
 * The text nodes and text-position holes inside each outermost element of `markup` whose class, id or `data-*`
 * attribute name holds `words` as consecutive segments; `null` for `words` matches every element's content.
 */
const contentOf = (markup: string, words: string[] | null) => {
  const texts: string[] = [];
  const holes: number[] = [];
  let depth = 0;
  let inside = words === null;

  for (const [token, closing, tag, attributes] of markup.matchAll(TOKEN)) {
    if (tag === undefined) {
      if (!inside || token.startsWith('<!--') || token === '<') continue;

      const found = [...token.matchAll(HOLE)].map(([, index]) => Number(index));

      holes.push(...found);
      if (found.length === 0) texts.push(decoded(token));
      continue;
    }

    const name = tag.toLowerCase();
    const selfClosing = VOID.has(name) || (attributes ?? '').trimEnd().endsWith('/');

    if (words !== null && !inside) {
      if (!closing && !selfClosing && matchesName(attributes ?? '', words)) {
        inside = true;
        depth = 1;
      }

      continue;
    }

    if (words === null || selfClosing) continue;

    depth += closing ? -1 : 1;
    if (depth === 0) inside = false;
  }

  return { texts, holes };
};

const templateOf = (node: ts.TemplateLiteral): { markup: string; holes: Hole[] } => {
  if (loadTypeScript().isNoSubstitutionTemplateLiteral(node)) return { markup: node.text, holes: [] };

  return {
    markup:
      node.head.text + node.templateSpans.map((span, index) => `\uE000${index}\uE000${span.literal.text}`).join(''),
    holes: node.templateSpans.map((span) => span.expression),
  };
};

const enclosingFunctionOf = (node: ts.Node): ts.Node => {
  let at: ts.Node | undefined = node.parent;

  while (at && !loadTypeScript().isFunctionLike(at) && !loadTypeScript().isSourceFile(at)) at = at.parent;

  return at ?? node.getSourceFile();
};

const initializerOf = (name: string, from: ts.Node): ts.Expression | null => {
  let found: ts.Expression | null = null;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      loadTypeScript().isVariableDeclaration(node) &&
      loadTypeScript().isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer
    ) {
      found = node.initializer;

      return;
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(enclosingFunctionOf(from));

  return found;
};

type Walk = { depth: number; conditional: boolean };

const TOP: Walk = { depth: 0, conditional: false };

/**
 * The label texts `expression` can write into markup when a condition holds: literals and markup text in a branch of
 * a ternary, `||`, `??` or `&&`, followed through local constants.
 */
const valuesOf = (expression: ts.Expression, walk: Walk): string[] => {
  const branch = { ...walk, conditional: true };

  if (
    loadTypeScript().isStringLiteral(expression) ||
    loadTypeScript().isNoSubstitutionTemplateLiteral(expression) ||
    loadTypeScript().isTemplateExpression(expression)
  ) {
    const template = loadTypeScript().isStringLiteral(expression)
      ? { markup: expression.text, holes: [] }
      : templateOf(expression);

    if (!walk.conditional) return markupTextsOf(template, { words: null, walk });

    return template.markup.includes('<') || template.holes.length > 0
      ? markupTextsOf(template, { words: null, walk })
      : [template.markup];
  }
  if (loadTypeScript().isTaggedTemplateExpression(expression)) return valuesOf(expression.template, walk);
  if (
    loadTypeScript().isParenthesizedExpression(expression) ||
    loadTypeScript().isAsExpression(expression) ||
    loadTypeScript().isNonNullExpression(expression)
  )
    return valuesOf(expression.expression, walk);
  if (loadTypeScript().isConditionalExpression(expression))
    return [...valuesOf(expression.whenTrue, branch), ...valuesOf(expression.whenFalse, branch)];
  if (loadTypeScript().isBinaryExpression(expression)) {
    const operator = expression.operatorToken.kind;

    if (
      operator === loadTypeScript().SyntaxKind.BarBarToken ||
      operator === loadTypeScript().SyntaxKind.QuestionQuestionToken
    )
      return [...valuesOf(expression.left, branch), ...valuesOf(expression.right, branch)];
    if (operator === loadTypeScript().SyntaxKind.AmpersandAmpersandToken) return valuesOf(expression.right, branch);

    return [];
  }
  if (loadTypeScript().isIdentifier(expression) && walk.depth < MAX_ALIAS_DEPTH) {
    const initializer = initializerOf(expression.text, expression);

    return initializer ? valuesOf(initializer, { ...walk, depth: walk.depth + 1 }) : [];
  }

  return [];
};

const markupTextsOf = (
  { markup, holes }: { markup: string; holes: Hole[] },
  options: { words: string[] | null; walk: Walk },
): string[] => {
  const { words, walk } = options;
  const content = contentOf(markup, words);

  return [
    ...(walk.conditional ? content.texts : []),
    ...content.holes.flatMap((index) => {
      const hole = holes[index];

      return hole ? valuesOf(hole, walk) : [];
    }),
  ];
};

const scriptLabelsOf = ({ path, text }: SourceFile, words: string[]): string[] => {
  if (!text.includes('<')) return [];

  const source = loadTypeScript().createSourceFile(
    path,
    text,
    loadTypeScript().ScriptTarget.Latest,
    true,
    loadTypeScript().ScriptKind.TSX,
  );
  const labels: string[] = [];
  const visit = (node: ts.Node): void => {
    if (loadTypeScript().isTemplateExpression(node) || loadTypeScript().isNoSubstitutionTemplateLiteral(node)) {
      const template = templateOf(node);

      if (template.markup.includes('<')) labels.push(...markupTextsOf(template, { words, walk: TOP }));
    }

    loadTypeScript().forEachChild(node, visit);
  };

  visit(source);

  return labels;
};

const MAX_SLOT_VALUES = 6;

type Instance = [slot: string, text: string][];

/** Per outermost element of static markup matching `words`: each text with its slot, the tag path from the element. */
const staticInstancesOf = (markup: string, words: string[]): Instance[] => {
  const instances: Instance[] = [];
  const path: string[] = [];

  for (const [token, closing, tag, attributes] of markup.matchAll(TOKEN)) {
    if (tag === undefined) {
      const text = token.trim();

      if (path.length > 0 && text !== '' && !token.startsWith('<!--'))
        instances[instances.length - 1]?.push([path.join('>'), decoded(text)]);
      continue;
    }

    const name = tag.toLowerCase();

    if (VOID.has(name) || (attributes ?? '').trimEnd().endsWith('/')) continue;
    if (closing) path.pop();
    else if (path.length > 0) path.push(name);
    else if (matchesName(attributes ?? '', words)) {
      path.push(name);
      instances.push([]);
    }
  }

  return instances;
};

/** The texts that vary like a badge across elements: a slot of two to six distinct texts where one text repeats. */
const slotLabelsOf = (instances: Instance[]) => {
  const slots = new Map<string, string[]>();
  const distinctInstances = new Map(instances.map((instance) => [JSON.stringify(instance), instance]));

  for (const instance of distinctInstances.values())
    for (const [slot, text] of instance) slots.set(slot, [...(slots.get(slot) ?? []), text]);

  return [...slots.values()].flatMap((texts) => {
    const distinct = new Set(texts);

    return distinct.size >= 2 && distinct.size <= MAX_SLOT_VALUES && distinct.size < texts.length ? [...distinct] : [];
  });
};

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/giu;
const STYLE = /<style\b[^>]*>[\s\S]*?<\/style\s*>/giu;

const fileLabelsOf = ({ path, text }: SourceFile, words: string[]): { labels: string[]; instances: Instance[] } => {
  const extension = extname(path).toLowerCase();

  if (SCRIPT_FILES.has(extension)) return { labels: scriptLabelsOf({ path, text }, words), instances: [] };
  if (!MARKUP_FILES.has(extension)) return { labels: [], instances: [] };

  const scripts = [...text.matchAll(SCRIPT)].filter(([, attributes]) => !/\bsrc\s*=/iu.test(attributes ?? ''));

  return {
    labels: scripts.flatMap(([, , script], index) =>
      scriptLabelsOf({ path: `${path}#${index}.js`, text: script ?? '' }, words),
    ),
    instances: staticInstancesOf(text.replace(SCRIPT, '').replace(STYLE, ''), words),
  };
};

const TAG = /<[a-zA-Z][\w:-]*((?:[^<>"'`]|"[^"]*"|'[^']*')*)>/gu;

const namesElement = (files: SourceFile[], words: string[]) =>
  files.some(({ text }) => [...text.matchAll(TAG)].some(([, attributes]) => matchesName(attributes ?? '', words)));

/**
 * The short labels (one to three words, e.g. `4K`, `3D`, `Neu`) the source design shows inside the elements a part
 * maps to only in some cases. A part maps to each outermost element whose class, id or `data-*` attribute name holds
 * its name as consecutive `-` segments (`title-card` in `tomflix-title-card`), or, when no element does, the last word
 * of a longer name (`card` in `data-grid-card`). In a script's markup template a label is a literal or markup text in
 * a branch of a ternary, `||`, `??` or `&&` that a text hole writes, followed through local constants; in static
 * markup it is a text slot that takes two to six values across the elements, one of them on several.
 */
export const sourceLabelsOf = (options: { files: SourceFile[]; name: string }): string[] => {
  const words = options.name
    .toLowerCase()
    .split(/[-_]/u)
    .filter((word) => word !== '');
  const tries = words.length > 1 ? [words, words.slice(-1)] : [words];
  const named = tries.find((attempt) => namesElement(options.files, attempt));

  if (!named) return [];

  const read = options.files.map((file) => fileLabelsOf(file, named));
  const labels = [...read.flatMap((file) => file.labels), ...slotLabelsOf(read.flatMap((file) => file.instances))];

  return [...new Set(labels.map((label) => label.replace(/\s+/gu, ' ').trim()).filter(isShortLabel))];
};

const STATE_VARIANT = /(?<![\w-])(group-)?data-\[([\w-]+)=([a-z][\w-]*)\](?:\/([\w-]+))?:/gu;
const GROUP_CLASS = /(?<=^|[\s"'`])group(?:\/([\w-]+))?(?=[\s"'`]|$)/gu;
const PRESSED_VARIANT = /(?<![\w-])aria-pressed:/u;
const BOOLEAN_VALUES = new Set(['true', 'false']);

const groupsOf = (attributes: string) => [...attributes.matchAll(GROUP_CLASS)].map(([, name]) => name ?? '');

const statesOfAttributes = (attributes: string, options: { own: boolean; groups: ReadonlySet<string> }) => {
  const states: string[] = [];

  if (options.own && (PRESSED_VARIANT.test(attributes) || /\baria-pressed\s*=/u.test(attributes)))
    states.push('pressed');

  for (const [, group, , value, name] of attributes.matchAll(STATE_VARIANT))
    if ((group ? options.groups.has(name ?? '') : options.own) && value && !BOOLEAN_VALUES.has(value))
      states.push(value);

  return states;
};

const namesTag = (options: { tag: string; attributes: string; words: string[] }) => {
  const { tag, attributes, words } = options;
  const segments = (token: string) => token.toLowerCase().split(/[-_]/u);
  const tokens = [
    tag,
    ...[...attributes.matchAll(/(?:^|\s)([a-zA-Z][\w:-]*)(?=[\s=]|$)/gu)].map(([, name]) => name ?? ''),
  ];

  return tokens.some((token) =>
    segments(token).some((_, start) => words.every((word, index) => segments(token)[start + index] === word)),
  );
};

// Matches no text run: once a process holds much regexp code, V8 compiles a new regexp unoptimized, and `[^<]+`
// then pushes a backtrack entry per character, overflowing the regexp stack on a multi-MB inline script.
const ELEMENT = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/gu;

const elementStatesOf = (text: string, words: string[]) => {
  const states: string[] = [];
  const open: { named: boolean; groups: string[] }[] = [];
  const statesOf = (attributes: string, own: boolean) =>
    statesOfAttributes(attributes, {
      own,
      groups: new Set(open.filter((entry) => entry.named).flatMap((entry) => entry.groups)),
    });

  for (const [, closing, tag, attributes = ''] of text.matchAll(ELEMENT)) {
    if (tag === undefined) continue;

    const name = tag.toLowerCase();
    const inside = open.some((entry) => entry.named);
    const named = !closing && (matchesName(attributes, words) || namesTag({ tag: name, attributes, words }));

    if (VOID.has(name) || attributes.trimEnd().endsWith('/')) {
      if (named || (inside && !closing)) states.push(...statesOf(attributes, named));

      continue;
    }

    if (closing) {
      open.pop();

      continue;
    }

    if (named || inside) states.push(...statesOf(attributes, named));
    open.push({ named: named || inside, groups: groupsOf(attributes) });
  }

  return states;
};

const switchedGroupsOf = (files: SourceFile[]) =>
  new Set(
    files.flatMap(({ text }) =>
      [...text.matchAll(TAG)].flatMap(([, attributes = '']) =>
        groupsOf(attributes).flatMap((group) =>
          [...attributes.matchAll(/(?<![\w-])data-([\w-]+)(?=[\s=>/]|$)/gu)].map(
            ([, attribute]) => `${group}|${attribute}`,
          ),
        ),
      ),
    ),
  );

const groupStatesOf = (files: SourceFile[]) => {
  const switched = switchedGroupsOf(files);

  return files.flatMap(({ text }) =>
    [...text.matchAll(STATE_VARIANT)].flatMap(([, group, attribute, value, name]) =>
      group && value && !BOOLEAN_VALUES.has(value) && !switched.has(`${name ?? ''}|${attribute}`) ? [value] : [],
    ),
  );
};

/**
 * The states the source design styles on the elements a part maps to (as in `sourceLabelsOf`, and also an element
 * whose tag or attribute is named after the part, `et-button` for `button`): `aria-pressed` is `pressed`, a Tailwind
 * `data-[x=y]` or `group-data-[x=y]` variant is `y` (`group-data-[catalog-mode=scrolled]` is `scrolled`), a boolean
 * `y` is no state. An element inside a mapped one adds none of its own states, and a group state counts only for a
 * group the mapped element or one inside it opens. A layout part (`layoutPart`) with a mapped element that styles no state takes the `group-data-[x=y]` variants of the whole source whose group no element opens with that data attribute.
 * A layout part with a scroll state also takes each scroll behaviour its `notes` describe (see `scrollNoteStatesOf`).
 */
export const sourceStatesOf = (options: {
  files: SourceFile[];
  name: string;
  layoutPart?: boolean;
  notes?: SourceFile[];
}): string[] => {
  const words = options.name
    .toLowerCase()
    .split(/[-_]/u)
    .filter((word) => word !== '');
  const tries = words.length > 1 ? [words, words.slice(-1)] : [words];
  const named = tries.find((attempt) =>
    options.files.some(({ text }) =>
      [...text.matchAll(TAG)].some(
        ([whole, attributes]) =>
          matchesName(attributes ?? '', attempt) ||
          namesTag({ tag: /^<([\w:-]+)/u.exec(whole)?.[1] ?? '', attributes: attributes ?? '', words: attempt }),
      ),
    ),
  );
  const own = named ? options.files.flatMap(({ text }) => elementStatesOf(text, named)) : [];
  const states = own.length > 0 || !named || !options.layoutPart ? own : groupStatesOf(options.files);
  const scrolls = options.layoutPart && states.some((state) => state.includes('scroll'));

  return [...new Set(scrolls ? [...states, ...scrollNoteStatesOf(options.notes ?? [])] : states)];
};

const SCROLL_BEHAVIOURS: [RegExp, string][] = [
  [/\bhid(?:es?|den|ing)\b/iu, 'hidden'],
  [/\bcollaps(?:es?|ed|ing)\b/iu, 'collapsed'],
];

const SENTENCE_BREAK = /(?<=[.!?;])\s+|\n\s*\n|\n\s*[-*]\s+/u;

/** The states a sentence of the source's notes gives the chrome on scrolling: `Chrome hides scrolling down` is `hidden`. */
export const scrollNoteStatesOf = (notes: SourceFile[]): string[] => [
  ...new Set(
    notes.flatMap(({ text }) =>
      text
        .split(SENTENCE_BREAK)
        .filter((sentence) => /\bscroll/iu.test(sentence))
        .flatMap((sentence) => SCROLL_BEHAVIOURS.filter(([verb]) => verb.test(sentence)).map(([, state]) => state)),
    ),
  ),
];

/** The path config `source` names, `~` resolved against the home directory and a relative path against `root`. */
export const sourcePathOf = (source: string, root: string) =>
  source === '~' || source.startsWith('~/')
    ? join(homedir(), source.slice(1))
    : isAbsolute(source)
      ? source
      : resolve(root, source);

const SKIPPED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage']);

/** The markup and script files under `path` (or `path` itself), skipping dot and dependency folders. */
export const readSourceFiles = (path: string): SourceFile[] =>
  filesUnder(path, (extension) => MARKUP_FILES.has(extension) || SCRIPT_FILES.has(extension));

/** The prose notes (Markdown, text) under `path`, as `readSourceFiles` walks it. */
export const readSourceNotes = (path: string): SourceFile[] =>
  filesUnder(path, (extension) => NOTE_FILES.has(extension));

const filesUnder = (path: string, takes: (extension: string) => boolean): SourceFile[] => {
  const files: SourceFile[] = [];
  const walk = (at: string) => {
    if (files.length >= MAX_FILES) return;

    const stat = statSync(at, { throwIfNoEntry: false });

    if (!stat) return;
    if (stat.isDirectory()) {
      for (const entry of readdirSync(at).sort())
        if (!entry.startsWith('.') && !SKIPPED_DIRS.has(entry)) walk(join(at, entry));

      return;
    }

    const extension = extname(at).toLowerCase();

    if (takes(extension) && stat.size <= MAX_FILE_BYTES) files.push({ path: at, text: readFileSync(at, 'utf8') });
  };

  walk(path);

  return files;
};
