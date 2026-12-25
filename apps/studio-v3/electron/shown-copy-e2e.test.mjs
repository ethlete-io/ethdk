import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const script = fileURLToPath(new URL('./fixtures/shown-copy-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/video-logo-project/', import.meta.url));

const PAGE = `<section data-section="kopf" class="grid gap-[37px]">
  <h1 class="font-heading">Werkstatt</h1>
  <button et-button type="button">Termin</button>
  <img src="assets/logo.svg" alt="" />
  <ul>@for (one of leistungen(); track one.titel) {<li>{{ one.titel }}</li>}</ul>
</section>
`;

test(
  'a page of the shown copy draws its SDK part, asset, data set, foundation and Tailwind class without the project',
  { timeout: 120_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-shown-copy-'));
    const [project, shown, shotDir] = ['project', 'shown', 'shots'].map((name) => join(dir, name));
    const product = join(project, '.ethlete', 'design', 'product-a');
    await cp(fixture, project, { recursive: true });
    await rm(join(product, 'pages'), { recursive: true, force: true });
    const round = join(product, 'pages', 'start', 'layouts-round-1');
    for (const folder of [shotDir, round, join(product, 'data')]) await mkdir(folder, { recursive: true });
    await writeFile(join(round, 'werkbank.html'), PAGE);
    await writeFile(join(round, 'werkbank.css'), '');
    await writeFile(
      join(round, 'werkbank.json'),
      JSON.stringify({ name: 'Werkbank', why: 'Klar.', recommended: true }),
    );
    await writeFile(
      join(product, 'data', 'leistungen.json'),
      JSON.stringify({
        name: 'Leistungen',
        source: 'Aushang',
        fields: { titel: 'Titel' },
        rows: [{ titel: 'Reparatur' }, { titel: 'Verleih' }],
      }),
    );
    const { child, server } = await startHeadlessElectron([script, project, shown, shotDir], {
      env: {
        STUDIO_V3_PORT: String(await freePort()),
        XDG_CONFIG_HOME: join(dir, 'config'),
        STUDIO_V3_PROJECT: undefined,
      },
    });
    t.after(async () => {
      child.kill('SIGKILL');
      server.kill('SIGTERM');
      await rm(dir, { recursive: true, force: true });
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    await new Promise((resolve) => child.once('exit', resolve));
    const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
    assert.ok(line, output);
    const { inProduct, inCopy, error } = JSON.parse(line.slice('RESULT '.length));
    assert.equal(error, undefined, error);
    console.log(`product ${inProduct.ms} ms, copy ${inCopy.ms} ms ${JSON.stringify(inCopy)}`);

    assert.ok(inCopy.look, JSON.stringify(inCopy));
    const { image, ...look } = inCopy.look;
    const { image: productImage, ...productLook } = inProduct.look;
    assert.deepEqual(look, productLook);
    assert.equal(look.gap, '37px');
    assert.deepEqual(look.rows, ['Reparatur', 'Verleih']);
    assert.match(look.button.classes, /\bet-button\b/u);
    assert.notEqual(look.button.radius, '0px');
    assert.ok(image.width > 0);
    assert.equal(image.width, productImage.width);
    assert.ok(image.src.includes(`${shown}/.ethlete/design/product-a/assets/logo.svg`), image.src);
  },
);
