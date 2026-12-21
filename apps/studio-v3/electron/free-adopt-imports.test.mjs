import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';

test('the pick keeps a free variant relative imports working from the page folder and independent of its round folder', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-free-adopt-imports-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fileURLToPath(new URL('./fixtures/cases/test-3', import.meta.url)), dir, { recursive: true });
  const folder = join(dir, '.ethlete', 'design', 'tomflix');
  const start = join(folder, 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  const round = join(start, 'layouts-round-1');
  await cp(fileURLToPath(new URL('./fixtures/tomflix-free-round', import.meta.url)), round, { recursive: true });
  await mkdir(join(start, 'shared'), { recursive: true });
  await writeFile(join(start, 'shared', 'headline.ts'), "export const HEADLINE = 'Hallo';\n");
  await writeFile(
    join(round, 'helper.ts'),
    "import { HEADLINE } from '../shared/headline';\nexport const shout = () => HEADLINE.toUpperCase();\n",
  );
  await writeFile(
    join(round, 'kopfleiste.html'),
    '<header data-section="kopf"><h1>{{ title }}</h1><button et-button>Los</button></header>\n',
  );
  await startStateOf(folder);
  const scaffolded = await readFile(join(round, 'kopfleiste.component.ts'), 'utf8');
  await writeFile(
    join(round, 'kopfleiste.component.ts'),
    scaffolded
      .replace(
        'import { Component }',
        "import { HEADLINE } from '../shared/headline';\nimport { shout } from './helper';\nimport { Component }",
      )
      .replace(/\{\}\s*$/u, '{\n  protected readonly title = HEADLINE + shout();\n}\n'),
  );
  await startStateOf(folder);
  assert.match(
    await readFile(join(round, 'kopfleiste.component.ts'), 'utf8'),
    /from '\.\/helper'/u,
    'the scaffold keeps own imports in the round',
  );

  await adoptOption(folder, { step: 'startseite', round: 1, id: 'kopfleiste' });

  const adopted = await readFile(join(start, 'page.component.ts'), 'utf8');
  assert.match(adopted, /import \{ HEADLINE \} from '\.\/shared\/headline';/u);
  assert.match(adopted, /import \{ shout \} from '\.\/helper';/u);
  assert.equal(
    await readFile(join(start, 'helper.ts'), 'utf8'),
    "import { HEADLINE } from './shared/headline';\nexport const shout = () => HEADLINE.toUpperCase();\n",
  );
  await rm(round, { recursive: true, force: true });
  assert.deepEqual((await startStateOf(folder)).errors, []);
  assert.match(await readFile(join(start, 'page.component.ts'), 'utf8'), /from '\.\/helper'/u, 'the read keeps them');
});
