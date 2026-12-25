import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const WISHES = {
  component: 'Zeig mir zwei andere Fassungen.',
  section: 'Den ganzen Abschnitt bitte anders.',
};

const part = (dir, id, { name, tag, html, page }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: ':host { display: block; padding: 24px; }',
});

const alternatives = (at, both) =>
  Object.assign(
    {},
    ...both.map(([name, html], index) => {
      const id = name.toLowerCase();

      return {
        [`${at}/${id}.html`]: html,
        [`${at}/${id}.css`]: ':host { display: block; padding: 24px; } .neu { color: rgb(160 40 20); }',
        [`${at}/${id}.json`]: JSON.stringify({ name, why: 'Weil.', recommended: index === 0 }),
      };
    }),
  );

const PRODUCTS = [
  {
    name: 'repair shop',
    start: 'mark',
    files: {
      'pages/start/page.html':
        '<main studio-element-annahme data-section="annahme" data-name="Annahme"></main><section studio-element-abholung data-section="abholung" data-name="Abholung"></section>',
      ...part('elements', 'annahme', {
        name: 'Annahme',
        tag: 'main',
        page: 'start',
        html: '<h1>Annahme</h1><p>Bis 18 Uhr</p><div studio-component-auftrag></div>',
      }),
      ...part('elements', 'abholung', {
        name: 'Abholung',
        tag: 'section',
        page: 'start',
        html: '<h2>Abholung</h2><div studio-component-auftrag></div>',
      }),
      ...part('components', 'auftrag', { name: 'Auftrag', tag: 'div', html: '<h3>Kette</h3><p>Bereit</p>' }),
    },
    section: { id: 'abholung', name: 'Abholung' },
    component: { id: 'auftrag', name: 'Auftrag', label: 'Auftrag' },
    uses: 2,
    at: 1,
    target: 'Bereit',
    inside: '<h3>Kette</h3><p class="neu">Bereit</p>',
  },
  {
    name: 'choir',
    start: 'pin',
    files: {
      'pages/start/page.html':
        '<section studio-element-konzerte data-section="konzerte" data-name="Konzerte"></section><section studio-element-proben data-section="proben" data-name="Proben"></section>',
      ...part('elements', 'konzerte', {
        name: 'Konzerte',
        tag: 'section',
        page: 'start',
        html: '<h1>Konzerte</h1><ul><li studio-component-abend>Samstag</li></ul>',
      }),
      ...part('elements', 'proben', {
        name: 'Proben',
        tag: 'section',
        page: 'start',
        html: "<h1>Proben</h1><ul>@for (tag of ['Montag', 'Dienstag', 'Mittwoch']; track tag) {<li studio-component-abend>{{ tag }}</li>}</ul>",
      }),
      ...part('components', 'abend', { name: 'Abend', tag: 'li', html: '<h2><ng-content /></h2><p>ab 19 Uhr</p>' }),
    },
    section: { id: 'proben', name: 'Proben' },
    component: { id: 'abend', name: 'Abend', label: 'Abend › Mittwoch' },
    uses: 4,
    at: 0,
    target: 'Mittwoch',
    inside: '<h2 class="neu"><ng-content /></h2><p>ab 19 Uhr</p>',
  },
];

const agentOf = async ({ section, component, inside }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-component-wish-'));
  const agent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
  await writeFile(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${agent}" "$@"\n`);
  await chmod(join(dir, 'claude'), 0o755);
  const script = [
    {
      when: WISHES.component,
      say: 'Zwei Fassungen.',
      files: alternatives(`components/${component.id}/${component.id}-round-1`, [
        ['Erste', inside],
        ['Zweite', `${inside}<i>dazu</i>`],
      ]),
    },
    {
      when: WISHES.section,
      say: 'Zwei Abschnitte.',
      files: alternatives(`pages/start/${section.id}-round-1`, [
        ['Dritte', '<h2 class="neu">Anders</h2>'],
        ['Vierte', '<h2 class="neu">Noch anders</h2>'],
      ]),
    },
    { when: 'Weniger davon.', say: 'Gut.', files: {} },
    { when: 'bernommen', say: 'Gut.', files: {} },
  ];
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const before = { ...process.env };
  Object.assign(process.env, {
    PATH: [dir, before.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.log'),
    STUDIO_V3_RECORD: '',
  });
  const clear = async () => {
    process.env = before;
    await rm(dir, { recursive: true, force: true });
  };

  return { turns: () => readFile(join(dir, 'turns.log'), 'utf8').catch(() => ''), clear };
};

for (const product of PRODUCTS) {
  const { name, start, files, section, component, uses, at, target } = product;
  test(
    `the ${name}: a wish from the page brings a component round, its pick and undo lead back to the place on the page`,
    { timeout: 300_000 },
    async (t) => {
      const { turns, clear } = await agentOf(product);
      const app = await openProduct(t, files).finally(() => t.after(clear));
      const { page, canvas } = app;
      const step = async (what, does) => {
        await does().catch(async (error) => {
          await app.shot(`wish-${name}-error`);
          throw new Error(`${what}: ${error.message}\n${app.errors.join('\n').slice(0, 800)}`);
        });
        await app.shot(`wish-${name}-${what}`);
      };
      const frame = () => canvas().locator('[data-frame-box="page:desktop"]');
      const fit = async () => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1500);
      };
      const centre = async () => {
        const box = await frame().getByText(target, { exact: true }).nth(at).boundingBox();

        return [box.x + box.width / 2, box.y + box.height / 2];
      };
      const context = (labels) =>
        page
          .getByText(`Im Kontext: ${['Startseite', section.name, ...labels].join(' › ')}`, { exact: true })
          .waitFor({ timeout: 20_000 });
      const chip = (text) => page.getByRole('button', { name: text, exact: true });
      const usesAre = (isNew) =>
        waitFor(
          async () => {
            const looks = await frame()
              .locator(`[studio-component-${component.id}]`)
              .evaluateAll((all) => all.map((use) => !!use.querySelector('i')));

            return looks.length === uses && looks.every((look) => look === isNew);
          },
          `every use on the page is ${isNew ? 'new' : 'old'}`,
        );
      const say = async (text) => {
        const field = page.getByLabel('Nachricht an den Agent');
        await field.fill(text);
        await field.press('Enter');
      };
      const told = (text) =>
        waitFor(async () => (await turns()).includes(text), `the agent is told ${text}`).catch(async (error) => {
          throw new Error(`${error.message}: ${(await turns()).slice(-1500)}`);
        });
      const both = `(Komponente ${component.id}, Abschnitt ${section.id})`;

      await frame().getByText(target, { exact: true }).nth(at).waitFor({ timeout: 60_000 });
      await usesAre(false);
      await fit();
      await page.mouse.click(...(await centre()));
      await context([]);
      await page.mouse.click(...(await centre()));
      await context([component.label]);

      if (start === 'mark') {
        await say(WISHES.component);
        await told(both);
      } else {
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(...(await centre()));
        const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
        await field.fill(WISHES.component);
        await field.press('Enter');
        await page.getByRole('button', { name: '1 Kommentar senden' }).click();
        await page.getByRole('button', { name: 'Bewegen (V)' }).click();
        await told(`Komponente ${component.id}, Abschnitt ${section.id}`);
      }

      const picked = `component:${component.id}:r1:zweite:desktop`;
      await step('1-round', async () => {
        const round = canvas().locator(`[data-frame-box="${picked}"]`);
        await round.locator('.neu:visible').first().waitFor();
        await fit();
        await waitFor(async () => {
          const [box, text] = await Promise.all([
            round.boundingBox(),
            round.getByText(target, { exact: true }).nth(at).boundingBox(),
          ]);

          return text.y >= box.y && text.y + text.height <= box.y + box.height + 1;
        }, `the round shows the place in ${section.name}`);
      });

      await step('2-picked', async () => {
        await page.locator(`[data-chip="${picked}"] [role="button"]`).click();
        await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
        await usesAre(true);
        await context([component.label]);
      });

      await step('3-undone', async () => {
        const undo = page.locator('et-chat-panel').getByRole('button', { name: 'Rückgängig', exact: true });
        await waitFor(async () => (await undo.count()) === 1 && (await undo.isEnabled()), 'the pick can be undone');
        await undo.click();
        await page.getByText('Rückgängig gemacht:').first().waitFor();
        await usesAre(false);
        await chip('Weiter an „Erste“').waitFor();
        await context([component.label]);
      });

      await step('4-chip', async () => {
        await chip('Weiter an „Erste“').click();
        await page.getByLabel('Was soll an „Erste“ anders werden?').fill('Weniger davon.');
        await page.keyboard.press('Enter');
        await told('Weniger davon.');
        const said = (await turns()).split('\n').findLast((line) => line.includes('Weniger davon.'));
        assert.ok(said.includes(`${component.name} „Erste“ aus Runde 1 ${both}`), said);
      });

      await step('5-section-round', async () => {
        await say(WISHES.section);
        await canvas().locator(`[data-frame-box^="section:${section.id}:r1:dritte:desktop"]`).first().waitFor();
        await context([]);
        await chip('Weiter an „Dritte“').waitFor();
      });

      await step('6-component-again', async () => {
        await fit();
        await page.mouse.click(...(await centre()));
        await context([component.label]);
        await chip('Weiter an „Dritte“').waitFor({ state: 'detached' });
      });
    },
  );
}
