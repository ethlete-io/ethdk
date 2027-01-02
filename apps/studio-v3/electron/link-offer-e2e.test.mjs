import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';

const [lager, tischlerei] = CASES;
const PRODUCTS = [
  {
    one: lager,
    part: 'werkzeuge',
    name: 'Unser Dienst heute',
    link: '<a title="weg" href="#" data-page="schichten">Unser Dienst heute</a>',
  },
  {
    one: tischlerei,
    part: 'auftakt',
    name: 'Die Menschen der Werkstatt',
    link: '<button type="button" title="weg" data-page="team" aria-label="Die Menschen der Werkstatt">Mehr</button>',
  },
];

for (const { one, part, name, link } of PRODUCTS)
  test(`${one.id}: a link to a page still to come offers to build it`, { timeout: 420_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-link-offer-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const log = join(dir, 'turns.jsonl');
    Object.assign(process.env, { FAKE_AGENT_TURN_LOG: log, FAKE_AGENT_NAMES: '{"names":{},"same":[]}' });
    t.after(() => ['FAKE_AGENT_TURN_LOG', 'FAKE_AGENT_NAMES'].forEach((key) => delete process.env[key]));
    const [wanted] = one.pages;
    const studio = await studioOf(t, one, {
      prepare: async (product) => {
        const page = join(product, 'pages/start/layouts-round-1/seite.html');
        const html = await readFile(page, 'utf8');
        await writeFile(page, html.replace(/<\/h[12]>/u, `$&${link}<a title="leer" href="#">Leer</a>`));
        await adoptOption(product, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });
      },
    });
    const { page, button, file } = studio;
    await studio.box('page:desktop').locator(`[data-section="${one.header.id}"]`).waitFor({ timeout: 60_000 });
    const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
    const wish = `Baue, was „${name}“ zeigen soll.`;
    await studio.script([{ ...pageTurnOf(wanted), said: wish }]);
    const offer = page.locator('[data-page-offer]');
    const isGone = () => waitFor(async () => !(await offer.count()), 'the offer closes', 5_000);

    const phone = await openPrototype({ page, canvas }, 'phone');
    await phone.locator('[title=weg]').click();
    await offer.waitFor({ timeout: 10_000 });
    await file('offer-phone');
    const source = join(studio.product, `elements/${part}/${part}.html`);
    const pages = await page.evaluateHandle(() => window.ng.getComponent(document.querySelector('et-canvas')).pages());
    await writeFile(source, (await readFile(source, 'utf8')).replace('title="weg"', '$& lang="de"'));
    await waitFor(() => phone.locator('[title=weg][lang=de]').count(), 'the changed page', 20_000);
    await waitFor(
      () => page.evaluate((was) => window.ng.getComponent(document.querySelector('et-canvas')).pages() !== was, pages),
      'the new read of the product',
      20_000,
    );
    assert.equal(await offer.count(), 1, 'a new read of the product leaves the question open');
    const { width } = await phone.boundingBox();
    await page.getByRole('button', { name: 'Tablet', exact: true }).and(page.locator('button')).click();
    await waitFor(async () => (await phone.boundingBox()).width !== width, 'the other size', 5_000);
    assert.equal(await offer.count(), 1, 'another size leaves it open');
    await button('Nein').click();
    await isGone();
    const screen = await openPrototype({ page, canvas });
    await screen.locator('[title=leer]').click();
    await page.waitForTimeout(500);
    assert.equal(await offer.count(), 0, 'a link that means no page does nothing');

    await screen.locator('[title=weg]').focus();
    await page.keyboard.press('Enter');
    await offer.waitFor({ timeout: 10_000 });
    assert.match(await offer.innerText(), new RegExp(`^„${name}“ führt noch nirgendwohin\\. Jetzt bauen\\?`, 'u'));
    await page.keyboard.press('Escape');
    await isGone();
    assert.ok(await screen.locator('[title=weg]').isVisible(), 'the prototype goes on');
    await page.keyboard.press('Enter');
    await offer.waitFor({ timeout: 10_000 });
    await file('offer-desktop');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await isGone();
    await page.getByText(wish).first().waitFor({ timeout: 10_000 });
    await waitFor(async () => (await readFile(log, 'utf8').catch(() => '')).includes(wish), 'the wish arrives', 30_000);
    const turns = await readFile(log, 'utf8');
    assert.match(turns, /Gezeigt in Studio: Startseite › /u, 'with the place of the link');
    assert.match(turns, new RegExp(`data-page=\\\\*"${wanted.id}`, 'u'), 'and its page id');

    await waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn ends', 60_000);
    if (await canvas.locator('[data-screen]').count()) await leavePrototype({ page, canvas });
    await studio.shows('r1:a:desktop', wanted.text);
    const start = async () => {
      await studio.row('Startseite').first().click();
      await waitFor(
        async () => !(await studio.box('page:desktop').innerText()).includes(wanted.text),
        'the start page shows',
        60_000,
      );
    };
    await start();
    const waiting = await openPrototype({ page, canvas });
    await waiting.locator('[title=weg]').click();
    await offer.waitFor({ timeout: 10_000 });
    assert.match(await offer.innerText(), new RegExp(`^${wanted.name}: 2 Varianten stehen zur Wahl`, 'u'));
    await page.keyboard.press('Escape');
    await isGone();
    assert.ok(await waiting.locator('[title=weg]').isVisible(), 'the prototype stays open');
    const phoneWaiting = await openPrototype({ page, canvas }, 'phone');
    await phoneWaiting.locator('[title=weg]').click();
    await offer.waitFor({ timeout: 10_000 });
    await file('variants-offer-phone');
    const wide = await openPrototype({ page, canvas });
    await wide.locator('[title=weg]').click();
    await offer.waitFor({ timeout: 10_000 });
    await file('variants-offer-desktop');
    await offer.getByRole('button', { name: 'Varianten ansehen' }).click();
    await waitFor(
      async () => !(await canvas.locator('[data-screen]').count()),
      'the button leaves the prototype',
      10_000,
    );
    for (const variant of ['a', 'b']) await studio.shows(`r1:${variant}:desktop`, wanted.text);
    assert.equal(await offer.count(), 0, 'nothing to build: its variants wait');
    assert.deepEqual(await studio.chosen(), [wanted.name]);
    await page.waitForTimeout(1_000);
    await file('link-to-variants');
    await studio.take('r1:a');
    await studio.shows('page:desktop', wanted.text);
    await start();
    const built = await openPrototype({ page, canvas });
    await built.locator('[title=weg]').click();
    await waitFor(async () => (await built.innerText()).includes(wanted.text), 'the same link opens the page', 15_000);
    assert.equal(await offer.count(), 0);
  });
