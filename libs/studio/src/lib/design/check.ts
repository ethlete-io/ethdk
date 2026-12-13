import { writeDesignFile } from './system/design-file';
import { mkdirSync, readFileSync } from 'fs';
import { dirname, relative, resolve } from 'path';
import { execPlain } from '@ethlete/cli-core/plain-output';
import { chromiumOf } from './browser';
import { writeCallsTsconfig } from './calls-tsconfig';
import { callsRootOf, DEFAULT_PORT, DesignConfig, portOf, readConfig } from './design-config';
import { buildStampOf, serverProblemOf } from './stamp';
import { hooksProblemOf } from './hooks-problem';
import { holdStatus, writeStatus } from './status';
import {
  callLintGateLinesOf,
  changedLintFilesOf,
  LintFinding,
  lintFindingsAsync,
  lintGateLinesOf,
} from './design-lint';
import { checkRules, checkSystemRendered } from './system/check-system';
import { CheckRenderFindings } from './system/render-check';
import { derivedLinksOf, writeDerivedLinks } from './system/derived-links';
import { pagePropTakerOf } from './system/dropped-props';
import { deadPageLinkProblemsOf } from './system/dead-page-links';
import { Problem } from './system/problem';
import { liveUncoveredOf, uncoveredFindingLineOf } from './system/live-uncovered';
import { appComponentsOf } from './system/slot-hosts';
import { appCanonicalClassesOf, fixAppCanonicalClassesOf, fixCanonicalClassesOf } from './system/rules/canonical-class';
import { callTopLevelAwaitsOf } from './system/rules/top-level-await';
import { isStudioV2Product, productDirOf } from './system/product';
import { baseOf, isSdkRule } from './system/sdk-base';
import { surfaceLevelMinDeltaEOf } from './system/surface-levels';
import { contrastProblemsOf, surfaceLevelProblemsOf, surfaceNameProblemsOf } from './system/v2-theme-levels';
import { partKeyOf, resolveProduct } from './system/resolve-product';
import { typecheckVariant } from './system/sketch/check-sketches';
import { listSketches, Sketch } from './system/sketch/sketch';
import { checkSlow } from './system/slow-run';
import { partsChangedOf } from './system/base-parts';
import { gitDiffChangesOf } from './system/part-task';
import { inventoryWarningOf, stageProblemOf, systemWarningOf } from './system-use';
import { binaryOf, outputOf, processFailureOf, trim, typecheck } from './typecheck';
import { assertServed } from './thumb';
import { WarmDraw } from './warm-draw';

type Flags = Record<string, string[]>;

type Fail = (message: string) => number;

/** A failure of the tool rather than of the call, such as no browser or no server. */
type Fails = { fail: Fail; unavailable: Fail };

const parse = (argv: string[], names: string[]): Flags => {
  const flags: Flags = {};
  let current: string | null = null;

  for (const argument of argv) {
    if (names.includes(argument)) {
      current = argument;
      flags[current] ??= [];
    } else if (current) {
      flags[current]?.push(argument);
    }
  }

  return flags;
};

const NO_BROWSER =
  'NO BROWSER - neither the checkout nor this package resolves playwright or playwright-core, so the ' +
  'render stage cannot run. Install one in the checkout: `npm i -D playwright-core && npx playwright-core install chromium`.';

const runBrowser = async (options: {
  target: string;
  base: string;
  slug: string;
  wanted?: string;
  fails: Fails;
}): Promise<number> => {
  const { target, base, slug, wanted, fails } = options;
  const serverProblem = await serverProblemOf({ base, own: buildStampOf() });

  if (serverProblem) return fails.unavailable(serverProblem);

  const resolved = await chromiumOf(target);

  if (!resolved) return fails.unavailable(NO_BROWSER);

  const browser = await resolved.chromium.launch().catch((error: unknown) => {
    fails.unavailable(
      `NO BROWSER - ${resolved.from} resolved, but its Chromium did not start. Install the browser that ` +
        `version expects in the checkout: \`npx playwright install chromium\`.\n` +
        trim(error instanceof Error ? error.message : String(error)),
    );

    return null;
  });

  if (!browser) return 1;

  try {
    return await checkPage({
      page: await browser.newPage({ viewport: { width: 1600, height: 1000 } }),
      target,
      base,
      slug,
      wanted,
      fail: fails.fail,
    });
  } finally {
    await browser.close();
  }
};

type Declared =
  | null
  | { error: string }
  | {
      stage: string | null;
      legacy: boolean;
      rounds: string[];
      variants: { key: string; round: string }[];
      hasInventory: boolean;
    };

/**
 * Reads a call's declaration through the frame server's registry. A string, not a function: the
 * build would turn a function's dynamic `import()` into a `require()`, which no browser has.
 */
const declaredOf = (slug: string) => `(async (slug) => {
  const { calls } = await import('/@id/__x00__virtual:design-explore');
  if (!calls[slug]) return null;
  try {
    const call = (await calls[slug]()).default;
    return {
      stage: call.stage ?? null,
      legacy: call.legacy === true,
      rounds: (call.rounds ?? []).map((round) => round.key),
      variants: call.variants.map((variant) => ({ key: variant.key, round: variant.round ?? '' })),
      hasInventory: Boolean(call.inventory),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
})(${JSON.stringify(slug)})`;

/** Prose that no variant claims is stale prose, and it is the one thing the variants cannot show. */
const problemsOf = (declared: { rounds: string[]; variants: { round: string }[] }) => {
  const { rounds } = declared;
  const drawn = new Set(declared.variants.map((variant) => variant.round));

  return [
    ...[...new Set(rounds.filter((key, index) => rounds.indexOf(key) !== index))].map(
      (key) => `design-explore: two rounds share the key "${key}"`,
    ),
    ...rounds.filter((key) => !drawn.has(key)).map((key) => `design-explore: round "${key}" has no variants`),
  ];
};

const checkPage = async (options: {
  page: import('playwright').Page;
  target: string;
  base: string;
  slug: string;
  wanted?: string;
  fail: Fail;
}): Promise<number> => {
  const { page, target, base, slug, wanted, fail } = options;

  /** Angular throws at render time, and the overlay never shows those, so read the console too. */
  const consoleErrors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && consoleErrors.push(message.text()));
  page.on('pageerror', (error) => consoleErrors.push(error.message));

  assertServed(await page.goto(`${base}/frame.html`, { waitUntil: 'domcontentloaded' }), `${base}/frame.html`);

  const declared = (await page.evaluate(declaredOf(slug))) as Declared;

  if (declared === null) return fail(`NO CALL "${slug}" - pass the folder's path under .ethlete/design/calls.`);
  if ('error' in declared) return fail(`COMPILE ERROR on ${slug}\n${trim(declared.error)}`);

  const stageProblem = stageProblemOf({ slug, stage: declared.stage, legacy: declared.legacy });
  if (stageProblem) return fail(stageProblem);

  const problems = problemsOf(declared);
  if (problems.length > 0) return fail(`BAD CALL ${slug}\n${problems.join('\n')}`);

  const keys = declared.variants.map((variant) => variant.key);
  const checked = wanted ? keys.filter((key) => key === wanted) : keys;

  if (checked.length === 0) {
    return fail(`NO VARIANT "${wanted}" on ${slug} - it declares ${keys.length > 0 ? keys.join(', ') : 'none'}.`);
  }

  for (const key of checked) {
    const variantUrl = `${base}/frame.html?call=${encodeURIComponent(slug)}&variant=${encodeURIComponent(key)}`;

    assertServed(await page.goto(variantUrl, { waitUntil: 'domcontentloaded' }), variantUrl);

    const drew = await page
      .locator('#root > :not(style)')
      .first()
      .waitFor({ timeout: 15000 })
      .then(
        () => true,
        () => false,
      );

    const overlay = page.locator('vite-error-overlay');
    if ((await overlay.count()) > 0) {
      const text = await overlay
        .locator('.message-body')
        .innerText()
        .catch(() => '(overlay present, text unreadable)');

      return fail(`COMPILE ERROR on ${slug} variant ${key}\n${trim(text)}`);
    }

    if (!drew) {
      return fail(
        `EMPTY on ${slug} variant ${key} - #root never got a child.\n` +
          `An empty module with a 200 response means the tsconfig turned emit off.\n` +
          (consoleErrors.length > 0 ? trim(consoleErrors.join('\n')) : ''),
      );
    }

    const text = await page.locator('#root').innerText();
    if (text.startsWith('design-explore:')) return fail(`FRAME REFUSED on ${slug} variant ${key}\n${text}`);
  }

  if (consoleErrors.length > 0) return fail(`RENDERED WITH ERRORS on ${slug}\n${trim(consoleErrors.join('\n'))}`);

  const warnings = [
    systemWarningOf({ target, slug, stage: declared.stage }),
    inventoryWarningOf({ slug, stage: declared.stage, hasInventory: declared.hasInventory }),
  ];
  for (const warning of warnings) if (warning) console.warn(warning);

  console.log(`ok ${slug} (${checked.join(', ')})`);

  return 0;
};

const typecheckSketchVariants = (target: string, fails: Fails) => {
  let code = 0;

  for (const [name, entry] of Object.entries(readConfig(target)?.products ?? {})) {
    const product = resolveProduct({ target, name, config: entry });
    const sketches = listSketches({ productDir: product.dir, product: name }).filter(
      (sketch): sketch is Sketch => typeof sketch !== 'string',
    );

    for (const sketch of sketches) {
      for (const variant of sketch.variants) {
        const result = typecheckVariant({ target, product, sketch, variant });

        if (result.kind === 'unavailable') return fails.unavailable(result.message);
        if (result.kind === 'failed')
          code = fails.fail(`TYPE ERROR in ${name} sketch ${sketch.target} variant ${variant}\n${result.output}`);
      }
    }
  }

  return code;
};

const CALLS_LINT_REFUSAL = 'the calls add lint warnings - a call file adds none, fix them';

const runChecks = async (options: {
  target: string;
  flags: Flags;
  invocation: string;
  fails: Fails;
}): Promise<number> => {
  const { target, flags, invocation, fails } = options;
  const { fail, unavailable } = fails;
  const lintFiles = flags['--lint'] ?? [];
  const slug = flags['--call']?.[0];
  const wanted = flags['--variant']?.[0];
  const tsconfig = '--tsconfig' in flags ? (flags['--tsconfig']?.[0] ?? writeCallsTsconfig(target)) : null;

  if (lintFiles.length === 0 && !tsconfig && !slug) {
    console.error(
      `usage: ${invocation} check [--lint <file>…] [--tsconfig [path]] [--call <slug> [--variant <key>]] [--receipt <path>]`,
    );

    return 2;
  }

  if (lintFiles.length > 0) {
    const eslint = binaryOf({ target, pkg: 'eslint', bin: 'eslint' });

    if (!eslint) return unavailable(`NO LINTER - ${target} installs no eslint, so --lint has nothing to run.`);

    try {
      execPlain([process.execPath, eslint, ...lintFiles], { cwd: target });
    } catch (error) {
      return fail(`LINT\n${outputOf(error) || processFailureOf(error)}`);
    }
  }

  const awaits = callTopLevelAwaitsOf(slug ? resolve(callsRootOf(target), slug) : callsRootOf(target));

  if (awaits.length > 0) {
    return fail(
      awaits.map((problem) => `${problem.rule} ${relative(target, problem.file)}: ${problem.message}`).join('\n'),
    );
  }

  const callLint = callLintGateLinesOf({ target, slug, shrink: true });

  if (callLint.length > 0) return fail([...callLint, CALLS_LINT_REFUSAL].join('\n'));

  if (tsconfig) {
    const result = typecheck({ target, tsconfig });

    if (result.kind === 'unavailable') return unavailable(result.message);
    if (result.kind === 'failed') return fail(`TYPE ERROR\n${result.output}`);

    const sketchCode = typecheckSketchVariants(target, fails);

    if (sketchCode !== 0) return sketchCode;
  }

  if (!slug) {
    console.log('ok');

    return 0;
  }

  const config = readConfig(target);
  const base = process.env['DE_URL'] ?? `http://localhost:${config ? portOf(config) : DEFAULT_PORT}`;

  return runBrowser({ target, base, slug, wanted, fails });
};

const receiptArgvOf = (argv: string[]) => {
  const index = argv.indexOf('--receipt');

  if (index === -1) return { receipt: null, rest: argv };

  return { receipt: argv[index + 1] ?? null, rest: [...argv.slice(0, index), ...argv.slice(index + 2)] };
};

const writeReceipt = (options: { path: string; argv: string[]; ok: boolean; said: string }) => {
  const flags = parse(options.argv, ['--lint', '--tsconfig', '--call', '--variant', '--product']);

  mkdirSync(dirname(options.path), { recursive: true });
  writeDesignFile(
    options.path,
    JSON.stringify({
      call: flags['--call']?.[0] ?? null,
      variant: flags['--variant']?.[0] ?? null,
      ok: options.ok,
      at: Math.floor(Date.now() / 1000),
      said: options.said.trim(),
    }),
  );
};

/**
 * Finds out why a call does not render, in the cheapest order: eslint on the named files, then
 * `tsc --noEmit` over the checkout's calls, then the live page in a headless browser. A compile
 * error draws an overlay on top of the drawing, so a screenshot of one looks like a design -
 * never screenshot before this says `ok`. With `--call`, the call's status follows the check, but
 * a check that cannot run (no browser, no server, a stale server) leaves the status it found.
 * `--receipt <path>` also writes what the check said and whether it passed to that file.
 */
export const checkDesign = async (options: {
  target: string;
  argv: string[];
  invocation: string;
  warm?: WarmDraw;
}): Promise<number> => {
  if (!options.argv.includes('--json')) return checkWithReceipt(options);

  const findings: CheckRenderFindings = { issues: [], warnings: [] };
  const log = console.log;
  console.log = console.error;

  try {
    const code = await checkWithReceipt({
      ...options,
      onRenderFindings: ({ issues, warnings }) => {
        findings.issues.push(...issues);
        findings.warnings.push(...warnings);
      },
    });

    log(JSON.stringify({ ok: code === 0, ...findings }));

    return code;
  } finally {
    console.log = log;
  }
};

const checkWithReceipt = async (options: Parameters<typeof checkWithStatus>[0]) => {
  const { receipt, rest } = receiptArgvOf(options.argv);

  if (!receipt) return checkWithStatus(options);

  const said: string[] = [];
  const log = console.log;
  const error = console.error;
  const tee =
    (write: (...lines: unknown[]) => void) =>
    (...lines: unknown[]) => {
      said.push(lines.map(String).join(' '));
      write(...lines);
    };

  console.log = tee(log);
  console.error = tee(error);

  try {
    const code = await checkWithStatus({ ...options, argv: rest });

    writeReceipt({ path: receipt, argv: rest, ok: code === 0, said: said.join('\n') });

    return code;
  } catch (thrown) {
    said.push(thrown instanceof Error ? thrown.message : String(thrown));
    writeReceipt({ path: receipt, argv: rest, ok: false, said: said.join('\n') });

    throw thrown;
  } finally {
    console.log = log;
    console.error = error;
  }
};

type LintAhead = { files: string[]; texts: string[]; findings: Promise<LintFinding[] | null | undefined> };

type LintOptions = { target: string; config: DesignConfig; products: string[]; part?: string };

const productDirsOf = (options: LintOptions) =>
  options.products.flatMap((name) => {
    const entry = options.config.products?.[name];

    return entry ? [{ name, productDir: resolveProduct({ target: options.target, name, config: entry }).dir }] : [];
  });

const textsOf = (files: string[]) => files.map((file) => readFileSync(file, 'utf8'));

const lintAheadOf = (options: LintOptions) =>
  new Map(
    productDirsOf(options).map(({ productDir }): [string, LintAhead] => {
      const files = changedLintFilesOf({ target: options.target, productDir, part: options.part });

      return [
        productDir,
        { files, texts: textsOf(files), findings: lintFindingsAsync({ target: options.target, files }) },
      ];
    }),
  );

const sameFiles = (ahead: LintAhead, files: string[]) =>
  ahead.files.length === files.length &&
  ahead.files.every((file, index) => file === files[index]) &&
  textsOf(files).every((text, index) => text === ahead.texts[index]);

const lintedProducts = async (options: LintOptions & { ahead?: Map<string, LintAhead> }) => {
  const { target, part } = options;
  let code = 0;

  for (const { name, productDir } of productDirsOf(options)) {
    const files = changedLintFilesOf({ target, productDir, part });
    const ahead = options.ahead?.get(productDir);
    const lines = lintGateLinesOf({
      target,
      productDir,
      files,
      shrink: true,
      findings: ahead && sameFiles(ahead, files) ? await ahead.findings : undefined,
    });

    if (lines.length === 0) continue;

    for (const line of lines) console.error(line);

    console.error(`${name} adds lint warnings - a design part or sketch variant adds none, fix them`);
    code = 1;
  }

  return code;
};

const lintedCalls = (target: string) => {
  const lines = callLintGateLinesOf({ target, shrink: true });

  for (const line of lines) console.error(line);
  if (lines.length > 0) console.error(CALLS_LINT_REFUSAL);

  return lines.length > 0 ? 1 : 0;
};

const renderedAndLinted = (options: Parameters<typeof checkSystemRendered>[0]) => {
  const ahead = new Map<string | undefined, Map<string, LintAhead>>();

  return checkSystemRendered({
    ...options,
    afterEdits: options.parts ? undefined : (part) => ahead.set(part, lintAheadOf({ ...options, part })),
    afterPart: async (part, code) => {
      const lint = await lintedProducts({ ...options, part, ahead: ahead.get(part) });
      const calls = part ? 0 : lintedCalls(options.target);

      return code === 0 ? lint || calls : code;
    },
  });
};

const checkSinceBase = async (options: {
  target: string;
  config: DesignConfig;
  products: string[];
  base: string;
  invocation: string;
  warm?: WarmDraw;
  onRenderFindings?: (findings: CheckRenderFindings) => void;
}) => {
  const { target, config, base } = options;
  const missing = options.products.filter((name) => !config.products?.[name]);

  if (missing.length > 0) {
    missing.forEach((name) => console.error(`NO PRODUCT "${name}" in config.json.`));

    return 1;
  }

  let changes: ReturnType<typeof gitDiffChangesOf>;

  try {
    changes = gitDiffChangesOf({ root: target, range: base });
  } catch (error) {
    console.error(
      `check --base ${base}: git diff failed - ${trim(error instanceof Error ? error.message : String(error))}`,
    );

    return 2;
  }

  const products = options.products.map((name) =>
    resolveProduct({ target, name, config: config.products?.[name] ?? {} }),
  );
  const chosen = partsChangedOf({ target, config, products, changes });
  let code = 0;

  for (const [name, parts] of chosen) {
    console.log(
      `BASE ${name} since ${base}: ${parts.length === 0 ? 'no part changed' : `${parts.length} part(s) - ${parts.join(', ')}`}`,
    );

    if (parts.length > 0)
      code = Math.max(code, await renderedAndLinted({ ...options, config, products: [name], parts }));
  }

  return code;
};

const fixAppClasses = (options: { target: string; config: DesignConfig; products: string[] }) => {
  const { target, config, products } = options;
  let fixed = 0;

  for (const name of products) {
    const entry = config.products?.[name];

    if (!entry) {
      console.log(`NO PRODUCT "${name}" in config.json.`);

      return 1;
    }

    const product = resolveProduct({ target, name, config: entry });

    fixed += fixAppCanonicalClassesOf(target, product) + fixCanonicalClassesOf(product);
  }

  console.log(`Rewrote ${fixed} class(es) to their canonical form.`);

  return 0;
};

const checkAppClasses = (options: { target: string; config: DesignConfig; products: string[] }) => {
  const { target, config, products } = options;
  const lines = products.flatMap((name) => {
    const entry = config.products?.[name];

    return entry
      ? appCanonicalClassesOf(target, resolveProduct({ target, name, config: entry })).map(
          (problem) => `${problem.rule} ${relative(target, problem.file)}: ${problem.message}`,
        )
      : [`NO PRODUCT "${name}" in config.json.`];
  });

  for (const line of lines) console.log(line);

  console.log(lines.length === 0 ? 'No class in the app source has a canonical form.' : `${lines.length} finding(s).`);

  return lines.length === 0 ? 0 : 1;
};

const checkV2Theme = async (options: { target: string; product: string }) => {
  const { target, product } = options;
  const productDir = productDirOf({ target, product });
  const lineOf = (problem: Problem) => `${problem.rule} ${relative(target, problem.file)}: ${problem.message}`;
  const entry = readConfig(target)?.products?.[product];
  const onSdk = product === 'sdk' || baseOf(entry) === 'sdk';
  const onBase = (problem: Problem) => onSdk || !isSdkRule(problem.rule);
  const lines = [
    ...surfaceLevelProblemsOf(productDir, surfaceLevelMinDeltaEOf(entry?.surfaceLevelMinDeltaE)),
    ...(await contrastProblemsOf(productDir)),
  ]
    .filter(onBase)
    .map(lineOf);
  const hints = [...surfaceNameProblemsOf(productDir).filter(onBase), ...deadPageLinkProblemsOf(productDir)].map(
    lineOf,
  );

  for (const line of [...lines, ...hints]) console.log(line);

  const hinted = hints.length === 0 ? '' : ` and ${hints.length} hint${hints.length === 1 ? '' : 's'}`;

  console.log(
    lines.length === 0 && hints.length === 0
      ? !onSdk
        ? `${product}: every page link opens a page; the other checks of a Studio v2 product run in Studio.`
        : `${product}: its surface themes follow the SDK names, their levels stand apart, its contrast holds and every page link opens a page; the other checks of a Studio v2 product run in Studio.`
      : `${lines.length} finding(s)${hinted}; the other checks of a Studio v2 product run in Studio.`,
  );

  return lines.length === 0 ? 0 : 1;
};

const checkLive = async (options: { target: string; config: DesignConfig; products: string[] }) => {
  const { target, config } = options;
  let failed = 0;

  for (const name of options.products) {
    const entry = config.products?.[name];

    if (!entry) {
      console.log(`NO PRODUCT "${name}" in config.json.`);
      failed++;
      continue;
    }

    const product = resolveProduct({ target, name, config: entry });
    const checked = await liveUncoveredOf({ target, config, product });

    if (typeof checked === 'string') {
      console.log(`${name}: ${checked}`);
      failed++;
      continue;
    }

    writeDerivedLinks({
      target,
      product,
      derived: derivedLinksOf({
        product,
        states: checked.states,
        components: appComponentsOf({ target, product }),
        takes: await pagePropTakerOf({ target, config, product }),
      }),
    }).forEach((line) => console.log(`${name}: ${line}`));
    checked.problems.forEach((line) => console.log(`${name}: ${line}`));
    checked.findings.forEach((finding) => console.log(`${name}: ${uncoveredFindingLineOf(finding)}`));
    failed += checked.problems.length + checked.findings.length;
  }

  console.log(
    failed === 0
      ? 'Every visible app region on the live pages belongs to a part.'
      : `${failed} finding(s). An UNCOVERED region needs a part that implements its component, or a "partless" entry with a reason in the live spec.`,
  );

  return failed === 0 ? 0 : 1;
};

const VALUE_FLAGS = ['--lint', '--tsconfig', '--call', '--variant', '--product', '--part', '--base'];

const MODE_FLAGS: Record<string, string[]> = {
  '--app-classes': ['--product', '--fix'],
  '--rules': ['--product', '--base'],
  '--live': ['--product'],
  '--slow': ['--product', '--part'],
};

const CALL_FLAGS = ['--lint', '--tsconfig', '--call', '--variant'];

/** The first flag of `argv` no form of `check` reads, or one its mode ignores, as `--part with --live`. */
const unreadArgumentOf = (argv: string[]) => {
  const flags = argv.filter((argument) => argument.startsWith('-'));
  const unknown = flags.find(
    (flag) => !VALUE_FLAGS.includes(flag) && !['--fix', '--json'].includes(flag) && !(flag in MODE_FLAGS),
  );

  if (unknown) return unknown;

  const modes = flags.filter((flag) => flag in MODE_FLAGS);
  const [mode] = modes;

  if (modes.length > 1) return `${modes[1]} with ${mode}`;

  const system = flags.find((flag) => flag === '--product' || flag === '--part');
  const scope = mode ?? system;
  const allowed = mode
    ? (MODE_FLAGS[mode] ?? [])
    : system
      ? ['--product', '--part', '--base', '--json']
      : flags.includes('--json') && flags.length === 1
        ? ['--json']
        : CALL_FLAGS;
  const ignored = flags.find((flag) => flag !== mode && !allowed.includes(flag));

  if (!ignored) return null;

  return scope ? `${ignored} with ${scope}` : ignored;
};

const checkWithStatus = async (options: {
  target: string;
  argv: string[];
  invocation: string;
  warm?: WarmDraw;
  onRenderFindings?: (findings: CheckRenderFindings) => void;
}): Promise<number> => {
  const { target, invocation, warm, onRenderFindings } = options;
  const hooksProblem = hooksProblemOf(target);

  if (hooksProblem) console.log(hooksProblem);

  const appClasses = options.argv.includes('--app-classes');
  const fix = options.argv.includes('--fix');
  const rules = options.argv.includes('--rules');
  const live = options.argv.includes('--live');
  const slow = options.argv.includes('--slow');
  const baseAt = options.argv.indexOf('--base');
  const base = baseAt === -1 ? undefined : options.argv[baseAt + 1];
  const argv = options.argv.filter(
    (argument, index) =>
      argument !== '--app-classes' &&
      argument !== '--fix' &&
      argument !== '--rules' &&
      argument !== '--live' &&
      argument !== '--slow' &&
      argument !== '--json' &&
      (baseAt === -1 || (index !== baseAt && index !== baseAt + 1)),
  );
  const unread = unreadArgumentOf(options.argv);

  if (unread) {
    console.error(`check does not read ${unread} - see ${invocation} check --help`);

    return 2;
  }

  const firstFlag = argv.findIndex((argument) => argument.startsWith('--'));
  const positionals = firstFlag === -1 ? argv : argv.slice(0, firstFlag);
  const flags = parse(argv, ['--lint', '--tsconfig', '--call', '--variant', '--product', '--part']);
  const products = flags['--product'];
  const isPart = (argument: string) => argument.includes('/');
  const strayPart =
    positionals.length > 0 && (positionals.length > 1 || flags['--part'] || !positionals.every(isPart))
      ? positionals[0]
      : products?.find(isPart);

  if (strayPart) {
    console.error(`check takes one part as <layer>/<name> before the flags - use --part ${strayPart}`);

    return 2;
  }

  const parts = positionals.length === 1 ? positionals : flags['--part'];

  if (slow && products && products.length > 0) {
    const config = readConfig(target) ?? {};
    const slowCode = await checkSlow({ target, config, products, parts });
    let code = 0;

    for (const scoped of parts ?? [undefined])
      code = Math.max(code, await renderedAndLinted({ target, config, products, part: scoped, invocation, warm }));

    return Math.max(slowCode, code);
  }

  if (base !== undefined && !rules && parts) {
    console.error('check takes --base or --part, not both');

    return 2;
  }

  if (parts && parts.length !== 1) {
    console.error(`usage: ${invocation} check [--product <name>…] --part <layer>/<name>`);

    return 2;
  }

  const part = parts?.[0];

  if (products?.length === 0) {
    console.error(`usage: ${invocation} check --product <name>… [--part <layer>/<name>]`);

    return 2;
  }

  if (part?.includes('@')) {
    const { designSketch } = await import('./sketch-command.js');
    let code = 0;

    for (const product of products ?? [undefined]) {
      const checked = await designSketch({
        target,
        argv: ['check', part, ...(product ? ['--product', product] : [])],
        invocation,
        warm,
        onRenderFindings,
      });

      code = Math.max(code, checked);
    }

    return code;
  }

  const v2Product = products?.find((product) => isStudioV2Product(productDirOf({ target, product })));

  const themeOnly = !part && !appClasses && !rules && !live && base === undefined && products?.length === 1;

  if (v2Product && !themeOnly) {
    console.error(`${v2Product} is a Studio v2 product: checks run in Studio.`);

    return 2;
  }

  if (v2Product) return checkV2Theme({ target, product: v2Product });

  if (products) {
    if (appClasses && fix) return fixAppClasses({ target, config: readConfig(target) ?? {}, products });
    if (appClasses) return checkAppClasses({ target, config: readConfig(target) ?? {}, products });
    if (rules) return checkRules({ target, config: readConfig(target) ?? {}, products, base, invocation });
    if (live) return checkLive({ target, config: readConfig(target) ?? {}, products });
    if (base !== undefined)
      return checkSinceBase({
        target,
        config: readConfig(target) ?? {},
        products,
        base,
        invocation,
        warm,
        onRenderFindings,
      });

    return renderedAndLinted({
      target,
      config: readConfig(target) ?? {},
      products,
      part,
      invocation,
      warm,
      onRenderFindings,
    });
  }

  if (part) {
    const config = readConfig(target) ?? {};
    const holding = Object.entries(config.products ?? {}).flatMap(([name, entry]) =>
      resolveProduct({ target, name, config: entry }).parts.some((candidate) => partKeyOf(candidate) === part)
        ? [name]
        : [],
    );

    if (holding.length === 0) {
      console.error(`NO PART "${part}" in any product of config.json.`);

      return 1;
    }

    return renderedAndLinted({ target, config, products: holding, part, invocation, warm, onRenderFindings });
  }

  const config = argv.length === 0 ? readConfig(target) : null;

  if (config?.products && Object.keys(config.products).length > 0)
    return renderedAndLinted({
      target,
      config,
      products: Object.keys(config.products),
      invocation,
      warm,
      onRenderFindings,
    });

  const slug = flags['--call']?.[0];
  let failure = '';
  let blocked = false;
  const fails: Fails = {
    fail: (message) => {
      console.error(message);
      failure ||= message;

      return 1;
    },
    unavailable: (message) => {
      console.error(message);
      blocked = true;

      return 1;
    },
  };

  if (!slug) return runChecks({ target, flags, invocation, fails });

  const restore = holdStatus({ checkout: target, slug });

  writeStatus({ checkout: target, slug, state: 'checking' });

  try {
    const code = await runChecks({ target, flags, invocation, fails });

    if (blocked) {
      restore();
    } else {
      writeStatus({
        checkout: target,
        slug,
        ...(code === 0 ? { state: 'ready' } : { state: 'failed', message: failure }),
      });
    }

    return code;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (/net::ERR_/.test(message)) {
      restore();
      console.error(`NO SERVER - the page stopped answering: ${trim(message)}`);

      return 1;
    }

    writeStatus({ checkout: target, slug, state: 'failed', message });

    throw error;
  }
};
