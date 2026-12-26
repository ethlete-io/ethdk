import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { BOTH, element, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

/** A `claude` that only acknowledges: a pick is told to the agent, and the rounds here are written by the test. */
const quietAgent = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-sdk-tags-agent-'));
  const [bin, script] = ['bin', 'script.json'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify([{ when: '', files: {}, say: 'Verstanden.' }]));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
};

const css = ':host { display: block; padding: 32px; }';
const menuOf = (list) =>
  `<div etMenu><button et-button etMenuTrigger type="button">Mehr</button><ng-template etMenuSurface><et-menu>@for (eins of ${list}(); track $index) {<a et-menu-item href="#">{{ eins.titel }}</a>}</et-menu></ng-template></div>`;
const PRODUCTS = {
  werkstatt: {
    section: { id: 'auftraege', name: 'Auftraege' },
    one: { id: 'auftrag', tag: 'article' },
    list: 'schritte',
    rows: ['Zuschnitt', 'Leimen', 'Abholung'],
    cards: [
      ['Eichentisch', 'Fertig am Freitag', 'tonal'],
      ['Wandregal', 'Wartet auf Holz', 'outline'],
    ],
  },
  verein: {
    section: { id: 'kurse', name: 'Kurse' },
    one: { id: 'kurs', tag: 'li' },
    list: 'zeiten',
    rows: ['Montag', 'Mittwoch'],
    cards: [
      ['Rudern', 'Am Bootshaus', 'filled'],
      ['Yoga', 'In der Halle', 'transparent'],
      ['Turnen', 'Ab sechs Jahren', 'tonal'],
    ],
  },
};
const SURFACE = 'button[et-button].los';
/** The split drops a class no css reads, so a picked button is told apart from the menu's trigger. */
const PICKED = 'button[et-button]:not([etmenutrigger])';

for (const [name, { section, one, list, rows, cards }] of Object.entries(PRODUCTS)) {
  test(
    `${name}: a section round and a component round with SDK tags are drawn, picked and stand on the page`,
    { timeout: 420_000 },
    async (t) => {
      await quietAgent(t);
      const app = await openProduct(t, {
        'pages/start/page.html': `<section studio-element-${section.id} data-section="${section.id}" data-name="${section.name}"></section>`,
        'pages/start/page.css': '',
        [`data/${list}.json`]: JSON.stringify({
          name: list,
          fields: { titel: 'Titel' },
          rows: rows.map((titel) => ({ titel })),
        }),
        ...element(section.id, { name: section.name, tag: 'section', html: `<h2>${section.name}</h2>`, css }),
      });
      const { page, product, canvas, shot, errors } = app;
      const row = (text) => page.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${text}"]`) });
      const frame = (id) => canvas().locator(`[data-frame-box="${id}"]`);
      const opensMenu = async (chosen) => {
        await showAll();
        if (chosen) await page.locator(`[data-chip="${chosen}"] [role="button"]`).click();
        const box = await openPrototype({ page, canvas: canvas() });
        const entries = box.locator('et-menu a');
        await box.locator('[etMenuTrigger]').first().click();
        await waitFor(async () => (await entries.count()) === rows.length, 'the menu lists its rows', 15_000).catch(
          told('menu'),
        );
        assert.deepEqual(
          (await entries.allTextContents()).map((text) => text.trim()),
          rows,
        );
        await page.waitForTimeout(500);
        await shot(`${name}-menu`);
        await entries.first().press('Escape');
        await waitFor(async () => (await entries.count()) === 0, 'the menu closes', 15_000);
        await leavePrototype({ page, canvas: canvas() });
      };
      const showAll = async () => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1000);
      };
      const picks = async (id) => {
        await showAll();
        await page.locator(`[data-chip="${id}"] [role="button"]`).click();
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      };
      const componentsWithButton = async () => {
        const found = [];
        for (const id of await readdir(join(product, 'components')).catch(() => []))
          if (/et-button/u.test(await readFile(join(product, `components/${id}/${id}.html`), 'utf8').catch(() => '')))
            found.push(id);
        return found;
      };
      const told = (what) => async (error) => {
        await shot(`${name}-error`);
        const text = await canvas().locator('body').innerText();
        throw new Error([what, error.message, text.slice(0, 800), ...errors.slice(0, 5)].join('\n'));
      };

      const cardsHtml = cards
        .map(
          ([title, text, variant]) =>
            `<${one.tag} class="${one.id}"><h3>${title}</h3><p>${text}</p><button et-button class="los" type="button" variant="${variant}">Ansehen</button>${menuOf(list)}</${one.tag}>`,
        )
        .join('');
      await writeRound(product, `${section.id}-round-1`, {
        a: {
          recommended: true,
          files: {
            html: `<h2>${section.name}</h2>${cardsHtml}`,
            css: `${css} .${one.id} { display: block; padding: 16px; }`,
          },
        },
        b: {
          files: { html: `<h2>${section.name}</h2><et-card variant="elevated">Alles auf einen Blick</et-card>`, css },
        },
      });
      await app.pick(section.name);
      await roundShown(app, { id: section.id, alternatives: ['a', 'b'], devices: BOTH }).catch(told('section round'));
      const drawn = frame(`section:${section.id}:r1:a:desktop`);
      assert.equal(await drawn.locator(SURFACE).count(), cards.length);
      assert.equal(await frame(`section:${section.id}:r1:b:desktop`).locator('et-card').count(), 1);
      await opensMenu(`section:${section.id}:r1:a:desktop`);
      await showAll();
      await shot(`${name}-section-round`);

      await picks(`section:${section.id}:r1:a:desktop`);
      await waitFor(
        async () => (await componentsWithButton()).length === 1,
        'the cards become one component',
        60_000,
      ).catch(told('pick'));
      const [component] = await componentsWithButton();
      const file = `components/${component}/${component}`;
      const { name: label } = JSON.parse(await readFile(join(product, `${file}.json`), 'utf8'));
      await row('Startseite').first().click();
      const uses = frame('page:desktop').locator(`[studio-component-${component}]`);
      await waitFor(async () => (await uses.locator(PICKED).count()) === cards.length, 'the page shows them').catch(
        told('page after the pick'),
      );
      const looks = await uses
        .locator(PICKED)
        .evaluateAll((all) => all.map((at) => at.dataset.variant ?? at.className));
      assert.equal(new Set(looks).size, cards.length, `each button has its own variant: ${looks}`);
      await opensMenu();
      await showAll();
      await shot(`${name}-section-picked`);

      const source = await readFile(join(product, `${file}.component.ts`), 'utf8');
      const markup = await readFile(join(product, `${file}.html`), 'utf8');
      const look = await readFile(join(product, `${file}.css`), 'utf8').catch(() => '');
      const round = `${file}-round-1`;
      const alternative = (id, html) => ({
        [`${round}/${id}.html`]: html,
        [`${round}/${id}.css`]: look,
        [`${round}/${id}.component.ts`]: source,
        [`${round}/${id}.json`]: JSON.stringify({ name: id, why: 'Weil.', recommended: id === 'karte' }),
      });
      await writeFiles(product, {
        [`components/${component}/changes.json`]: JSON.stringify({ asked: [component] }),
        ...alternative('karte', `<et-card class="neu" variant="elevated">${markup}</et-card>`),
        ...alternative('marke', `<et-badge class="neu">Neu</et-badge>${markup}`),
      });
      await componentRowsIn(page, label).first().click();
      const shown = `component:${component}:r1:karte:desktop`;
      for (const id of [shown, `component:${component}:r1:marke:desktop`])
        await waitFor(async () => (await frame(id).locator('.neu').count()) === cards.length, `${id} is drawn`).catch(
          told('component round'),
        );
      await opensMenu(shown);
      await showAll();
      await shot(`${name}-component-round`);

      await picks(shown);
      await waitFor(
        async () => /<et-card/u.test(await readFile(join(product, `${file}.html`), 'utf8')),
        'the component pick is written',
      ).catch(told('component pick'));
      await row('Startseite').first().click();
      await waitFor(
        async () => (await uses.locator(`et-card ${PICKED}`).count()) === cards.length,
        'the page shows the picked component',
      ).catch(told('page after the component pick'));
      await opensMenu();
      await showAll();
      await shot(`${name}-component-picked`);
      assert.deepEqual(errors, []);
    },
  );
}
