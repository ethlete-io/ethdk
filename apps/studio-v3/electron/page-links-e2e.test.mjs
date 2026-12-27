import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const [lager, tischlerei] = CASES;
/** `open` and `linked` are the old link before and after its page exists. */
const PRODUCTS = [
  {
    one: lager,
    place: 'offene-auftraege',
    at: 'data-section="auftraege"',
    open: '<a title="weg" href="#">',
    linked: '<a title="weg" href="#" data-page="schichten">',
  },
  {
    one: tischlerei,
    place: 'auftakt-ort',
    at: 'data-section="auftakt"',
    open: '<button type="button" title="weg" data-page="menschen">',
    linked: '<button type="button" title="weg" data-page="team">',
  },
];
const LATER = '<a title="spaeter" href="#">Mehr dazu</a>';

for (const { one, place, at, open, linked } of PRODUCTS)
  test(
    `${one.id}: links lead to the pages that exist, a new page connects the older ones`,
    { timeout: 420_000 },
    async (t) => {
      const placeLink = `<a title="ort" href="#${place}">Dorthin</a>`;
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-page-links-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const log = join(dir, 'turns.jsonl');
      Object.assign(process.env, { FAKE_AGENT_TURN_LOG: log, FAKE_AGENT_NAMES: '{"names":{},"same":[]}' });
      t.after(() => ['FAKE_AGENT_TURN_LOG', 'FAKE_AGENT_NAMES'].forEach((name) => delete process.env[name]));
      const [first, second] = one.pages;
      const header = `elements/${one.header.id}/${one.header.id}`;
      const studio = await studioOf(t, one, {
        prepare: async (product) => {
          const page = join(product, 'pages/start/layouts-round-1/seite.html');
          await writeFile(
            page,
            (await readFile(page, 'utf8'))
              .replace(at, `id="${place}" $&`)
              .replace('</nav>', `$&${placeLink}${open}Weiter</${open.slice(1).split(' ')[0]}>`),
          );
          await adoptOption(product, { change: { id: 'x', text: 'x' }, step: 'startseite', round: 1, id: 'seite' });
        },
      });
      const { page, product, button, read } = studio;
      const { undo, redo, undoOnce } = stepButtonsOf(page);
      const textAt = (path) => readFile(join(product, path), 'utf8').catch(() => '');
      const turns = () => readFile(log, 'utf8').catch(() => '');
      const idle = () => waitFor(async () => !(await button('Stoppen').isVisible()), 'the turn ends', 60_000);
      /** The turn after the pick of `name`: links the part at `path` as one direct change in `round`. */
      const connect = async ({ name, path, round, from, to, told = [] }) => {
        assert.ok((await read(`${path}.html`)).includes(from), `${path} holds the open link`);

        return {
          when: ['Links ohne Seite:', `${path}.html`, `„${name}“ übernommen.`, ...told],
          say: 'Übernommen.',
          files: {
            [`${round}/a.json`]: JSON.stringify({ name: 'Link gesetzt', why: 'Weil.', meets: [], direct: true }),
          },
          edits: {
            [`${round}/a.html`]: { of: `${path}.html`, from, to },
            [`${round}/a.css`]: { of: `${path}.css` },
            [`${round}/a.component.ts`]: { of: `${path}.component.ts` },
          },
        };
      };
      const turnOf = (wanted, extra) => {
        const turn = pageTurnOf({ ...wanted, html: wanted.html.replace('</section>', `${extra}</section>`) });
        const meets = { page: { name: wanted.name }, name: wanted.name, why: 'Weil.', meets: [wanted.wish] };
        for (const key of ['a', 'b'])
          turn.files[`pages/${wanted.id}/layouts-round-1/${key}.json`] = JSON.stringify({
            ...meets,
            recommended: key === 'a',
          });
        delete turn.files['start/brief.json'];

        return turn;
      };
      const linksHome = `<ul>@for (wort of ['Eins', 'Zwei']; track wort) {<li><a title="eintrag" href="#" data-page="start">{{ wort }}</a></li>}</ul>${LATER}`;

      const headerHtml = await read(`${header}.html`);
      // The split can draw the first link as a part of its own.
      const headerLinks = headerHtml.slice(headerHtml.indexOf('title="ort"'), headerHtml.indexOf(open) + open.length);
      await studio.script([
        await connect({
          name: first.name,
          path: header,
          round: `pages/start/${one.header.id}-round-1`,
          from: headerLinks,
          to: headerLinks.replace(`href="#${place}"`, '$& data-page="start"').replace(open, linked),
          told: [`#${place} auf ${first.id}`, `Seiten, zu denen kein Link führt: ${first.id} („${first.name}“).`],
        }),
        turnOf(first, linksHome),
      ]);
      const say = async (wanted) => {
        await studio.say(wanted.wish);
        await studio.shows('r1:a:desktop', wanted.text);
        await idle();
      };
      await say(first);
      assert.match(await turns(), /Seiten: start \(„Startseite“\)\./u, 'the request names the page that exists');
      await studio.take('r1:a');
      await studio.shows('page:desktop', first.text);
      await waitFor(
        async () => (await textAt(`${header}.html`)).includes(linked),
        'the older link leads to the new page',
        60_000,
      );
      await idle();
      await page.waitForTimeout(1_500);
      assert.ok(
        (await turns()).includes(`${first.id} („${first.name}“: ${first.wish})`),
        'the turn after the pick names it',
      );

      const newPage = `pages/${first.id}/page.json`;
      await undoOnce();
      assert.equal(await textAt(newPage), '', 'one step takes the page back');
      assert.ok((await read(`${header}.html`)).includes(open), 'and the link with it');
      await redo.click();
      await waitFor(async () => (await textAt(`${header}.html`)).includes(linked), 'the link is back', 30_000);
      await waitFor(() => textAt(newPage), 'with the page', 30_000);
      await waitFor(() => undo.isEnabled(), 'the step is done', 30_000);
      await studio.row(first.name).first().click();
      await studio.shows('page:desktop', first.text);

      const own = (await read(`pages/${first.id}/content.html`)).match(
        /studio-element-([\w-]+)[^>]*data-section="([\w-]+)"/u,
      );
      await studio.script([
        await connect({
          name: second.name,
          path: `elements/${own[1]}/${own[1]}`,
          round: `pages/${first.id}/${own[2]}-round-1`,
          from: 'title="spaeter" href="#"',
          to: `title="spaeter" href="#" data-page="${second.id}"`,
        }),
        turnOf(second, ''),
      ]);
      await say(second);
      await studio.take('r1:a');
      await waitFor(
        async () => (await textAt(`elements/${own[1]}/${own[1]}.html`)).includes(`data-page="${second.id}"`),
        'the second pick connects the page before',
        60_000,
      );
      await idle();
      await page.waitForTimeout(1_500);

      await studio.row('Startseite').first().click();
      await studio.box('page:desktop').locator(`[data-section="${one.header.id}"]`).waitFor({ timeout: 60_000 });
      await waitFor(
        async () => !(await studio.box('page:desktop').innerText()).includes(second.text),
        'the start page shows',
        60_000,
      );
      const canvas = page.frames().find((frame) => frame.url().includes('canvas.html'));
      const screen = await openPrototype({ page, canvas });
      const stands = async (text) =>
        waitFor(async () => (await screen.innerText()).includes(text), `the screen shows ${text}`, 15_000);
      const isGone = (text) =>
        waitFor(async () => !(await screen.innerText()).includes(text), `the screen leaves ${text}`, 15_000);
      const leadsToPlace = async (from) => {
        await screen.locator('[title=ort]').click();
        await isGone(first.text);
        await waitFor(
          async () => {
            const [box, spot] = [await screen.boundingBox(), await screen.locator(`[id="${place}"]`).boundingBox()];

            return spot && spot.y > box.y - 40 && spot.y < box.y + box.height;
          },
          `the place shows from ${from}`,
          15_000,
        );
        assert.notEqual(await screen.locator('[title=ort]').getAttribute('aria-current'), 'page');
      };
      await leadsToPlace('its own page');
      await screen.locator('[title=weg]').click();
      await stands(first.text);
      await leadsToPlace('another page');
      await page.keyboard.press('Alt+ArrowLeft');
      await stands(first.text);
      await screen.locator('[title=spaeter]').click();
      await stands(second.text);
      await page.keyboard.press('Alt+ArrowLeft');
      await stands(first.text);
      await studio.file('prototype');
      await screen.locator('[title=eintrag]').last().click();
      await isGone(first.text);
      await page.keyboard.press('Alt+ArrowLeft');
      await stands(first.text);
    },
  );
