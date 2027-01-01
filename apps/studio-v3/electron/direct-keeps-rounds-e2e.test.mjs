import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeComponentPick, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, openProduct } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const WISH = 'Ergänze die Zeile.';
const LINE = 'Direkt ergänzt';
const [HALL] = PICKS;
const CASES = [
  {
    one: HALL,
    kind: 'section',
    id: HALL.section,
    alternative: 'fresh',
    recommended: 'like',
    rowsIn: sectionRowsIn,
    word: 'Abschnitt',
    shownIn: 'page:desktop',
  },
  ...PICKS.slice(0, 1).map((one) => ({
    one,
    kind: 'component',
    id: one.piece,
    alternative: 'nested',
    recommended: 'nested',
    broken: ['itself', 'silent'],
    rowsIn: componentRowsIn,
    word: 'Komponente',
    shownIn: `drawing-${one.piece}-`,
  })),
];

const textsIn = async (dir, wanted) =>
  Object.fromEntries(
    await Promise.all(
      (await readdir(dir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
        .filter((path) => wanted.test(path))
        .sort()
        .map(async (path) => [path, await readFile(join(dir, path), 'utf8')]),
    ),
  );

const agentOf = async (t, script) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direct-keeps-agent-'));
  const turns = join(dir, 'turns.log');
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    FAKE_AGENT_TURN_LOG: turns,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return { told: () => readFile(turns, 'utf8').catch(() => '') };
};

for (const { one, kind, id, alternative, recommended, broken = [], rowsIn, word, shownIn } of CASES) {
  test(
    `${one.name}: the variants of a ${kind} stay while it is changed directly, and the pick and the change are undone`,
    { timeout: 280_000 },
    async (t) => {
      const component = kind === 'component';
      const source = await mkdtemp(join(tmpdir(), 'studio-direct-keeps-'));
      t.after(() => rm(source, { recursive: true, force: true }));
      await (component
        ? writeComponentPick(source, one, { named: true })
        : writeSectionPick(source, one, { replaces: true, named: true }));
      const files = await textsIn(source, /^(?:elements|components|data|pages)\/(?!.*layouts-round)|^parts\.json$/u);
      const own = `${component ? 'components' : 'elements'}/${id}/${id}`;
      const dir = `${component ? `components/${id}` : 'pages/start'}/${id}-round-2`;
      const drawn = Object.fromEntries(
        ['html', 'css', 'component.ts'].flatMap((end) =>
          files[`${own}.${end}`] === undefined ? [] : [[`${dir}/direkt.${end}`, files[`${own}.${end}`]]],
        ),
      );
      drawn[`${dir}/direkt.html`] += `<p>${LINE}</p>`;
      drawn[`${dir}/direkt.json`] = JSON.stringify({ name: 'Zeile ergänzt', why: 'Weil.', direct: true });
      const agent = await agentOf(t, [
        { when: WISH, files: drawn, say: 'Fertig.' },
        { when: 'bernommen', files: {}, say: 'Gut.' },
        { when: 'Korrigiere die Runden-Dateien.', files: {}, say: 'Gut.' },
      ]);
      const app = await openProduct(t, files);
      const { page, product, canvas, shot } = app;
      const { undo, undoOnce } = stepButtonsOf(page);
      const htmlNow = () => readFile(join(product, `${own}.html`), 'utf8');
      const chip = `${kind}:${id}:r1:${alternative}:desktop`;
      const variant = () => canvas().locator(`[data-frame-box="${chip}"] [data-ready]`);
      const pageBox = () => canvas().locator('[data-frame-box="page:desktop"]');
      const lineShown = () => canvas().locator(`[data-frame-box^="${shownIn}"]`).getByText(LINE).count();
      const answers = [`Weiter an „${recommended}“`, 'Nichts davon'].map((label) =>
        page.locator('et-chat-panel').getByRole('button', { name: label, exact: true }),
      );
      const answersBecome = (count, what) =>
        waitFor(
          async () => (await Promise.all(answers.map((button) => button.count()))).every((n) => n === count),
          what,
        );
      const canUndo = () => waitFor(() => undo.isEnabled(), 'the undo is ready', 60_000);
      await waitFor(async () => (await pageBox().locator('[data-section]').count()) > 1, 'the page paints', 90_000);
      const before = await htmlNow();
      const { name } = JSON.parse(files[`${own}.json`]);
      await rowsIn(page, name).first().click();
      await waitFor(async () => (await variant().count()) > 0, 'the variants stand', 60_000);
      await answersBecome(1, 'the answers stand');
      await shot(`keeps-${one.name}-${kind}-1-before`);

      const field = page.getByLabel('Nachricht an den Agent');
      await field.fill(WISH);
      await field.press('Enter');
      await waitFor(async () => (await htmlNow()).includes(LINE), 'the change is on the page', 90_000);
      await waitFor(async () => (await lineShown()) > 0, 'the canvas shows the change');
      assert.match(await agent.told(), new RegExp(`Offen in Studio: Runde 1 \\(${word} ${id}\\) mit „`, 'u'));
      const brokenLines = () =>
        Promise.all(
          broken.map((draft) => page.locator('et-chat-panel').getByText(`„${draft}“ ist nicht dabei`).count()),
        );
      await waitFor(async () => (await brokenLines()).every((count) => count > 0), 'the chat names the broken drafts');
      await canUndo();
      const changed = await htmlNow();
      await waitFor(async () => (await variant().count()) > 0, 'the variants still stand');
      await answersBecome(1, 'the answers still stand');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await chipSettled(app, chip);
      assert.deepEqual(
        await brokenLines(),
        broken.map(() => 1),
      );
      await shot(`keeps-${one.name}-${kind}-2-changed`);

      await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(async () => (await htmlNow()) !== changed, 'the variant is taken', 60_000);
      await waitFor(async () => (await variant().count()) === 0, 'the round is closed');
      await answersBecome(0, 'the answers are gone');
      await shot(`keeps-${one.name}-${kind}-3-picked`);

      await undoOnce();
      assert.equal(await htmlNow(), changed);
      await waitFor(async () => (await variant().count()) > 0 && (await lineShown()) > 0, 'both are back');
      await undoOnce();
      assert.equal(await htmlNow(), before);
      await waitFor(async () => (await variant().count()) > 0 && (await lineShown()) === 0, 'only the change goes');
      await shot(`keeps-${one.name}-${kind}-4-undone`);
    },
  );
}
