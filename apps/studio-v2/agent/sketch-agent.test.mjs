import { transformAngularFileSync } from '@oxc-angular/vite/api';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENT_LAUNCHER } from '../server/agent-line.mts';
import { waitHint } from './commands/shared.mjs';
import { helpOf } from './sketch-agent-commands.mjs';
import {
  chooseSubSketchMode,
  designRootOf,
  discardSketch,
  mergeSketch,
  notesDirOf,
  notesOf,
  readJson,
  pickDirection,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../server/sketch-actions.mts';
import { productThemeTokenLines, themeCssModuleOf, themeVarsOf } from '../server/product-theme.mts';
import { withPageProposals } from '../server/page-foundations.fixture.mts';
import { mergePickedPageFoundations } from '../server/page-foundations.mts';
import { switchesOfSource } from '../server/page-drawings.mts';
import { tokenProblemsOf } from '../server/sketch-ready.mts';
import { sketchProgress } from '../server/sketch-progress.mts';
import { DIRECTION_ENTRY, readDesign } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-sketch-agent-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const sketch = 'elements-kopfleiste';

const STILL_OPEN_STEP = /^\d+\. node .* (?:describe|ready) --product /u;
const withoutStillOpenSteps = (lines) => lines.filter((line) => !STILL_OPEN_STEP.test(line));

function copyProject(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sketch-agent-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });

  const designRoot = designRootOf(project);
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  return { project, designRoot, sketchFile };
}

const withSdkBase = (designRoot) =>
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );

const markReady = ({ designRoot, product, sketch }) => {
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  writeFileMaking(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), status: 'ready' }));
};

test('theme token guidance groups the colors emitted by the merged theme', async (t) => {
  const { project, designRoot } = copyProject(t);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  const source = readFileSync(
    join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY),
    'utf8',
  );
  writeFileSync(
    join(theme, DIRECTION_ENTRY),
    source.replace("border: rgb('Surface 3'),", "border: rgb('Surface 3'), tint: rgb('Surface 2'),"),
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/palette': { variant: 'a' } }));
  const workspace = fileURLToPath(new URL('../../..', import.meta.url));
  const themeCssModule = themeCssModuleOf(project, workspace);

  const lines = await productThemeTokenLines({ designRoot, product, themeCssModule });
  assert.deepEqual(lines, [
    'Background: --et-surface-background, --et-surface-next-background',
    'Text: --et-surface-text, --et-surface-text-muted, --et-surface-text-subtle',
    'Border: --et-surface-border',
    'Interaction (mix only, e.g. color-mix 12-20%): --et-surface-tint',
    'Accent: --et-tone-fill, --et-tone-on-fill, --et-tone-text',
  ]);
  const colorMix = 'styles: `:host { background: color-mix(in srgb, var(--et-surface-tint) 12%, transparent); }`';
  const { undefinedVars, channelVars } = tokenProblemsOf(colorMix, await themeVarsOf(themeCssModule));
  assert.deepEqual({ undefinedVars, channelVars }, { undefinedVars: [], channelVars: [] });
});

test('every theme token create lists passes ready, for the workspace and a published core', async (t) => {
  const { project, designRoot } = copyProject(t);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  writeFileSync(
    join(theme, DIRECTION_ENTRY),
    readFileSync(join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/palette': { variant: 'a' } }));
  const modules = [
    themeCssModuleOf(project, fileURLToPath(new URL('../../..', import.meta.url))),
    fileURLToPath(new URL('./fixtures/core-next-72-theme-css.mjs', import.meta.url)),
  ];

  for (const themeCssModule of modules) {
    const lines = await productThemeTokenLines({ designRoot, product, themeCssModule });
    const listed = lines
      .flatMap((line) => line.slice(line.indexOf(': ') + 2).split(', '))
      .filter((x) => x.startsWith('--'));
    const accepted = await themeVarsOf(themeCssModule);

    assert.deepEqual(
      lines.map((line) => line.slice(0, line.indexOf(':'))).slice(0, 3),
      ['Background', 'Text', 'Border'],
      themeCssModule,
    );
    for (const token of listed) {
      const { undefinedVars, channelVars } = tokenProblemsOf(`styles: \`:host { color: var(${token}); }\``, accepted);
      assert.deepEqual(
        { undefinedVars, channelVars },
        { undefinedVars: [], channelVars: [] },
        `${token} from ${themeCssModule}`,
      );
    }
  }
});

function importChildrenInParent(designRoot, direction, children) {
  const file = join(sketchDirOf(designRoot, product, sketch), direction, DIRECTION_ENTRY);
  const imports = children.map((child, index) => `import Child${index} from '@design/elements/${child}';\n`).join('');
  writeFileSync(file, imports + readFileSync(file, 'utf8'));
}

function run(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  return result;
}

function runWith(project, env, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: project,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ...env },
  });
  assert.ifError(result.error);
  return result;
}

function succeeds(project, ...args) {
  const { status, stderr, stdout } = run(project, ...args);
  assert.equal(status, 0, stderr);
  if (args[0] === 'open' || args[0] === 'wait') assert.match(stdout, /^Then: re-arm wait in the background$/mu);
  else if (args[0] === 'ready') assert.match(stdout, /^(?:Language: .*\n)?Marked .+ ready\.\nNext: /u);
  else assert.match(stdout.trimEnd().split('\n').at(-1), /^Next: /u);
  return stdout;
}

function addNote(designRoot, on, text, identity = { product, sketch }) {
  const previous = new Set(notesOf(designRoot, identity.product).map(({ id }) => id));
  assert.deepEqual(writeNote({ designRoot, ...identity, on, text, write: writeFileMaking }), { ok: true });
  return notesOf(designRoot, identity.product).find(({ id }) => !previous.has(id)).id;
}

function requestRound(designRoot) {
  assert.deepEqual(startRound({ designRoot, product, sketch, write: writeFileMaking }), { ok: true });
}

function backgroundWait(t, project, env = {}) {
  const child = spawn(
    process.execPath,
    [script, 'wait', '--project', project, '--product', product, '--timeout', '5'],
    {
      env: { ...process.env, ...env },
    },
  );
  t.after(() => child.kill());
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');

  let stdout = '';
  let stderr = '';
  let ready;
  const watching = new Promise((resolve) => {
    ready = resolve;
  });
  child.stdout.on('data', (data) => (stdout += data));
  child.stderr.on('data', (data) => {
    stderr += data;
    if (stderr.includes('Waiting for new round requests or notes.\n')) ready();
  });

  const closed = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (status) => {
      ready();
      resolve({ status, stdout, stderr });
    });
  });
  return { watching, closed };
}

test('Studio lists only sketches in the v2 layout', (t) => {
  const { project } = copyProject(t);

  const ids = readDesign(project)
    .sketches.filter((summary) => summary.product === product)
    .map(({ id }) => id);

  assert.ok(ids.includes('foundations-farben'));
});

test('--help describes the complete agent loop, the describe limits and fetching a named website', (t) => {
  const { project } = copyProject(t);
  const output = succeeds(project, '--help');
  const describeLine = output.split('\n').find((l) => l.trimStart().startsWith('describe --product'));
  assert.match(describeLine ?? '', /--description.*200.*--cost.*100/u);
  assert.match(output, /zsh variable \(\$S\) is not split into words/u);
  assert.match(
    output,
    /Style with Tailwind utility classes in the template first[^]*own styles\s+only where no utility reaches/u,
  );
  // B1340: the agent fetches a named website's logo and photos into the product's assets folder itself.
  assert.match(output, /existing website.*download its logo and photos/su);
  assert.match(output, /direction folders.*assets folder/su);
  assert.match(output, /ask the user only for what you cannot fetch/su);
  for (const phrase of [
    'create',
    'template and styles',
    'wait in the background',
    'also work that arrived between waits',
    'addressed --round',
    'run describe',
  ]) {
    assert.ok(output.includes(phrase), phrase);
  }
  for (const layer of ['foundations', 'components', 'elements', 'pages']) {
    assert.ok(output.includes(layer), layer);
  }
  assert.match(output.split('\n').slice(0, 5).join('\n'), /create --product \S+ --layer \S+ --name \S+/u);
});

test('create publishes three empty directions readable by Studio and compilable by Oxc', (t) => {
  const { project, designRoot } = copyProject(t);
  withSdkBase(designRoot);
  const id = 'elements-agent-demo';
  const output = succeeds(
    tmpdir(),
    'create',
    '--project',
    project,
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'agent-demo',
  );
  assert.match(output, /Created tomflix\/elements-agent-demo r1/u);
  assert.match(output, /\.ethlete\/design/u);

  const created = readDesign(project).sketches.find((summary) => summary.id === id);
  assert.equal(created.target, 'elements/agent-demo');
  assert.equal(created.status, 'in progress');
  assert.deepEqual(created.rounds, [{ key: 'r1', title: 'Runde 1' }]);
  assert.deepEqual(
    created.directions,
    ['a', 'b', 'c'].map((key) => ({
      key,
      round: 'r1',
      note: '',
      description: null,
      cost: null,
      readyHints: [],
      drawnProblems: [],
      entry: join(sketchDirOf(designRoot, product, id), key, DIRECTION_ENTRY),
      from: null,
      revision: 0,
      themes: [],
      iconOverrides: [],
      scale: { '--et-font-family-heading': 'Georgia, serif' },
      themeUse: { surfaces: [{ name: null, raise: 0 }], colors: [], colorTypes: [] },
    })),
  );

  for (const { entry } of created.directions) {
    const source = readFileSync(entry, 'utf8');
    assert.match(source, /template: ``/u);
    assert.doesNotMatch(source, /encapsulation/u);
    assert.match(source, /export default class/u);
    assert.doesNotMatch(source, /standalone:/u);
    assert.deepEqual(
      [...source.matchAll(/ from '([^']+)'/gu)].map((match) => match[1]),
      ['@angular/core', '@ethlete/components'],
    );
    const compiled = transformAngularFileSync(source, entry);
    assert.deepEqual(compiled.errors, []);
    assert.deepEqual(compiled.warnings, []);
    assert.match(compiled.code, /ɵɵdefineComponent/u);
  }
});

const createdSourceOf = (t, layer, name) => {
  const { project, designRoot } = copyProject(t);
  const output = succeeds(project, 'create', '--product', product, '--layer', layer, '--name', name);
  const source = readFileSync(join(sketchDirOf(designRoot, product, `${layer}-${name}`), 'a', DIRECTION_ENTRY), 'utf8');
  return { output, source, styles: /styles: `([^`]*)`/u.exec(source)?.[1] ?? '' };
};

// The generated direction host is its own inline-size container, so @container rules work in every cell.
test('create gives each direction a host that is its own size container', (t) => {
  const { output, styles } = createdSourceOf(t, 'elements', 'agent-demo');
  assert.match(styles, /^\s*:host \{ display: block; container-type: inline-size; \}$/mu);
  assert.doesNotMatch(output, /container-type/u);
});

// The generated direction styles :hover, :focus-visible and :active of every click target that is no SDK component.
test('create gives every click target of a direction its interaction states', (t) => {
  const { output, styles } = createdSourceOf(t, 'elements', 'agent-demo');
  for (const state of ['hover', 'focus-visible', 'active'])
    assert.match(styles, new RegExp(`^\\s*:is\\(a, button, summary, .*\\):${state} \\{`, 'mu'));
  assert.match(styles, /:not\(\[class\^='et-'\], \[class\*=' et-'\]\):hover/u);
  assert.doesNotMatch(output, /Every click target/u);
});

// The generated direction declares an empty switches export that the agent fills with the part's inputs.
test('create gives each direction an empty switches export', (t) => {
  const { source } = createdSourceOf(t, 'elements', 'agent-demo');
  assert.deepEqual(switchesOfSource(source), {});
});

// Tom 11.12. (B1518): light or dark is the project's choice, so the generated base sets no colour and create no rule.
test('create neither prints a light rule nor colours the generated direction', (t) => {
  for (const [layer, name] of [
    ['foundations', 'elevation'],
    ['pages', 'start'],
  ]) {
    const { output, styles } = createdSourceOf(t, layer, name);
    assert.doesNotMatch(output, /Keep the product light|dark section/u);
    assert.doesNotMatch(styles, /(?:^|[\s;{])(?:color|background(?:-color)?)\s*:/u);
  }
});

test('create accepts custom directions and refuses an existing sketch without changing it', (t) => {
  const { project, sketchFile } = copyProject(t);
  const original = readFileSync(sketchFile, 'utf8');
  const args = ['create', '--product', product, '--directions', 'b,e'];

  const refused = run(project, ...args, '--layer', 'elements', '--name', 'kopfleiste');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /already exists/u);
  assert.equal(readFileSync(sketchFile, 'utf8'), original);

  const id = 'elements-custom-directions';
  succeeds(project, ...args, '--layer', 'elements', '--name', 'custom-directions');
  const custom = readDesign(project).sketches.find((summary) => summary.id === id);
  assert.deepEqual(
    custom.directions.map(({ key }) => key),
    ['b', 'e'],
  );
});

test('create lists the layer and refuses a second open sketch for the same target', (t) => {
  const { project, designRoot } = copyProject(t);
  const openDir = sketchDirOf(designRoot, product, 'elements-alte-suche');
  mkdirSync(openDir, { recursive: true });
  writeFileSync(join(openDir, 'sketch.json'), JSON.stringify({ target: 'elements/suchleiste', status: 'in progress' }));

  const refused = run(project, 'create', '--product', product, '--layer', 'elements', '--name', 'suchleiste');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /tomflix\/elements-alte-suche.*elements\/suchleiste/u);
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'elements-suchleiste')), false);

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'fussleiste');
  assert.match(created, /Merged elements parts: none\./u);
  assert.match(created, /Open parts \(sketches not merged yet\), import one instead of drawing it again: /u);
  assert.match(created, /^ {2}elements\/header \(sketch [\w-]+\) \w+: import .* from '@design\/elements\/header'/mu);
  assert.doesNotMatch(created, /alte-suche/u);
});

test('create names the unused fonts and where an own font goes', (t) => {
  const { project, designRoot } = copyProject(t);
  const fonts = join(designRoot, product, 'assets', 'fonts');
  mkdirSync(fonts, { recursive: true });
  for (const file of ['manrope-400-normal.woff2', 'instrument-sans-400-normal.woff2'])
    writeFileSync(join(fonts, file), 'font');

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'fussleiste');
  assert.match(created, /<Family>-<weight>-<style>\.woff2 into \S+\/assets\/fonts/u);
  assert.match(
    created,
    /Unused fonts: Instrument Sans, Manrope \(.*asset-remove --product tomflix fonts\/instrument-sans-400-normal\.woff2 fonts\/manrope-400-normal\.woff2\)/u,
  );
});

test('asset-remove deletes the unused fonts of hoerbar-5 S1 and keeps a used one', (t) => {
  const { project, designRoot } = copyProject(t);
  const productDir = join(designRoot, 'hoerbar');
  const fonts = join(productDir, 'assets', 'fonts');
  mkdirSync(fonts, { recursive: true });
  const unused = [
    'quicksand-400-normal.woff2',
    'quicksand-600-normal.woff2',
    'quicksand-700-normal.woff2',
    'varela-round-400-normal.woff2',
  ];
  for (const file of [...unused, 'nunito-400-normal.woff2']) writeFileSync(join(fonts, file), 'font');
  writeFileMaking(join(productDir, 'foundations', 'typography', DIRECTION_ENTRY), "const family = 'Nunito';");
  writeFileSync(join(productDir, 'merged.json'), JSON.stringify({ 'foundations/typography': { variant: 'a' } }));

  const removed = run(
    project,
    'asset-remove',
    '--product',
    'hoerbar',
    ...unused.map((file) => `.ethlete/design/hoerbar/assets/fonts/${file}`),
  );
  assert.equal(removed.status, 0, removed.stderr);
  for (const file of unused) {
    assert.match(removed.stdout, new RegExp(`Removed assets/fonts/${file.replace('.', '\\.')}`, 'u'));
    assert.equal(existsSync(join(fonts, file)), false);
  }

  const kept = run(
    project,
    'asset-remove',
    '--product',
    'hoerbar',
    'fonts/nunito-400-normal.woff2',
    'fonts/gone.woff2',
  );
  assert.equal(kept.status, 1);
  assert.match(kept.stderr, /Kept: assets\/fonts\/nunito-400-normal\.woff2 is used by foundations\/typography\./u);
  assert.match(kept.stderr, /Kept: no file assets\/fonts\/gone\.woff2 in product hoerbar\./u);
  assert.equal(existsSync(join(fonts, 'nunito-400-normal.woff2')), true);
});

test('the help names asset-remove and shell grep for a search', (t) => {
  const { project } = copyProject(t);
  const help = succeeds(project, '--help');
  assert.match(help, /asset-remove --product <p> <assets file>\.\.\. .*never rm them yourself/su);
  assert.match(help, /Read files with the Read tool; search them with grep \(shell\)\./u);
  assert.match(help, /Read a file, also a task's output file, with the Read tool, never cat, head, tail or sed/u);
});

test('a new sketch names its ready step in create, open and wait --once', (t) => {
  const { project } = copyProject(t);
  const ready = /ready --product tomflix --sketch elements-fussleiste/u;

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'fussleiste');
  assert.match(created, ready);
  const open = succeeds(project, 'open', '--product', product);
  assert.match(open, /Still open.*tomflix\/elements-fussleiste.*draw a, b, c/u);
  assert.match(open, ready);
  const once = run(project, 'wait', '--once', '--product', product);
  assert.equal(once.status, 2, once.stderr);
  assert.match(once.stdout, ready);
});

test("wait and ready name the language of the user's newest note, else Studio's German", (t) => {
  const { project, designRoot } = copyProject(t);
  const notesDir = join(designRoot, product, 'comments');
  rmSync(notesDir, { recursive: true, force: true });
  mkdirSync(notesDir, { recursive: true });

  const none = run(project, 'wait', '--once', '--product', product);
  assert.match(none.stdout.split('\n')[0] ?? '', /^Language: .* in German \(Studio's language/u);
  assert.match(none.stdout.split('\n')[0] ?? '', /your replies in this chat/u);

  const note = (id, text, by) =>
    writeFileSync(
      join(notesDir, `${id}.json`),
      JSON.stringify({
        part: 'components/x',
        state: 'rest',
        size: 'fitted',
        text,
        createdAt: '2026-12-15T00:00:00.000Z',
        ...(by ? { by } : {}),
      }),
    );
  note('20261215T000000Z-0001', 'gefällt mir, aber bitte etwas mehr Farbe');
  note('20261215T000100Z-0002', 'I like this one, but the title is too small for the card');
  note('20261215T000200Z-0003', 'Die Notiz von Studio', 'studio');

  const english = run(project, 'wait', '--once', '--product', product);
  assert.match(english.stdout.split('\n')[0] ?? '', /^Language: .* in English \(the language of the user's notes\)/u);
  const refused = run(project, 'ready', '--product', product, '--sketch', 'elements-missing');
  assert.equal(refused.stdout, '', 'a refused ready prints only its refusal');
});

// Tom 12.12. (B1283 33): spacing, radius and typography come from the first picked part, never a round of their own.
test('create of a component needs no typography and tells how a direction proposes its own values', (t) => {
  const { project, designRoot } = copyProject(t);
  rmSync(join(designRoot, product, 'merged.json'));

  const created = succeeds(project, 'create', '--product', product, '--layer', 'components', '--name', 'rating-badge');
  assert.match(created, /the SDK defaults apply, and nobody asks the user/u);
  assert.match(created, /declare them on its :host \(--et-spacing, /u);
  assert.match(created, /Never create them as a round of their own\./u);
  assert.ok(existsSync(join(sketchDirOf(designRoot, product, 'components-rating-badge'), 'sketch.json')));
});

// Tom decided 14.12. (B1619): a new logo comes with three directions like every new part; only a change to a merged logo has one.
test("a new product's first sketch also creates its logo, never spacing, radius or typography", (t) => {
  const { project, designRoot } = copyProject(t);
  rmSync(join(designRoot, product, 'merged.json'));
  rmSync(join(designRoot, product, 'sketches'), { recursive: true });

  const output = succeeds(project, 'create', '--product', product, '--layer', 'components', '--name', 'rating-badge');
  assert.match(output, /creating foundations\/logo too/u);
  assert.deepEqual(readdirSync(join(designRoot, product, 'sketches')).sort(), [
    'components-rating-badge',
    'foundations-logo',
  ]);
  for (const key of ['a', 'b', 'c'])
    assert.ok(existsSync(join(sketchDirOf(designRoot, product, 'foundations-logo'), key)), `logo direction ${key}`);

  const again = succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'elevation');
  assert.doesNotMatch(again, /creating/u);
});

// Tom 09.12. (B1323): wait and open name what the product still lacks, as a hint only.
test('a headless run (claude -p) never blocks on wait: it checks once and exits 2 without work', (t) => {
  const { project } = copyProject(t);
  const headless = { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' };
  const bare = runWith(project, headless, 'wait', '--product', product);
  assert.equal(bare.status, 2, bare.stderr);
  assert.match(bare.stderr, /Headless run \(claude -p\): checking once, not blocking\. Use wait --once here\./u);
  assert.match(bare.stdout, /^No open round requests or notes\.$/mu);

  const once = runWith(project, headless, 'wait', '--once', '--product', product);
  assert.equal(once.status, 2, once.stderr);
  assert.doesNotMatch(once.stderr, /Headless run/u);
});

test('a hint says wait --once in a headless run and keeps the interactive text otherwise', () => {
  const interactive = 're-arm wait in the background';
  assert.equal(waitHint(interactive, true), 'run wait --once');
  assert.equal(waitHint(interactive, false), interactive);
});

test('help names wait --once in a headless run and no background wait', (t) => {
  const { project } = copyProject(t);
  const headless = { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' };
  const helpText = runWith(project, headless, '--help').stdout;
  assert.match(helpText, /^2\. Run wait --once in the foreground/mu);
  assert.doesNotMatch(helpText, /Re-arm wait in the background/u);
  assert.match(run(project, '--help').stdout, /^2\. Run wait in the background/mu);
});

test('wait help tells a headless run to use wait --once', (t) => {
  const { project } = copyProject(t);
  const help = run(project, '--help').stdout;
  assert.match(help, /wait --once checks once without blocking[^]*claude -p[^]*instead of blocking/u);
});

test('wait --once names missing foundations and merged click targets without states, and still returns 2', (t) => {
  const { project, designRoot } = copyProject(t);
  const merged = JSON.parse(readFileSync(join(designRoot, product, 'merged.json'), 'utf8'));
  const part = (name, styles) => {
    const dir = join(designRoot, product, 'components', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, DIRECTION_ENTRY),
      `@Component({ selector: 'et-${name}', template: '<a href="/">x</a>', styles: \`${styles}\` })\nexport default class X {}\n`,
    );
    merged[`components/${name}`] = { variant: 'a' };
  };
  part('nav-link', 'a { color: red; }');
  part('stated-link', 'a:hover { color: red; } a:focus-visible { outline: 1px solid; }');
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify(merged));

  const none = run(project, 'wait', '--once', '--product', product);
  assert.equal(none.status, 2, none.stderr);
  assert.match(
    none.stdout,
    /Still missing in tomflix \(a hint, nothing blocks on it\): 1 foundation\. Next: .*create --product tomflix --layer foundations --name logo\.$/mu,
  );
  assert.match(
    none.stdout,
    /no :hover or :focus-visible \(a hint, nothing blocks on it\): components\/nav-link\. Next: /u,
  );
  assert.doesNotMatch(none.stdout, /stated-link/u);
  assert.match(succeeds(project, 'open', '--product', product), /Still missing in tomflix/u);

  assert.doesNotMatch(none.stdout, /--name (spacing|radius|typography)/u);
  succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'logo');
  assert.doesNotMatch(
    run(project, 'wait', '--once', '--verbose', '--product', product).stdout,
    /Still missing in tomflix/u,
  );
});

test('wait skips a merged SDK button as click target and names changed native targets', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-app-a-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = designRootOf(project);
  const product = 'app-a';
  const productDir = join(designRoot, product);
  const consentCard = 'components/consent-card';
  const nativeLink = 'components/native-link';
  const consentSource = readFileSync(
    new URL('./fixtures/consent-card.direction.component.ts.txt', import.meta.url),
    'utf8',
  );
  const merge = (...parts) =>
    writeFileMaking(
      join(productDir, 'merged.json'),
      JSON.stringify(Object.fromEntries(parts.map((part) => [part, { variant: 'a' }]))),
    );
  const hint = /^Parts of app-a with a click target but no :hover or :focus-visible.*$/mu;
  const wait = (...flags) => {
    const result = run(project, 'wait', '--once', ...flags);
    assert.ok(result.status === 0 || result.status === 2, result.stderr);
    return hint.exec(result.stdout)?.[0];
  };

  writeFileMaking(join(productDir, consentCard, DIRECTION_ENTRY), consentSource);
  merge(consentCard);
  assert.equal(wait('--product', product), undefined);

  writeFileMaking(
    join(productDir, nativeLink, DIRECTION_ENTRY),
    `@Component({ template: '<a href="/contact">Contact</a>' })\nexport default class DirectionComponent {}\n`,
  );
  merge(consentCard, nativeLink);
  assert.match(wait() ?? '', /: components\/native-link\. Next:/u);
  assert.equal(wait('--product', product, '--verbose'), undefined);

  merge(consentCard);
  assert.equal(wait(), undefined);
  merge(consentCard, nativeLink);
  assert.match(wait('--product', product) ?? '', /: components\/native-link\. Next:/u);
});

test('create and wait name the SDK neutral placeholders before a theme is merged', (t) => {
  const { project, designRoot } = copyProject(t);
  withSdkBase(designRoot);
  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'chip');
  const waited = run(project, 'wait', '--once', '--product', product).stdout;

  for (const output of [created, waited]) {
    assert.match(output, /SDK neutral surface placeholders/u);
    assert.match(output, /var\(--studio-placeholder-background, var\(--et-surface-background\)\)/u);
    assert.match(output, /var\(--studio-placeholder-text, var\(--et-surface-text\)\)/u);
    // Generalprobe hoerbar-3 (B1636b): without an accent token the designer searched node_modules for one.
    assert.match(output, /Accent: var\(--studio-placeholder-accent, var\(--et-surface-text\)\)/u);
    assert.match(output, /On accent: var\(--studio-placeholder-on-accent, var\(--et-surface-background\)\)/u);
  }
  const logo = succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'logo');
  assert.match(logo, /--logo-background, --logo-text and --logo-accent/u);
  assert.doesNotMatch(logo, /SDK neutral surface placeholders/u);
});

test('create and work name the base control parts with their import, and only when the SDK exports them', (t) => {
  const { project, designRoot } = copyProject(t);
  withSdkBase(designRoot);
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "0.0.0" }');
  const component = (name, selector) =>
    [
      `export declare class ${name} {`,
      `  static ɵcmp: i0.ɵɵComponentDeclaration<${name}, "${selector}", never, {}, {}, never, never, true, never>;`,
      '}',
    ].join('\n');
  writeFileSync(
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
    [
      component('FormFieldComponent', 'et-form-field'),
      component('SelectComponent', 'et-select'),
      component('SelectOptionComponent', 'et-select-option'),
      '',
    ].join('\n'),
  );

  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'filters');
  const waited = run(project, 'wait', '--once', '--product', product).stdout;

  for (const output of [created, waited]) {
    assert.match(output, /Controls of the base \(@ethlete\/components\)/u);
    assert.match(
      output,
      /select \/ dropdown menu: <et-select>.*import \{ FormFieldComponent, SelectComponent, SelectOptionComponent \} from '@ethlete\/components'/u,
    );
    assert.doesNotMatch(output, /<et-segmented-button-group>/u);
  }
});

test('a product with the SDK base gets the et-button line and the SDK shell import at create', (t) => {
  const { project, designRoot } = copyProject(t);
  withSdkBase(designRoot);
  const created = succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'logo');

  assert.match(created, /The shells have et-button and et-input available\./u);
  assert.match(
    readFileSync(join(designRoot, product, 'sketches', 'foundations-logo', 'a', DIRECTION_ENTRY), 'utf8'),
    /from '@ethlete\/components'/u,
  );
});

test('a product without a base gets no et-button line, no SDK colour text and no SDK shell import', (t) => {
  const { project, designRoot } = copyProject(t);
  const created = succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'chip');
  const waited = run(project, 'wait', '--once', '--product', product).stdout;

  for (const output of [created, waited]) {
    assert.doesNotMatch(output, /et-button|--et-surface|SDK neutral|@ethlete\/core/u);
    assert.match(output, /--tomflix-\* custom properties/u);
  }
  const shell = readFileSync(join(designRoot, product, 'sketches', 'elements-chip', 'a', DIRECTION_ENTRY), 'utf8');
  assert.doesNotMatch(shell, /@ethlete\/components|ButtonComponent/u);
});

test('wait opens and notes an edit for a merged placeholder part when colours merge', (t) => {
  const { project, designRoot } = copyProject(t);
  const productDir = join(designRoot, product);
  const mergedFile = join(productDir, 'merged.json');
  const merged = readJson(mergedFile);
  const logo = 'foundations/logo';
  const logoFile = join(productDir, logo, DIRECTION_ENTRY);
  const badge = 'elements/badge';
  const badgeFile = join(productDir, badge, DIRECTION_ENTRY);
  const style = 'background: var(--studio-placeholder-background, #fff);';
  const swappable = 'background: var(--studio-placeholder-background, var(--et-surface-background));';
  writeFileMaking(
    logoFile,
    `
    import { Component } from '@angular/core';
    @Component({ selector: 'et-logo-board', template: '<p>Logo</p>', styles: ':host { ${style} }' })
    export default class LogoBoard {}
  `,
  );
  writeFileMaking(
    badgeFile,
    readFileSync(logoFile, 'utf8').replace('et-logo-board', 'et-badge-board').replace(style, swappable),
  );
  merged[logo] = { variant: 'a' };
  merged[badge] = { variant: 'a' };
  writeFileSync(mergedFile, JSON.stringify(merged));
  succeeds(project, 'edit', '--product', product, '--part', badge);
  const badgeEdit = join(productDir, 'sketches', 'elements-badge', 'a', DIRECTION_ENTRY);
  const existingEdit = readFileSync(badgeEdit, 'utf8').replace('<p>Logo</p>', '<p>Draft</p>');
  writeFileSync(badgeEdit, existingEdit);
  const edit = join(productDir, 'sketches', 'foundations-logo');
  run(project, 'wait', '--once', '--product', product);
  assert.equal(existsSync(edit), false);

  const theme = 'foundations/palette';
  writeFileMaking(
    join(productDir, theme, DIRECTION_ENTRY),
    readFileSync(join(productDir, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  writeFileSync(mergedFile, JSON.stringify({ ...merged, [theme]: { variant: 'a' } }));

  const waited = succeeds(project, 'wait', '--once', '--product', product);
  assert.match(waited, /tomflix\/foundations\/logo.*--studio-placeholder-background.*Hintergrund/u);
  assert.doesNotMatch(waited, /tomflix\/elements\/badge.*--studio-placeholder-background/u);
  // Generalprobe hoerbar-4 S13 (B1636c): without the token names the designer grepped @ethlete/core for them.
  assert.match(waited, /Theme tokens \(tomflix\):\nBackground: --et-surface-background\b/u);
  assert.match(waited, /\nText: --et-surface-text\b.*--et-surface-text-muted\b/u);
  assert.match(waited, /\nAccent: --et-tone-fill, --et-tone-on-fill\b/u);
  assert.equal(readJson(join(edit, 'sketch.json')).change.part, logo);
  assert.ok(readFileSync(join(edit, 'a', DIRECTION_ENTRY), 'utf8').includes(style));
  // B1718 (hoerbar-14): an open sketch gets its role placeholders swapped like a merged part.
  assert.equal(
    readFileSync(badgeEdit, 'utf8'),
    existingEdit.replace(swappable, 'background: var(--et-surface-background);'),
  );
  // Tom decided 14.12. (B1680): a merged part an open sketch edits is not rewritten under that sketch.
  assert.ok(readFileSync(badgeFile, 'utf8').includes('--studio-placeholder-background'));
  const notedParts = () =>
    notesOf(designRoot, product)
      .filter(({ note }) => note.text.includes('--studio-placeholder'))
      .map(({ note }) => note.part)
      .sort();
  assert.deepEqual(notedParts(), [logo]);
  // Tom reads notes in Studio, so a generated note is German like the user's own.
  assert.ok(notesOf(designRoot, product).some(({ note }) => note.text.startsWith('Ersetze die neutralen Platzhalter')));
  run(project, 'wait', '--once', '--product', product);
  assert.deepEqual(notedParts(), [logo]);
});

test('wait opens an edit of a merged logo drawn with its own colours when colours merge', (t) => {
  const { project, designRoot } = copyProject(t);
  const productDir = join(designRoot, product);
  const mergedFile = join(productDir, 'merged.json');
  const merged = readJson(mergedFile);
  const logo = 'foundations/logo';
  writeFileMaking(
    join(productDir, logo, DIRECTION_ENTRY),
    `
    import { Component } from '@angular/core';
    @Component({ selector: 'et-logo-board', template: '<p>Logo</p>', styles: ':host { --logo-background: #10241a; --logo-accent: #6fbf4a; --logo-glow: #ffffff; background: var(--logo-background); }' })
    export default class LogoBoard {}
  `,
  );
  merged[logo] = { variant: 'a' };
  writeFileSync(mergedFile, JSON.stringify(merged));
  const edit = join(productDir, 'sketches', 'foundations-logo');
  run(project, 'wait', '--once', '--product', product);
  assert.equal(existsSync(edit), false);

  const theme = 'foundations/palette';
  writeFileMaking(
    join(productDir, theme, DIRECTION_ENTRY),
    readFileSync(join(productDir, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  writeFileSync(mergedFile, JSON.stringify({ ...merged, [theme]: { variant: 'a' } }));

  const waited = succeeds(project, 'wait', '--once', '--product', product);
  const text = 'Ersetze die eigenen Logo-Farben durch die Farbrollen des Produkts (--logo-glow #ffffff).';
  assert.ok(waited.includes(`tomflix/foundations/logo: ${text}`), waited);
  // Tom decided 14.12. (B1680): Studio swaps own logo colours named like a role; only the other ones reopen the logo.
  const logoSource = readFileSync(join(productDir, logo, DIRECTION_ENTRY), 'utf8');
  assert.match(logoSource, /--logo-background: var\(--et-surface-background\); --logo-accent: var\(--et-tone-fill\);/u);
  assert.ok(logoSource.includes('--logo-glow: #ffffff'));
  assert.equal(readJson(join(edit, 'sketch.json')).change.part, logo);
  assert.deepEqual(
    notesOf(designRoot, product)
      .filter(({ note }) => note.text === text)
      .map(({ note }) => note.part),
    [logo],
  );
});

test('wait after a theme merge starts no contrast pass, and contrast is no command', (t) => {
  const { project, designRoot } = copyProject(t);
  run(project, 'wait', '--once', '--product', product);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  writeFileSync(
    join(theme, DIRECTION_ENTRY),
    readFileSync(join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  const merged = JSON.parse(readFileSync(join(designRoot, product, 'merged.json'), 'utf8'));
  merged['foundations/palette'] = { variant: 'a' };
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify(merged));

  const woke = run(project, 'wait', '--once', '--product', product);
  assert.equal(woke.status, 0, woke.stderr);
  assert.match(woke.stdout, /Merged tomflix\/foundations-palette/u);
  assert.doesNotMatch(woke.stdout, /contrast/iu);

  const checked = run(project, 'contrast', '--product', product);
  assert.notEqual(checked.status, 0);
  assert.match(`${checked.stdout}${checked.stderr}`, /Unknown command contrast\./u);
});

test('create of the first page names what the product still lacks', (t) => {
  const { project } = copyProject(t);
  const first = succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'start');
  assert.match(first, /Still missing in tomflix/u);
  const second = succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'about');
  assert.doesNotMatch(second, /Still missing in tomflix/u);
});

test('create of a page names copy and the one-direction case', (t) => {
  const { project } = copyProject(t);
  const out = succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'start');
  assert.match(out, /copy --product tomflix --sketch pages-start --from a --to b,c/u);
  assert.match(out, /--directions a\./u);
});

test('copy writes a into empty directions with only the selector renamed and refuses a drawn target', (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'start');
  const dir = sketchDirOf(designRoot, product, 'pages-start');
  const fileOf = (key) => join(dir, key, 'direction.component.ts');
  const drawn = readFileSync(fileOf('a'), 'utf8').replace('template: ``', 'template: `<h1 class="look">Start</h1>`');
  writeFileSync(fileOf('a'), drawn);

  const emptyFrom = run(project, 'copy', '--product', product, '--sketch', 'pages-start', '--from', 'b', '--to', 'c');
  assert.equal(emptyFrom.status, 1);
  assert.match(emptyFrom.stderr, /Direction b of tomflix\/pages-start is empty/u);

  succeeds(project, 'copy', '--product', product, '--sketch', 'pages-start', '--from', 'a', '--to', 'b,c');
  for (const key of ['b', 'c'])
    assert.equal(
      readFileSync(fileOf(key), 'utf8'),
      drawn.replace('et-variant-tomflix-pages-start-a', `et-variant-tomflix-pages-start-${key}`),
    );

  const again = run(project, 'copy', '--product', product, '--sketch', 'pages-start', '--from', 'a', '--to', 'c');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /c of tomflix\/pages-start already drawn/u);
});

test('a part change and the click-state hint print no interaction rule in wait', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'components/item-list';
  const radius = 'foundations/radius';
  for (const [name, template] of [
    [part, '<ul><li>Item one</li><li>Item two</li></ul>'],
    [radius, '<a href="/">Radius</a>'],
  ]) {
    writeFileMaking(
      join(designRoot, product, name, DIRECTION_ENTRY),
      `import { Component } from '@angular/core';
@Component({ selector: 'et-${name.split('/')[1]}', template: '${template}' })
export default class DirectionComponent {}`,
    );
  }
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ [part]: { variant: 'a' }, [radius]: { variant: 'a' } }),
  );
  writePartNote({
    designRoot,
    product,
    part,
    text: 'Bitte die Abstände prüfen.',
    write: writeFileMaking,
  });
  succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'fix');

  const output = succeeds(project, 'wait', '--once', '--product', product);
  assert.match(output, /Change tomflix\/components-item-list mode work-out/u);
  assert.match(output, /focus-visible.*foundations\/radius/u);
  assert.doesNotMatch(output, /Every click target/u);
});

test('create derives the spacing foundation target and explains the SDK spacing and radius tokens', (t) => {
  const { project } = copyProject(t);
  const output = succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'spacing');
  const created = readDesign(project).sketches.find((summary) => summary.id === 'foundations-spacing');
  assert.equal(created.target, 'foundations/spacing');
  assert.match(output, /--et-spacing.*multiple/u);
  assert.doesNotMatch(output, /--et-radius-/u);
  assert.match(output, /Draw nothing/u);
});

test('edit explains how the product overrides the SDK spacing and radius defaults', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/spacing';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, DIRECTION_ENTRY), 'export default class Spacing {}\n');
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));

  const output = succeeds(project, 'edit', '--product', product, '--part', part);
  assert.match(output, /--et-spacing.*multiple/u);
  assert.doesNotMatch(output, /--et-radius-/u);
  assert.match(output, /Draw nothing/u);
  assert.match(output, /Studio hands it to every cell/u);
});

test('edit refuses an SDK board and names the sketch new command, before it writes anything', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/colors';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, 'colors.ts'), 'export default class Colors {}\n');
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));

  const refused = run(project, 'edit', '--product', product, '--part', part);
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    new RegExp(
      `${part} is an SDK board: open it with et design sketch new ${part} --variants a --product ${product} --by <model id>`,
      'u',
    ),
  );
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'foundations-colors')), false);
});

test('edit tells a typography direction to define one rule per type step and draw no sample page', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/typography';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, DIRECTION_ENTRY), 'export default class Typography {}\n');
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));

  const output = succeeds(project, 'edit', '--product', product, '--part', part);
  assert.match(output, /Define each type step as one CSS rule with its font-size/u);
  assert.match(output, /Draw no sample page/u);
});

test('the CLI finds the project from a direction folder of a sketch', (t) => {
  const { project, designRoot } = copyProject(t);
  const directionDir = join(designRoot, product, 'sketches', sketch, 'a');
  assert.ok(existsSync(directionDir), directionDir);

  const { status, stderr } = run(directionDir, 'wait', '--once', '--product', product);
  assert.doesNotMatch(stderr, /No product/u);
  assert.ok(status === 0 || status === 2, stderr);
  assert.equal(run(project, 'wait', '--once', '--product', product).status, status);
});

test('create starts the first sketch of a product that config.json names but that has no folder yet', (t) => {
  const { project, designRoot } = copyProject(t);
  const configFile = join(designRoot, 'config.json');
  const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
  writeFileSync(configFile, JSON.stringify({ ...config, products: { ...config.products, notes: {} } }));

  succeeds(project, 'create', '--product', 'notes', '--layer', 'foundations', '--name', 'typography');
  assert.ok(existsSync(join(sketchDirOf(designRoot, 'notes', 'foundations-typography'), 'sketch.json')));
});

test('create refuses an unknown product beside others, --new-product starts it, other commands name it', (t) => {
  const { project, designRoot } = copyProject(t);
  const configFile = join(designRoot, 'config.json');
  writeFileSync(configFile, JSON.stringify({ products: { blog: { base: '@acme/ui' } } }));

  const wait = run(project, 'wait', '--once', '--product', 'atelier');
  assert.equal(wait.status, 1);
  assert.match(wait.stderr, /create --new-product --product atelier/u);

  const typo = run(project, 'create', '--product', 'atelier', '--layer', 'foundations', '--name', 'typography');
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /Products: farn, praxis, tomflix, blog\. Use one of them/u);
  assert.ok(!existsSync(join(designRoot, 'atelier')));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(configFile, 'utf8')).products), ['blog']);

  const output = succeeds(
    project,
    'create',
    '--new-product',
    '--product',
    'atelier',
    '--layer',
    'foundations',
    '--name',
    'typography',
  );
  assert.match(output, /Created product atelier/u);
  assert.deepEqual(JSON.parse(readFileSync(configFile, 'utf8')).products.atelier, { base: '@acme/ui' });
  assert.ok(existsSync(join(sketchDirOf(designRoot, 'atelier', 'foundations-typography'), 'sketch.json')));
  assert.doesNotMatch(
    succeeds(project, 'create', '--product', 'atelier', '--layer', 'foundations', '--name', 'colors'),
    /Created product/u,
  );

  writeFileSync(configFile, JSON.stringify({ products: {} }));
  succeeds(project, 'create', '--new-product', '--product', 'shop', '--layer', 'foundations', '--name', 'typography');
  assert.deepEqual(JSON.parse(readFileSync(configFile, 'utf8')).products.shop, { base: '@ethlete/components' });
});

test('create refuses --sketch, --target, an unknown layer and a bad name', (t) => {
  const { project } = copyProject(t);
  const base = ['create', '--product', product];
  const old = run(project, ...base, '--sketch', 'suchleiste', '--target', 'elements/suchleiste');
  assert.equal(old.status, 1);
  assert.match(old.stderr, /--layer.*--name/u);
  const layer = run(project, ...base, '--layer', 'widgets', '--name', 'x');
  assert.equal(layer.status, 1);
  assert.match(layer.stderr, /--layer needs one of foundations, components, elements, pages/u);
  const name = run(project, ...base, '--layer', 'elements', '--name', 'Bad_Name');
  assert.equal(name.status, 1);
  assert.match(name.stderr, /kebab-case/u);
  assert.equal(
    readDesign(project).sketches.some(({ id }) => id === 'suchleiste' || id === 'elements-Bad_Name'),
    false,
  );
});

test('wait --once returns 2 without work and 0 with an open note, without blocking', (t) => {
  const { project, designRoot } = copyProject(t);
  const started = Date.now();
  const none = run(project, 'wait', '--once');
  assert.equal(none.status, 2, none.stderr);
  assert.match(none.stdout, /No open round requests or notes\./u);

  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const some = run(project, 'wait', '--once');
  assert.equal(some.status, 0, some.stderr);
  assert.ok(
    some.stdout.includes(
      `Note tomflix/${sketch} r1 ${id} direction a folder ${join(designRoot, 'tomflix', 'sketches', sketch, 'a')} "Mehr Platz"`,
    ),
    some.stdout,
  );
  assert.ok(Date.now() - started < 4000);
});

test('open lists requests and direction or round notes on single lines and filters by product', (t) => {
  const { project, designRoot } = copyProject(t);
  const directionNote = addNote(designRoot, { direction: 'a' }, 'Größere Suche\nMehr Platz');
  const roundNote = addNote(designRoot, { round: 'r1' }, 'Mehr Abstand');
  const otherNote = addNote(designRoot, { direction: 'a' }, 'Größeres Bild', {
    product: 'farn',
    sketch: 'components-plant-card',
  });
  requestRound(designRoot);

  const output = succeeds(project, 'open');
  const lines = withoutStillOpenSteps(
    output
      .trimEnd()
      .split('\n')
      .filter((line) => !line.includes('(a hint, nothing blocks on it)') && !line.startsWith('Language: ')),
  );
  assert.deepEqual(
    lines.slice(0, 2),
    [
      'Do now:',
      `1. Fill the new directions: ${['d', 'e', 'f'].map((key) => join(designRoot, 'tomflix', 'sketches', sketch, key)).join(', ')}`,
    ],
    output,
  );
  assert.ok(
    lines.includes(`5. node ${AGENT_LAUNCHER} addressed --product ${product} --sketch ${sketch} --round r2`),
    output,
  );
  assert.doesNotMatch(output, /round --product farn/u);
  assert.ok(!lines.some((line) => line.startsWith(`Note tomflix/`)), output);
  assert.ok(
    lines.some((line) =>
      line.startsWith(
        `Note farn/components-plant-card r1 ${otherNote} direction a folder ${join(designRoot, 'farn', 'sketches', 'components-plant-card', 'a')} "Größeres Bild"`,
      ),
    ),
  );
  const request = lines.find((line) => line.startsWith('Round request '));
  assert.ok(
    request.startsWith(`Round request tomflix/${sketch} r2 directions d from a, e from a, f from a notes `),
    request,
  );
  assert.ok(request.includes(`${directionNote} "Größere Suche\\nMehr Platz"`), request);
  assert.ok(request.includes(`${roundNote} "Mehr Abstand"`), request);
  assert.doesNotMatch(succeeds(project, 'open', '--product', product), /farn/u);
});

test('wait wakes for a note in a new comments directory and starts no round before the click', async (t) => {
  const { project, designRoot } = copyProject(t);
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz für die Suche');

  const { status, stdout, stderr } = await closed;
  assert.equal(status, 0, stderr || stdout);
  assert.doesNotMatch(stdout, / round --product /u);
  assert.match(
    stdout,
    new RegExp(`Notes on tomflix/${sketch} collected: the user starts the round with "Neue Runde"`, 'u'),
  );
  assert.match(stdout, /Run round yourself/u);
  const expected = `Note tomflix/${sketch} r1 ${id} direction a folder ${join(designRoot, 'tomflix', 'sketches', sketch, 'a')} "Mehr Platz für die Suche"`;
  assert.ok(
    stdout.split('\n').some((line) => line.startsWith(expected)),
    stdout,
  );
  assert.ok(
    succeeds(project, 'open')
      .split('\n')
      .some((line) => line.startsWith(expected)),
  );
});

test('wait reports a whole-sketch note as a round request with the round command, a direction note does not', (t) => {
  const { project, designRoot } = copyProject(t);
  const real = JSON.parse(readFileSync(new URL('./fixtures/whole-sketch-note.json', import.meta.url), 'utf8'));
  const open = { ...real };
  delete open.addressed;
  open.part = 'elements/header';
  open.sketch.target = 'elements/header';
  writeFileMaking(join(designRoot, product, 'comments', '20261211T235427Z-669b.json'), JSON.stringify(open));

  const { status, stdout } = run(project, 'wait', '--once', '--product', product);
  assert.equal(status, 0, stdout);
  assert.match(stdout, new RegExp(`round --product ${product} --sketch ${sketch} --from `, 'u'), stdout);
  assert.doesNotMatch(stdout, /collected: the user starts the round/u, stdout);
  assert.ok(stdout.includes('finde die alle nicht so super gut'), stdout);
});

test('wait prints Do now only with a step: collected notes alone print none', (t) => {
  const { project, designRoot } = copyProject(t);
  for (const other of ['components-filmkarte', 'foundations-farben'])
    rmSync(join(designRoot, product, 'sketches', other), { recursive: true });
  addNote(designRoot, { direction: 'a' }, 'Mehr Platz für die Suche');
  const { stdout } = run(project, 'wait', '--once', '--product', product);
  assert.match(stdout, /Notes on tomflix\/.* collected/u);
  assert.doesNotMatch(stdout, /Do now:/u);
});

test('wait wakes for a new round request without repeating the preexisting note', async (t) => {
  const { project, designRoot } = copyProject(t);
  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  succeeds(project, 'open', '--product', product);
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  requestRound(designRoot);

  const { status, stdout, stderr } = await closed;
  assert.equal(status, 0, stderr || stdout);
  const sketchDir = join(designRoot, 'tomflix', 'sketches', sketch);
  const request = stdout.split('\n').find((line) => line.startsWith('Round request ')) ?? '';
  assert.ok(
    request.startsWith(
      `Round request tomflix/${sketch} r2 directions d from a, e from a, f from a notes ${id} "Mehr Platz". `,
    ),
    stdout,
  );
  assert.ok(request.includes(`Folders ${['d', 'e', 'f'].map((key) => join(sketchDir, key)).join(', ')}`), request);
  assert.ok(request.includes(`addressed --product ${product} --sketch ${sketch} --round r2`), request);
  assert.doesNotMatch(stdout, /^Note /mu);
  const describe = (key) =>
    `node ${AGENT_LAUNCHER} describe --product ${product} --sketch ${sketch} --direction ${key} ` +
    `--description "<one sentence: the idea>" --cost "<what building it takes>" --project ${project}`;
  const steps = stdout
    .split('\n')
    .filter((line) => new RegExp(`^\\d+\\. (?:Fill|.* --sketch ${sketch} )`, 'u').test(line));
  assert.deepEqual(steps, [
    `1. Fill the new directions: ${['d', 'e', 'f'].map((key) => join(sketchDir, key)).join(', ')}`,
    `2. ${describe('d')}`,
    `3. ${describe('e')}`,
    `4. ${describe('f')}`,
    `5. node ${AGENT_LAUNCHER} addressed --product ${product} --sketch ${sketch} --round r2 --project ${project}`,
  ]);
  assert.doesNotMatch(succeeds(project, 'open', '--product', product), /^Note /mu);

  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'd' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const merged = run(project, 'wait', '--once', '--product', product);
  assert.equal(merged.status, 0, merged.stderr || merged.stdout);
  assert.ok(merged.stdout.split('\n').includes('Merged tomflix/elements-header from direction d (r2)'), merged.stdout);
  assert.match(
    run(project, 'lookup', '--product', product, 'header').stdout,
    /^header: merged elements\/header \(from direction d, r2\).*\nUsed by: none$/mu,
  );
  const withoutProduct = run(project, 'lookup', 'header');
  assert.equal(withoutProduct.status, 1);
  assert.match(withoutProduct.stderr, /lookup needs --product: .* has the products farn, praxis, tomflix\./u);
});

test('a merge while no wait runs is printed by the next wait, and only once across wait and open', async (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'open', '--product', product);
  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'a' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });
  const mergedLine = 'Merged tomflix/elements-header from direction a (r1)';

  const first = run(project, 'wait', '--once', '--product', product);
  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.ok(first.stdout.split('\n').includes(mergedLine), first.stdout);
  assert.ok(!succeeds(project, 'open', '--product', product).includes(mergedLine));

  const again = run(project, 'wait', '--once', '--product', product);
  assert.ok(!again.stdout.includes(mergedLine), again.stdout);
});

test('a merge the agent decided of a part no open sketch uses keeps wait waiting and orders no lookup', async (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'open', '--product', product);
  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'a' }), { ok: true });
  markReady(identity);
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  const agentMerged = (file, text) =>
    writeFileMaking(
      file,
      file.endsWith('merged.json')
        ? JSON.stringify(
            Object.fromEntries(
              Object.entries(JSON.parse(text)).map(([part, entry]) => [part, { ...entry, decidedBy: 'agent' }]),
            ),
          )
        : text,
    );
  assert.deepEqual(mergeSketch({ ...identity, write: agentMerged, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 2, waited.stdout);
  assert.doesNotMatch(waited.stdout, /lookup --product/u);

  const printed = run(project, 'wait', '--once', '--product', product);
  assert.match(printed.stdout, /^Merged tomflix\/elements-header from direction a \(r1\)$/mu);
  assert.doesNotMatch(printed.stdout, /lookup --product/u);
});

test('a merge the user decided of a part no open sketch uses wakes wait and orders no lookup', async (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'open', '--product', product);
  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'a' }), { ok: true });
  markReady(identity);
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  assert.match(waited.stdout, /^Merged tomflix\/elements-header from direction a \(r1\)$/mu);
  assert.doesNotMatch(waited.stdout, /lookup --product/u);
});

test('a merge of a part an open sketch is the parent of wakes wait with its lookup', async (t) => {
  const { project, designRoot } = copyProject(t);
  const mergedFile = join(designRoot, product, 'merged.json');
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  writeFileMaking(
    mergedFile,
    JSON.stringify({
      ...(existsSync(mergedFile) ? JSON.parse(readFileSync(mergedFile, 'utf8')) : {}),
      'elements/header': { variant: 'a', round: 'r1', at: '2026-12-10T10:00:00.000Z', parent: 'elements/header' },
    }),
  );
  const waited = await closed;
  assert.equal(waited.status, 0, waited.stderr || waited.stdout);
  assert.match(waited.stdout, new RegExp(`^1\\. .* lookup --product ${product} elements/header`, 'mu'));
});

test('an SDK hit is an offer the product base switches: lookup and create --parent apply it only with base', (t) => {
  const { project, designRoot } = copyProject(t);
  const configFile = join(designRoot, 'config.json');
  const withBase = JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } });
  writeFileSync(configFile, withBase);
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "0.0.0" }');
  writeFileSync(
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
    [
      'export declare class TooltipComponent {',
      '  static ɵfac: i0.ɵɵFactoryDeclaration<TooltipComponent, never>;',
      '  static ɵcmp: i0.ɵɵComponentDeclaration<TooltipComponent, "et-tooltip", never, {',
      '    "tooltipId": {',
      '      "alias": "tooltipId";',
      '      "required": true;',
      '      "isSignal": true;',
      '    };',
      '    "content": {',
      '      "alias": "content";',
      '      "required": true;',
      '      "isSignal": true;',
      '    };',
      '  }, {}, never, never, true, [{',
      '    directive: typeof i1$1.ProvideColorDirective;',
      '    inputs: {};',
      '    outputs: {};',
      '  }]>;',
      '}',
      'export declare class TooltipDirective {',
      '  static ɵdir: i0.ɵɵDirectiveDeclaration<TooltipDirective, "[etTooltip]", ["etTooltip"], {}, {}, never, never, true, never>;',
      '}',
      '',
    ].join('\n'),
  );

  const { stdout } = run(project, 'lookup', '--product', product, 'tooltip');
  const lines = stdout.split('\n');
  assert.ok(
    lines.includes(
      "tooltip: sdk, in @ethlete/components: import { TooltipComponent } from '@ethlete/components'; selector et-tooltip; inputs tooltipId, content: fits? use it; else sketch the product's own part",
    ),
    stdout,
  );
  assert.ok(
    lines.includes(
      "tooltip: sdk, in @ethlete/components: import { TooltipDirective } from '@ethlete/components'; selector [etTooltip]: fits? use it; else sketch the product's own part",
    ),
    stdout,
  );

  // Tom 08.12.: an SDK hit is an offer; only the product's base makes it appear, and it never refuses a sub-sketch.
  rmSync(configFile);
  const without = run(project, 'lookup', '--product', product, 'tooltip', 'badge').stdout;
  assert.ok(!without.includes('sdk') && !without.includes('@ethlete/components'), without);
  assert.match(without, /tooltip: missing: create --parent/u);

  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write: writeFileMaking }), {
    ok: true,
  });
  const child = (name) => ['create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch];
  writeFileSync(configFile, withBase);
  assert.equal(run(project, ...child('tooltip')).status, 0);
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'elements/header': {} }));
  assert.equal(run(project, ...child('header')).status, 1);
});

test('lookup of many names prints one line per name first, product hits before the SDK catalog', (t) => {
  const { project, designRoot } = copyProject(t);
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({ products: { [product]: { base: '@ethlete/components' } } }),
  );
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'fesm2022'), { recursive: true });
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "0.0.0" }');
  const declarations = [
    'badge',
    'banner',
    'avatar',
    'picture',
    'accordion',
    'tabs',
    'tooltip',
    'menu',
    'button',
    'chip',
  ]
    .map(
      (name) =>
        `export declare class ${name}Component {\n  static ɵcmp: i0.ɵɵComponentDeclaration<${name}Component, "et-${name}", never, {}, {}, never, never, true, never>;\n}\n`,
    )
    .join('');
  writeFileSync(join(sdkDir, 'types', 'ethlete-components.d.ts'), declarations);
  const names = ['header', 'hero', 'card-grid', 'footer', 'movie-card', 'badge', 'genre-chip', 'logo'];

  const lines = run(project, 'lookup', '--product', product, ...names).stdout.split('\n');
  const head = lines.slice(0, names.length + 1);
  for (const name of names)
    assert.ok(
      head.some((line) => line.startsWith(`${name}: `)),
      `${name}: ${lines.join('\n')}`,
    );
  assert.ok(head[0]?.startsWith('header: open'), head.join('\n'));
  const badgeAt = lines.findIndex((line) => line.startsWith('badge: sdk'));
  assert.ok(badgeAt > 0 && badgeAt < lines.findIndex((line) => line.startsWith('hero: missing')), head.join('\n'));
  assert.equal(
    lines.filter((line) => /^(SDK components whose selector|No SDK selector) shares a word/u.test(line)).length,
    1,
  );
  const catalog = run(project, 'lookup', '--product', product, '--catalog', ...names).stdout.split('\n');
  assert.equal(catalog.filter((line) => line === 'Review @ethlete/components:').length, 1);
});

test('wait reports a note written while no wait ran', (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'open');
  const id = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const { status, stdout, stderr } = run(project, 'wait', '--timeout', '5', '--product', product);
  assert.equal(status, 0, stderr || stdout);
  assert.match(stdout, new RegExp(`^Note tomflix/${sketch} r1 ${id} `, 'mu'));
  assert.equal(run(project, 'wait', '--timeout', '0.1', '--product', product).status, 2);
});

test("wait does not wake for the agent's own round", async (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  succeeds(project, 'open');
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  succeeds(project, 'round', '--product', product, '--sketch', sketch);

  const { status, stdout, stderr } = await closed;
  assert.equal(status, 2, stderr || stdout);
  assert.doesNotMatch(stdout, /^(Round request|Note) /mu);
});

test("wait does not wake for the agent's own create --parent, and wakes for the user's note after it", async (t) => {
  const { project, designRoot } = copyProject(t);
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write: writeFileMaking }), {
    ok: true,
  });
  succeeds(project, 'open');
  const own = backgroundWait(t, project);
  await own.watching;
  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'play-button', '--parent', sketch);
  const ownWait = await own.closed;
  assert.equal(ownWait.status, 2, ownWait.stdout);

  const user = backgroundWait(t, project);
  await user.watching;
  addNote(designRoot, { direction: 'b' }, 'Mehr Platz');
  const userWait = await user.closed;
  assert.equal(userWait.status, 0, userWait.stderr || userWait.stdout);
});

test('wait exits 2 on timeout when only preexisting work is open', (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  requestRound(designRoot);
  succeeds(project, 'open');
  const { status, stdout, stderr } = run(project, 'wait', '--timeout', '0.1');
  assert.equal(status, 2, stderr);
  assert.match(
    stdout,
    /^Language: .*\nDo now:\n(?:\d+\. .* (?:describe|ready) --product .*\n)*Then: re-arm wait in the background\n(?:Still open, Studio waits: .*\n)*Timed out waiting for new work\.\n/u,
  );
  assert.doesNotMatch(stdout, /^(Round request|Note) /mu);
});

test('wait and ready end with their own status when the reader of their output closed the pipe', async (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  succeeds(project, 'open');
  for (const args of [
    ['wait', '--timeout', '0.1', '--product', product],
    ['ready', '--product', product, '--sketch', sketch],
  ]) {
    const piped = run(project, ...args);
    const child = spawn(process.execPath, [script, ...args], { cwd: project, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.destroy();
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (data) => (stderr += data));
    const [status] = await once(child, 'close');
    assert.doesNotMatch(stderr, /EPIPE|Unhandled/u, args[0]);
    assert.equal(status, piped.status, `${args[0]}: ${stderr}`);
  }
});

test('addressed marks a note, then acknowledges the requested round and its notes', async (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  const note = addNote(designRoot, { direction: 'a' }, 'Mehr Platz');
  const noteFile = (id) => join(notesDirOf(designRoot, product), `${id}.json`);
  const original = readJson(noteFile(note));
  const args = ['addressed', '--product', product, '--sketch', sketch];

  assert.match(succeeds(project, ...args, '--note', note), /Addressed .* note/u);
  const { addressed, ...stored } = readJson(noteFile(note));
  assert.deepEqual(stored, original);
  assert.deepEqual(addressed, { by: 'agent', reason: 'note', addressedAt: addressed.addressedAt });
  assert.ok(Number.isFinite(Date.parse(addressed.addressedAt)));
  assert.match(succeeds(project, 'open'), /^No open round requests or notes\.$/mu);

  const feedback = addNote(designRoot, { direction: 'b' }, 'Mehr Abstand');
  requestRound(designRoot);
  const unrelated = addNote(designRoot, { direction: 'c' }, 'Anderer Punkt');
  const request = readJson(sketchFile);
  const progress = sketchProgress({ designRoot, compiles: async () => true });
  progress.know(product, sketch, sketchFile);
  assert.equal(run(project, ...args, '--round', 'r1').status, 1);
  assert.deepEqual(readJson(sketchFile), request);

  assert.match(succeeds(project, ...args, '--round', 'r2'), /Addressed .* round r2/u);
  const roundAddressed = readJson(noteFile(feedback)).addressed;
  assert.deepEqual(roundAddressed, {
    by: 'agent',
    reason: 'round',
    addressedAt: roundAddressed.addressedAt,
    round: 'r2',
  });
  assert.ok(Number.isFinite(Date.parse(roundAddressed.addressedAt)));
  delete request.roundRequest;
  assert.deepEqual(readJson(sketchFile), request);
  assert.match(succeeds(project, 'open'), new RegExp(`^Note .* ${unrelated} direction c`, 'mu'));
  await progress.changed(noteFile(feedback));
  assert.ok(progress.stateOf(product, sketch).steps.includes('baut Feedback ein'));
});

test('a new round copies a direction with its selector renamed and its classes kept', (t) => {
  const { designRoot, sketchFile } = copyProject(t);
  const dir = sketchDirOf(designRoot, product, sketch);
  const entry = (key) => join(dir, key, DIRECTION_ENTRY);
  writeFileMaking(
    entry('a'),
    readFileSync(entry('a'), 'utf8').replace(/template: `[^`]*`/u, 'template: `<p class="kopf-a lead-a">a</p>`'),
  );
  addNote(designRoot, { direction: 'a' }, 'Kleiner');
  requestRound(designRoot);

  const [key] = Object.entries(readJson(sketchFile).variantInfo).find(([, info]) => info.round === 'r2');
  const copy = readFileSync(entry(key), 'utf8');
  assert.match(copy, new RegExp(`selector: '[\\w-]+-${key}'`, 'u'));
  assert.match(copy, /class="kopf-a lead-a"/u);
});

test('a round the user asks for in chat derives from the one noted direction', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  addNote(designRoot, { direction: 'b' }, 'Auf b nochmal iterieren');

  const { status, stderr, stdout } = run(project, 'round', '--product', product, '--sketch', sketch);
  assert.equal(status, 0, stderr);
  assert.match(stdout, /Round r2: d from b, e from b, f from b\n/u);
  assert.deepEqual(
    Object.entries(readJson(sketchFile).variantInfo)
      .filter(([, info]) => info.round === 'r2')
      .map(([key, info]) => [key, info.from]),
    [
      ['d', 'b'],
      ['e', 'b'],
      ['f', 'b'],
    ],
  );
});

test('a round note names no direction: --from picks the source, and a direction note narrows it', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  addNote(designRoot, { round: 'r1' }, 'lass auf b nochmal iterieren');
  assert.equal(run(project, 'round', '--product', product, '--sketch', sketch, '--from', 'z').status, 1);
  const out = succeeds(project, 'round', '--product', product, '--sketch', sketch, '--from', 'b');
  assert.match(
    out,
    /Next: fill the new directions; run for each: describe .*both in the user's language; then run addressed/u,
  );
  assert.deepEqual(
    Object.values(readJson(sketchFile).variantInfo)
      .filter((info) => info.round === 'r2')
      .map((info) => info.from),
    ['b', 'b', 'b'],
  );
});

test('round --note starts a round with no open note and keeps the text as the round note', (t) => {
  const { project, designRoot, sketchFile } = copyProject(t);
  const round = (...extra) => run(project, 'round', '--product', product, '--sketch', sketch, '--from', 'b', ...extra);
  const refused = round();
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr, 'Eine neue Runde braucht eine Notiz.\nNext: pass --note "<what the user asked for>".\n');
  const unknown = run(project, 'round', '--product', product, '--sketch', sketch, '--from', 'z');
  assert.equal(unknown.status, 1);
  assert.equal(
    unknown.stderr,
    `Diese Richtung gibt es nicht.\nDirections of tomflix/${sketch}: a, b, c. Next: pass --from with them.\n`,
  );
  const missing = run(project, 'ready', '--product', product, '--sketch', 'elements-nope');
  assert.match(missing.stderr, /^No sketch tomflix\/elements-nope\. Sketches of tomflix: .*elements-kopfleiste/u);
  assert.doesNotMatch(missing.stderr, /--help/u);

  const started = round('--note', 'Noch eine Runde auf b, ruhiger.');
  assert.equal(started.status, 0, started.stderr);
  assert.match(started.stdout, /Round r2: d from b, e from b, f from b\n/u);
  const json = readJson(sketchFile);
  const [requested] = json.roundRequest.comments;
  const note = notesOf(designRoot, product).find(({ id }) => id === requested)?.note;
  assert.equal(note?.text, 'Noch eine Runde auf b, ruhiger.');
  assert.equal(note?.sketch?.round, 'r1');
  assert.ok(
    readDesign(project)
      .sketches.find((entry) => entry.id === sketch)
      .notes.some((entry) => entry.round === 'r1'),
  );
  assert.match(succeeds(project, '--help'), /round --product <p> --sketch <id> \[--from a,b\] \[--note "<text>"\]/u);
});

test('three directions on a ready edit sketch put it back in progress and wait hands out the mode', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/colors';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  const editSketch = 'foundations-colors';
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, editSketch), 'sketch.json');
  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));

  const identity = { designRoot, product, sketch: editSketch, write: writeFileMaking };
  assert.deepEqual(chooseSubSketchMode({ ...identity, mode: 'three-directions' }), { ok: true });

  assert.equal(readJson(sketchFile).status, 'in progress');
  const summary = readDesign(project).sketches.find((entry) => entry.id === editSketch);
  assert.ok(!summary.progress.includes('fertig, wartet auf dich'), summary.progress.join());
  assert.match(
    succeeds(project, 'open', '--product', product),
    /Change tomflix\/foundations-colors mode three-directions: draw a, b, c/u,
  );
});

test('a round on a worked-out change needs ready: addressed names it and the line is not done', async (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/colors';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  const editSketch = 'foundations-colors';
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, editSketch), 'sketch.json');
  const identity = { designRoot, product, sketch: editSketch, write: writeFileMaking };
  assert.deepEqual(chooseSubSketchMode({ ...identity, mode: 'work-out' }), { ok: true });
  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));

  const note = addNote(designRoot, { direction: 'a' }, 'Chips enger', { product, sketch: editSketch });
  assert.deepEqual(startRound(identity), { ok: true });
  const progress = sketchProgress({ designRoot, compiles: async () => true });
  progress.know(product, editSketch, sketchFile);

  const addressed = succeeds(project, 'addressed', '--product', product, '--sketch', editSketch, '--round', 'r2');
  assert.match(addressed, new RegExp(`^Next: run ready --product ${product} --sketch ${editSketch}`, 'mu'));
  await progress.changed(join(notesDirOf(designRoot, product), `${note}.json`));

  assert.equal(readJson(sketchFile).status, 'in progress');
  const summary = readDesign(project, progress).sketches.find((entry) => entry.id === editSketch);
  assert.ok(!summary.progress.includes('fertig, wartet auf dich'), summary.progress.join());
});

test('addressed takes the round wait lists by its number as well as by its key', (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { round: 'r1' }, 'alles etwas ruhiger');
  requestRound(designRoot);
  assert.match(
    succeeds(project, 'open', '--product', product),
    new RegExp(`^Round request ${product}/${sketch} r2 `, 'mu'),
  );

  const addressed = succeeds(project, 'addressed', '--product', product, '--sketch', sketch, '--round', '2');

  assert.match(addressed, new RegExp(`^Addressed ${product}/${sketch} round r2\\.$`, 'mu'));
  assert.equal(readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')).roundRequest, undefined);
});

test('addressed on a round that is not open names the open round', (t) => {
  const { project, designRoot } = copyProject(t);
  addNote(designRoot, { round: 'r1' }, 'alles etwas ruhiger');
  requestRound(designRoot);

  const { status, stdout, stderr } = run(
    project,
    'addressed',
    '--product',
    product,
    '--sketch',
    sketch,
    '--round',
    '3',
  );

  assert.equal(status, 1, stdout);
  assert.match(stderr, new RegExp(`No open round request for ${product}/${sketch} r3: the open round is r2\\.`, 'u'));
});

test('a worked-out change merges the direction of its newest round', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'foundations/colors';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  const editSketch = 'foundations-colors';
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, editSketch), 'sketch.json');
  const identity = { designRoot, product, sketch: editSketch, write: writeFileMaking };
  assert.deepEqual(chooseSubSketchMode({ ...identity, mode: 'work-out' }), { ok: true });
  const summaryOf = () => readDesign(project).sketches.find((entry) => entry.id === editSketch);
  assert.equal(summaryOf().merges, 'a');

  addNote(designRoot, { direction: 'a' }, 'Chips enger', { product, sketch: editSketch });
  assert.deepEqual(startRound(identity), { ok: true });
  succeeds(project, 'addressed', '--product', product, '--sketch', editSketch, '--round', 'r2');
  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));

  assert.equal(summaryOf().merges, 'b');
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });
  assert.equal(readJson(join(designRoot, product, 'merged.json'))[part].variant, 'b');
});

test('a page is created with a brief; open and wait print it with the product widths', (t) => {
  const { project, designRoot } = copyProject(t);
  succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'bare');
  assert.equal(readJson(join(sketchDirOf(designRoot, product, 'pages-bare'), 'sketch.json')).brief, undefined);

  const brief = 'Die Startseite: was läuft gerade, weiterschauen, neue Filme';
  const created = succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'pages',
    '--name',
    'start',
    '--brief',
    brief,
  );
  assert.match(created, new RegExp(`Brief: "${brief}"`, 'u'));
  assert.match(created, /Widths: phone 390 x 844, desktop 1440 x 900/u);
  assert.equal(readJson(join(sketchDirOf(designRoot, product, 'pages-start'), 'sketch.json')).brief, brief);

  const line = `Brief of ${product}/pages-start (pages/start) "${brief}"; widths phone 390 x 844, desktop 1440 x 900`;
  assert.ok(succeeds(project, 'open', '--product', product).includes(line));
  const once = run(project, 'wait', '--product', product, '--once');
  assert.equal(once.status, 2, once.stderr);
  assert.ok(once.stdout.includes(line));
});

test('a pick on a pages sketch hands out create --parent for each loose block, naming no user', (t) => {
  const { project, designRoot } = copyProject(t);
  const home = 'pages-home';
  const outputs = [succeeds(project, '--help')];
  outputs.push(
    succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'home', '--brief', 'Startseite'),
  );
  for (const key of ['a', 'b', 'c']) {
    const entry = join(sketchDirOf(designRoot, product, home), key, DIRECTION_ENTRY);
    writeFileSync(
      entry,
      withPageProposals(
        readFileSync(entry, 'utf8').replace('template: ``', `template: \`<header>${key}</header>\``),
        designRoot,
        product,
      ),
    );
    succeeds(
      project,
      'describe',
      '--product',
      product,
      '--sketch',
      home,
      '--direction',
      key,
      '--description',
      'Idee',
      '--cost',
      'wenig',
    );
  }
  const ready = (...blocks) =>
    spawnSync(process.execPath, [script, 'ready', '--product', product, '--sketch', home, ...blocks], {
      cwd: project,
      encoding: 'utf8',
      timeout: 60000,
    });
  assert.match(ready('--blocks', 'header').stderr, /--blocks needs <layer>\/<name>/u);
  const marked = ready('--blocks', 'elements/hero,elements/header,components/poster-strip');
  assert.equal(marked.status, 0, marked.stderr);
  assert.match(
    marked.stdout,
    /^Not finished: tomflix\/pages-home cannot merge until its blocks elements\/hero, components\/poster-strip are drawn as sub-sketches and ready\. Tell the user the page is ready to pick, never that it is finished: .*--parent pages-home\.$/mu,
  );
  outputs.push(marked.stdout);

  assert.doesNotMatch(succeeds(project, 'open', '--product', product), /create --product tomflix --parent/u);
  assert.deepEqual(pickDirection({ designRoot, product, sketch: home, direction: 'a', write: writeFileMaking }), {
    ok: true,
  });
  assert.deepEqual(mergePickedPageFoundations({ designRoot, product, sketch: home, write: writeFileMaking }), [
    'foundations/spacing',
    'foundations/radius',
  ]);
  const opened = succeeds(project, 'open', '--product', product);
  outputs.push(opened);
  const output = opened.split('\n');
  assert.deepEqual(withoutStillOpenSteps(output.filter((line) => !line.startsWith('Language: '))).slice(0, 4), [
    'Do now:',
    `1. node ${AGENT_LAUNCHER} create --product tomflix --parent pages-home --layer elements --name hero`,
    `2. node ${AGENT_LAUNCHER} create --product tomflix --parent pages-home --layer components --name poster-strip`,
    'Then: re-arm wait in the background',
  ]);
  const lines = output.filter((line) => line.startsWith('The user picked direction'));
  assert.equal(lines.length, 2);
  assert.match(
    lines[0],
    /The user picked direction a of tomflix\/pages-home: the block elements\/hero has no merged part\./u,
  );
  assert.match(
    lines[0],
    /create --product tomflix --parent pages-home --layer elements --name hero: it draws the block from the markup of the picked direction a/u,
  );
  assert.match(lines[1], /--layer components --name poster-strip:/u);

  outputs.push(
    succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'hero', '--parent', home),
  );
  const after = succeeds(project, 'open', '--product', product);
  for (const text of outputs) assert.doesNotMatch(text, /\bTom\b/u);
  assert.doesNotMatch(after, /--name hero: it draws/u);
  assert.doesNotMatch(after, /elements\/header has no merged part/u);
  assert.match(after, /--name poster-strip: it draws/u);
});

test('a pick on a pages sketch without --blocks hands out one line to name the loose blocks', (t) => {
  const { project, designRoot } = copyProject(t);
  const home = 'pages-home';
  succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'home', '--brief', 'Startseite');
  for (const key of ['a', 'b', 'c']) {
    const entry = join(sketchDirOf(designRoot, product, home), key, DIRECTION_ENTRY);
    writeFileSync(
      entry,
      withPageProposals(
        readFileSync(entry, 'utf8').replace('template: ``', `template: \`<header>${key}</header>\``),
        designRoot,
        product,
      ),
    );
    succeeds(
      project,
      'describe',
      '--product',
      product,
      '--sketch',
      home,
      '--direction',
      key,
      '--description',
      'Idee',
      '--cost',
      'wenig',
    );
  }
  succeeds(project, 'ready', '--product', product, '--sketch', home);
  assert.deepEqual(pickDirection({ designRoot, product, sketch: home, direction: 'a', write: writeFileMaking }), {
    ok: true,
  });

  const lines = succeeds(project, 'open', '--product', product)
    .split('\n')
    .filter((line) => line.includes('Name the loose blocks'));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /direction a.*tomflix\/pages-home.*Name the loose blocks/u);
  assert.match(
    lines[0],
    /create --product tomflix --parent pages-home --layer <elements\|components> --name <block> for each; a block is an element or a component, never a page\./u,
  );

  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'hero', '--parent', home);
  assert.doesNotMatch(succeeds(project, 'open', '--product', product), /Name the loose blocks/u);
});

function copyProjectWithMergedKontakt(t) {
  const { project, designRoot } = copyProject(t);
  const page = 'pages/kontakt';
  writeFileMaking(
    join(designRoot, product, page, DIRECTION_ENTRY),
    "import { Component } from '@angular/core';\n\n@Component({ selector: 'et-kontakt', template: `<header>Kopf</header>` })\nexport default class Kontakt {}\n",
  );
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = JSON.parse(readFileSync(mergedFile, 'utf8'));
  writeFileSync(mergedFile, JSON.stringify({ ...merged, [page]: { variant: 'c' } }));
  return { project, page };
}

test('a sub-sketch of a merged page names the merged file to change and no ready on the gone sketch', (t) => {
  const { project, page } = copyProjectWithMergedKontakt(t);
  const output = succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'hero',
    '--parent',
    'pages-kontakt',
  );
  assert.doesNotMatch(output, /parent's picked direction/u);
  assert.ok(output.includes(join(product, page, DIRECTION_ENTRY)), output);
  assert.match(output, /merged pages\/kontakt/u);
  assert.match(output, /no ready for pages-kontakt/u);
  assert.doesNotMatch(output, /ready --product tomflix --sketch pages-kontakt/u);
});

test('creating a sub-sketch does not list its merged parent as a board to edit for reuse', (t) => {
  const { project } = copyProjectWithMergedKontakt(t);
  const output = succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'kontakt-karte',
    '--parent',
    'pages-kontakt',
  );

  assert.match(output, /Sub-sketch of tomflix\/pages-kontakt \(pages\/kontakt\)/u);
  assert.doesNotMatch(output, /tomflix\/pages\/kontakt has no named piece/u);
});

test('a sub-sketch starts in the look of the parent pick; Tom chooses its mode once', (t) => {
  const { project, designRoot } = copyProject(t);
  const child = (name) => ['create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch];
  const unpicked = run(project, ...child('play-button'));
  assert.equal(unpicked.status, 1);
  assert.match(unpicked.stderr, /the user picks a parent direction first/u);
  assert.equal(run(project, ...child('play-button').slice(0, -1), 'elements-missing').status, 1);
  assert.equal(run(project, ...child('play-button'), '--directions', 'a,b').status, 1);

  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  const handOut = succeeds(project, ...child('play-button'));
  assert.match(
    handOut,
    /Cut a in \S+\/elements-play-button\/a\/direction\.component\.ts down to elements\/play-button at once/u,
  );
  assert.match(handOut, /run describe for a/u);
  assert.match(handOut, /Erst 3 Richtungen/u);
  succeeds(project, ...child('watchlist-button'));

  const parentSource = readFileSync(join(sketchDirOf(designRoot, product, sketch), 'b', DIRECTION_ENTRY), 'utf8');
  const parentStyles = /styles:\s*`([^`]*)`/u.exec(parentSource)[1];
  const entry = (name, key) => readFileSync(join(sketchDirOf(designRoot, product, name), key, DIRECTION_ENTRY), 'utf8');
  const json = (name) => readJson(join(sketchDirOf(designRoot, product, name), 'sketch.json'));
  assert.ok(parentStyles.trim());
  assert.deepEqual(json('elements-play-button').parent, { sketch, direction: 'b' });
  assert.equal(json('elements-play-button').mode, undefined);
  assert.deepEqual(Object.keys(json('elements-play-button').variantInfo), ['a']);
  // A sub-sketch direction starts with the switches stub too, which its work-out fills with the piece's inputs.
  assert.equal(
    entry('elements-play-button', 'a'),
    `${parentSource
      .replaceAll('et-variant-kopfleiste-b', 'et-tomflix-play-button')
      .replace('export default class KopfleisteBComponent', 'export class PlayButton')
      .trimEnd()}

@Component({
  selector: 'et-variant-tomflix-elements-play-button-a',
  template: \`<et-tomflix-play-button />\`,
  imports: [PlayButton],
})
export default class DirectionComponent {}

export const switches = {} as const;
`,
  );

  const cutA = join(sketchDirOf(designRoot, product, 'elements-play-button'), 'a', DIRECTION_ENTRY);
  writeFileSync(cutA, `${readFileSync(cutA, 'utf8')}\n// cut down to the play button\n`);

  const choose = (name, mode) => chooseSubSketchMode({ designRoot, product, sketch: name, mode, write });
  assert.equal(choose(sketch, 'work-out').ok, false);
  assert.equal(choose('elements-play-button', 'later').ok, false);
  assert.deepEqual(choose('elements-play-button', 'three-directions'), { ok: true });
  assert.equal(choose('elements-play-button', 'work-out').ok, false);
  assert.deepEqual(choose('elements-watchlist-button', 'work-out'), { ok: true });

  // Tom 09.12.: three new directions b, c, d; a stays as the parent's version to compare against.
  assert.deepEqual(Object.keys(json('elements-play-button').variantInfo), ['a', 'b', 'c', 'd']);
  assert.match(entry('elements-play-button', 'c'), /selector: 'et-variant-tomflix-elements-play-button-c'/u);
  assert.match(
    entry('elements-play-button', 'c'),
    /selector: 'et-tomflix-play-button'[\s\S]*export class PlayButton \{\}[\s\S]*imports: \[PlayButton\]/u,
  );
  assert.ok(entry('elements-play-button', 'c').includes(parentStyles.trim().split('\n')[0]));
  assert.match(entry('elements-play-button', 'b'), /cut down to the play button/u);
  assert.match(entry('elements-play-button', 'c'), /cut down to the play button/u);
  assert.match(entry('elements-play-button', 'd'), /selector: 'et-variant-tomflix-elements-play-button-d'/u);
  assert.deepEqual(Object.keys(json('elements-watchlist-button').variantInfo), ['a']);
  assert.deepEqual(transformAngularFileSync(entry('elements-play-button', 'b'), DIRECTION_ENTRY).errors, []);

  importChildrenInParent(designRoot, 'b', ['play-button', 'watchlist-button']);
  const work = succeeds(project, 'open', '--product', product);
  assert.match(work, /tomflix\/elements-play-button mode three-directions: draw b, c, d as clearly/u);
  assert.match(work, /mode three-directions: .*then run ready --product tomflix --sketch elements-play-button\./u);
  assert.doesNotMatch(work, /flow 01/u);
  assert.match(work, /leave a as it is/u);
  assert.match(work, /tomflix\/elements-watchlist-button mode work-out: work out direction a/u);
  assert.match(work, /watchlist-button mode work-out:.*the `export const switches` stub/u);
  assert.doesNotMatch(work, /Every click target/u);
  assert.doesNotMatch(work, /cut it down/u);
});

test('a sub-sketch of a parent that sets encapsulation inline passes ready without edits', (t) => {
  const { project, designRoot } = copyProject(t);
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write: writeFileMaking }), {
    ok: true,
  });
  const parentEntry = join(sketchDirOf(designRoot, product, sketch), 'b', DIRECTION_ENTRY);
  const parentSource = readFileSync(parentEntry, 'utf8');
  const inline = parentSource.replace(/@Component\(\{/u, '@Component({ encapsulation: ViewEncapsulation.None,');
  assert.notEqual(inline, parentSource);
  writeFileSync(parentEntry, inline.replace(/import\s*\{/u, 'import { ViewEncapsulation,'));

  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'play-button', '--parent', sketch);
  const child = join(sketchDirOf(designRoot, product, 'elements-play-button'), 'a', DIRECTION_ENTRY);
  assert.doesNotMatch(readFileSync(child, 'utf8').replace(/^import[^;]*;/gmu, ''), /ncapsulation/u);
  succeeds(
    project,
    ...['describe', '--product', product, '--sketch', 'elements-play-button', '--direction', 'a'],
    ...['--description', 'Idee', '--cost', 'wenig'],
  );
  succeeds(project, 'ready', '--product', product, '--sketch', 'elements-play-button');
});

test('wait hands out the parent import swap first and the sub-sketch work once the parent imports it', (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'play-button', '--parent', sketch);
  assert.deepEqual(
    chooseSubSketchMode({ designRoot, product, sketch: 'elements-play-button', mode: 'three-directions', write }),
    { ok: true },
  );
  const parentEntry = join(sketchDirOf(designRoot, product, sketch), 'b', DIRECTION_ENTRY);
  const draw = /tomflix\/elements-play-button mode three-directions: draw b, c, d as clearly/u;

  const inline = run(project, 'wait', '--once', '--product', product);
  assert.equal(inline.status, 0, inline.stderr);
  assert.ok(
    inline.stdout.includes(
      `Sub-sketch tomflix/elements-play-button: its parent draws it inline. In ${parentEntry} replace the inline ` +
        "markup of elements/play-button with '@design/elements/play-button': import its named piece by name and " +
        'use the tag of that piece',
    ),
    inline.stdout,
  );
  assert.ok(
    inline.stdout.includes(
      "Here: `import { PlayButton } from '@design/elements/play-button';`, PlayButton in its imports, " +
        '<et-tomflix-play-button />.',
    ),
    inline.stdout,
  );
  assert.doesNotMatch(inline.stdout, draw);

  importChildrenInParent(designRoot, 'b', ['play-button']);
  const hosted = run(project, 'wait', '--once', '--product', product);
  assert.match(hosted.stdout, draw);
  assert.doesNotMatch(hosted.stdout, /its parent draws it inline/u);
});

test('wait counts a sub-sketch as used when another sub-sketch of the page imports it', (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  const child = (name) => ['create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch];
  succeeds(project, ...child('play-button'));
  succeeds(project, ...child('search-capsule'));
  const host = join(sketchDirOf(designRoot, product, 'elements-search-capsule'), 'a', DIRECTION_ENTRY);
  const inline = /Sub-sketch tomflix\/elements-play-button: its parent draws it inline/u;

  assert.match(run(project, 'wait', '--once', '--product', product).stdout, inline);

  writeFileSync(host, `import PlayButton from '@design/elements/play-button';\n${readFileSync(host, 'utf8')}`);
  const hosted = run(project, 'wait', '--once', '--product', product);
  assert.doesNotMatch(hosted.stdout, inline);
  assert.match(hosted.stdout, /--sketch elements-play-button --direction "<key>" --description/u);
});

test('wait counts a sub-sketch as used when a merged sub-part of the page imports it', (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'play-button', '--parent', sketch);
  const mergedFile = join(designRoot, product, 'merged.json');
  const merged = existsSync(mergedFile) ? readJson(mergedFile) : {};
  const parentPart = readJson(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')).target.split('@')[0];
  writeFileSync(
    mergedFile,
    `${JSON.stringify({ ...merged, 'elements/search-capsule': { hash: 'x', variant: 'a', parent: parentPart } })}\n`,
  );
  const host = join(designRoot, product, 'elements', 'search-capsule', DIRECTION_ENTRY);
  const capsule = "import { Component } from '@angular/core';\n@Component({ selector: 'x-capsule', template: '' })\n";
  writeFileMaking(host, `${capsule}export class SearchCapsule {}\n`);
  const inline = /Sub-sketch tomflix\/elements-play-button: its parent draws it inline/u;

  assert.match(run(project, 'wait', '--once', '--product', product).stdout, inline);

  writeFileSync(host, `import PlayButton from '@design/elements/play-button';\n${readFileSync(host, 'utf8')}`);
  assert.doesNotMatch(run(project, 'wait', '--once', '--product', product).stdout, inline);
});

test('a discarded sub-sketch reaches wait and open as one line to redraw the parent without it', async (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  const child = (name) => ['create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch];
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  succeeds(project, ...child('search-capsule'));
  succeeds(project, ...child('play-button'));
  const discard = (name, reason) => discardSketch({ designRoot, product, sketch: `elements-${name}`, reason, write });

  const waiting = backgroundWait(t, project);
  await waiting.watching;
  assert.deepEqual(discard('search-capsule', 'Ich will gar keine Kapsel.'), { ok: true });
  const woken = await waiting.closed;
  assert.equal(woken.status, 0, woken.stderr);
  const line =
    'Discarded elements/search-capsule of tomflix/elements-kopfleiste: "Ich will gar keine Kapsel.". ' +
    "If the reason keeps the part's job, name that job in a few words (for example: search), run node " +
    `${AGENT_LAUNCHER} lookup --product tomflix --instead-of elements/search-capsule <job words> and propose the SDK control it finds; never a new part, a ` +
    'text link or plain text. If the reason drops the job, propose the parent without it. Before you draw, put ' +
    'the proposal where the user sees it in Studio: run this one command on its own, never chained with another ' +
    `command: node ${AGENT_LAUNCHER} describe --product tomflix --sketch ${sketch} --direction b --description "<the ` +
    'proposal, at most 200 characters>" --cost "<what building it takes, at most 100 characters>", both in the ' +
    "user's language. Then redraw the parent as proposed: change only what the discard touches and keep the rest " +
    'of the picked direction b as it is.';
  assert.ok(woken.stdout.split('\n').includes(line), woken.stdout);

  const once = run(project, 'wait', '--once', '--product', product);
  assert.equal(once.status, 0, once.stderr);
  assert.ok(once.stdout.split('\n').includes(line), once.stdout);
  assert.ok(succeeds(project, 'open', '--product', product).split('\n').includes(line));

  assert.deepEqual(discard('play-button', 'Doch nicht.'), { ok: true });
  const open = succeeds(project, 'open', '--product', product);
  assert.match(open, /Discarded.*elements\/play-button.*tomflix\/elements-kopfleiste.*Doch nicht/u);
  assert.match(open, /tomflix\/elements-kopfleiste.*work-out.*merged or discarded/u);
});

test('a discarded change leaves the merged part as it is and reaches wait', (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  const part = 'foundations/typography';
  const changeSketch = 'foundations-typography';
  const before = readFileSync(join(designRoot, product, part, 'direction.component.ts'), 'utf8');
  succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'fix');
  assert.ok(existsSync(join(designRoot, product, 'sketches', changeSketch)));

  assert.deepEqual(
    discardSketch({ designRoot, product, sketch: changeSketch, reason: 'Doch keine neue Schrift.', write }),
    {
      ok: true,
    },
  );

  assert.equal(existsSync(join(designRoot, product, 'sketches', changeSketch)), false);
  assert.equal(readFileSync(join(designRoot, product, part, 'direction.component.ts'), 'utf8'), before);
  const once = run(project, 'wait', '--once', '--product', product);
  assert.match(
    once.stdout,
    /discarded the change of the merged part tomflix\/foundations\/typography: "Doch keine neue Schrift\."/u,
  );

  const again = run(project, 'wait', '--once', '--product', product);
  assert.doesNotMatch(again.stdout, /discarded the change|lookup --product tomflix foundations\/typography/u);
  assert.match(readFileSync(join(designRoot, product, 'discarded-changes.json'), 'utf8'), /Doch keine neue Schrift/u);
});

test('a discard lets the agent name the job to look up, or drop it, for any part', (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  for (const name of ['search-capsule', 'filter-chip'])
    succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', name, '--parent', sketch);
  const discard = (name, reason) =>
    assert.deepEqual(discardSketch({ designRoot, product, sketch: `elements-${name}`, reason, write }), { ok: true });
  discard('search-capsule', 'Ich will gar keine Kapsel, nur eine Lupe.');
  discard('filter-chip', 'brauche ich nicht');

  const once = run(project, 'wait', '--once', '--product', product);
  for (const name of ['search-capsule', 'filter-chip']) {
    const line = once.stdout.split('\n').find((text) => text.startsWith(`Discarded elements/${name}`)) ?? '';
    const lookup = line.indexOf(`lookup --product ${product} --instead-of elements/${name} <job words>`);
    const describe = line.indexOf(`describe --product ${product} --sketch ${sketch} --direction b `);
    assert.ok(lookup > -1 && lookup < describe && describe < line.indexOf('Then redraw the parent'), line);
    assert.match(line, /keeps the part's job/u);
    assert.match(line, /propose the parent without it/u);
    assert.doesNotMatch(line, /icon-button|before you create a new part/u);
  }
});

test("a sub-sketch's three-directions and round lines name its folder and a's piece class and selector to keep", (t) => {
  const { project, designRoot } = copyProject(t);
  const write = writeFileMaking;
  const child = 'elements-play-button';
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'play-button', '--parent', sketch);
  assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch: child, mode: 'three-directions', write }), {
    ok: true,
  });
  importChildrenInParent(designRoot, 'b', ['play-button']);
  const folder = sketchDirOf(designRoot, product, child);
  const drawLine =
    'Sub-sketch tomflix/elements-play-button mode three-directions: draw b, c, d as clearly ' +
    `different directions, each in its folder in ${folder}, `;
  assert.ok(succeeds(project, 'open', '--product', product).includes(drawLine), drawLine);
  writeFileSync(
    join(folder, 'a', DIRECTION_ENTRY),
    "import { Component } from '@angular/core';\n\n" +
      "@Component({ selector: 'et-tomflix-play-knob', template: '<button>Play</button>' })\n" +
      'export class PlayKnob {}\n\n' +
      "@Component({ selector: 'et-tomflix-play-knob-board', imports: [PlayKnob], template: '<et-tomflix-play-knob />' })\n" +
      'export default class Board {}\n',
  );
  const keep =
    'keep `export class PlayKnob` and its selector et-tomflix-play-knob in every direction: the parent imports them';
  assert.ok(succeeds(project, 'open', '--product', product).includes(keep), keep);

  addNote(designRoot, { round: 'r1' }, 'alle zu laut', { product, sketch: child });
  const round = succeeds(project, 'round', '--product', product, '--sketch', child, '--from', 'a');
  assert.ok(round.includes(`Next: fill the new directions; ${keep}; run for each: `), round);
});

function seedSdkPart(t, { base = '@ethlete/components' } = {}) {
  const { project, designRoot } = copyProject(t);
  writeFileSync(join(designRoot, 'config.json'), JSON.stringify({ products: { [product]: base ? { base } : {} } }));
  const sdkDir = join(project, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'types'), { recursive: true });
  writeFileSync(join(sdkDir, 'package.json'), '{ "name": "@ethlete/components", "version": "0.0.0" }');
  writeFileSync(
    join(sdkDir, 'types', 'ethlete-components.d.ts'),
    [
      'export declare class ButtonComponent {',
      '  static ɵcmp: i0.ɵɵComponentDeclaration<ButtonComponent, "[et-button]", never, {',
      '    "disabled": {',
      '      "alias": "disabled";',
      '    };',
      '  }, {}, never, never, true, never>;',
      '}',
      'export declare class InputComponent {',
      '  static ɵcmp: i0.ɵɵComponentDeclaration<InputComponent, "et-input", never, {}, {}, never, never, true, never>;',
      '}',
      '',
    ].join('\n'),
  );
  const part = 'components/produktkachel';
  mkdirSync(join(designRoot, product, part), { recursive: true });
  writeFileSync(
    join(designRoot, product, part, DIRECTION_ENTRY),
    [
      "import { Component, input } from '@angular/core';",
      "import { ButtonComponent, InputComponent } from '@ethlete/components';",
      '',
      '@Component({',
      "  selector: 'et-produktkachel',",
      '  template: `<article><h3>Farn</h3><button et-button [disabled]="soldOut()">In den Warenkorb</button></article>`,',
      '  imports: [ButtonComponent, InputComponent],',
      '})',
      'export default class Produktkachel {',
      '  soldOut = input(false);',
      '}',
      '',
    ].join('\n'),
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  writePartNote({
    designRoot,
    product,
    part,
    text: 'Die Kachel soll zeigen, wenn die Pflanze ausverkauft ist.',
    write: writeFileMaking,
  });
  return { project, designRoot, part };
}

test('edit, wait and the work-out line name the SDK components of the part and the sdk-change command', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const sdkChange = `sdk-change --product ${product} --part ${part} --component button`;

  const waited = run(project, 'wait', '--product', product, '--once').stdout;
  assert.ok(waited.includes('[et-button]') && waited.includes(sdkChange), waited);

  const edited = succeeds(project, 'edit', '--product', product, '--part', part);
  assert.ok(edited.includes('export const switches'), edited);
  assert.ok(edited.includes('[et-button]') && edited.includes(sdkChange), edited);
  assert.ok(!edited.includes('et-input'), edited);

  const opened = succeeds(project, 'open', '--product', product);
  const workOut = opened.slice(opened.indexOf('Change '));
  assert.ok(workOut.includes('[et-button]') && workOut.includes(sdkChange), workOut);
  assert.ok(workOut.includes('otherwise work the change in the product') && !workOut.includes('waits for'), workOut);
  assert.equal(
    readJson(join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'sketch.json')).waitsFor,
    undefined,
  );
  assert.equal(readDesign(project).sketches.find(({ id }) => id === 'components-produktkachel')?.waitsFor, null);
});

test('a note that asks for an SDK change is quoted directly above the hint that makes it the pick', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  rmSync(notesDirOf(designRoot, product), { recursive: true, force: true });
  const text =
    'Ändere den Knopf im SDK (et-button): nicht mehr gefüllt, sondern eine Pille mit Umriss; gedrückt mit Stern und Ring.';
  writePartNote({ designRoot, product, part, text, write: writeFileMaking });
  const hint =
    'If this note asks to change [et-button] in the SDK, run sdk-change first; otherwise work the change in the product.';

  const lines = succeeds(project, 'wait', '--product', product, '--once').split('\n');
  const at = lines.findIndex((line) => line.includes('If this note asks'));
  assert.ok(at > 0, lines.join('\n'));
  assert.ok(lines[at - 1]?.includes(JSON.stringify(text)), lines.join('\n'));
  assert.ok(lines[at]?.includes(hint) && lines[at].includes('sdk-change --product'), lines[at]);
  assert.ok(!lines.join('\n').includes('only when the user asks'), lines.join('\n'));
  assert.ok(lines[at - 1]?.startsWith('After edit: '), lines.join('\n'));
  assert.ok(!/--component \S+ after edit/u.test(lines[at]), lines[at]);
});

test('the wait line of a part note names lookup for the SDK control the note names', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  rmSync(notesDirOf(designRoot, product), { recursive: true, force: true });
  const text = 'Neben der Wertung fehlt ein Knopf "Bewerten" (SDK-Knopf et-button): gefüllt, und gedrückt.';
  writePartNote({ designRoot, product, part, text, write: writeFileMaking });

  const out = succeeds(project, 'wait', '--product', product, '--once');
  const lookup = `lookup --product ${product} ${part} et-button`;
  const edit = `edit --product ${product} --part ${part}`;
  assert.ok(out.includes(lookup) && out.indexOf(lookup) < out.indexOf(edit), out);
});

test('a change of a shared part invites no edit of its user parts, in wait and in edit', (t) => {
  const { project, designRoot } = copyProject(t);
  const shared = 'components/rating-badge';
  const users = ['components/film-card', 'components/hero-banner'];
  const seed = (part, source) => {
    mkdirSync(join(designRoot, product, part), { recursive: true });
    writeFileSync(join(designRoot, product, part, DIRECTION_ENTRY), source);
  };
  seed(
    shared,
    [
      "import { Component } from '@angular/core';",
      "@Component({ selector: 'et-rating-badge', template: `<b>8.1</b>` })",
      'export default class RatingBadgePart {}',
      '',
    ].join('\n'),
  );
  for (const user of users)
    seed(
      user,
      [
        "import { Component } from '@angular/core';",
        "import RatingBadgePart from '@design/components/rating-badge';",
        `@Component({ selector: 'et-${user.split('/')[1]}', imports: [RatingBadgePart], template: \`<et-rating-badge />\` })`,
        `const ${user.split('/')[1].replace(/(^|-)(\w)/gu, (_, __, c) => c.toUpperCase())} = 1;`,
        'export default class UserPart {}',
        '',
      ].join('\n'),
    );
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries([shared, ...users].map((part) => [part, { variant: 'a' }]))),
  );
  writePartNote({ designRoot, product, part: shared, text: 'Mehr Kontrast', write: writeFileMaking });

  const userEdit = (part) => `edit --product ${product} --part ${part}`;
  const waited = succeeds(project, 'wait', '--product', product, '--once');
  assert.ok(waited.includes(userEdit(shared)), waited);
  for (const user of users) assert.ok(!waited.includes(userEdit(user)), waited);

  const edited = succeeds(project, 'edit', '--product', product, '--part', shared);
  for (const user of users) assert.ok(!edited.includes(userEdit(user)), edited);
});

test("the describe step names the user's language", (t) => {
  const { project } = copyProject(t);
  succeeds(project, 'create', '--product', product, '--layer', 'elements', '--name', 'hero');
  const refused = run(project, 'ready', '--product', product, '--sketch', 'elements-hero');
  assert.match(
    refused.stderr,
    /--description "<one sentence: the idea>" --cost "<what building it takes>", both in the user's language/u,
  );
});

test('edit of a part with only its base case hands out the work at once, with no choice for the user', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  rmSync(notesDirOf(designRoot, product), { recursive: true, force: true });
  writePartNote({ designRoot, product, part, text: 'Der Stern soll gelb sein.', write: writeFileMaking });

  const next = succeeds(project, 'edit', '--product', product, '--part', part)
    .split('\n')
    .find((line) => line.startsWith('Next: '));
  assert.ok(!next?.includes('chooses in Studio') && !next?.includes('run no ready yet'), next);
  assert.ok(next?.includes(`apply the user's notes "Der Stern soll gelb sein." to direction a in `), next);
  assert.ok(next?.includes(`ready --product ${product} --sketch components-produktkachel`), next);

  const withSwitches = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(
    withSwitches,
    `${readFileSync(withSwitches, 'utf8')}export const switches = { soldOut: [false, true] };\n`,
  );
  rmSync(sketchDirOf(designRoot, product, 'components-produktkachel'), { recursive: true });
  writePartNote({ designRoot, product, part, text: 'Größer.', write: writeFileMaking });
  const fixed = succeeds(project, 'edit', '--product', product, '--part', part);
  assert.ok(fixed.includes(`apply the user's notes "Größer." to direction a in `), fixed);
  assert.equal(
    readJson(join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'sketch.json')).mode,
    'work-out',
  );
});

test('a fix the agent chose keeps both ways open once a is drawn, never before', async (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const entry = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(entry, `${readFileSync(entry, 'utf8')}export const switches = { soldOut: [false, true] };\n`);
  writePartNote({ designRoot, product, part, text: 'Größer.', write: writeFileMaking });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketch = 'components-produktkachel';
  const sketchDir = sketchDirOf(designRoot, product, sketch);
  const sketchFile = join(sketchDir, 'sketch.json');
  const summary = () => readDesign(project).sketches.find(({ id }) => id === sketch);
  const choose = (mode) => chooseSubSketchMode({ designRoot, product, sketch, mode, write: writeFileMaking });

  assert.equal(summary()?.wayOpen, false);
  assert.equal(choose('three-directions').ok, false);

  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));
  assert.equal(summary()?.wayOpen, true);
  assert.deepEqual(choose('three-directions'), { ok: true });

  const switched = readJson(sketchFile);
  assert.equal(switched.mode, 'three-directions');
  assert.equal(switched.status, 'in progress');
  assert.equal(switched.wayOpen, undefined);
  assert.ok(existsSync(join(sketchDir, 'c', DIRECTION_ENTRY)));
  assert.equal(summary()?.wayOpen, false);
  assert.ok(succeeds(project, 'open', '--product', product).includes('mode three-directions'));
});

test('keeping the fix the agent drew closes the way and leaves a ready', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  writePartNote({ designRoot, product, part, text: 'Größer.', write: writeFileMaking });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketch = 'components-produktkachel';
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), status: 'ready' }));

  assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch, mode: 'work-out', write: writeFileMaking }), {
    ok: true,
  });
  const kept = readJson(sketchFile);
  assert.equal(kept.status, 'ready');
  assert.equal(kept.mode, 'work-out');
  assert.equal(kept.wayOpen, undefined);
});

// B1328: blog elements-tag waited for a choice Tom never wanted to make; the agent now picks the way on edit.
test('edit --way directions draws b and c beside a, and the change never waits for a choice', async (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const entry = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(entry, `${readFileSync(entry, 'utf8')}export const switches = { soldOut: [false, true] };\n`);
  writePartNote({ designRoot, product, part, text: 'Größer.', write: writeFileMaking });
  const output = succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'directions');
  const sketchDir = sketchDirOf(designRoot, product, 'components-produktkachel');

  assert.ok(output.includes('Next: draw a, b, c in '), output);
  assert.ok(!output.includes('chooses in Studio'), output);
  assert.equal(readJson(join(sketchDir, 'sketch.json')).mode, 'three-directions');
  assert.ok(existsSync(join(sketchDir, 'c', DIRECTION_ENTRY)));

  const tracker = sketchProgress({ designRoot, compiles: async () => true });
  await tracker.changed(join(sketchDir, 'sketch.json'));
  const progress = readDesign(project, tracker).sketches.find(({ id }) => id === 'components-produktkachel')?.progress;
  assert.ok(!progress?.includes('wartet auf deine Wahl'), String(progress));
  assert.match(
    run(project, 'edit', '--product', product, '--part', part, '--way', 'later').stderr,
    /--way takes fix or directions/u,
  );
});

test('a change that waits for its SDK sketch names that wait, not drawing', async (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const entry = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(entry, `${readFileSync(entry, 'utf8')}export const switches = { soldOut: [false, true] };\n`);
  const sdkRoot = mkdtempSync(join(tmpdir(), 'studio-sdk-root-'));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  mkdirSync(join(sdkRoot, '.ethlete', 'design', 'sdk'), { recursive: true });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const changed = runWith(
    project,
    { STUDIO_V2_SDK: sdkRoot },
    ...['sdk-change', '--product', product, '--part', part, '--component', 'button'],
  );
  assert.equal(changed.status, 0, changed.stderr);
  const sketchDir = sketchDirOf(designRoot, product, 'components-produktkachel');
  const tracker = sketchProgress({ designRoot, compiles: async () => true });
  await tracker.changed(join(sketchDir, 'sketch.json'));
  await tracker.changed(join(sketchDir, 'a', DIRECTION_ENTRY));

  const change = readDesign(project, tracker).sketches.find(({ id }) => id === 'components-produktkachel');
  assert.deepEqual(change?.waitsFor, { product: 'sdk', sketch: 'components-button' });
  assert.deepEqual(change?.progress, ['wartet auf das SDK']);
});

test('the work-out line of an edit with a note names export const switches and lookup for a control the note adds', (t) => {
  const { project, part } = seedSdkPart(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  const workOut = succeeds(project, 'open', '--product', product)
    .split('\n')
    .find((line) => line.includes('mode work-out'));
  assert.ok(workOut?.includes('export const switches'), workOut);
  assert.ok(workOut.includes('Never draw a toggle control inside the part'), workOut);
  assert.match(workOut, /control the notes add .* lookup --product .* never a plain HTML control/u);
});

test('the work-out and three-directions lines of an edit without a note name no notes', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  rmSync(notesDirOf(designRoot, product), { recursive: true, force: true });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'sketch.json');
  const workOutMode = { designRoot, product, sketch: 'components-produktkachel', mode: 'work-out' };
  assert.deepEqual(chooseSubSketchMode({ ...workOutMode, write: writeFileMaking }), { ok: true });
  const workOut = succeeds(project, 'open', '--product', product)
    .split('\n')
    .find((line) => line.includes('mode work-out'));
  assert.ok(workOut?.includes('mode work-out: work out direction a in '), workOut);
  assert.ok(!workOut.includes('notes'), workOut);

  writeFileMaking(sketchFile, JSON.stringify({ ...readJson(sketchFile), mode: 'three-directions' }));
  const three = succeeds(project, 'open', '--product', product)
    .split('\n')
    .find((line) => line.includes('mode three-directions'));
  assert.ok(three?.includes('as clearly different ways to change it (each starts'), three);
  assert.ok(!three.includes('notes'), three);
});

test('sdk-change opens a three-direction SDK sketch in the SDK root that the product change waits for', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  cpSync(
    join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY),
    join(theme, DIRECTION_ENTRY),
  );
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ [part]: { variant: 'a' }, 'foundations/palette': { variant: 'a' } }),
  );
  const sdkRoot = mkdtempSync(join(tmpdir(), 'studio-sdk-root-'));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  mkdirSync(join(sdkRoot, '.ethlete', 'design', 'sdk'), { recursive: true });
  const args = ['sdk-change', '--product', product, '--part', part, '--component', 'button'];
  succeeds(project, 'edit', '--product', product, '--part', part);

  const refused = runWith(project, { STUDIO_V2_SDK: '' }, ...args);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /needs an SDK checkout/u);

  const printed = runWith(project, { STUDIO_V2_SDK: sdkRoot }, ...args);
  assert.equal(printed.status, 0, printed.stderr);
  assert.match(printed.stdout.trimEnd().split('\n').at(-1), /^Next: /u);

  const sdkSketch = join(sdkRoot, '.ethlete', 'design', 'sdk', 'sketches', 'components-button');
  for (const key of ['a', 'b', 'c']) {
    const source = readFileSync(join(sdkSketch, key, DIRECTION_ENTRY), 'utf8');
    assert.match(source, /import \{ ButtonComponent \} from '@ethlete\/components'/u);
    assert.match(source, /<button et-button>In den Warenkorb<\/button>/u);
    assert.deepEqual(transformAngularFileSync(source, DIRECTION_ENTRY).errors, []);
  }
  assert.deepEqual(readJson(join(sdkSketch, 'sketch.json')).sdkFor, {
    project,
    product,
    part,
    sketch: 'components-produktkachel',
  });
  assert.equal(readJson(join(sdkSketch, 'sketch.json')).target, 'components/button');
  assert.deepEqual(
    readJson(join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'sketch.json')).waitsFor,
    {
      product: 'sdk',
      sketch: 'components-button',
    },
  );

  const design = readDesign(project, undefined, sdkRoot);
  assert.deepEqual(design.sketches.find(({ id }) => id === 'components-produktkachel')?.waitsFor, {
    product: 'sdk',
    sketch: 'components-button',
  });
  const workOut = runWith(project, { STUDIO_V2_SDK: sdkRoot }, 'open', '--product', product)
    .stdout.split('\n')
    .find((entry) => entry.includes('mode work-out'));
  assert.ok(workOut?.includes('It waits for the SDK change sdk/components-button'), workOut);
  const sdkThemes = design.sketches.find((entry) => entry.product === 'sdk')?.directions[0]?.themes;
  const productThemes = design.sketches.find((entry) => entry.id === 'components-produktkachel')?.directions[0]?.themes;
  assert.ok(productThemes?.length, 'the asking product has no theme');
  assert.deepEqual(sdkThemes, productThemes);
});

test('sdk-change on <button et-button> seeds ButtonComponent, its label, and names no note it lacks', (t) => {
  const { project, designRoot, part } = seedSdkPart(t);
  const types = join(project, 'node_modules', '@ethlete', 'components', 'types', 'ethlete-components.d.ts');
  writeFileSync(
    types,
    [
      'export declare class ButtonDirective {',
      '  static ɵdir: i0.ɵɵDirectiveDeclaration<ButtonDirective, "[etButton]", ["etButton"], {',
      '    "pressed": {',
      '      "alias": "pressed";',
      '    };',
      '  }, {}, never, never, true, never>;',
      '}',
      readFileSync(types, 'utf8'),
    ].join('\n'),
  );
  const entry = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(
    entry,
    readFileSync(entry, 'utf8').replace(
      '<button et-button [disabled]="soldOut()">In den Warenkorb</button>',
      '<button [pressed]="rated()" et-button (click)="rated.set(!rated())">\n' +
        "        {{ rated() ? '★ Bewerten' : '☆ Bewerten' }}\n      </button>",
    ),
  );
  rmSync(notesDirOf(designRoot, product), { recursive: true, force: true });
  const sdkRoot = mkdtempSync(join(tmpdir(), 'studio-sdk-root-'));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  mkdirSync(join(sdkRoot, '.ethlete', 'design', 'sdk'), { recursive: true });

  const edited = succeeds(project, 'edit', '--product', product, '--part', part);
  assert.ok(edited.includes('[et-button] (ButtonComponent)') && !edited.includes('ButtonDirective'), edited);

  const printed = runWith(
    project,
    { STUDIO_V2_SDK: sdkRoot },
    ...['sdk-change', '--product', product, '--part', part, '--component', 'button'],
  );
  assert.equal(printed.status, 0, printed.stderr);
  const source = readFileSync(
    join(sdkRoot, '.ethlete', 'design', 'sdk', 'sketches', 'components-button', 'a', DIRECTION_ENTRY),
    'utf8',
  );
  assert.match(source, /import \{ ButtonComponent \} from '@ethlete\/components'/u);
  assert.match(source, /<button et-button>\s*★ Bewerten\s*<\/button>/u);
  assert.deepEqual(transformAngularFileSync(source, DIRECTION_ENTRY).errors, []);
  const next = printed.stdout.trimEnd().split('\n').at(-1);
  assert.ok(next?.includes('ways to change [et-button], in the look of') && !next.includes('note'), next);
});

test('a product without the SDK base gets no SDK component guidance and no sdk-change', (t) => {
  const { project, part } = seedSdkPart(t, { base: null });
  const sdkRoot = mkdtempSync(join(tmpdir(), 'studio-sdk-root-'));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  mkdirSync(join(sdkRoot, '.ethlete', 'design', 'sdk'), { recursive: true });

  const waited = run(project, 'wait', '--product', product, '--once').stdout;
  const edited = succeeds(project, 'edit', '--product', product, '--part', part);
  for (const output of [waited, edited])
    assert.doesNotMatch(output.replace(/^.*Use SDK neutral surface placeholders.*$/mu, ''), /SDK|sdk-change/u);

  const refused = runWith(
    project,
    { STUDIO_V2_SDK: sdkRoot },
    ...['sdk-change', '--product', product, '--part', part, '--component', 'button'],
  );
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /"base": "@ethlete\/components"/u);
  assert.ok(!existsSync(join(sdkRoot, '.ethlete', 'design', 'sdk', 'sketches')));
});

function openSdkChange(t, sdkRoot) {
  const seeded = seedSdkPart(t);
  const root = sdkRoot ?? seeded.project;
  mkdirSync(join(root, '.ethlete', 'design', 'sdk'), { recursive: true });
  succeeds(seeded.project, 'edit', '--product', product, '--part', seeded.part);
  const created = runWith(
    seeded.project,
    { STUDIO_V2_SDK: root },
    ...['sdk-change', '--product', product, '--part', seeded.part, '--component', 'button'],
  );
  assert.equal(created.status, 0, created.stderr);
  return { ...seeded, sdkDesign: designRootOf(root) };
}

test('merging an SDK sketch writes merged-v2, keeps the v1 SDK data and frees the waiting product change', (t) => {
  const { designRoot, sdkDesign } = openSdkChange(t);
  const v1Part = join(sdkDesign, 'sdk', 'components', 'button', 'button.ts');
  const v1Merged = join(sdkDesign, 'sdk', 'merged.json');
  mkdirSync(join(v1Part, '..'), { recursive: true });
  writeFileSync(v1Part, 'export const v1 = true;\n');
  writeFileSync(v1Merged, '{\n  "components/button": { "hash": "v1", "variant": "a" }\n}\n');
  const identity = { designRoot: sdkDesign, product: 'sdk', sketch: 'components-button', write: writeFileMaking };
  writeFileSync(
    join(sketchDirOf(sdkDesign, 'sdk', 'components-button'), 'b', DIRECTION_ENTRY),
    readFileSync(join(sketchDirOf(sdkDesign, 'sdk', 'components-button'), 'b', DIRECTION_ENTRY), 'utf8').replace(
      ':host { display: block; }',
      ':host { display: block; } .sdk-pick-b { color: red; }',
    ),
  );

  assert.deepEqual(pickDirection({ ...identity, direction: 'b' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const mergedPart = join(sdkDesign, 'sdk', 'merged-v2', 'components', 'button', DIRECTION_ENTRY);
  assert.match(readFileSync(mergedPart, 'utf8'), /sdk-pick-b/u);
  assert.deepEqual(Object.keys(readJson(join(sdkDesign, 'sdk', 'merged-v2.json'))), ['components/button']);
  assert.equal(readJson(join(sdkDesign, 'sdk', 'merged-v2.json'))['components/button'].variant, 'b');
  assert.equal(readFileSync(v1Part, 'utf8'), 'export const v1 = true;\n');
  assert.equal(readFileSync(v1Merged, 'utf8'), '{\n  "components/button": { "hash": "v1", "variant": "a" }\n}\n');
  assert.ok(!existsSync(sketchDirOf(sdkDesign, 'sdk', 'components-button')));

  const change = readJson(join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'sketch.json'));
  assert.equal(change.waitsFor, undefined);
  assert.equal(change.sdkMerged.sketch, 'components-button');
  assert.equal(change.sdkMerged.target, 'components/button');
  assert.ok(!Number.isNaN(Date.parse(change.sdkMerged.at)), change.sdkMerged.at);
});

test('a pick and a note for product sdk land under the SDK design root, not the consumer root', async (t) => {
  const sdkRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sdk-root-')));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  const { project, designRoot, sdkDesign } = openSdkChange(t, sdkRoot);
  const { createServer } = await import('vite');
  const { sketchStore } = await import('../server/sketch-store.mts');
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    root: project,
    plugins: [sketchStore(project, sdkRoot)],
    server: { port: 7431, host: '127.0.0.1' },
  });
  t.after(() => server.close());
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  const post = (route, body) =>
    fetch(new URL(route, url), { method: 'POST', body: JSON.stringify(body) }).then((res) => res.json());
  const identity = { product: 'sdk', sketch: 'components-button' };

  assert.deepEqual(await post('api/pick', { ...identity, direction: 'b' }), { ok: true });
  assert.deepEqual(await post('api/note', { ...identity, direction: 'b', text: 'Etwas runder.' }), { ok: true });

  const sketchFile = join(sketchDirOf(sdkDesign, 'sdk', 'components-button'), 'sketch.json');
  assert.equal(readJson(sketchFile).direction.variant, 'b');
  assert.deepEqual(
    notesOf(sdkDesign, 'sdk').map(({ note }) => note.text),
    ['Etwas runder.'],
  );
  assert.ok(!existsSync(join(designRoot, 'sdk')));
});

test('a note written in the phone cell of direction b keeps its width, and wait lists it at phone', async (t) => {
  const { project, designRoot } = copyProject(t);
  const { createServer } = await import('vite');
  const { sketchStore } = await import('../server/sketch-store.mts');
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    root: project,
    plugins: [sketchStore(project)],
    server: { port: 7437, host: '127.0.0.1' },
  });
  t.after(() => server.close());
  await server.listen();
  const body = { product, sketch, direction: 'b', width: 'phone', text: 'Kopf schmaler.' };
  const posted = await fetch(new URL('api/note', server.resolvedUrls?.local[0]), {
    method: 'POST',
    body: JSON.stringify(body),
  }).then((res) => res.json());
  assert.deepEqual(posted, { ok: true });

  const [written] = notesOf(designRoot, product);
  assert.equal(written?.note.width, 'phone');
  const listed = run(project, 'wait', '--once');
  assert.ok(
    listed.stdout.includes(
      `Note tomflix/${sketch} r1 ${written?.id} direction b at phone folder ${join(designRoot, 'tomflix', 'sketches', sketch, 'b')} "Kopf schmaler."`,
    ),
    listed.stdout,
  );
});

test('an et- name in plain TypeScript text is no SDK use: only templates count', async (t) => {
  const { designRoot, part } = seedSdkPart(t);
  const { sdkComponentsOf } = await import('./part-lookup.mjs');
  writeFileSync(
    join(designRoot, product, part, DIRECTION_ENTRY),
    [
      "import { Component } from '@angular/core';",
      '',
      'const help = "Use et-button here";',
      '',
      "@Component({ selector: 'et-produktkachel', template: `<p>Hello</p>` })",
      'export default class Produktkachel {',
      '  help = help;',
      '}',
      '',
    ].join('\n'),
  );

  assert.deepEqual(sdkComponentsOf(designRoot, product, part), []);
});

test('wait hands out the SDK sketch work of the product and its change once the SDK change is merged', async (t) => {
  const { project, sdkDesign } = openSdkChange(t);
  const env = { STUDIO_V2_SDK: project };
  const sdkSketch = { product: 'sdk', sketch: 'components-button' };
  const id = addNote(sdkDesign, { direction: 'b' }, 'Etwas runder.', sdkSketch);
  const before = runWith(project, env, 'wait', '--product', product, '--once').stdout;
  assert.ok(before.includes(`Note sdk/components-button r1 ${id} direction b`), before);
  writeFileSync(
    join(notesDirOf(sdkDesign, 'sdk'), `${id}.json`),
    JSON.stringify({ ...readJson(join(notesDirOf(sdkDesign, 'sdk'), `${id}.json`)), addressed: { by: 'agent' } }),
  );

  const waiting = backgroundWait(t, project, env);
  await waiting.watching;
  const identity = { designRoot: sdkDesign, ...sdkSketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'b' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });

  const merged = join(sdkDesign, 'sdk', 'merged-v2', 'components', 'button', DIRECTION_ENTRY);
  const woke = await waiting.closed;
  assert.equal(woke.status, 0, woke.stderr || woke.stdout);
  const line = woke.stdout.split('\n').find((entry) => entry.includes('merged-v2 components/button'));
  assert.ok(line?.includes(`${product}/components-produktkachel`) && line.includes(merged), woke.stdout);
  assert.ok(!line.includes('waits for'), line);

  const once = runWith(project, env, 'wait', '--product', product, '--once');
  assert.equal(once.status, 0, once.stderr);
  assert.ok(once.stdout.split('\n').includes(line), once.stdout);

  const again = await backgroundWait(t, project, env).closed;
  assert.equal(again.status, 2, again.stderr || again.stdout);
  assert.ok(!again.stdout.includes('merged-v2'), again.stdout);

  const workOut = runWith(project, env, 'open', '--product', product)
    .stdout.split('\n')
    .find((entry) => entry.includes('mode work-out'));
  assert.ok(workOut?.includes('merged-v2 components/button') && !workOut.includes('waits for'), workOut);
});

test('wait hands out an SDK sketch note when the project path is stored through a symlink', (t) => {
  const { project, sdkDesign } = openSdkChange(t);
  const env = { STUDIO_V2_SDK: project };
  const id = addNote(sdkDesign, { direction: 'b' }, 'Etwas runder.', { product: 'sdk', sketch: 'components-button' });
  const file = join(sdkDesign, 'sdk', 'sketches', 'components-button', 'sketch.json');
  const link = project + '-link';
  symlinkSync(project, link);
  t.after(() => rmSync(link, { force: true }));
  writeFileSync(file, JSON.stringify({ ...readJson(file), sdkFor: { ...readJson(file).sdkFor, project: link } }));
  const waited = runWith(project, env, 'wait', '--product', product, '--once').stdout;
  assert.ok(waited.includes(`Note sdk/components-button r1 ${id} direction b`), waited);
});

test('ready --product sdk checks theme tokens against the asking product and types against the SDK root', async (t) => {
  const sdkRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sdk-root-')));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  const { project, designRoot, part, sdkDesign } = openSdkChange(t, sdkRoot);
  const theme = join(designRoot, product, 'foundations', 'palette');
  mkdirSync(theme, { recursive: true });
  cpSync(
    join(designRoot, product, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY),
    join(theme, DIRECTION_ENTRY),
  );
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ [part]: { variant: 'a' }, 'foundations/palette': { variant: 'a' } }),
  );
  const coreDesign = join(sdkRoot, 'node_modules', '@ethlete', 'core', 'design');
  mkdirSync(coreDesign, { recursive: true });
  writeFileSync(join(coreDesign, 'theme-css.js'), "export const themeCss = () => ':root { --et-tone-fill: red; }';\n");
  const productCore = join(project, 'node_modules', '@ethlete', 'core', 'design');
  mkdirSync(productCore, { recursive: true });
  writeFileSync(
    join(productCore, 'theme-css.js'),
    "export const themeCss = () => ':root { --et-theme-color-primary-solid: red; }';\n",
  );
  mkdirSync(join(sdkRoot, 'libs', 'components'), { recursive: true });
  writeFileSync(
    join(sdkRoot, 'libs', 'components', 'index.ts'),
    "export class ButtonComponent {}\nexport type SdkOnly = 'sdk';\n",
  );
  writeFileSync(
    join(sdkRoot, 'tsconfig.base.json'),
    JSON.stringify({ compilerOptions: { paths: { '@ethlete/components': ['libs/components/index.ts'] } } }),
  );
  const sketchDir = sketchDirOf(sdkDesign, 'sdk', 'components-button');
  const entry = join(sketchDir, 'a', DIRECTION_ENTRY);
  writeFileSync(
    entry,
    readFileSync(entry, 'utf8')
      .replace('{ ButtonComponent }', '{ ButtonComponent, type SdkOnly }')
      .replace(
        ':host { display: block; }',
        ':host { display: block; color: var(--et-theme-color-primary-solid); margin: var(--et-tone-fill); }',
      )
      .replace('class DirectionComponent {}', "class DirectionComponent {\n  marker: SdkOnly = 'sdk';\n}"),
  );
  const identity = { designRoot: sdkDesign, product: 'sdk', sketch: 'components-button', write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'a' }), { ok: true });
  const sketchFile = join(sketchDir, 'sketch.json');
  const json = readJson(sketchFile);
  writeFileSync(
    sketchFile,
    JSON.stringify({
      ...json,
      variantInfo: { ...json.variantInfo, a: { ...json.variantInfo.a, description: 'Runder.', cost: 'Klein.' } },
    }),
  );
  const ready = (env = {}) =>
    spawnSync(process.execPath, [script, 'ready', '--product', 'sdk', '--sketch', 'components-button'], {
      cwd: project,
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, STUDIO_V2_SDK: sdkRoot, ...env },
    });

  const refused = ready();
  assert.notEqual(refused.status, 0, refused.stdout);
  assert.match(refused.stderr, /--et-tone-fill/u);
  assert.doesNotMatch(refused.stderr, /--et-theme-color-primary-solid|Typfehler/u);

  writeFileSync(entry, readFileSync(entry, 'utf8').replace(' margin: var(--et-tone-fill);', ''));
  const passed = ready();
  assert.equal(passed.status, 0, passed.stderr);
  assert.equal(readJson(sketchFile).status, 'ready');

  const { recordStudioUrl, forgetStudioUrl } = await import('../server/cell-picture.mts');
  const { runningStudioOf } = await import('../server/running-studio.mts');
  const { createServer } = await import('node:net');
  const closed = createServer();
  await new Promise((done) => closed.listen(0, '127.0.0.1', done));
  const address = closed.address();
  await new Promise((done) => closed.close(done));
  recordStudioUrl(designRoot, address);
  t.after(() => forgetStudioUrl(designRoot));
  const registered = runningStudioOf(designRoot);
  const pictured = ready();
  assert.equal(pictured.status, 0, pictured.stderr);
  assert.match(pictured.stdout, /Picture of cell a|contact sheet/iu);
  assert.equal(readJson(sketchFile).status, 'ready');
  assert.deepEqual(runningStudioOf(designRoot), registered);

  const unpictured = ready({ PLAYWRIGHT_BROWSERS_PATH: join(project, 'missing-browsers') });
  assert.equal(unpictured.status, 1, unpictured.stdout + unpictured.stderr);
  assert.match(
    unpictured.stderr,
    /Ready refused because Studio could not check the drawing.*Executable doesn't exist/u,
  );
  assert.equal(readJson(sketchFile).status, 'in progress');
  assert.deepEqual(runningStudioOf(designRoot), registered);
});

test('describe --product sdk pictures the cell in the Studio that runs for the asking project', async (t) => {
  const sdkRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sdk-root-')));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  const { project, designRoot } = openSdkChange(t, sdkRoot);
  const { recordStudioUrl, forgetStudioUrl } = await import('../server/cell-picture.mts');
  const { createServer } = await import('node:net');
  const closed = createServer();
  await new Promise((done) => closed.listen(0, '127.0.0.1', done));
  const address = closed.address();
  await new Promise((done) => closed.close(done));
  recordStudioUrl(designRoot, address);
  t.after(() => forgetStudioUrl(designRoot));

  const described = runWith(
    project,
    { STUDIO_V2_SDK: sdkRoot },
    ...['describe', '--product', 'sdk', '--sketch', 'components-button', '--direction', 'a'],
    ...['--description', 'Runder.', '--cost', 'Klein.'],
  );
  assert.equal(described.status, 0, described.stderr);
  assert.doesNotMatch(described.stdout, /does not run/u);
  assert.match(described.stdout, /No picture of the cell/u);
});

function mergeSdkButton(t) {
  const sdkRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sdk-root-')));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  const opened = openSdkChange(t, sdkRoot);
  const identity = {
    designRoot: opened.sdkDesign,
    product: 'sdk',
    sketch: 'components-button',
    write: writeFileMaking,
  };
  assert.deepEqual(pickDirection({ ...identity, direction: 'b' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });
  return { ...opened, sdkRoot };
}

test('a pressed et-button: the SDK seed is the usable component and the sdkMerged line keeps its markup', (t) => {
  const sdkRoot = realpathSync(mkdtempSync(join(tmpdir(), 'studio-sdk-root-')));
  t.after(() => rmSync(sdkRoot, { recursive: true, force: true }));
  const { project, designRoot, part } = seedSdkPart(t);
  const types = join(project, 'node_modules', '@ethlete', 'components', 'types', 'ethlete-components.d.ts');
  writeFileSync(
    types,
    readFileSync(types, 'utf8').replace(
      '"disabled": {',
      '"pressed": {\n      "alias": "pressed";\n    };\n    "disabled": {',
    ),
  );
  const partFile = join(designRoot, product, part, DIRECTION_ENTRY);
  writeFileSync(
    partFile,
    readFileSync(partFile, 'utf8')
      .replace(
        '<button et-button [disabled]="soldOut()">In den Warenkorb</button>',
        '<button [pressed]="rated()" et-button type="button">Bewerten</button>',
      )
      .replace('soldOut = input(false);', 'rated = input(false);'),
  );
  mkdirSync(join(sdkRoot, '.ethlete', 'design', 'sdk'), { recursive: true });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const created = runWith(
    project,
    { STUDIO_V2_SDK: sdkRoot },
    ...['sdk-change', '--product', product, '--part', part, '--component', 'button'],
  );
  assert.equal(created.status, 0, created.stderr);
  const sdkDesign = designRootOf(sdkRoot);
  const seeded = readFileSync(join(sketchDirOf(sdkDesign, 'sdk', 'components-button'), 'b', DIRECTION_ENTRY), 'utf8');
  assert.match(seeded, /selector: '\[et-button\]'[\s\S]*export class SdkButton extends ButtonComponent/u);
  assert.match(seeded, /imports: \[SdkButton\]/u);

  const identity = { designRoot: sdkDesign, product: 'sdk', sketch: 'components-button', write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction: 'b' }), { ok: true });
  markReady(identity);
  assert.deepEqual(mergeSketch({ ...identity, isRed: () => false }), { ok: true });
  const line = runWith(project, { STUDIO_V2_SDK: sdkRoot }, 'open', '--product', product)
    .stdout.split('\n')
    .find((entry) => entry.includes('merged-v2 components/button'));

  assert.ok(
    line?.includes(
      "import { SdkButton } from '@design-sdk/components/button'; imports: [SdkButton] in place of ButtonComponent",
    ),
    line,
  );
  assert.ok(line.includes('<button et-button [pressed]="rated()" type="button">'), line);
  assert.ok(line.includes('inputs pressed, disabled'), line);
  assert.ok(!line.includes('<et-variant-sdk-'), line);
});

test('an after direction importing @design-sdk/components/<name> resolves in vite and passes the typecheck', async (t) => {
  const { project, designRoot, sdkRoot, sdkDesign } = mergeSdkButton(t);
  const after = join(sketchDirOf(designRoot, product, 'components-produktkachel'), 'a', DIRECTION_ENTRY);
  writeFileSync(
    after,
    readFileSync(after, 'utf8')
      .replace(
        "import { ButtonComponent, InputComponent } from '@ethlete/components';",
        "import { InputComponent } from '@ethlete/components';\nimport { SdkButton } from '@design-sdk/components/button';",
      )
      .replace('imports: [ButtonComponent, InputComponent]', 'imports: [SdkButton, InputComponent]'),
  );
  const env = { STUDIO_V2_PROJECT: project, STUDIO_V2_SDK: sdkRoot, STUDIO_V2_PORT: '7461' };
  const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });
  const merged = join(sdkDesign, 'sdk', 'merged-v2', 'components', 'button', DIRECTION_ENTRY);

  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: fileURLToPath(new URL('../vite.config.mts', import.meta.url)),
    logLevel: 'silent',
    server: { port: 7461, host: '127.0.0.1' },
  });
  t.after(() => server.close());
  const resolved = await server.environments.client.pluginContainer.resolveId('@design-sdk/components/button', after);
  assert.equal(resolved?.id, merged);

  const { typeErrorsOf } = await import('../server/sketch-typecheck.mts');
  assert.deepEqual([...typeErrorsOf([after])], []);
});

const BOUND_CHIPS_BOARD = `import { Component, signal } from '@angular/core';

@Component({
  selector: 'et-variant-tomflix-components-genre-chip-d',
  template: \`@for (genre of ['Drama']; track genre) {<button class="chip" (click)="selected.set(genre)">{{ genre }}</button>}\`,
})
export default class DirectionComponent {
  readonly selected = signal('');
}
`;

test('a merged board that binds component state points to an edit of it, never a sub-sketch', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'components/genre-chip';
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(join(partDir, DIRECTION_ENTRY), BOUND_CHIPS_BOARD);
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'd' } }));

  const lookup = run(project, 'lookup', '--product', product, 'genre-chip').stdout;
  assert.match(lookup, /genre-chip.*components\/genre-chip.*component state.*selected/u);
  assert.match(lookup, /edit --product tomflix --part components\/genre-chip and apply the note/u);
  assert.doesNotMatch(lookup, /create --parent/u);

  const refused = run(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'components',
    '--name',
    'genre-chip',
    '--parent',
    sketch,
  );
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /edit --product tomflix --part components\/genre-chip/u);
  assert.doesNotMatch(refused.stderr, /create --parent a sub-sketch/u);
});

test('a note that asks for a part of its own hands out create --parent before any round', (t) => {
  const { project, designRoot } = copyProject(t);
  const text = 'Die Suchkapsel bitte als eigenes Teil ausarbeiten, das wir überall wiederverwenden.';
  const noteLine = (id) =>
    succeeds(project, 'wait', '--once', '--product', product)
      .split('\n')
      .find((line) => line.startsWith(`Note ${product}/${sketch} r1 ${id} `)) ?? '';

  const unpicked = noteLine(addNote(designRoot, { direction: 'a' }, text));
  assert.match(unpicked, /becomes a sub-sketch/u);
  assert.doesNotMatch(unpicked, /create --product/u);

  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write: writeFileMaking }), {
    ok: true,
  });
  const id = addNote(designRoot, { direction: 'b' }, text);
  const line = noteLine(id);
  const create = `create --product ${product} --parent ${sketch} --layer <elements|components> --name <part name>`;
  assert.ok(line.includes(`lookup --product ${product} <part name>; when it prints missing`), line);
  assert.ok(line.includes(`${create} before any round`), line);
  assert.ok(line.includes(`addressed --product ${product} --sketch ${sketch} --note ${id} instead of the round`), line);

  succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'search-capsule',
    '--parent',
    sketch,
  );
});

test('the parent work-out after a discard invites no edit of a board-only part it draws', (t) => {
  const { project, designRoot } = copyProject(t);
  const part = 'components/genre-chip';
  mkdirSync(join(designRoot, product, part), { recursive: true });
  writeFileSync(join(designRoot, product, part, DIRECTION_ENTRY), BOUND_CHIPS_BOARD);
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'foundations/typography': {}, [part]: { variant: 'd' } }),
  );
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    'search-capsule',
    '--parent',
    sketch,
  );
  const reason = 'Ich will gar keine Kapsel, nur eine Lupe.';
  assert.deepEqual(discardSketch({ designRoot, product, sketch: 'elements-search-capsule', reason, write }), {
    ok: true,
  });

  const compact = succeeds(project, 'wait', '--once', '--product', product);
  assert.match(compact, /^0 merged parts with pieces: run lookup <name> for the import line$/mu);
  assert.doesNotMatch(compact, /a board only, no piece to import/u);

  const lines = succeeds(project, 'wait', '--once', '--product', product, '--verbose').split('\n');
  assert.ok(
    lines.includes(
      `  ${part}: a board only, no piece to import; if the parent draws it, keep that drawing and open no edit of ` +
        'it: only a user note asks for one; never a sub-sketch',
    ),
    lines.join('\n'),
  );
  const editLines = lines.filter((line) => line.includes(`edit --product ${product} --part ${part}`));
  assert.ok(editLines.length, lines.join('\n'));
  for (const line of editLines) assert.match(line, /only when a user note asks to reuse it, run edit/u);
});

test('create --parent finds the parent by part name, target or folder and hands out the import', (t) => {
  const { project, designRoot } = copyProject(t);
  const child = (parent, name) => [
    'create',
    '--product',
    product,
    '--layer',
    'elements',
    '--name',
    name,
    '--parent',
    parent,
  ];
  const write = writeFileMaking;
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'b', write }), { ok: true });
  const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  const json = JSON.parse(readFileSync(file, 'utf8'));
  json.target = 'elements/header';
  writeFileSync(file, JSON.stringify(json, null, 2));

  const missing = run(project, ...child('footer', 'play-button'));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No sketch tomflix\/footer/u);
  assert.ok(missing.stderr.includes(sketch));
  assert.doesNotMatch(missing.stderr, /picks a parent direction/u);

  const byTarget = succeeds(project, ...child('elements/header', 'play-button'));
  assert.ok(
    byTarget.includes(
      "add `import { PlayButton } from '@design/elements/play-button';`, put PlayButton in its imports and " +
        '<et-tomflix-play-button /> where the markup was.',
    ),
    byTarget,
  );
  assert.doesNotMatch(byTarget, /<et-variant-tomflix-elements-play-button-a|child's selector/u);
  assert.ok(
    byTarget.includes(
      `Cut a in ${join(sketchDirOf(designRoot, product, 'elements-play-button'), 'a', DIRECTION_ENTRY)} down`,
    ),
    byTarget,
  );
  succeeds(project, ...child('header', 'watchlist-button'));
  succeeds(project, ...child(sketch, 'share-button'));
  for (const name of ['play-button', 'watchlist-button', 'share-button'])
    assert.equal(
      JSON.parse(readFileSync(join(sketchDirOf(designRoot, product, `elements-${name}`), 'sketch.json'), 'utf8')).parent
        .sketch,
      sketch,
    );
});

test('a second wait prints the brief and rules it already told only with --verbose', (t) => {
  const { project } = copyProject(t);
  succeeds(project, 'create', '--product', product, '--layer', 'pages', '--name', 'home', '--brief', 'Startseite');
  const waitOnce = (...flags) => run(project, 'wait', '--once', '--product', product, ...flags).stdout;

  const first = waitOnce();
  const second = waitOnce();
  assert.match(first, /Brief of tomflix\/pages-home/u);
  assert.doesNotMatch(second, /Brief of tomflix\/pages-home/u);
  assert.match(second, /wait --verbose prints them again/u);
  assert.ok(second.length < first.length / 2, `${first}\n----\n${second}`);
  assert.match(waitOnce('--verbose'), /Brief of tomflix\/pages-home/u);
});

test('the picked direction of the first component starts spacing and typography from its values', (t) => {
  const { project, designRoot } = copyProject(t);
  rmSync(join(designRoot, product, 'merged.json'));
  succeeds(project, 'create', '--product', product, '--layer', 'components', '--name', 'poster-card');
  const dir = sketchDirOf(designRoot, product, 'components-poster-card');
  const entry = join(dir, 'b', DIRECTION_ENTRY);
  writeFileSync(
    entry,
    readFileSync(entry, 'utf8').replace(
      ':host { display: block;',
      ":host { display: block; --et-spacing: 0.5rem; --et-font-family: 'Fraunces', serif;",
    ),
  );
  const file = join(dir, 'sketch.json');
  writeFileSync(
    file,
    JSON.stringify({
      ...JSON.parse(readFileSync(file, 'utf8')),
      direction: { variant: 'b', decidedAt: new Date().toISOString() },
    }),
  );

  const waited = run(project, 'wait', '--once', '--product', product).stdout;
  for (const name of ['spacing', 'typography'])
    assert.match(waited, new RegExp(`create --product tomflix --layer foundations --name ${name} --directions a`, 'u'));
  assert.doesNotMatch(waited, /--name radius/u);

  succeeds(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'spacing', '--directions', 'a');
  succeeds(
    project,
    'create',
    '--product',
    product,
    '--layer',
    'foundations',
    '--name',
    'typography',
    '--directions',
    'a',
  );
  const seed = (name) =>
    readFileSync(join(sketchDirOf(designRoot, product, `foundations-${name}`), 'a', DIRECTION_ENTRY), 'utf8');
  assert.match(seed('spacing'), /--et-spacing: 0\.5rem;/u);
  assert.match(
    seed('typography'),
    /--et-font-family: 'Fraunces', serif; --et-font-family-heading: 'Fraunces', serif;/u,
  );
  assert.doesNotMatch(
    run(project, 'wait', '--once', '--product', product).stdout,
    /--layer foundations --name (spacing|typography)/u,
  );
});

test('the agent help gives the styling ladder: input, variable, product rule, headless', () => {
  for (const headless of [true, false]) {
    const help = helpOf(headless).replace(/\s+/gu, ' ');

    assert.match(
      help,
      /1\. an input .* 2\. a public --et-\* variable, set product-wide .* 3\. .* one product-wide rule on the SDK's public class .* @layer components, .* deviation from the SDK; 4\. headless, only when the anatomy is different\. Never use a !-utility, a --_et-\* private variable/u,
    );
  }
});
