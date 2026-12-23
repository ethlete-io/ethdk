import './fixtures/agent-free-path.mjs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const part = (dir, id, { name, tag, html, page }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: ':host { display: block; padding: 24px; }',
});

const fakeAgentTurns = async (t) => {
  const work = await mkdtemp(join(tmpdir(), 'studio-component-click-'));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  await writeFile(join(work, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(work, 'claude'), 0o755);
  const turns = join(work, 'turns.log');
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: `${work}${delimiter}${before.PATH}`,
    FAKE_AGENT_PROJECT: work,
    FAKE_AGENT_TURN_LOG: turns,
  });
  t.after(async () => {
    process.env = before;
    await rm(work, { recursive: true, force: true });
  });

  return turns;
};

const PRODUCTS = [
  {
    name: 'repair shop with a component in a component',
    files: {
      'pages/start/page.html': '<main studio-element-annahme data-section="annahme" data-name="Annahme"></main>',
      ...part('elements', 'annahme', {
        name: 'Annahme',
        tag: 'main',
        page: 'start',
        html: '<h1>Annahme</h1><div studio-component-auftrag></div><p>Bis 18 Uhr</p>',
      }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: '<h2>Kette gerissen</h2><p studio-component-stand></p>',
      }),
      ...part('components', 'stand', { name: 'Stand', tag: 'p', html: '<b>Bereit zur Abholung</b>' }),
    },
    section: { id: 'annahme', name: 'Annahme' },
    outside: 'Bis 18 Uhr',
    target: 'Bereit zur Abholung',
    chain: [
      { id: 'auftrag', label: 'Auftrag' },
      { id: 'stand', label: 'Stand' },
    ],
  },
  {
    name: 'choir with a component in a loop',
    files: {
      'pages/start/page.html': '<section studio-element-proben data-section="proben" data-name="Proben"></section>',
      ...part('elements', 'proben', {
        name: 'Proben',
        tag: 'section',
        page: 'start',
        html: `<h1>Proben</h1><ul>@for (tag of ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag', 'Feiertag', 'Ferien', 'Konzert']; track tag) {<li studio-component-abend>{{ tag }}</li>}</ul><p>Alle willkommen</p>`,
      }),
      ...part('components', 'abend', {
        name: 'Probenabend',
        tag: 'li',
        html: '<h2><ng-content /></h2><p>ab 19 Uhr</p>',
      }),
    },
    section: { id: 'proben', name: 'Proben' },
    outside: 'Alle willkommen',
    target: 'Mittwoch',
    chain: [{ id: 'abend', label: 'Probenabend · Mittwoch' }],
  },
];

for (const { name, files, section, outside, target, chain } of PRODUCTS) {
  test(
    `the ${name}: each click in the marked section marks one component further in, Escape one further out`,
    { timeout: 300_000 },
    async (t) => {
      const turns = await fakeAgentTurns(t);
      const { page, canvas } = await openProduct(t, files);
      const shot = (at) => shotDir && page.screenshot({ path: join(shotDir, `${name.split(' ')[0]}-${at}.png`) });
      const desktop = page.frameLocator('iframe').locator('[data-frame-id="page:desktop"][data-ready]');
      const words = desktop.getByText(target, { exact: true });
      await words.waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_500);
      const field = page.getByLabel('Nachricht an den Agent');
      const clickOn = async (text) => {
        const box = await desktop.getByText(text, { exact: true }).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      };
      const clickWhilePageRefreshes = async (text) => {
        await field.fill('Und etwas heller.');
        await canvas().evaluate(() => {
          const { postMessage } = MessagePort.prototype;
          window.answerIsHeld = false;
          MessagePort.prototype.postMessage = function (message, ...rest) {
            if (message.kind !== 'answer') return postMessage.call(this, message, ...rest);

            MessagePort.prototype.postMessage = postMessage;
            window.answerIsHeld = true;
            const release = ({ data }) => {
              if (data.kind !== 'content') return;
              this.removeEventListener('message', release);
              postMessage.call(this, message, ...rest);
            };
            this.addEventListener('message', release);
          };
        });
        await clickOn(text);
        await waitFor(() => canvas().evaluate(() => window.answerIsHeld), 'the canvas answers the click');
        await field.press('Enter');
      };
      const row = page.locator('nav[aria-label="Explorer"] [role="treeitem"][aria-selected="true"]');
      const contextIs = async (labels) => {
        const context = ['Startseite', section.name, ...labels].join(' › ');
        await page.getByText(`Im Kontext: ${context}`, { exact: true }).waitFor({ timeout: 20_000 });
        const label = row.locator('.et-tree-node-label').first();
        await waitFor(
          async () => (await label.innerText()).trim() === (labels.at(-1) ?? section.name),
          `the row of ${context}`,
        );
        await waitFor(
          () =>
            label.evaluate((element) => {
              const { top, bottom } = element.getBoundingClientRect();

              return top >= 0 && bottom <= innerHeight;
            }),
          'the row stands in view',
        );
      };
      const markIsAround = async (selector) => {
        const boxOf = (locator) => locator.first().boundingBox();
        await waitFor(async () => {
          const mark = await boxOf(desktop.locator('.outline-4'));
          const place = await boxOf(desktop.locator(selector).filter({ hasText: target }));

          return (
            !!mark && !!place && ['x', 'y', 'width', 'height'].every((key) => Math.abs(mark[key] - place[key]) < 2)
          );
        }, `the mark stands around ${selector}`);
      };

      await clickOn(target);
      await contextIs([]);
      await markIsAround(`[data-section="${section.id}"]`);
      await shot('1');
      for (const [index, { id, label }] of [...chain, chain.at(-1)].entries()) {
        await clickOn(target);
        await contextIs([label]);
        await markIsAround(`[studio-component-${id}]`);
        await shot(`${index + 2}`);
      }

      const wish = 'Bitte ruhiger.';
      const { id, label } = chain.at(-1);
      await field.fill(wish);
      await field.press('Enter');
      const told = `Gezeigt in Studio: Startseite › ${section.name} › ${label} (Komponente ${id}, Abschnitt ${section.id}).`;
      await waitFor(
        async () => (await readFile(turns, 'utf8').catch(() => '')).includes(told),
        'the agent is told both',
      );

      await page.locator('[data-canvas-header]').click();
      for (const above of chain.slice(0, -1).reverse()) {
        await page.keyboard.press('Escape');
        await contextIs([above.label]);
        await markIsAround(`[studio-component-${above.id}]`);
      }
      await page.keyboard.press('Escape');
      await contextIs([]);
      await clickOn(target);
      await contextIs([chain[0].label]);
      await clickOn(outside);
      await contextIs([]);
      await clickOn(target);
      await contextIs([chain[0].label]);
      await clickWhilePageRefreshes(outside);
      await contextIs([]);
      await page.locator('[data-canvas-header]').click();
      await page.keyboard.press('Escape');
      await waitFor(async () => (await desktop.locator('.outline-4').count()) === 0, 'nothing is marked');
    },
  );
}
