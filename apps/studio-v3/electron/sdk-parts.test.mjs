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
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf } from './sdk-part-inputs.mjs';
import { APPEARANCES, APPEARANCE_VARS, appearanceOf, partRecordsOf } from './parts.mjs';
import { instructionsOf } from './agent-process.mjs';
import { filledPromptOf } from './prompt-blocks.mjs';
import {
  COMPONENT_FILE,
  IMPORTS_FILE,
  generatedOf,
  sdkPartDocsOf,
  sdkPartHostsOf,
  sdkPartImportsOf,
  sdkPartRolesOf,
} from './sdk-part-hosts.mjs';
import { SDK_PART_DOCS_FILE, sdkPartsPromptOf } from './sdk-parts-prompt.mjs';

const app = fileURLToPath(new URL('..', import.meta.url));
const workspace = fileURLToPath(new URL('../../..', import.meta.url));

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
    const rows = { ...SDK_PARTS, [kind]: row };
    const generated = await generatedOf(rows, await readFile(COMPONENT_FILE, 'utf8'));
    await writeFile(join(dir, 'src/app/free-section.component.ts'), generated.component);
    await writeFile(join(dir, 'src/app/sdk-part-imports.ts'), generated.imports);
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

test('the generated host branches, imports and SDK inputs match the registry', async () => {
  const generated = await generatedOf();
  const hint = 'node apps/studio-v3/electron/sdk-part-hosts.mjs';
  assert.equal(await readFile(COMPONENT_FILE, 'utf8'), generated.component, hint);
  assert.equal(await readFile(IMPORTS_FILE, 'utf8'), generated.imports, hint);
  assert.equal(await readFile(SDK_PART_INPUTS_FILE, 'utf8'), generated.inputs, hint);
});

test('the committed part docs match the JSDoc of the registry components', async () => {
  assert.equal(await readFile(SDK_PART_DOCS_FILE, 'utf8'), (await generatedOf()).docs);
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

test('a test-only row is one more list item with the first JSDoc sentence of its component', async () => {
  const rows = { ...SDK_PARTS, pill: PILL };
  const docs = await sdkPartDocsOf(rows);
  const before = sdkPartsPromptOf(SDK_PARTS, await sdkPartDocsOf(SDK_PARTS)).split('\n');
  const after = sdkPartsPromptOf(rows, docs).split('\n');

  assert.equal(after.length, before.length + 1);
  assert.match(
    after.find((line) => line.startsWith('- `pill`')),
    /^- `pill` \(`et-badge`\): A small, non-interactive pill for a status word or a count - "Active", "Beta", "3 new"\./u,
  );
});

test('a prompt marker without a block, and a block without a marker, throw', () => {
  assert.equal(filledPromptOf('a\n<!-- block:x -->\nb', { x: () => 'X' }), 'a\nX\nb');
  assert.throws(() => filledPromptOf('<!-- block:y -->', {}), /block:y/u);
  assert.throws(() => filledPromptOf('text', { z: () => '' }), /without a marker: z/u);
});

test('part validation reads the registry: every row is a kind with its inputs and variables', () => {
  assert.deepEqual(Object.keys(APPEARANCES), Object.keys(SDK_PARTS));
  assert.deepEqual(APPEARANCES.button, {
    variant: ['filled', 'outline', 'tonal', 'transparent'],
    size: ['xs', 'sm', 'md', 'lg', 'xl'],
  });
  assert.deepEqual(APPEARANCE_VARS.card, ['--et-card-border-radius']);
  assert.deepEqual(appearanceOf('carousel', { itemSize: 'auto' }), { itemSize: 'auto' });
});

test('a new family is one registry row: one more branch, one more import, nothing else', () => {
  const before = sdkPartHostsOf(SDK_PARTS);
  const after = sdkPartHostsOf({ ...SDK_PARTS, pill: PILL });
  const branch = after.slice(before.length - 1, -1);
  assert.equal(after, `${before.slice(0, -1)}${branch}}`);
  assert.match(
    branch,
    /^@case \('pill'\) \{<et-badge \[attr\.data-part-id\]="part\.id" \[attr\.data-only\]="node\.only \?\? null" \[variant\]="part\.inputs\.variant"/u,
  );
  assert.match(
    branch,
    /etPart>\n<ng-container \*ngTemplateOutlet="nodesTpl; context: \{ \$implicit: node\.children, injector: inj \}; injector: inj" \/>\n<\/et-badge>\}$/u,
  );
  assert.match(
    sdkPartImportsOf({
      ...SDK_PARTS,
      key: { ...PILL, component: 'KbdComponent', host: 'et-kbd', imports: 'KBD_IMPORTS', inputs: {} },
    }),
    /BUTTON_IMPORTS, .*KBD_IMPORTS/u,
  );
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

test('a test-only row with a headless block adds one host branch and one role case per anywhere role', () => {
  const before = sdkPartHostsOf(SDK_PARTS);
  const after = sdkPartHostsOf({ ...SDK_PARTS, slider: SLIDER });
  const branch = after.slice(before.length - 1, -1);
  assert.equal(branch.match(/@if \(part\.tier === 'headless'\)/gu)?.length, 1);
  assert.match(branch, /<div etCarousel [^>]*data-part-tier="headless" etPart #partHost="etPart">/u);
  assert.match(branch, /@case \('slider\.track'\) \{<et-scrollable \[itemSize\]="part\.inputs\.itemSize"/u);
  assert.match(branch, /<div etCarouselItem>/u);
  assert.match(branch, /\} @else \{<et-carousel /u);
  const roles = sdkPartRolesOf({ ...SDK_PARTS, slider: SLIDER });
  assert.deepEqual(roles.match(/@case \('slider\.[a-z]+'\)/gu), ["@case ('slider.previous')", "@case ('slider.next')"]);
  assert.equal(sdkPartRolesOf({ button: SDK_PARTS.button }), '@switch (node.roleKey) {}');
  assert.match(sdkPartImportsOf(SDK_PARTS), /SCROLLABLE_DRAG_IMPORTS, SCROLLABLE_IMPORTS/u);
});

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

test('a trigger family is an SDK button that opens its links in the SDK menu or sheet, and the prompt says so', () => {
  const hosts = sdkPartHostsOf(SDK_PARTS);
  const branchOf = (kind) => hosts.slice(hosts.indexOf(`@case ('${kind}')`)).split('\n}\n@case')[0];
  const menu = branchOf('menu');
  assert.match(
    menu,
    /^@case \('menu'\) \{<div etMenu [^>]*etPart>\n@let split = TRIGGER_CHILDREN_OF\(node\.children\);/u,
  );
  assert.match(menu, /<button etMenuTrigger et-button type="button" tabindex="-1">[^\n]*split\.label/u);
  assert.match(
    menu,
    /<ng-template etMenuSurface><et-menu>@for \(link of split\.links; track \$index\) \{<a et-menu-item \[attr\.href\]="LINK_HREF_OF\(link\)" \(click\)="\$event\.preventDefault\(\)">/u,
  );
  const sheet = branchOf('navigation-sheet');
  assert.match(sheet, /<button \[etSheetTrigger\]="surface" et-button type="button"/u);
  assert.match(
    sheet,
    /<ng-template #surface><et-overlay-main><et-overlay-body><nav [^>]*>@for \(link of split\.links/u,
  );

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
