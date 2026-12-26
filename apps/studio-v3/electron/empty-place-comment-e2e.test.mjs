import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const shotDir = process.env['STUDIO_V3_COMMENT_SHOTS'];

const CASES = [
  {
    id: 'hofladen',
    css: 'body { margin: 0; background: rgb(250, 244, 232); color: rgb(38, 30, 24); font-family: Georgia, serif; } .oben { padding: 40px; font-size: 30px; } .unten { margin-top: 360px; padding: 40px; background: rgb(60, 48, 38); color: white; }',
    start: [
      ['header', 'oben', 'Hofladen Grün'],
      ['footer', 'unten', 'Täglich ab acht Uhr'],
    ],
    further: [
      ['section', 'kisten', 'Unsere Kisten'],
      ['section', 'liefern', 'Lieferung am Freitag'],
    ],
  },
  {
    id: 'leitstand',
    css: 'body { margin: 0; background: rgb(12, 18, 32); color: rgb(200, 220, 255); font-family: Arial, sans-serif; } .leiste { height: 60px; background: rgb(30, 44, 80); } .tafel { margin: 320px 48px 80px; height: 300px; border: 1px solid rgb(70, 100, 160); } .fuss { height: 50px; }',
    start: [
      ['nav', 'leiste', 'Schicht 2'],
      ['main', 'tafel', 'Alle Linien laufen'],
      ['footer', 'fuss', 'Stand 14:05'],
    ],
    further: [
      ['section', 'offen', 'Störungen'],
      ['section', 'archiv', 'Keine im Archiv'],
    ],
  },
];

const htmlOf = (sections) =>
  sections
    .map(([tag, name, text]) => `<${tag} class="${name}" data-section="${name}" data-name="${name}">${text}</${tag}>`)
    .join('\n');

const FURTHER_CSS = 'section { padding: 32px; font-size: 24px; } section + section { margin-top: 300px; }';

const roundFilesOf = ({ pageId, sections, css, source, more = {} }) =>
  Object.fromEntries(
    ['Weit', 'Eng'].flatMap((name, index) => {
      const path = `pages/${pageId}/layouts-round-1/${name.toLowerCase()}`;

      return [
        [`${path}.html`, htmlOf(sections)],
        [`${path}.css`, css],
        [`${path}.component.ts`, source],
        [`${path}.json`, JSON.stringify({ name, why: `Aufbau ${name}.`, recommended: !index, ...more })],
      ];
    }),
  );

const OPEN_WISH = 'Alles sehen, was es gibt';

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-empty-place-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  for (const path of ['pages', 'elements', 'components', 'comments'])
    await rm(join(product, path), { recursive: true, force: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  for (const path of ['adopted.json', 'agent-sessions.json']) await rm(join(product, 'start', path), { force: true });
  await writeFile(
    join(product, 'start/brief.json'),
    JSON.stringify({ idea: one.id, wishes: [{ text: OPEN_WISH, met: false }] }),
  );
  await mkdir(join(product, 'pages/start/layouts-round-1'), { recursive: true });
  const round = { pageId: 'start', sections: one.start, css: one.css, source: 'export class Seite {}' };
  for (const [file, content] of Object.entries(roundFilesOf(round))) await writeFile(join(product, file), content);

  const bin = join(dir, 'bin');
  const log = join(dir, 'turns.log');
  const script = join(dir, 'script.json');
  const further = {
    pageId: 'sammlung',
    sections: one.further,
    css: FURTHER_CSS,
    source: 'export class Inhalt {}',
    more: { page: { name: 'Sammlung' } },
  };
  await writeFile(script, JSON.stringify([{ said: OPEN_WISH, files: roundFilesOf(further), say: 'Zwei Aufbauten.' }]));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_TURN_LOG: log,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));

  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = await waitFor(
    async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
    'the canvas',
  );
  const pinOf = (text) => page.locator(`[data-pin][title="${text}"]`);
  const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
  const shows = async (id) => {
    await waitFor(() => canvas.locator(`[data-frame-id="${id}:desktop"][data-ready]`).count(), `${id} paints`);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_000);
  };
  const shot = async (name) => {
    if (!shotDir) return;
    await mkdir(shotDir, { recursive: true });
    await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
  };

  return {
    page,
    product,
    canvas,
    pinOf,
    field,
    shows,
    shot,
    turns: () => readFile(log, 'utf8').catch(() => ''),
    commentOnGap: async (id, text, sections = one.start) => {
      const [above, below] = await Promise.all(
        [0, 1].map((index) =>
          canvas
            .locator(`[data-frame-box="${id}:desktop"] [data-section="${sections[index][1]}"]`)
            .first()
            .boundingBox(),
        ),
      );
      const at = { x: above.x + above.width / 3, y: (above.y + above.height + below.y) / 2 };
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x, at.y);
      await field.fill(text);
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await pinOf(text).waitFor({ timeout: 10_000 });
      const pin = await pinOf(text).boundingBox();
      assert.ok(Math.abs(pin.x - at.x) <= 2, `pin at ${pin.x}, clicked ${at.x}`);
      assert.ok(Math.abs(pin.y + pin.height - at.y) <= 2, `pin tip at ${pin.y + pin.height}, clicked ${at.y}`);
    },
    pick: async (id) => {
      await page.getByRole('button', { name: 'Bewegen (V)' }).click();
      await page.locator(`[data-chip="${id}:desktop"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await shows('page');
    },
  };
};

for (const one of CASES.slice(0, 1)) {
  test(
    `${one.id}: a comment on an empty place shows its pin, can be changed and is sent as one on the whole page`,
    { timeout: 420_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, pinOf, field, shot } = studio;
      const isTold = (line) =>
        waitFor(async () => (await studio.turns()).includes(line), `the agent reads ${line}`, 20_000);
      const send = async (name) => {
        await page.getByRole('button', { name: '1 Kommentar senden' }).click({ timeout: 20_000 });
        await waitFor(() => page.getByRole('button', { name: 'Senden', exact: true }).count(), 'the draft is sent');
        await shot(name);
      };

      await studio.shows('r1:weit');
      await studio.commentOnGap('r1:eng', 'Zu leer');
      await shot('1-round-draft');
      await pinOf('Zu leer').click();
      await field.fill('Viel zu leer');
      await page.getByRole('button', { name: 'Speichern' }).click();
      await pinOf('Viel zu leer').waitFor();
      await studio.commentOnGap('r1:weit', 'Falsch');
      await page.getByRole('button', { name: '2 Kommentare senden' }).waitFor();
      await pinOf('Falsch').click();
      await page.getByRole('button', { name: 'Löschen' }).click();
      await pinOf('Falsch').waitFor({ state: 'detached' });
      await send('2-round-sent');
      await isTold('Zu „Eng“ aus Runde 1, ganze Seite, Breite 1280, Punkt');
      assert.equal(await pinOf('Viel zu leer').getAttribute('data-draft'), null);

      await studio.commentOnGap('r1:eng', 'Bleibt stehen');
      await studio.pick('r1:weit');
      await page.getByText('Zu „Eng“ aus Runde 1: Bleibt stehen').waitFor({ timeout: 10_000 });
      await shot('3-target-gone');
      await page.getByRole('button', { name: 'Kommentar löschen' }).click();
      await page.getByText('Bleibt stehen').waitFor({ state: 'detached' });

      await studio.commentOnGap('page', 'Seite wirkt leer');
      await shot('4-page-draft');
      await send('5-page-sent');
      await isTold('Seite wirkt leer');
      assert.match(
        await studio.turns(),
        /Zu aktueller Stand „[^“]+“[^,]*, ganze Seite, Breite 1280, Punkt[^"]*Seite wirkt leer/u,
      );

      await page.locator('et-chat-panel').getByRole('button', { name: OPEN_WISH, exact: true }).click();
      await page.locator('.et-tree-node-label').filter({ hasText: 'Sammlung' }).first().click({ timeout: 30_000 });
      await studio.shows('r1:eng');
      await page
        .locator('[data-chip="r1:eng:desktop"] [role="button"]:not([aria-disabled])')
        .waitFor({ timeout: 60_000 });
      await studio.commentOnGap('r1:eng', 'Hier auch leer', one.further);
      await shot('6-further-draft');
      await send('7-further-sent');
      await isTold('Zu „Eng“ aus Runde 1, Seite sammlung, ganze Seite, Breite 1280, Punkt');
      assert.equal((await readdir(join(product, 'comments'))).length, 3);
    },
  );
}
