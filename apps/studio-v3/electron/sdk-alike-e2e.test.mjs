import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

const pageOf = (html) => ({
  'pages/start/page.html': `<section data-section="probe" data-name="Probe" style="padding: 24px">${html}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});
const PRODUCTS = {
  tischlerei: {
    hasLabel: false,
    equal: ['touched=true', 'invalid=true', 'required=true'],
    html: `<et-form-field style="width: 180px"><et-select aria-label="Holz" placeholder="Holz"><et-select-option value="Eiche">Eiche</et-select-option><et-select-option value="Buche">Buche</et-select-option></et-select></et-form-field>`,
  },
  lagerleitstand: {
    hasLabel: true,
    equal: ['type=text'],
    html: '<et-form-field style="width: 320px"><et-label>Tor</et-label><et-input placeholder="A 12" /></et-form-field>',
  },
};

for (const [name, { html, hasLabel, equal }] of Object.entries(PRODUCTS))
  test(`${name}: Studio knows in the background which rows look like the one at rest`, async (t) => {
    const { output } = await openProduct(t, pageOf(html));
    const answers = () => [...output().matchAll(/sdk-alike (\{.*\})/gu)].map(([, json]) => JSON.parse(json));
    await waitFor(() => answers().length >= 2, 'the answers', 90_000);
    if (process.env['STUDIO_SHOT_DIR']) console.log(name, JSON.stringify(answers()));
    const rowsOf = (part) => Object.values(answers().find((answer) => answer.part.endsWith(part)).rows ?? {}).flat();
    const rows = answers().flatMap(({ part }) => rowsOf(part));
    assert.ok(!rows.includes(':focus-visible'), 'the focus is seen');
    assert.ok(
      answers().every((answer) => answer.rows),
      'every component has an answer',
    );
    assert.equal(rowsOf('form-field').includes('labelMode=floating-outside'), !hasLabel);
    for (const row of equal) assert.ok(rows.includes(row), `${row} looks like the row at rest`);
  });
