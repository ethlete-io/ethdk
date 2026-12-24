import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const SECTIONS = {
  lagerleitstand: { id: 'kennzahlen', name: 'Kennzahlen' },
  tischlerei: { id: 'fragen', name: 'Fragen' },
};
const LOOK = { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.' };
const OPTIONS = ['Nur das Gezeigte', 'Alles zusammen'];

const questionOf = (text) => ({
  'start/questions.json': JSON.stringify({
    step: 'startseite',
    questions: [
      {
        id: 'gemeint',
        text,
        choice: 'single',
        options: OPTIONS.map((label, index) => ({ id: `o${index}`, label })),
        recommended: ['o0'],
      },
    ],
  }),
});

const filesIn = async (folder) => {
  const names = (await readdir(folder)).filter((name) => !name.includes('.page.')).sort();

  return Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await readFile(join(folder, name), 'utf8')])),
  );
};

/** Two alternatives of the part in `from`, each the part as it stands with one more line. */
const alternativesOf = async (product, from, id, to) => {
  const part = await filesIn(join(product, from, id));
  const written = {};
  for (const [index, key] of ['a', 'b'].entries()) {
    for (const type of ['html', 'css', 'component.ts']) {
      const text = part[`${id}.${type}`];
      if (text !== undefined) written[`${to}/${key}.${type}`] = text;
    }
    written[`${to}/${key}.html`] += `<p>Fassung ${key} von ${id}</p>`;
    written[`${to}/${key}.json`] = JSON.stringify({ name: `Fassung ${key}`, why: 'Weil.', recommended: index === 0 });
  }

  return written;
};

for (const one of CASES) {
  const section = SECTIONS[one.id];

  test(
    `${one.id}: a question asked while a page, component or section round is open leaves it open to a pick`,
    { timeout: 280_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product } = studio;
      const pickable = () =>
        page
          .locator('[data-chip]')
          .filter({ has: page.locator('[role="button"]:not([aria-disabled])') })
          .evaluateAll((all) => all.map((chip) => chip.dataset.chip).sort());
      const asksOver = async (what, folder, prefix) => {
        const isOpen = async () => (await pickable()).some((id) => id.startsWith(prefix));
        await studio.fit();
        await waitFor(isOpen, `the open ${what} round`, 60_000);
        const [chips, files] = [await pickable(), await filesIn(join(product, folder))];
        const wish = `Das am ${what} gefällt mir nicht ganz.`;
        const text = `Was meinst du am ${what}?`;
        await studio.script([LOOK, { when: wish, say: 'Eine Frage dazu.', files: questionOf(text) }]);
        await studio.say(wish);

        const card = page.locator('et-chat-panel').getByRole('radiogroup', { name: text });
        await card.waitFor({ timeout: 30_000 });
        await waitFor(() => card.getByRole('radio', { name: OPTIONS[0] }).isEnabled(), 'the question can be answered');
        assert.deepEqual(await pickable(), chips, `the ${what} round stays open`);
        assert.deepEqual(await filesIn(join(product, folder)), files, `the ${what} round is unchanged`);
      };
      const draws = async (wish, files) => {
        await studio.script([LOOK, { when: wish, say: 'Zwei Fassungen.', files }]);
        await studio.say(wish);
      };

      await asksOver('Entwurf', 'pages/start/layouts-round-1', 'r1:');
      await studio.take('r1:seite');
      const component = await waitFor(async () => {
        const html = await readFile(join(product, 'elements', section.id, `${section.id}.html`), 'utf8');

        return /studio-component-(baustein(?:-\d+)?)[\s>]/u.exec(html)?.[1];
      }, 'the component the naming turn after the pick leaves');
      const place = () => studio.box('page:desktop').locator(`[studio-component-${component}]`).first();
      await place().waitFor({ timeout: 60_000 });

      await studio.fit();
      const select = async () => {
        const at = await place().boundingBox();
        await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      };
      await select();
      await page.getByText(`Im Kontext: Startseite › ${section.name}`, { exact: true }).waitFor({ timeout: 20_000 });
      await select();
      await page.getByText(`Im Kontext: Startseite › ${section.name} › `).waitFor({ timeout: 20_000 });

      const componentRound = `components/${component}/${component}-round-1`;
      await draws(
        'Zeig mir zwei andere Fassungen.',
        await alternativesOf(product, 'components', component, componentRound),
      );
      await asksOver('Teil', componentRound, `component:${component}:r1:`);
      await studio.shot('component-round');
      await studio.take(`component:${component}:r1:b`);
      await studio.shows('page:desktop', `Fassung b von ${component}`);

      const sectionRound = `pages/start/${section.id}-round-1`;
      await draws(
        'Den ganzen Abschnitt bitte anders.',
        await alternativesOf(product, 'elements', section.id, sectionRound),
      );
      await asksOver('Abschnitt', sectionRound, `section:${section.id}:r1:`);
      await studio.take(`section:${section.id}:r1:b`);
      await studio.shows('page:desktop', `Fassung b von ${section.id}`);
    },
  );
}
