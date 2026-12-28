import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';
import { openPrototype } from './fixtures/prototype.mjs';

const [lager, tischlerei] = CASES;
// `first` and `second` are sections the page reads nothing from: a variant without a class of its own fails on any other.
const PRODUCTS = [
  { one: lager, first: 'auftraege', second: 'einzelheit', name: 'Nach Halle filtern' },
  { one: tischlerei, first: 'fragen', second: 'leistungen', name: 'Aufmaß anfragen' },
];
const BEFORE = 'Zeig mir Varianten davon.';

const roundTurn = (section, text) => ({
  say: 'Zwei Wege gezeichnet.',
  files: Object.assign(
    {},
    ...['a', 'b'].map((key) =>
      alternativeOf(`pages/start/${section}-round-1`, key, { html: `<h2>${text} ${key}</h2>`, css: '' }),
    ),
  ),
});

for (const { one, first, second, name } of PRODUCTS)
  test(`${one.id}: the window leads to what its own message opened`, { timeout: 420_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-window-pointer-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const [log, firstGate, secondGate] = ['turns.jsonl', 'first', 'second'].map((file) => join(dir, file));
    Object.assign(process.env, { FAKE_AGENT_TURN_LOG: log, FAKE_AGENT_NAMES: '{"names":{},"same":[]}' });
    t.after(() => ['FAKE_AGENT_TURN_LOG', 'FAKE_AGENT_NAMES'].forEach((key) => delete process.env[key]));
    const studio = await studioOf(t, one, {
      prepare: async (product) => {
        const page = join(product, 'pages/start/layouts-round-1/seite.html');
        const html = await readFile(page, 'utf8');
        const control = `<button type="button" title="weg" data-page="spaeter">${name}</button>`;
        await writeFile(page, html.replace(/<\/h[12]>/u, `$&${control}`));
        await adoptOption(product, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });
      },
    });
    const { page, button } = studio;
    await studio.box('page:desktop').locator(`[data-section="${one.header.id}"]`).waitFor({ timeout: 60_000 });
    const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
    const wish = `Baue, was „${name}“ zeigen soll.`;
    await studio.script([
      { ...roundTurn(first, 'Vorher'), said: BEFORE, gate: firstGate },
      { ...roundTurn(second, 'Gemeint'), said: wish, gate: secondGate },
    ]);
    const hasTurn = (text) =>
      waitFor(
        async () => (await readFile(log, 'utf8').catch(() => '')).includes(text),
        `the agent has ${text}`,
        60_000,
      );
    await studio.say(BEFORE);
    await hasTurn(BEFORE);

    await openPrototype({ page, canvas });
    const opened = page.context().waitForEvent('page');
    await page.getByRole('button', { name: 'In eigenem Fenster', exact: true }).click();
    const window = await opened;
    const shown = await waitFor(
      () => window.frames().find((frame) => frame.url().includes('canvas.html')),
      'the canvas in the window',
      20_000,
    );
    await shown.locator('[title=weg]').click({ timeout: 30_000 });
    await window.getByRole('button', { name: 'Ja, bauen', exact: true }).click();
    const pointer = window.locator('[data-studio-pointer]');
    const says = async (word) => (await pointer.count()) > 0 && (await pointer.innerText()).includes(word);
    const leadsTo = () =>
      window.evaluate(() => {
        const { ng } = window.ng ? window : window.opener;

        return ng.getComponent(document.querySelector('et-canvas')).shownPointer()?.round;
      });
    await waitFor(() => says('im Chat'), 'the window leads to the chat', 10_000);
    await page.getByText(wish).first().waitFor({ timeout: 10_000 });

    await writeFile(firstGate, '');
    await hasTurn(wish);
    await window.waitForTimeout(2_000);
    assert.ok(await says('im Chat'), 'the end of the turn before is no answer');

    await writeFile(secondGate, '');
    await waitFor(() => says('Varianten'), 'the variants are there', 60_000);
    await waitFor(async () => !(await button('Stoppen').isVisible()), 'the work ends', 60_000);
    assert.equal((await leadsTo())?.targetId, second, 'the pointer leads to the round of its own message');
    await window.getByRole('button', { name: 'Zu den Varianten', exact: true }).click();
    await studio.shows(`section:${second}:r1:a:desktop`, 'Gemeint a');

    await studio.take(`section:${second}:r1:a`);
    await waitFor(async () => !(await pointer.count()), 'nothing of the message waits any more', 60_000);
    await window.waitForTimeout(1_000);
    assert.equal(await pointer.count(), 0, 'the other round does not bring it back');
  });
