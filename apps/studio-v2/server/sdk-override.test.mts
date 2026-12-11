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
    writeFileSync(directionFile, scaffold.replace('gap:var(--et-button-gap)', 'gap:var(--et-button-nope)'));
    const nope = readyOf(designRoot);
    assert.equal(nope.ok, false);
    assert.match(
      'reason' in nope ? nope.reason : '',
      /--et-button-nope in .* ist im Theme des Produkts nicht definiert/u,
    );

    writeFileSync(directionFile, scaffold.replace('gap:var(--et-button-gap)', 'color:var(--et-color-primary)'));
    const misread = readyOf(designRoot);
    assert.match('reason' in misread ? misread.reason : '', /--et-color-primary in .* sind Farbkanäle/u);

    writeFileSync(directionFile, scaffold.replace('gap:var(--et-button-gap)', 'gap:0'));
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
