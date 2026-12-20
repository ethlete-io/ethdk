import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { APPEARANCES, APPEARANCE_VARS, appearanceOf } from './parts.mjs';
import { COMPONENT_FILE, IMPORTS_FILE, generatedOf, sdkPartHostsOf, sdkPartImportsOf } from './sdk-part-hosts.mjs';

const app = fileURLToPath(new URL('..', import.meta.url));
const workspace = fileURLToPath(new URL('../../..', import.meta.url));

const BADGE = {
  shape: 'content',
  host: 'et-badge',
  attrs: {},
  imports: 'BADGE_IMPORTS',
  inputs: { variant: { values: ['tonal', 'filled'], fallback: 'tonal' } },
  vars: [],
};

const rowSource = (kind, row) => `  ${kind}: ${JSON.stringify(row)},\n} as const satisfies`;

const compiles = async (kind, row) => {
  const cache = join(workspace, 'node_modules/.cache');
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, 'studio-v3-sdk-parts-'));
  try {
    await cp(join(app, 'src'), join(dir, 'src'), { recursive: true });
    const registryFile = join(dir, 'src/app/sdk-parts.ts');
    const registry = await readFile(registryFile, 'utf8');
    await writeFile(registryFile, registry.replace(/\n\} as const satisfies/u, `\n${rowSource(kind, row)}`));
    const rows = { ...SDK_PARTS, [kind]: row };
    const generated = await generatedOf(rows, await readFile(COMPONENT_FILE, 'utf8'));
    await writeFile(join(dir, 'src/app/free-section.component.ts'), generated.component);
    await writeFile(join(dir, 'src/app/sdk-part-imports.ts'), generated.imports);
    await writeFile(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        extends: join(app, 'tsconfig.json'),
        compilerOptions: { types: [], noEmit: true },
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

test('the generated host branches and imports match the registry', async () => {
  const generated = await generatedOf();
  assert.equal(
    await readFile(COMPONENT_FILE, 'utf8'),
    generated.component,
    'node apps/studio-v3/electron/sdk-part-hosts.mjs',
  );
  assert.equal(
    await readFile(IMPORTS_FILE, 'utf8'),
    generated.imports,
    'node apps/studio-v3/electron/sdk-part-hosts.mjs',
  );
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
  const after = sdkPartHostsOf({ ...SDK_PARTS, badge: BADGE });
  const branch = after.slice(before.length - 1, -1);
  assert.equal(after, `${before.slice(0, -1)}${branch}}`);
  assert.match(
    branch,
    /^@case \('badge'\) \{<et-badge \[attr\.data-part-id\]="part\.id" \[variant\]="part\.inputs\.variant"/u,
  );
  assert.match(
    branch,
    /etPart>\n<ng-container \*ngTemplateOutlet="nodesTpl; context: \{ \$implicit: node\.children \}" \/>\n<\/et-badge>\}$/u,
  );
  assert.match(sdkPartImportsOf({ ...SDK_PARTS, badge: BADGE }), /BADGE_IMPORTS, BUTTON_IMPORTS/u);
});

test(
  'a test-only row compiles against the real SDK component; a value the component does not take fails',
  { timeout: 180_000 },
  async () => {
    const good = await compiles('badge', BADGE);
    assert.equal(good.ok, true, good.out);
    const bad = await compiles('badge', {
      ...BADGE,
      inputs: { variant: { values: ['tonal', 'sparkly'], fallback: 'tonal' } },
    });
    assert.equal(bad.ok, false);
    assert.match(bad.out, /sparkly/u);
  },
);
