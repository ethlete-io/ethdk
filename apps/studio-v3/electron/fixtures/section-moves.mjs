import { waitFor } from './canvas-app.mjs';

/** Per section of `PICKS` the wishes that move it past the next one and back, each with the section it then follows. */
const MOVES = {
  kennzahlen: { 'Schieb es weiter': 'auftraege', 'Schieb es wieder zurück': 'werkzeuge' },
  fragen: { 'Schieb es weiter': 'anfrage', 'Schieb es wieder zurück': 'leistungen' },
};
export const [THERE, BACK] = Object.keys(MOVES.fragen);

/** What the scripted agent does on `THERE` and `BACK`; `round` is the number of the first round it writes. */
export const movesOf = ({ section }, { round = 1 } = {}) =>
  Object.entries(MOVES[section]).map(([said, after], at) => ({
    said,
    files: {
      [`pages/start/${section}-round-${at + round}/a.json`]: JSON.stringify({
        name: 'Abschnitt verschoben',
        why: 'Weil.',
        direct: true,
        after,
      }),
    },
    say: 'Fertig.',
  }));

/** Sends `wish` and waits for the end of the turn: a file written before it belongs to the step of the turn. */
export const askMove = async (page, wish) => {
  const input = page.getByLabel('Nachricht an den Agent');
  const answers = page.locator('et-chat-panel').getByText('Fertig.', { exact: true });
  const seen = await answers.count();
  await input.fill(wish);
  await input.press('Enter');
  await waitFor(async () => (await answers.count()) > seen, 'the agent answers', 60_000);
  await waitFor(
    async () => !(await page.getByRole('button', { name: 'Stoppen', exact: true }).count()),
    'the turn is over',
    60_000,
  );
};
