import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { SDK_INPUT_LIST_FILE } from './sdk-input-list.mjs';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf } from './sdk-part-inputs.mjs';
import { APPEARANCE_VARS, appearanceOf, partRecordsOf } from './parts.mjs';
import { instructionsOf, pageInstructionsOf } from './agent-process.mjs';
import { workerPromptOf } from './layout-fan-out.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import { generatedOf } from './sdk-part-hosts.mjs';
import { expandStudioParts } from './studio-part-markup.mjs';
import { sdkPartsPromptOf } from './sdk-parts-prompt.mjs';

const app = fileURLToPath(new URL('..', import.meta.url));
const workspace = fileURLToPath(new URL('../../..', import.meta.url));

const VARIANT = { id: 'a', name: 'A', direction: 'x' };

const PILL = {
  component: 'BadgeComponent',
  shape: 'content',
  host: 'et-badge',
  attrs: {},
  imports: 'BADGE_IMPORTS',
  inputs: { variant: { values: ['tonal', 'filled'], fallback: 'tonal' } },
  vars: [],
};

const readFileSyncOf = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

const withEntry = (text, end, kind, value) => text.replace(end, `  ${kind}: ${JSON.stringify(value)},\n${end}`);

const childrenOfPart = (row, tier) => {
  if (tier) return Object.keys(row.headless.roles).map((name) => `<div studio-role="${name}">Eins</div>`);
  if (row.shape === 'trigger') return ['Mehr<a href="/a">A</a>'];

  return ['<span>Eins</span>'];
};

const expandedPartsOf = (kind, row) => {
  SDK_PARTS[kind] = row;
  try {
    return [undefined, ...(row.headless ? ['headless'] : [])].map((tier) => {
      const source = `<studio-part ref="x">${childrenOfPart(row, tier).join('')}</studio-part>`;
      const result = expandStudioParts(source, 'page.html', () => ({ kind, tier }));
      assert.equal(result.expanded, 1, source);

      return result;
    });
  } finally {
    delete SDK_PARTS[kind];
  }
};

const partComponentOf = (kind, row) => {
  const parts = expandedPartsOf(kind, row);
  const sdk = [...new Set([row.imports, row.headless?.imports ?? []].flat())];
  const studio = [
    ['SheetTriggerDirective', './app/sheet-trigger.directive'],
    ['StudioFrameBoxPipe', './canvas/studio-design'],
  ].filter(([name]) => parts.some((part) => part.studioImports.includes(name)));

  return [
    `import { Component, Pipe, PipeTransform } from '@angular/core';`,
    `import { ${sdk.join(', ')} } from '@ethlete/components';`,
    `import { FreePart } from './app/free-part';`,
    ...studio.map(([name, from]) => `import { ${name} } from '${from}';`),
    `@Pipe({ name: 'studioPart' })`,
    `class TestPartPipe implements PipeTransform {`,
    `  public transform(ref: string): Extract<FreePart, { kind: '${kind}' }> {`,
    `    throw new Error(ref);`,
    `  }`,
    `}`,
    `@Component({`,
    `  selector: 'studio-test-part',`,
    `  imports: [${[...sdk, ...studio.map(([name]) => name), 'TestPartPipe'].join(', ')}],`,
    `  template: ${JSON.stringify(parts.map((part) => part.html).join(''))},`,
    `})`,
    `export class TestPartComponent {}`,
  ].join('\n');
};

const compiles = async (kind, row) => {
  const cache = join(workspace, 'node_modules/.cache');
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, 'studio-v3-sdk-parts-'));
  try {
    await cp(join(app, 'src'), join(dir, 'src'), { recursive: true });
    const registryFile = join(dir, 'src/app/sdk-parts.ts');
    const family = { ...row, inputs: Object.fromEntries(Object.keys(row.inputs).map((name) => [name, {}])) };
    await writeFile(
      registryFile,
      withEntry(
        await readFile(registryFile, 'utf8'),
        '} as const satisfies Record<string, SdkPartFamily>;',
        kind,
        family,
      ),
    );
    const inputsFile = join(dir, 'src/app/sdk-parts/inputs.generated.ts');
    await writeFile(inputsFile, withEntry(await readFile(inputsFile, 'utf8'), '} as const;', kind, row.inputs));
    await writeFile(join(dir, 'src/test-part.component.ts'), partComponentOf(kind, row));
    await writeFile(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(app, 'tsconfig.json'),
        compilerOptions: { types: [], noEmit: true, allowImportingTsExtensions: true },
        files: (await readdir(join(dir, 'src'), { recursive: true }))
          .filter((file) => file.endsWith('.ts'))
          .map((file) => join('src', file)),
      }),
    );
    const ngc = join(workspace, 'node_modules/.bin/ngc');

    return await promisify(execFile)(ngc, ['-p', join(dir, 'tsconfig.json'), '--noEmit'], { cwd: workspace }).then(
      () => ({ ok: true, out: '' }),
      (error) => ({ ok: false, out: `${error.stdout}${error.stderr}` }),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test('the generated SDK inputs match the registry', async () => {
  const generated = await generatedOf();
  const hint = 'node apps/studio-v3/electron/sdk-part-hosts.mjs';
  assert.equal(await readFile(SDK_PART_INPUTS_FILE, 'utf8'), generated.inputs, hint);
});

test('input values and defaults are read from the SDK component, through its host directives too', async () => {
  const inputs = await sdkPartInputsOf({
    button: { component: 'ButtonComponent', inputs: { size: {} } },
    track: { component: 'ScrollableComponent', inputs: { itemSize: { about: { half: 'two' } } } },
  });

  assert.deepEqual(inputs.button.size, { values: ['xs', 'sm', 'md', 'lg', 'xl'], fallback: 'md' });
  assert.deepEqual(inputs.track.itemSize, {
    values: ['auto', 'same', 'half', 'third', 'quarter', 'full'],
    fallback: 'auto',
    about: { half: 'two' },
  });
  await assert.rejects(
    sdkPartInputsOf({ button: { component: 'ButtonComponent', inputs: { sparkle: {} } } }),
    /ButtonComponent\.sparkle is no input/u,
  );
  await assert.rejects(
    sdkPartInputsOf({ button: { component: 'ButtonComponent', inputs: { size: { about: { huge: 'x' } } } } }),
    /about names huge, not an SDK value/u,
  );
});

test('the prompt names every registry kind in one line, without inputs, values or variables', () => {
  const prompt = instructionsOf(false);

  assert.doesNotMatch(prompt, /<!-- block:/u);
  assert.doesNotMatch(readFileSyncOf('agent-prompt.md'), /"button" \| "card"/u);
  for (const [kind, row] of Object.entries(SDK_PARTS)) {
    const line = prompt.split('\n').find((candidate) => candidate.startsWith(`- \`${kind}\` (\`${row.host}\``));
    assert.ok(line, kind);
    assert.equal(line.replace(/\b(e\.g|i\.e)\./gu, '').match(/\.(?=\s|$)/gu)?.length, 1, line);
    for (const name of Object.keys(row.inputs)) assert.ok(!line.includes(`\`${name}\``), `${kind}.${name}`);
  }
  assert.ok(!prompt.includes('quarter (four cards fill the width)'));
  assert.match(prompt, /- `carousel` \(`et-carousel`, headless too\)/u);
});

test('a product on the SDK gets one example per kind and no record, tier or studio-part', () => {
  const prompt = instructionsOf(true);
  const examples = JSON.parse(readFileSyncOf('sdk-tag-examples.json'));

  for (const text of [prompt, pageInstructionsOf(true), workerPromptOf(VARIANT, [VARIANT], '/nonexistent', null, true)])
    assert.doesNotMatch(text, /studio-part|studio-role|parts\.json|appearance` as|headless too|<!-- /u);
  for (const [kind, { html }] of Object.entries(examples)) assert.equal(prompt.split(html).length, 2, kind);
  assert.match(prompt, /- button: .*`size` xs\|sm\|md\|lg\|xl/u);
});

test('a product without the SDK base keeps the records of its parts', () => {
  for (const text of [instructionsOf(false), pageInstructionsOf(false)]) {
    assert.match(text, /with its record in `parts\.json`/u);
    assert.doesNotMatch(text, /<!-- |These examples are all the docs/u);
  }
  assert.match(workerPromptOf(VARIANT, [VARIANT], '/nonexistent'), /The parts file holds/u);
});

test('the check names a wrong input, value or variable with the ones the part takes, and fills a missing input', () => {
  assert.throws(
    () => appearanceOf('scrollable', { itemSize: 'huge' }),
    /"itemSize" "huge" gibt es für scrollable nicht, erlaubt sind auto \(each card keeps its own width\), same, half \(two cards fill the width\).*; Standard auto/u,
  );
  assert.throws(
    () => appearanceOf('button', { colour: 'red' }),
    /"colour" gibt es für button nicht; button nimmt "variant": filled, outline, tonal, transparent; Standard filled; "size": .*"--et-button-border-radius": eine Länge/u,
  );
  assert.throws(() => appearanceOf('card', { '--et-nope': '0' }), /erlaubt sind --et-card-border-radius/u);
  assert.throws(() => appearanceOf('carousel', null), /braucht ein Objekt; carousel nimmt "itemSize"/u);
  assert.deepEqual(appearanceOf('button', {}), { variant: 'filled', size: 'md' });
  assert.deepEqual(appearanceOf('button', { size: 'lg' }), { variant: 'filled', size: 'lg' });
});

test('a wrong value of a new family is refused with the allowed ones', () => {
  assert.throws(
    () => appearanceOf('tabs', { variant: 'huge' }),
    /"variant" "huge" gibt es für tabs nicht, erlaubt sind primary, secondary.*; Standard secondary/u,
  );
  assert.throws(() => appearanceOf('avatar', { shape: 'star' }), /erlaubt sind circle, square/u);
  assert.deepEqual(appearanceOf('divider', {}), { orientation: 'horizontal' });
  assert.deepEqual(appearanceOf('chip', {}), {});
});

test('a prompt marker without a block, and a block without a marker, throw', () => {
  assert.equal(filledPromptOf('a\n<!-- block:x -->\nb', { x: () => 'X' }), 'a\nX\nb');
  assert.throws(() => filledPromptOf('<!-- block:y -->', {}), /block:y/u);
  assert.throws(() => filledPromptOf('text', { z: () => '' }), /without a marker: z/u);
});

test('part validation reads the registry: every row takes its variables', () => {
  assert.deepEqual(APPEARANCE_VARS.card, ['--et-card-border-radius']);
  assert.deepEqual(appearanceOf('carousel', { itemSize: 'auto' }), { itemSize: 'auto' });
});

test(
  'a test-only row compiles against the real SDK component; a value the component does not take fails',
  { timeout: 180_000 },
  async () => {
    const good = await compiles('pill', PILL);
    assert.equal(good.ok, true, good.out);
    const bad = await compiles('pill', {
      ...PILL,
      inputs: { variant: { values: ['tonal', 'sparkly'], fallback: 'tonal' } },
    });
    assert.equal(bad.ok, false);
    assert.match(bad.out, /sparkly/u);
  },
);

const SLIDER = { ...SDK_PARTS.carousel, component: 'CarouselComponent' };

test('a part record takes "tier": "headless" only for a kind whose row has a headless block', () => {
  const [record] = partRecordsOf(
    { parts: { k: { kind: 'carousel', tier: 'headless', appearance: { itemSize: 'full' } } } },
    null,
  );
  assert.equal(record.tier, 'headless');
  assert.throws(
    () =>
      partRecordsOf(
        { parts: { b: { kind: 'button', tier: 'headless', appearance: { variant: 'filled', size: 'md' } } } },
        null,
      ),
    /"tier" ist "headless" und nur bei carousel erlaubt/u,
  );
  assert.equal(
    partRecordsOf({ parts: { b: { kind: 'button', appearance: { variant: 'filled', size: 'md' } } } }, null)[0].tier,
    undefined,
  );
});

test(
  'a test-only row with a headless block compiles against the real SDK directives',
  { timeout: 180_000 },
  async () => {
    const result = await compiles('slider', SLIDER);
    assert.equal(result.ok, true, result.out);
  },
);

test('the prompt says a trigger family opens its links in the SDK menu or sheet', () => {
  const prompt = sdkPartsPromptOf();
  assert.match(prompt, /In `menu` and `navigation-sheet` every link `<a href>`/u);
  assert.match(prompt, /`navigation-sheet` opens a bottom sheet in the phone frame/u);
  assert.doesNotMatch(prompt.split('\n').find((line) => line.includes('every child is one card')) ?? '', /`menu`/u);
});

test('a test-only trigger row compiles against the real SDK menu and overlay', { timeout: 360_000 }, async () => {
  const menu = await compiles('menu2', SDK_PARTS.menu);
  assert.equal(menu.ok, true, menu.out);
  const sheet = await compiles('sheet2', SDK_PARTS['navigation-sheet']);
  assert.equal(sheet.ok, true, sheet.out);
});

test('the generated SDK input list matches the SDK sources and holds the settings no kind names', async () => {
  const committed = await readFile(SDK_INPUT_LIST_FILE, 'utf8');
  assert.equal(committed, (await generatedOf()).list, 'node apps/studio-v3/electron/sdk-part-hosts.mjs');

  const { scrollable, button } = JSON.parse(committed).parts;
  const inputs = scrollable.classes.ScrollableComponent.inputs;
  assert.deepEqual(
    { type: inputs.renderMasks.type, default: inputs.renderMasks.default },
    { type: 'boolean', default: true },
  );
  assert.equal(inputs.itemSize.perScreenSize, true);
  assert.ok(inputs.itemSize.values.includes('quarter'));
  assert.equal(inputs.renderMasks.perScreenSize, undefined);
  const buttons = scrollable.classes.ScrollableButtonsDirective.inputs.etScrollableButtons.fields;
  assert.equal(buttons.enabled.perScreenSize, true);
  assert.ok(buttons.position.values.includes('footer'));
  assert.ok(scrollable.variables.includes('--et-scrollable-buttons-offset'));
  assert.ok(button.classes.ButtonComponent.inputs.variant.values.includes('tonal'));
  assert.ok(button.classes.ButtonComponent.inputs.color, 'an input forwarded from a host directive');
});
