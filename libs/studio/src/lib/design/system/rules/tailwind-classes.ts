import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'path';
import postcss from 'postcss';
import { setTimeout as delay } from 'timers/promises';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { ProductSource } from '../base';
import { ownSharedFilesOf, SharedDirs } from '../imports';
import { productStylesheetFilesOf } from '../product-stylesheets';
import { partOfFile, ResolvedPart, ResolvedProduct } from '../resolve-product';
import { writeCacheEntry } from '../../cache-entry';
import { trace, traced } from '../../trace-log';
import {
  inputsUnchanged,
  PrintedInput,
  printOf,
  readInputsOf,
  recordInputs,
  trackedRun,
  untrackedRun,
} from '../tracked-reads';
import { perSource, sourceFileOf, textsOf } from '../ts-source';
import { spawnPlainAsync } from '@ethlete/cli-core/plain-output';

const CLASS_FACTS = `
const fs = require('fs');
const { css, base, rem, candidates } = JSON.parse(fs.readFileSync(process.argv[2] ?? 0, 'utf8'));
const only = process.argv[3];
const reads = new Set();
const recorded = (read) => (path, ...rest) => {
  if (typeof path === 'string') reads.add(path);
  return read(path, ...rest);
};
fs.readFileSync = recorded(fs.readFileSync.bind(fs));
fs.promises.readFile = recorded(fs.promises.readFile.bind(fs.promises));
const { __unstable__loadDesignSystem } = require(process.argv[1]);
__unstable__loadDesignSystem(css, { base })
  .then((system) => process.stdout.write(JSON.stringify({
    reads: [...reads],
    facts: candidates.map((c) => ({
      canonical: only !== 'emitsNothing' ? system.canonicalizeCandidates([c], { rem }).join(' ') : c,
      emitsNothing: only !== 'canonical' && system.parseCandidate(c).some((p) => p.kind !== 'functional' || p.value !== null) && system.candidatesToCss([c])[0] === null,
    })),
  })))
  .catch((error) => { process.stderr.write(String(error && error.message || error)); process.exit(1); });
`;

const DEFAULT_REM = 16;

export const NO_STYLES = 'the product and its base list no styles in config.json';

/** What Tailwind makes of a class under a product's stylesheets: its canonical form, and whether it parses as a utility with a value that emits no CSS. */
export type ClassFacts = { canonical: string; emitsNothing: boolean };

export type PartClasses = {
  target: string;
  stylesheets: string[];
  files: { file: string; source: string; candidates: string[]; classes: string[] }[];
};

type StyleHolder = ProductSource & { base?: ProductSource | null };
type ClassFactsRequest = { product: StyleHolder; classes: PartClasses };
type ClassFactsAnswer = { reads: string[]; facts: ClassFacts[] };

const styleSourceOf = (product: StyleHolder) =>
  [product, product.base].find((each): each is ProductSource => !!each?.config.styles?.length);

const remOf = (sheets: string[]) => {
  let rem = DEFAULT_REM;

  for (const sheet of sheets) {
    try {
      postcss.parse(sheet).walkRules(/^(?:html|:root)$/u, (rule) =>
        rule.walkDecls('font-size', (declaration) => {
          const [, amount, unit] = /^(\d*\.?\d+)(%|px)$/u.exec(declaration.value.trim()) ?? [];

          if (amount) rem = unit === '%' ? (DEFAULT_REM * Number(amount)) / 100 : Number(amount);
        }),
      );
    } catch {
      continue;
    }
  }

  return rem;
};

const candidatesIn = (texts: string[]) => texts.flatMap((text) => text.split(/[\s"'`<>]+/u).filter(Boolean));

const isComparison = (kind: ts.SyntaxKind) => {
  const { SyntaxKind } = loadTypeScript();

  return (
    kind === SyntaxKind.EqualsEqualsEqualsToken ||
    kind === SyntaxKind.ExclamationEqualsEqualsToken ||
    kind === SyntaxKind.EqualsEqualsToken ||
    kind === SyntaxKind.ExclamationEqualsToken
  );
};

const isCompared = (node: ts.Node) =>
  (loadTypeScript().isBinaryExpression(node.parent) && isComparison(node.parent.operatorToken.kind)) ||
  loadTypeScript().isCaseClause(node.parent) ||
  loadTypeScript().isImportDeclaration(node.parent) ||
  loadTypeScript().isExportDeclaration(node.parent) ||
  (loadTypeScript().isPropertyAssignment(node.parent) && node.parent.name === node);

const isProse = (text: string) => /[.!?;](?:\s|$)|,\s|(?:^|\s)[A-Z][a-z]/u.test(text);

const literalOf = (node: ts.Node) => {
  if (loadTypeScript().isStringLiteral(node) || loadTypeScript().isNoSubstitutionTemplateLiteral(node))
    return { text: node.text, expression: node };
  if (loadTypeScript().isTemplateHead(node)) return { text: node.text, expression: node.parent };
  if (loadTypeScript().isTemplateMiddle(node) || loadTypeScript().isTemplateTail(node))
    return { text: node.text, expression: node.parent.parent };

  return null;
};

const RENDERER_MODULES = '@ethlete/components/design/';
const SYSTEM_MODULES = '@system/';

const rendererNamesOf = (file: ts.SourceFile) =>
  new Set(
    file.statements.flatMap((statement) => {
      if (
        !loadTypeScript().isImportDeclaration(statement) ||
        !loadTypeScript().isStringLiteral(statement.moduleSpecifier)
      )
        return [];

      const clause = statement.importClause;
      const module = statement.moduleSpecifier.text;

      if (!clause) return [];
      if (module.startsWith(SYSTEM_MODULES))
        return [
          ...(clause.name ? [clause.name.text] : []),
          ...(clause.namedBindings && loadTypeScript().isNamedImports(clause.namedBindings)
            ? clause.namedBindings.elements.map((element) => element.name.text)
            : []),
        ];

      return module.startsWith(RENDERER_MODULES) &&
        clause.namedBindings &&
        loadTypeScript().isNamedImports(clause.namedBindings)
        ? clause.namedBindings.elements.map((element) => element.name.text)
        : [];
    }),
  );

const calleeNameOf = (callee: ts.Expression) => {
  if (loadTypeScript().isIdentifier(callee)) return callee.text;
  if (
    loadTypeScript().isPropertyAccessExpression(callee) &&
    callee.name.text === 'render' &&
    loadTypeScript().isIdentifier(callee.expression)
  )
    return callee.expression.text;

  return null;
};

const isRendererOption = (node: ts.Node, renderers: Set<string>) => {
  const property = node.parent;
  const options = property?.parent;
  const call = options?.parent;
  const callee = call && loadTypeScript().isCallExpression(call) ? calleeNameOf(call.expression) : null;

  return (
    loadTypeScript().isPropertyAssignment(property) &&
    property.initializer === node &&
    !(loadTypeScript().isIdentifier(property.name) && property.name.text === 'class') &&
    loadTypeScript().isObjectLiteralExpression(options) &&
    call !== undefined &&
    loadTypeScript().isCallExpression(call) &&
    call.arguments.includes(options) &&
    callee !== null &&
    renderers.has(callee)
  );
};

const isDataStateName = (node: ts.Node) => {
  const map = node.parent?.parent;

  return (
    loadTypeScript().isPropertyAssignment(node.parent) &&
    node.parent.initializer === node &&
    map !== undefined &&
    loadTypeScript().isObjectLiteralExpression(map) &&
    loadTypeScript().isPropertyAssignment(map.parent) &&
    loadTypeScript().isIdentifier(map.parent.name) &&
    map.parent.name.text === 'dataStates'
  );
};

const isGroupStateName = (node: ts.Node) => {
  const list = node.parent;
  const states = list?.parent;
  const groups = states?.parent?.parent?.parent;

  return (
    list !== undefined &&
    loadTypeScript().isArrayLiteralExpression(list) &&
    states !== undefined &&
    loadTypeScript().isPropertyAssignment(states) &&
    loadTypeScript().isIdentifier(states.name) &&
    states.name.text === 'states' &&
    groups !== undefined &&
    loadTypeScript().isPropertyAssignment(groups) &&
    loadTypeScript().isIdentifier(groups.name) &&
    groups.name.text === 'groups'
  );
};

const isAtRestAsk = (node: ts.Node) => {
  const list = node.parent;
  const call = list?.parent;

  return (
    list !== undefined &&
    loadTypeScript().isArrayLiteralExpression(list) &&
    call !== undefined &&
    loadTypeScript().isCallExpression(call) &&
    loadTypeScript().isIdentifier(call.expression) &&
    call.expression.text === 'atRest' &&
    call.arguments[1] === list
  );
};

const CLASS_KEYS = new Set(['class', 'className']);

const localFunctionOf = (file: ts.SourceFile, name: string) => {
  const typescript = loadTypeScript();
  let found: ts.SignatureDeclaration | null = null;
  const visit = (node: ts.Node) => {
    if (found) return;
    if (typescript.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    else if (
      typescript.isVariableDeclaration(node) &&
      typescript.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer &&
      (typescript.isArrowFunction(node.initializer) || typescript.isFunctionExpression(node.initializer))
    )
      found = node.initializer;
    else typescript.forEachChild(node, visit);
  };

  visit(file);

  return found as ts.SignatureDeclaration | null;
};

const fillsOnlyDataFields = (fn: ts.SignatureDeclaration, name: string) => {
  const typescript = loadTypeScript();
  const uses: ts.Identifier[] = [];
  const visit = (node: ts.Node) => {
    if (typescript.isIdentifier(node) && node.text === name && !typescript.isParameter(node.parent)) uses.push(node);
    typescript.forEachChild(node, visit);
  };

  if ('body' in fn && fn.body) visit(fn.body as ts.Node);

  return uses.every((use) => {
    const owner = use.parent;
    const key =
      typescript.isPropertyAssignment(owner) && owner.initializer === use
        ? owner.name
        : typescript.isShorthandPropertyAssignment(owner)
          ? owner.name
          : null;

    return key !== null && typescript.isIdentifier(key) && !CLASS_KEYS.has(key.text);
  });
};

const isDataArgument = (node: ts.Node) => {
  const typescript = loadTypeScript();
  const call = node.parent;

  if (!call || !typescript.isCallExpression(call) || !typescript.isIdentifier(call.expression)) return false;

  const index = call.arguments.indexOf(node as ts.Expression);
  const fn = index < 0 ? null : localFunctionOf(node.getSourceFile(), call.expression.text);
  const parameter = fn?.parameters[index];

  return (
    !!fn &&
    parameter !== undefined &&
    typescript.isIdentifier(parameter.name) &&
    fillsOnlyDataFields(fn, parameter.name.text)
  );
};

const classTextsOf = (node: ts.Node, renderers: Set<string>): string[] => {
  const literal = literalOf(node);

  if (
    !literal ||
    isCompared(literal.expression) ||
    isDataStateName(literal.expression) ||
    isGroupStateName(literal.expression) ||
    isAtRestAsk(literal.expression) ||
    isDataArgument(literal.expression)
  )
    return [];
  if (!literal.text.includes('<') && isRendererOption(literal.expression, renderers)) return [];
  if (literal.text.includes('<'))
    return [...literal.text.matchAll(/\bclass=["']([^"']*)/gu)].map(([, value]) => value ?? '');

  return isProse(literal.text) ? [] : [literal.text];
};

const classesIn = perSource((source) => {
  const texts: string[] = [];
  const file = sourceFileOf(source);
  const renderers = rendererNamesOf(file);
  const visit = (node: ts.Node) => {
    texts.push(...classTextsOf(node, renderers));
    loadTypeScript().forEachChild(node, visit);
  };

  visit(file);

  return [...new Set(texts.flatMap((text) => text.split(/\s+/u).filter(Boolean)))];
});

const tsSourcesIn = (dir: string) =>
  existsSync(dir)
    ? (readdirSync(dir, { recursive: true }) as string[])
        .filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts') && !path.endsWith('.spec.ts'))
        .map((path) => resolve(dir, path))
        .map((file) => ({ file, source: readFileSync(file, 'utf8') }))
    : [];

const sourcesOf = (part: ResolvedPart) => [
  { file: part.file, source: part.source },
  ...tsSourcesIn(dirname(part.file)).filter(({ file }) => file !== part.file),
];

/**
 * The candidate classes in the markup of the product's own parts, the files below them and the shared files they import,
 * with the product's stylesheets; with `only`, of the files that belong to those parts.
 */
export const partClassesOf = (product: ResolvedProduct & SharedDirs, only?: readonly string[]): PartClasses | null => {
  const source = styleSourceOf(product);

  if (!source) return null;

  const target = resolve(dirname(source.configFile), '../..');
  const stylesheets = (source.config.styles ?? []).map((style) => resolve(target, style));
  const below = product.parts.filter((part) => part.origin !== 'base').flatMap(sourcesOf);
  const shared = ownSharedFilesOf(
    product,
    below.map(({ file }) => file),
  )
    .filter((file) => file.endsWith('.ts'))
    .map((file) => ({ file, source: readFileSync(file, 'utf8') }));
  const files = [...new Map([...below, ...shared].map((entry) => [entry.file, entry])).values()]
    .filter((entry) => !only || only.includes(partOfFile(product, entry.file)))
    .sort((a, b) => a.file.localeCompare(b.file))
    .map((entry) => ({
      ...entry,
      candidates: [...new Set(candidatesIn(textsOf(entry.source)))],
      classes: classesIn(entry.source),
    }));

  return { target: resolve(dirname(product.configFile), '../..'), stylesheets, files };
};

const APP_SOURCE_EXTENSIONS = ['.ts', '.html'];

const htmlCandidatesIn = (source: string) =>
  [
    ...[...source.matchAll(/\bclass\s*=\s*"([^"]*)"/gu)].map(([, value]) => value ?? ''),
    ...[...source.matchAll(/\[(?:class|ngClass)\]\s*=\s*"([^"]*)"/gu)].flatMap(([, value]) =>
      [...(value ?? '').matchAll(/'([^']*)'/gu)].map(([, text]) => text ?? ''),
    ),
  ].flatMap((text) => text.split(/\s+/u).filter(Boolean));

/** The candidate classes in the templates and class strings of an app's source, with the stylesheet that app builds with. */
export const appClassesOf = (options: { target: string; dir: string; stylesheet: string }) => {
  const { target, dir, stylesheet } = options;
  const files = (existsSync(dir) ? (readdirSync(dir, { recursive: true }) as string[]) : [])
    .filter(
      (path) =>
        APP_SOURCE_EXTENSIONS.some((extension) => path.endsWith(extension)) &&
        !path.endsWith('.d.ts') &&
        !path.endsWith('.spec.ts'),
    )
    .map((path) => resolve(dir, path))
    .sort((a, b) => a.localeCompare(b))
    .map((file) => {
      const source = readFileSync(file, 'utf8');
      const candidates = file.endsWith('.html') ? htmlCandidatesIn(source) : candidatesIn(textsOf(source));

      return { file, source, candidates: [...new Set(candidates)], classes: [] };
    });
  const holder: StyleHolder = {
    name: 'app',
    dir,
    config: { styles: [relative(target, stylesheet)] },
    configFile: join(target, '.ethlete', 'design', 'config.json'),
  };

  return { holder, classes: { target, stylesheets: [stylesheet], files } satisfies PartClasses };
};

/** The class names the product's own stylesheets, and every file they import, give a rule. */
export const stylesheetClassesOf = (product: ResolvedProduct) => {
  const source = styleSourceOf(product);
  const names = new Set<string>();

  for (const file of source ? productStylesheetFilesOf(source) : []) {
    try {
      postcss.parse(readFileSync(file, 'utf8')).walkRules((rule) => {
        for (const [, name] of rule.selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/gu)) if (name) names.add(name);
      });
    } catch {
      continue;
    }
  }

  return names;
};

type Facts = { inputs: PrintedInput[]; rem: number; known: Map<string, ClassFacts> };

type LocalInput = { path: string; hash: string };

type StoredFacts = {
  slot: string;
  rem: number;
  inputs: PrintedInput[];
  local: LocalInput[];
  known: [string, ClassFacts][];
};

const FACTS_DIR_ENV = 'ETHLETE_DESIGN_CLASS_FACTS_DIR';
const FACTS_LOCK_WAIT_ENV = 'ETHLETE_DESIGN_CLASS_FACTS_LOCK_WAIT_MS';
const factsLockWaitMs = () => Number(process.env[FACTS_LOCK_WAIT_ENV]) || 30_000;
const UNWRITTEN_LOCK_GRACE_MS = 5_000;
const PARALLEL_FACTS_MIN_CANDIDATES = 64;

const sleeper = new Int32Array(new SharedArrayBuffer(4));

const factsDirOf = (target: string) =>
  process.env[FACTS_DIR_ENV] || join(target, 'node_modules', '.cache', 'ethlete-design', 'class-facts');

const factsNameOf = (slot: string) => `${createHash('sha1').update(slot).digest('hex')}.json`;

const localPathOf = (target: string, path: string) => {
  const local = relative(target, path);

  return local && !local.startsWith('..') && !isAbsolute(local) && local.split(sep)[0] !== 'node_modules'
    ? local
    : null;
};

const contentHashOf = (path: string) => {
  try {
    return createHash('sha1').update(readFileSync(path)).digest('hex');
    // eslint-disable-next-line ethlete/no-silent-catch-error -- a missing file has its own print
  } catch {
    return 'missing';
  }
};

const storedInputsOf = (target: string, inputs: PrintedInput[]) => {
  const local: LocalInput[] = [];
  const kept: PrintedInput[] = [];

  for (const printed of inputs) {
    const path = printed.input.kind === 'stat' ? localPathOf(target, printed.input.path) : null;

    if (path !== null && printOf(printed.input) === printed.print)
      local.push({ path, hash: contentHashOf(printed.input.path) });
    else kept.push(printed);
  }

  return { inputs: kept, local };
};

const heldInputsOf = (target: string, held: StoredFacts): PrintedInput[] | null => {
  if (!inputsUnchanged(held.inputs)) return null;

  const local = held.local.map(({ path, hash }) => ({ path: join(target, path), hash }));

  if (local.some(({ path, hash }) => contentHashOf(path) !== hash)) return null;

  return [
    ...held.inputs,
    ...local.map(({ path }) => {
      const input = { kind: 'stat', path } as const;

      return { input, print: printOf(input) };
    }),
  ];
};

const heldFactsOf = (target: string, slot: string): Facts | null =>
  untrackedRun(() => {
    try {
      const held = JSON.parse(readFileSync(join(factsDirOf(target), factsNameOf(slot)), 'utf8')) as StoredFacts;
      const inputs = held.slot === slot && Array.isArray(held.local) ? heldInputsOf(target, held) : null;

      return inputs ? { inputs, rem: held.rem, known: new Map(held.known) } : null;
      // eslint-disable-next-line ethlete/no-silent-catch-error -- a missing or unreadable entry is a cache miss
    } catch {
      return null;
    }
  });

const tryFactsLock = (file: string) => {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });

    return true;
    // eslint-disable-next-line ethlete/no-silent-catch-error -- an existing lock is another holder
  } catch {
    return false;
  }
};

const factsLockFileOf = (request: { target: string; slot: string }) =>
  join(factsDirOf(request.target), `${factsNameOf(request.slot)}.lock`);

const factsLockHolderOf = (file: string): 'self' | 'other' | 'none' => {
  try {
    const pid = Number.parseInt(readFileSync(file, 'utf8'), 10);

    if (!Number.isInteger(pid) || pid <= 0)
      return Date.now() - statSync(file).mtimeMs < UNWRITTEN_LOCK_GRACE_MS ? 'other' : 'none';
    if (pid === process.pid) return 'self';
    process.kill(pid, 0);

    return 'other';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM' ? 'other' : 'none';
  }
};

// A synchronous wait can block the event loop needed to finish an async fill in this process.
const factsLockOf = (file: string, mode: 'sync' | 'async' = 'sync'): 'held' | 'wait' | 'unlocked' => {
  if (tryFactsLock(file)) return 'held';

  const holder = factsLockHolderOf(file);

  if (holder === 'other') return 'wait';
  if (holder === 'self') return mode === 'sync' ? 'unlocked' : 'wait';
  rmSync(file, { force: true });

  return tryFactsLock(file) ? 'held' : 'wait';
};

const freshFactsOf = (source: ProductSource | undefined): Facts => {
  const { value: rem, inputs } = trackedRun(() =>
    remOf([...(source ? productStylesheetFilesOf(source) : [])].map((file) => readFileSync(file, 'utf8'))),
  );

  return { inputs, rem, known: new Map() };
};

const factsSlotOf = (options: { product: StyleHolder; classes: PartClasses }) => {
  const { target, stylesheets } = options.classes;
  const source = styleSourceOf(options.product);
  const css = stylesheets.map((file) => `@import ${JSON.stringify(file)};`).join('\n');

  const configFile = source?.configFile ? relative(target, source.configFile) : null;
  const local = stylesheets.map((file) => relative(target, file));

  return { source, css, slot: JSON.stringify([local, configFile, source?.config.styles ?? []]) };
};

/**
 * Tailwind's facts on each candidate under the product's stylesheets; the root font size they set on `html` is the rem
 * base. Kept on disk under the checkout's `node_modules/.cache/ethlete-design/class-facts`, or the dir
 * `ETHLETE_DESIGN_CLASS_FACTS_DIR` names, shared by every process and worker and by checkouts of the same files, until
 * a file this process or Tailwind read for them changes.
 */
export const classFactsOf = (options: ClassFactsRequest) => {
  const deadline = Date.now() + factsLockWaitMs();

  for (;;) {
    const request = factsRequestOf(options);

    if (request.missing.length === 0) return storedFactsOf(request, null);

    const lockFile = factsLockFileOf(request);
    const lock = Date.now() < deadline ? factsLockOf(lockFile) : 'unlocked';

    if (lock === 'wait') {
      Atomics.wait(sleeper, 0, 0, 25);
      continue;
    }

    try {
      const current = lock === 'held' ? factsRequestOf(options) : request;

      if (current.missing.length === 0) return storedFactsOf(current, null);

      const output = execFileSync(process.execPath, ['-e', CLASS_FACTS, current.tailwind], {
        input: JSON.stringify(current.input),
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      return storedFactsOf(current, JSON.parse(output) as ClassFactsAnswer);
    } finally {
      if (lock === 'held') rmSync(lockFile, { force: true });
    }
  }
};

/** `classFactsOf` with the Tailwind run in a child process that does not block the event loop; records no reads. */
const classFactsAsyncOf = async (options: ClassFactsRequest, parallel = false) => {
  const deadline = Date.now() + factsLockWaitMs();

  for (;;) {
    const request = untrackedRun(() => factsRequestOf(options));

    if (request.missing.length === 0) return storedFactsOf(request, null);

    const lockFile = factsLockFileOf(request);
    const lock = Date.now() < deadline ? factsLockOf(lockFile, 'async') : 'unlocked';

    if (lock === 'wait') {
      do {
        await delay(25);
      } while (Date.now() < deadline && factsLockHolderOf(lockFile) !== 'none');
      continue;
    }

    try {
      const current = lock === 'held' ? untrackedRun(() => factsRequestOf(options)) : request;

      if (current.missing.length === 0) return storedFactsOf(current, null);

      const answer =
        parallel && current.missing.length >= PARALLEL_FACTS_MIN_CANDIDATES
          ? await parallelClassFactsOf(current)
          : await runClassFacts(current);

      return storedFactsOf(current, answer);
    } finally {
      if (lock === 'held') rmSync(lockFile, { force: true });
    }
  }
};

const factsRequestOf = (options: ClassFactsRequest) => {
  const { target, files } = options.classes;
  const { source, css, slot } = factsSlotOf(options);
  const held = heldFactsOf(target, slot);
  const facts = held ?? freshFactsOf(source);
  const missing = [...new Set(files.flatMap((file) => [...file.candidates, ...file.classes]))].filter(
    (candidate) => !facts.known.has(candidate),
  );

  if (held) recordInputs(held.inputs);

  return {
    target,
    slot,
    held,
    facts,
    missing,
    tailwind: missing.length > 0 ? require.resolve('@tailwindcss/node', { paths: [target, __dirname] }) : '',
    input: { css, base: target, rem: facts.rem, candidates: missing },
  };
};

const runClassFacts = async (
  request: ReturnType<typeof factsRequestOf>,
  source?: { file: string; only: keyof ClassFacts },
): Promise<ClassFactsAnswer> => {
  const argv = [process.execPath, '-e', CLASS_FACTS, request.tailwind];
  const run = source
    ? await spawnPlainAsync([...argv, source.file, source.only])
    : await spawnPlainAsync(argv, { input: JSON.stringify(request.input) });

  if (run.error || run.status !== 0)
    throw Object.assign(run.error ?? new Error(`Tailwind exited ${run.status}`), { stderr: run.stderr });

  return JSON.parse(run.stdout) as ClassFactsAnswer;
};

const parallelClassFactsOf = async (request: ReturnType<typeof factsRequestOf>): Promise<ClassFactsAnswer> => {
  const dir = mkdtempSync(join(tmpdir(), 'ethlete-tailwind-'));
  const file = join(dir, 'input.json');

  try {
    // Reading the request over a pipe can stall until the caller's event loop delivers EOF.
    writeFileSync(file, JSON.stringify(request.input));

    const [canonical, generated] = await Promise.allSettled([
      runClassFacts(request, { file, only: 'canonical' }),
      runClassFacts(request, { file, only: 'emitsNothing' }),
    ]);

    if (canonical.status === 'rejected') throw canonical.reason;
    if (generated.status === 'rejected') throw generated.reason;

    return {
      reads: [...new Set([...canonical.value.reads, ...generated.value.reads])],
      facts: request.missing.map((candidate, index) => ({
        canonical: canonical.value.facts[index]?.canonical ?? candidate,
        emitsNothing: generated.value.facts[index]?.emitsNothing ?? false,
      })),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const storedFactsOf = (request: ReturnType<typeof factsRequestOf>, answer: ClassFactsAnswer | null) => {
  const { target, slot, held, facts, missing, tailwind } = request;

  if (answer !== null) {
    facts.inputs.push(...readInputsOf([tailwind, ...answer.reads]));
    missing.forEach((candidate, index) =>
      facts.known.set(candidate, answer.facts[index] ?? { canonical: candidate, emitsNothing: false }),
    );
  }

  if (!held || missing.length > 0)
    untrackedRun(() => {
      const stored = heldFactsOf(target, slot);
      const inputs = [
        ...new Map(
          [...(stored?.inputs ?? []), ...facts.inputs].map((input) => [JSON.stringify(input), input]),
        ).values(),
      ];
      const known = [...new Map([...(stored?.known ?? []), ...facts.known])];

      writeCacheEntry(factsDirOf(target), {
        name: factsNameOf(slot),
        text: JSON.stringify({ slot, rem: facts.rem, ...storedInputsOf(target, inputs), known } satisfies StoredFacts),
      });
    });

  return facts.known;
};

/** Why Tailwind could not load the product's design system. */
export const tailwindFailureOf = (error: unknown) =>
  (error as { stderr?: string }).stderr?.trim() || (error as Error).message;

const classFactsGroupsOf = (products: (ResolvedProduct & SharedDirs)[]) => {
  const groups = new Map<string, ClassFactsRequest>();

  for (const product of products) {
    const classes = partClassesOf(product);

    if (!classes) continue;

    const { slot } = factsSlotOf({ product, classes });
    const group = groups.get(slot);

    if (group) group.classes.files.push(...classes.files);
    else groups.set(slot, { product, classes });
  }

  return groups.values();
};

/**
 * Puts the class facts of every candidate of `products` on disk with one Tailwind run per stylesheet set, so the rule
 * runs over them that follow start no Tailwind of their own. A Tailwind failure is left to those rule runs to report.
 */
export const prefetchClassFactsOf = (products: (ResolvedProduct & SharedDirs)[]) =>
  untrackedRun(() => {
    for (const group of classFactsGroupsOf(products)) {
      try {
        classFactsOf(group);
      } catch {
        continue;
      }
    }
  });

/** Fills a product's base class facts on its first `get`; concurrent callers in any process share that one Tailwind run. */
export const baseClassFactsOf = (products: (ResolvedProduct & SharedDirs)[]) => {
  const byName = new Map(products.map((product) => [product.name, product]));
  const ready = new Map<string, Promise<Map<string, ClassFacts> | undefined>>();

  return {
    get: (name: string) => {
      const product = byName.get(name);

      if (!product) return undefined;

      const started = ready.get(name);

      if (started) return started;

      const fill = traced(`base Tailwind class facts ${name}`, () =>
        Promise.resolve().then(() => {
          const classes = untrackedRun(() => partClassesOf(product));

          return classes ? classFactsAsyncOf({ product, classes }) : undefined;
        }),
      ).catch((error: unknown) => {
        trace(`could not prepare base Tailwind class facts ${name}: ${tailwindFailureOf(error)}`);

        return undefined;
      });

      ready.set(name, fill);

      return fill;
    },
  };
};

export const prefetchSketchClassFactsOf = async (products: (ResolvedProduct & SharedDirs)[]) => {
  for (const group of untrackedRun(() => classFactsGroupsOf(products))) {
    try {
      await classFactsAsyncOf(group, true);
    } catch {
      continue;
    }
  }
};

/** Puts on disk the class facts of the candidates of `only`'s parts of `product`, in a child process; a failure is left to the rule runs. */
export const prefetchPartClassFactsOf = async (product: ResolvedProduct & SharedDirs, only: readonly string[]) => {
  const classes = untrackedRun(() => partClassesOf(product, only));

  if (!classes) return;

  try {
    await classFactsAsyncOf({ product, classes });
    // eslint-disable-next-line ethlete/no-silent-catch-error -- the rule runs that follow report a Tailwind failure
  } catch {
    return;
  }
};
