import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openWork } from '../agent/commands/work.mjs';
import { themeVarsFromCss } from './product-theme.mts';
import { installedSdkComponentOf, sdkFoundationsOf } from './sdk-override.mts';
import { withSdkComponents } from './sdk-components.mts';
import { mergeSketch } from './sketch-actions.mts';
import { markReady } from './sketch-ready.mts';
import type { PartSummary } from './sketch-store.mts';
import { partSource, sdkProject } from './sdk-use.fixture.mts';
import { sketchStore } from './sketch-store.mts';

const AGENT = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const BUTTON_METADATA = `
import { NgTemplateOutlet } from "@angular/common";
class SpinnerComponent {}
i0.ɵɵngDeclareClassMetadata({ minVersion: "12.0.0", ngImport: i0, type: ButtonComponent, decorators: [{ type: Component, args: [{
			selector: "[et-button]",
			template: \`<div class="et-button-contents"><ng-content /></div>\`,
			imports: [NgTemplateOutlet, SpinnerComponent],
			styles: ["@layer components{@property --et-button-gap{syntax:'*';inherits:false;initial-value:0}.et-button{--et-theme-color-primary-rgb: var( --et-color-primary-hover, var(--et-color-primary) );background:rgb(var(--et-theme-color-primary-rgb));gap:var(--et-button-gap);font-size:var(--et-button-icon-size, 1em)}}"]
		}] }] });
export { ButtonComponent, SpinnerComponent };
`;

const shop = () => {
  const project = sdkProject({
    'elements/kopfleiste': partSource(
      ['ButtonComponent', 'SelectComponent'],
      '<et-select /><button et-button variant="transparent" color="surface" data-et-action="opens:pages/suche">Suchen</button>',
    ),
    'foundations/colors': 'export const themes = { colorThemes: [] };',
  });
  const root = join(project.designRoot, '..', '..');
  writeFileSync(
    join(project.designRoot, 'config.json'),
    JSON.stringify({ products: { shop: { base: '@ethlete/components' } } }),
  );
  appendFileSync(
    join(root, 'node_modules', '@ethlete', 'components', 'fesm2022', 'ethlete-components.mjs'),
    BUTTON_METADATA,
  );

  return { ...project, root, sketchDir: join(project.designRoot, 'shop', 'sketches', 'components-button') };
};

const postPartNote = async (root: string, text: string) => {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(root)],
  });
  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));

  try {
    const response = await fetch(`http://127.0.0.1:${(http.address() as AddressInfo).port}/api/part-note`, {
      method: 'POST',
      body: JSON.stringify({ product: 'shop', part: 'components/button', text }),
    });

    return { status: response.status, reply: (await response.json()) as { ok: boolean; reason?: string } };
  } finally {
    http.close();
    await server.close();
  }
};

const agent = (root: string, reason: string) =>
  spawnSync(
    process.execPath,
    [AGENT, 'override', '--project', root, '--product', 'shop', '--component', 'button', '--reason', reason],
    {
      encoding: 'utf8',
    },
  );

// Tom (11.12.): "Notiz zum Part" on an inherited SDK component starts its override; the note's text is the reason.
test('POST /api/part-note on an inherited SDK component refuses an empty note and starts the override with a note', async () => {
  const { designRoot, root, sketchDir, remove } = shop();

  try {
    assert.deepEqual(await postPartNote(root, '  '), {
      status: 409,
      reply: { ok: false, reason: 'Der Grund fehlt: der Text der Notiz ist der Grund fürs Überschreiben.' },
    });
    assert.equal(existsSync(sketchDir), false);

    const started = await postPartNote(root, 'Kantiger');
    assert.equal(started.status, 200, JSON.stringify(started.reply));

    const json = JSON.parse(readFileSync(join(sketchDir, 'sketch.json'), 'utf8'));
    const [noteId] = json.change.notes;
    assert.deepEqual(json.change, {
      part: 'components/button',
      notes: [noteId],
      override: { className: 'ButtonComponent', reason: 'Kantiger', sdkVersion: '0.0.0' },
    });
    const note = JSON.parse(readFileSync(join(designRoot, 'shop', 'comments', `${noteId}.json`), 'utf8'));
    assert.equal(note.text, 'Kantiger');
    assert.equal(note.part, 'components/button');
    assert.deepEqual([note.addressed.by, note.addressed.reason], ['user', 'override']);

    const source = readFileSync(join(sketchDir, 'a', 'direction.component.ts'), 'utf8');
    assert.match(source, /export class SdkButton extends ButtonComponent \{\}/u);
    assert.match(source, /import \{ NgTemplateOutlet \} from '@angular\/common';/u);
    assert.match(source, /<button et-button data-et-action="opens:pages\/suche">Suchen<\/button>/u);
    assert.doesNotMatch(source, /SelectComponent/u, 'the scaffold imports only the SDK classes its markup uses');

    const work = [...(await openWork({ designRoot, product: 'shop' })).values()].map(({ detail }) => detail);
    assert.ok(
      work.some((line) => line.includes("overrides the SDK's ButtonComponent")),
      'openWork lists the open override sketch',
    );

    assert.equal((await postPartNote(root, 'Noch kantiger')).status, 200);
    assert.ok(
      readdirSync(join(designRoot, 'shop', 'comments'))
        .map((name) => JSON.parse(readFileSync(join(designRoot, 'shop', 'comments', name), 'utf8')))
        .some((written) => written.text === 'Noch kantiger' && written.sketch?.target === 'components/button'),
      'a later note belongs to the open override sketch',
    );
  } finally {
    remove();
  }
});

test('openWork lists an open note on an inherited SDK component with its override command', async () => {
  const { designRoot, remove } = shop();

  try {
    mkdirSync(join(designRoot, 'shop', 'comments'), { recursive: true });
    writeFileSync(
      join(designRoot, 'shop', 'comments', '20261211T120000Z-abcd.json'),
      JSON.stringify({ part: 'components/button', state: 'rest', size: 'fitted', text: 'Kantiger', createdAt: 'x' }),
    );

    const entry = (await openWork({ designRoot, product: 'shop' })).get(
      'inherited part note shop 20261211T120000Z-abcd',
    );
    assert.equal(entry?.next, 'override --product shop --component button --reason Kantiger');
  } finally {
    remove();
  }
});

// Tom (11.12.): the agent overrides only from the user's open note on that component, its text the reason.
test('the agent CLI refuses an override without a reason or without the note, and starts one from the note', () => {
  const { designRoot, root, sketchDir, remove } = shop();

  try {
    const empty = agent(root, '');
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /override needs --reason/u);

    const unasked = agent(root, 'Kantiger');
    assert.notEqual(unasked.status, 0);
    assert.match(unasked.stderr, /override refused: Ohne offene Notiz/u);
    assert.equal(existsSync(sketchDir), false);

    mkdirSync(join(designRoot, 'shop', 'comments'), { recursive: true });
    const noteFile = join(designRoot, 'shop', 'comments', '20261211T120000Z-abcd.json');
    writeFileSync(
      noteFile,
      JSON.stringify({ part: 'components/button', state: 'rest', size: 'fitted', text: 'Kantiger', createdAt: 'x' }),
    );

    const started = agent(root, 'Kantiger');
    assert.equal(started.status, 0, started.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(sketchDir, 'sketch.json'), 'utf8')).change.notes, [
      '20261211T120000Z-abcd',
    ]);
    assert.equal(JSON.parse(readFileSync(noteFile, 'utf8')).addressed.reason, 'override');
  } finally {
    remove();
  }
});

test('the installed SDK component brings its template, imports and styles, and names the foundations it reads', () => {
  const { root, remove } = shop();

  try {
    const copied = installedSdkComponentOf(root, 'ButtonComponent');
    assert.deepEqual(copied?.names, ['NgTemplateOutlet', 'SpinnerComponent']);
    assert.deepEqual(copied?.importLines, [
      "import { NgTemplateOutlet } from '@angular/common';",
      "import { SpinnerComponent } from '@ethlete/components';",
    ]);
    assert.deepEqual(sdkFoundationsOf(copied?.styles ?? '', 'button'), ['foundations/colors', 'foundations/tokens']);
    assert.equal(installedSdkComponentOf(root, 'SelectComponent'), null);
  } finally {
    remove();
  }
});

const readyOf = (designRoot: string) =>
  markReady({
    designRoot,
    product: 'shop',
    sketch: 'components-button',
    compileErrorOf: () => null,
    layoutOf: () => [],
    switchFailuresOf: () => [],
    typeErrorsOf: () => new Map<string, string>(),
    templateCheckOf: () => ({ errors: new Map<string, string[]>(), unusedImports: new Map<string, string[]>() }),
    themeVars: themeVarsFromCss(
      ':root { --et-color-primary: 0 0 0; --et-color-primary-hover: var(--et-color-primary); ' +
        '--et-theme-color-primary-rgb: var(--et-color-primary); }',
    ),
    write: writeFileSync,
  });

// B1557: every override scaffold was refused on the SDK styles it copies from the installed bundle.
test('ready takes the untouched override scaffold, refuses an own undefined token, and the merge shows the SDK diff', async () => {
  const { designRoot, root, sketchDir, remove } = shop();

  try {
    assert.equal((await postPartNote(root, 'Kantiger')).status, 200);
    const sketchFile = join(sketchDir, 'sketch.json');
    const sketchJson = readFileSync(sketchFile, 'utf8');
    const directionFile = join(sketchDir, 'a', 'direction.component.ts');
    const scaffold = readFileSync(directionFile, 'utf8');

    const untouched = readyOf(designRoot);
    assert.equal(untouched.ok, true, 'reason' in untouched ? untouched.reason : '');

    writeFileSync(sketchFile, sketchJson);
    writeFileSync(directionFile, scaffold.replace('gap: var(--et-button-gap)', 'gap:var(--et-button-nope)'));
    const nope = readyOf(designRoot);
    assert.equal(nope.ok, false);
    assert.match(
      'reason' in nope ? nope.reason : '',
      /--et-button-nope in .* ist im Theme des Produkts nicht definiert/u,
    );

    writeFileSync(directionFile, scaffold.replace('gap: var(--et-button-gap)', 'color:var(--et-color-primary)'));
    const misread = readyOf(designRoot);
    assert.equal(misread.ok, true);
    assert.match('hints' in misread ? misread.hints.join('\n') : '', /--et-color-primary in .* sind Farbkanäle/u);

    writeFileSync(directionFile, scaffold.replace('gap: var(--et-button-gap)', 'gap:0'));
    assert.equal(readyOf(designRoot).ok, true);
    assert.deepEqual(
      mergeSketch({
        designRoot,
        product: 'shop',
        sketch: 'components-button',
        isRed: () => false,
        write: writeFileSync,
      }),
      { ok: true },
    );
    assert.equal(
      JSON.parse(readFileSync(join(designRoot, 'shop', 'merged.json'), 'utf8'))['components/button'].override.className,
      'ButtonComponent',
    );

    const [button] = withSdkComponents([{ part: 'components/button' } as PartSummary], {
      designRoot,
      product: 'shop',
      look: { themes: [], scale: {} },
    });
    assert.deepEqual(button?.override, {
      className: 'ButtonComponent',
      reason: 'Kantiger',
      diff: ['- .et-button { gap: var(--et-button-gap) }', '+ .et-button { gap: 0 }'],
    });
  } finally {
    remove();
  }
});

test('the override scaffold has one declaration per line, and ready hints at an added declaration a later one overrides', async () => {
  const { designRoot, root, sketchDir, remove } = shop();

  try {
    assert.equal((await postPartNote(root, 'Kantiger')).status, 200);
    const directionFile = join(sketchDir, 'a', 'direction.component.ts');
    const scaffold = readFileSync(directionFile, 'utf8');
    assert.match(
      scaffold,
      /^ {2}\.et-button \{\n {4}--et-theme-color-primary-rgb: .*;\n {4}background: .*;\n {4}gap: var\(--et-button-gap\);$/mu,
    );

    writeFileSync(
      directionFile,
      scaffold.replace('--et-theme-color-primary-rgb:', 'gap: 0;\n    --et-theme-color-primary-rgb:'),
    );
    const shadowed = readyOf(designRoot);
    assert.equal(shadowed.ok, true);
    assert.match(
      ('hints' in shadowed ? shadowed.hints : [])?.join('\n') ?? '',
      /^Richtung a: `gap: 0` in \.et-button wirkt nicht, weil weiter unten in derselben Regel `gap: var\(--et-button-gap\)` steht\./mu,
    );
  } finally {
    remove();
  }
});

const agentRun = (root: string, args: string[]) =>
  spawnSync(process.execPath, [AGENT, ...args, '--project', root, '--product', 'shop'], { encoding: 'utf8' });

test('the override merge rewires every merged user to the override, never to both', async () => {
  const { designRoot, root, sketchDir, remove } = shop();
  const userFile = join(designRoot, 'shop', 'elements', 'kopfleiste', 'direction.component.ts');

  try {
    assert.equal((await postPartNote(root, 'Kantig')).status, 200);
    const directionFile = join(sketchDir, 'a', 'direction.component.ts');
    writeFileSync(
      directionFile,
      readFileSync(directionFile, 'utf8').replace(
        'gap: var(--et-button-gap);',
        'gap: var(--et-button-gap);\n    border-radius: 0;',
      ),
    );
    assert.equal(readyOf(designRoot).ok, true);
    assert.deepEqual(
      mergeSketch({
        designRoot,
        product: 'shop',
        sketch: 'components-button',
        isRed: () => false,
        write: writeFileSync,
      }),
      { ok: true },
    );

    const user = readFileSync(userFile, 'utf8');
    assert.match(user, /^import \{ SdkButton \} from '@design\/components\/button';$/mu);
    assert.match(user, /^import \{ SelectComponent \} from '@ethlete\/components';$/mu);
    assert.match(user, /imports: \[SdkButton, SelectComponent\]/u);
    assert.doesNotMatch(user, /ButtonComponent/u);

    const { handler: resolveId } = sketchStore(root).resolveId as {
      handler: (id: string, importer: string, options: { scan?: boolean }) => string | null;
    };
    const rendered = resolveId('@design/components/button', userFile, { scan: true }) ?? '';
    assert.equal(rendered, join(designRoot, 'shop', 'components', 'button', 'direction.component.ts'));
    const override = readFileSync(rendered, 'utf8');
    assert.match(override, /\.et-button \{[^}]*border-radius: 0/u);
    assert.match(override, /export class SdkButton extends ButtonComponent \{\}/u);
  } finally {
    remove();
  }
});

const mergedOverride = (designRoot: string) => {
  const overrideDir = join(designRoot, 'shop', 'components', 'button');
  mkdirSync(overrideDir, { recursive: true });
  writeFileSync(
    join(overrideDir, 'direction.component.ts'),
    [
      "import { Component } from '@angular/core';",
      "import { ButtonComponent } from '@ethlete/components';",
      "@Component({ selector: '[et-button]', template: '<ng-content />' })",
      'export class SdkButton extends ButtonComponent {}',
      '',
    ].join('\n'),
  );
  const mergedFile = join(designRoot, 'shop', 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({
      ...JSON.parse(readFileSync(mergedFile, 'utf8')),
      'components/button': { variant: 'a', override: { className: 'ButtonComponent', reason: 'x', sdkVersion: '' } },
    }),
  );
};

test('a later merge of a part that imports an overridden SDK class takes the override', () => {
  const { designRoot, remove } = shop();
  try {
    mergedOverride(designRoot);
    const sketchDir = join(designRoot, 'shop', 'sketches', 'elements-kopfleiste');
    mkdirSync(join(sketchDir, 'a'), { recursive: true });
    writeFileSync(
      join(sketchDir, 'a', 'direction.component.ts'),
      partSource(['ButtonComponent'], '<button et-button>Suchen</button>').replace(
        "selector: 'shop-part'",
        "selector: 'et-variant-shop-elements-kopfleiste-a'",
      ),
    );
    writeFileSync(
      join(sketchDir, 'sketch.json'),
      JSON.stringify({
        target: 'elements/kopfleiste',
        status: 'ready',
        mode: 'work-out',
        rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
        variantInfo: { a: { round: 'r1', note: '' } },
        change: { part: 'elements/kopfleiste', notes: [] },
      }),
    );

    const result = mergeSketch({
      designRoot,
      product: 'shop',
      sketch: 'elements-kopfleiste',
      isRed: () => false,
      write: writeFileSync,
    });
    assert.deepEqual(result, { ok: true });
    const merged = readFileSync(join(designRoot, 'shop', 'elements', 'kopfleiste', 'direction.component.ts'), 'utf8');
    assert.match(merged, /^import \{ SdkButton \} from '@design\/components\/button';$/mu);
    assert.match(merged, /imports: \[SdkButton\]/u);
    assert.doesNotMatch(merged, /ButtonComponent/u);
  } finally {
    remove();
  }
});

test('a sketch created after the override merge starts with the override piece, not the SDK class', () => {
  const { designRoot, root, remove } = shop();

  try {
    mergedOverride(designRoot);
    const typography = join(designRoot, 'shop', 'sketches', 'foundations-typography');
    mkdirSync(join(typography, 'a'), { recursive: true });
    writeFileSync(
      join(typography, 'sketch.json'),
      JSON.stringify({ target: 'foundations/typography', status: 'in progress' }),
    );
    const created = agentRun(root, ['create', '--layer', 'elements', '--name', 'suche']);
    assert.equal(created.status, 0, created.stderr);
    const fresh = readFileSync(
      join(designRoot, 'shop', 'sketches', 'elements-suche', 'a', 'direction.component.ts'),
      'utf8',
    );
    assert.match(fresh, /^import \{ SdkButton \} from '@design\/components\/button';$/mu);
    assert.match(fresh, /imports: \[SdkButton, InputComponent\]/u);
    assert.doesNotMatch(fresh, /ButtonComponent/u);
    assert.match(created.stdout, /shop overrides ButtonComponent: import \{ SdkButton \}/u);
  } finally {
    remove();
  }
});
