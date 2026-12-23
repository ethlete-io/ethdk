import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { onlyNodesOf } from './page.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';
import { startXvfb } from './xvfb-display.mjs';

const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const script = fileURLToPath(new URL('./fixtures/round-screen-run.mjs', import.meta.url));
const product = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const page = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));
const keepShots = process.env['STUDIO_V3_ROUND_ONLY_SHOTS'];

const html = await readFile(join(page, 'page.html'), 'utf8');
const css = await readFile(join(page, 'page.css'), 'utf8');

const VARIANTS = [
  { id: 'erklaert', html, css },
  { id: 'unerklaert', html: html.replace(/ data-only="[a-z]+"/gu, ''), css },
  { id: 'leiste-leckt', html, css: `${css}\n.leiste { display: flex; }` },
];

const runOf = async (t, variants) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-round-only-'));
  await cp(product, dir, { recursive: true });
  const shotDir = keepShots ?? join(dir, 'shots');
  const specFile = join(dir, 'spec.json');
  await writeFile(specFile, JSON.stringify({ variants }));
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
    STUDIO_V3_PORT: String(await freePort()),
    XDG_CONFIG_HOME: join(dir, 'config'),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawn(
    electronBin,
    [script, '--ozone-platform=x11', join(dir, '.ethlete', 'design', 'tomflix'), shotDir, specFile],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  );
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
  const result = JSON.parse(line.slice('RESULT '.length));
  assert.equal(result.error, undefined, result.error);

  return Object.fromEntries(result.map((variant) => [variant.id, variant]));
};

const placesOf = (variant) =>
  variant.findings.map(({ device, kind, sectionId, element }) => `${kind} ${device} ${sectionId} ${element}`).sort();

test(
  'a node shown on one device only must declare data-only, and the render holds both frames to the declaration',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, VARIANTS);

    assert.deepEqual(placesOf(results['erklaert']), [], 'every device-only node is declared and the render agrees');
    assert.deepEqual(
      results['erklaert'].only,
      onlyNodesOf(html),
      'the render lists the declared nodes as the source does',
    );
    assert.deepEqual(results['unerklaert'].only, { phone: [], desktop: [] });

    assert.deepEqual(placesOf(results['unerklaert']), [
      'only-undeclared desktop finden form.suche.suche--inhalt',
      'only-undeclared desktop leiste nav.leiste',
      'only-undeclared phone buehne aside.buehne-tipp',
      'only-undeclared phone kopfzeile form.suche.suche--kopf',
      'only-undeclared phone kopfzeile nav.top-nav',
    ]);
    const bar = results['unerklaert'].findings.find(({ sectionId }) => sectionId === 'leiste');
    assert.match(
      renderedFindingLinesOf([bar])[0],
      /^Desktop, Abschnitt „leiste“, nav\.leiste: fehlt hier.*data-only="phone"/u,
    );

    assert.deepEqual(placesOf(results['leiste-leckt']), ['only-mismatch desktop leiste nav.leiste']);
    assert.match(
      renderedFindingLinesOf(results['leiste-leckt'].findings)[0],
      /^Desktop, Abschnitt „leiste“, nav\.leiste: steht mit data-only nur auf Mobil, erscheint aber hier/u,
    );
  },
);

const ROW_CSS = `
.stueck { flex: none; width: 220px; min-height: 140px; }
@media (max-width: 720px) {
  .nebensache, .daneben { display: none; }
}
`;

const rowPageOf = (section, items) => ({
  css: ROW_CSS,
  html: `<section data-section="${section}" data-name="${section}">
  <et-scrollable etScrollableButtons>${items.map((item) => `<article class="stueck"><h3>${item}</h3></article>`).join('')}</et-scrollable>
</section>
<section data-section="weiteres" data-name="Weiteres">
  <et-scrollable><article class="stueck"><h3>${items[0]}</h3><div class="nebensache"><h4>Hinweis</h4><p>Nur breite Bildschirme zeigen ihn.</p></div></article></et-scrollable>
  <et-scrollable class="daneben"><article class="stueck"><h3>${items[1]}</h3><p>Gleich daneben.</p></article></et-scrollable>
</section>`,
});

test(
  'what an SDK component hides by its own state is not judged, what the page hides inside and around it is',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, [
      { id: 'eisenwaren', ...rowPageOf('angebote', ['Hammer', 'Zange', 'Säge']) },
      { id: 'ruderverein', ...rowPageOf('kurse', ['Anfänger', 'Jugend', 'Rennboot', 'Wanderfahrt']) },
    ]);

    for (const id of ['eisenwaren', 'ruderverein']) {
      assert.deepEqual(
        placesOf(results[id]),
        [
          'only-undeclared phone weiteres div.nebensache (Teil et-scrollable)',
          'only-undeclared phone weiteres et-scrollable.daneben (Teil et-scrollable)',
        ],
        id,
      );
    }
  },
);
