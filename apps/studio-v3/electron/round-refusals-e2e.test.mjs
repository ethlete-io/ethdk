import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';
import { startXvfb } from './xvfb-display.mjs';

const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const script = fileURLToPath(new URL('./fixtures/round-screen-run.mjs', import.meta.url));
const product = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));

const css = `
.nur-vorlesen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.mehr, .reiter-zwei { display: none; }
input:checked ~ .mehr { display: block; }
details:not([open]) .lang { display: none; }
.eng { width: 60px; overflow: hidden; white-space: nowrap; }
::ng-deep .et-form-field-label-area { font-size: 32px; line-height: 1 !important; }
.halb { height: 8px; overflow: hidden; }
`;

const componentOf = (id) => `import { Component } from '@angular/core';
import { FORM_FIELD_IMPORTS, INPUT_IMPORTS, TEXTAREA_IMPORTS } from '@ethlete/components';

@Component({
  selector: 'studio-design-${id}',
  templateUrl: './${id}.html',
  styleUrl: './${id}.css',
  host: { 'data-free-body': '' },
  imports: [FORM_FIELD_IMPORTS, INPUT_IMPORTS, TEXTAREA_IMPORTS],
})
export class Design {}
`;

const shop = `<section data-section="anfrage" data-name="Anfrage">
  <h2 class="sr-only">Anfrage an die Werkstatt stellen</h2>
  <form>
    <fieldset><legend class="nur-vorlesen">Art der Anfrage</legend><label><input type="radio" name="art">Reparatur</label></fieldset>
    <label><span class="sr-only">Deine Nachricht</span><input></label>
    <et-form-field size="lg"><et-label>Wie groß ist die Fläche?</et-label><et-input /></et-form-field>
  </form>
</section>
<section data-section="regal" data-name="Regal">
  <div><input type="checkbox" aria-label="Aufklappen"><span>Wasserkrug</span>
    <div class="mehr"><p data-only="phone" class="md:hidden">Fasst zwei Liter</p></div>
  </div>
  <details><summary>Pflege</summary><p class="lang max-md:hidden" data-only="desktop">Von Hand spülen</p></details>
  <div class="reiter-zwei"><p data-only="desktop" class="max-md:hidden">Lieferung in zwei Wochen</p></div>
  <p class="eng">Schalen aus eigener Glasur und eigenem Brand</p>
  <p data-only="phone" class="hidden">Abholung am Samstag</p>
  <p class="halb">Nur halb zu lesen</p>
</section>`;

const rows = Array.from(
  { length: 12 },
  (_, index) => `<li><span>Vorgang ${index + 1}</span><span data-only="desktop" class="hidden">offen</span></li>`,
).join('');

const tool = `<section data-section="liste" data-name="Liste">
  <h1 class="sr-only">Alle offenen Vorgänge der Abteilung</h1>
  <form><et-form-field><et-label>Zuständiges Team</et-label><et-textarea /></et-form-field></form>
  <details><summary>Vorgang 7</summary><dl class="lang md:hidden" data-only="phone"><dt>Team</dt><dd>Nord</dd></dl></details>
  <div class="reiter-zwei"><button data-only="phone" class="md:hidden">Zurück zur Liste</button></div>
  <ul>${rows}</ul>
</section>`;

const runOf = async (t, variants) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-round-refusals-'));
  await cp(product, dir, { recursive: true });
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
    [script, '--ozone-platform=x11', join(dir, '.ethlete', 'design', 'tomflix'), join(dir, 'shots'), specFile],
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
  [
    ...new Set(variant.findings.map(({ device, kind, element, text }) => `${kind} ${device} ${element} ${text}`)),
  ].sort();

test(
  'hidden labels, closed content and tight line boxes are no fault; cut and hidden still are, one line per cause',
  { timeout: 240_000 },
  async (t) => {
    const results = await runOf(t, [
      { id: 'werkstatt', html: shop, css, component: componentOf('werkstatt') },
      { id: 'vorgaenge', html: tool, css, component: componentOf('vorgaenge') },
    ]);

    assert.deepEqual(placesOf(results['werkstatt']), [
      'cut phone p.eng Schalen aus eigener Glasur und eigenem B',
      'cut phone p.halb Nur halb zu lesen',
      'only-mismatch phone p.hidden Abholung am Samstag',
    ]);
    assert.deepEqual(placesOf(results['vorgaenge']), ['only-mismatch desktop span.hidden offen']);

    const lines = renderedFindingLinesOf(results['vorgaenge'].findings);
    assert.equal(results['vorgaenge'].findings.length, 12);
    assert.equal(lines.length, 1, lines.join('\n'));
    assert.match(
      lines[0],
      /^Desktop, Abschnitt „liste“, span\.hidden: .*„offen“ \(12-mal gleich, hier die erste Stelle\)$/u,
    );
  },
);
