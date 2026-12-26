import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const QUESTIONS = {
  lagerleitstand: { text: 'Was wird heute erfasst?', alone: 'Gar nichts', others: ['Mengen', 'Zeiten'] },
  tischlerei: { text: 'Was gibt es schon?', alone: 'Noch nichts', others: ['Ein Zeichen', 'Eine Preisliste'] },
};
const LOOK = { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.' };
const OWN = 'Eigene Antwort';
const WISH = 'Frag mich zuerst etwas.';
const NOTE = 'In meiner Frage fehlt etwas, ich ergänze es.';

const questionsOf = ({ text, alone, others }) => ({
  'start/questions.json': JSON.stringify({
    step: 'startseite',
    questions: [
      {
        id: 'vorhanden',
        text,
        choice: 'multiple',
        options: [
          { id: 'allein', label: alone, alone: true },
          ...others.map((label, index) => ({ id: `o${index}`, label })),
        ],
        recommended: [],
      },
    ],
  }),
});

for (const one of CASES) {
  const question = QUESTIONS[one.id];
  const labels = [question.alone, ...question.others, OWN];

  test(
    `${one.id}: a question the agent had to repair, with one answer that excludes the rest`,
    { timeout: 280_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, project } = studio;
      const chat = page.locator('et-chat-panel');
      const gate = join(project, 'go-on');
      const box = (label) => chat.getByRole('checkbox', { name: label, exact: true });
      const checked = async () => {
        const states = await Promise.all(labels.map((label) => box(label).isChecked()));

        return labels.filter((_, index) => states[index]);
      };
      const shows = async (expected, what) => {
        await waitFor(async () => (await checked()).join() === expected.join(), what, 3_000).catch(() => undefined);
        assert.deepEqual(await checked(), expected, what);
      };

      await studio.script([
        LOOK,
        {
          when: WISH,
          steps: [
            { notes: [NOTE], visits: ['https://www.example.org/seite'] },
            { gate, files: { 'start/questions.json': '{"questions":"nope"}' } },
          ],
          say: 'Eine Frage dazu.',
        },
        { when: 'start/questions.json ist ungültig', say: NOTE, files: questionsOf(question) },
      ]);
      await studio.say(WISH);

      await t.test('the status line names what is looked at', async () => {
        await chat.getByText(/Sieht sich/).waitFor({ timeout: 30_000 });
        await studio.file('status');
        assert.match(await chat.getByText(/Sieht sich/).innerText(), /^Sieht sich example\.org an/u);
      });

      await writeFile(gate, '');
      await box(question.alone).waitFor({ timeout: 60_000 });
      await waitFor(() => box(question.alone).isEnabled(), 'the question can be answered');

      await t.test('the chat holds nothing about the repair', async () => {
        await studio.file('repair');
        const said = await chat.innerText();
        assert.match(said, /Eine Frage dazu\./u);
        assert.doesNotMatch(said, /ungültig/u);
        assert.ok(!said.includes(NOTE));
      });

      await t.test('with the pointer', async () => {
        for (const label of [...question.others, OWN]) await box(label).click();
        await shows([...question.others, OWN], 'the others combine');
        await box(question.alone).click();
        await page.waitForTimeout(300);
        await studio.file('alone');
        await shows([question.alone], 'the answer clears the others');
        await box(question.others[1]).click();
        await shows([question.others[1]], 'another answer clears it');
        await box(question.others[1]).click();
        await shows([], 'nothing is checked');
      });

      await t.test('with the keyboard', async () => {
        for (const label of labels) if (await box(label).isChecked()) await box(label).click();
        await box(question.alone).focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
        await shows(question.others, 'the others combine');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Space');
        await page.waitForTimeout(300);
        await studio.file('alone-keyboard');
        await shows([question.alone], 'the answer clears the others');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
        await shows([question.others[0]], 'another answer clears it');
      });
    },
  );
}
