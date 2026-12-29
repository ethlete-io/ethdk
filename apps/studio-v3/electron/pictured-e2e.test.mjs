import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const WORDS = {
  lagerleitstand: 'große Zahlen, die man vom Stapler aus liest\nsonst nichts',
  tischlerei: 'modern aber trotzem eigen. wie meine Werkstatt am Morgen',
};
const WISH = 'Frag mich zuerst etwas.';
const AGAIN = 'Frag noch einmal.';
const WHO = {
  id: 'wer',
  text: 'Für wen ist es?',
  choice: 'single',
  options: [
    { id: 'team', label: 'Für das Team' },
    { id: 'kunden', label: 'Für Kunden' },
  ],
};
const asking = (questions) => ({ 'start/questions.json': JSON.stringify({ step: 'startseite', questions }) });

for (const one of CASES)
  test(
    `${one.id}: the person answers what they picture in their own words, or skips it`,
    { timeout: 280_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, project } = studio;
      const chat = page.locator('et-chat-panel');
      const button = (name) => chat.getByRole('button', { name, exact: true });
      const field = chat.getByRole('textbox', { name: 'Wie stellst du es dir vor?' });
      const answers = async () =>
        JSON.parse(
          await readFile(join(project, '.ethlete/design/produkt-a/start/answers.json'), 'utf8').catch(() => '{}'),
        );
      await studio.script([
        { when: WISH, say: 'Zwei Fragen dazu.', files: asking([WHO, { pictured: true }]) },
        { when: AGAIN, say: 'Noch eine.', files: asking([{ pictured: true }]) },
      ]);
      await studio.say(WISH);
      await field.waitFor({ timeout: 60_000 });
      assert.equal(await button('Antworten').isDisabled(), true);
      await chat.getByRole('radio', { name: 'Für das Team' }).click();
      await waitFor(() => button('Antworten').isEnabled(), 'the open question holds nothing up');
      await field.fill(WORDS[one.id]);
      await studio.file('pictured');
      await button('Antworten').click();
      await waitFor(async () => (await answers()).pictured?.[0] === WORDS[one.id], 'the words as typed', 20_000);

      await studio.say(AGAIN);
      await button('Überspringen').click({ timeout: 60_000 });
      await chat.getByText('Wie stellst du es dir vor? Übersprungen').waitFor({ timeout: 20_000 });
      await studio.file('skipped');
    },
  );
