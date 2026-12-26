import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';

const QUESTION = 'Womit wollen wir weitermachen?';
const PAUSE = 'Erstmal Pause machen';
const LATE_LINE = 'Eine Zeile, die während des Neuladens kommt.';

/** Runs `expression` in the main process of the running Studio, through its inspector. */
const inMain = async (port, expression) => {
  const [target] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done);
    socket.addEventListener('error', fail);
  });
  const answer = await new Promise((done) => {
    socket.addEventListener('message', ({ data }) => done(JSON.parse(data)));
    socket.send(
      JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, includeCommandLineAPI: true } }),
    );
  });
  socket.close();
  assert.equal(answer.result.exceptionDetails, undefined, JSON.stringify(answer.result.exceptionDetails));
};

/** Points the folder dialog at `folder`. */
const dialogPicks = (port, folder) =>
  inMain(
    port,
    `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: [folder] })})`,
  );

/** Lets a line of the running agent reach the window just before the next chat history does. */
const lineBeforeHistory = (port, text) =>
  inMain(
    port,
    `for (const { webContents } of require('electron').BrowserWindow.getAllWindows()) {
      const send = webContents.send.bind(webContents);
      webContents.send = (channel, event) => {
        if (event?.type === 'history') {
          webContents.send = send;
          send(channel, { key: event.key, type: 'error', text: ${JSON.stringify(text)} });
        }
        send(channel, event);
      };
    }`,
  );

for (const one of CASES.slice(0, 1)) {
  test(
    `${one.id}: a finished page asks what comes next, until it is answered or a message is typed`,
    { timeout: 600_000 },
    async (t) => {
      const inspect = await freePort();
      const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] });
      const { page, project, row, button, shows, read, shot } = studio;
      const other = await mkdtemp(join(tmpdir(), 'studio-v3-other-project-'));
      t.after(() => rm(other, { recursive: true, force: true }));
      const [first, second] = one.pages;
      const chat = page.locator('et-chat-panel');
      const option = (name) => chat.getByRole('radio', { name, exact: true });
      const chip = (name) => chat.getByRole('button', { name, exact: true });
      const items = async () => JSON.parse(await read('start/chat.json'));
      const openQuestions = async () => (await items()).filter((item) => item.next && !item.answered);
      const asks = (names) =>
        waitFor(
          async () => {
            const [open] = await openQuestions();

            return (
              open?.set.questions[0].options.map(({ label }) => label).join() === [...names, PAUSE].join() &&
              (await option(PAUSE).isEnabled())
            );
          },
          `the question about ${names.join()}`,
          60_000,
        );
      const shownAgain = () =>
        chat
          .getByText(QUESTION)
          .first()
          .waitFor({ timeout: 60_000 })
          .catch(async () => {
            await page.locator('et-select').first().click();
            await page
              .locator('et-select-option')
              .filter({ hasText: /Produkt A/u })
              .first()
              .click();
            await chat.getByText(QUESTION).first().waitFor({ timeout: 60_000 });
          });
      const reload = async () => {
        await page.reload();
        await shownAgain();
      };
      const openProject = async (folder) => {
        await dialogPicks(inspect, folder);
        await button('Wechseln').click();
        await page.getByText(basename(folder), { exact: true }).first().waitFor({ timeout: 60_000 });
      };
      const switchAwayAndBack = async () => {
        await openProject(other);
        await waitFor(async () => (await chat.getByText(QUESTION).count()) === 0, 'the other project');
        await openProject(project);
        await shownAgain();
      };

      await studio.script([pageTurnOf(first), { when: 'Kurz warten.', files: {}, say: 'Gut.' }]);
      await shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await asks([first.wish, second.wish]);
      assert.equal(await chip(first.wish).count(), 0, 'no chip beside the question');
      await shot('1-question');

      await lineBeforeHistory(inspect, LATE_LINE);
      await reload();
      await asks([first.wish, second.wish]);
      assert.equal(await chat.getByText(LATE_LINE).count(), 1, 'a line that comes before the history stays');
      assert.equal(await option(PAUSE).count(), 1, 'the open question is there once');

      await switchAwayAndBack();
      await asks([first.wish, second.wish]);
      assert.equal(await option(PAUSE).count(), 1, 'the open question is there once after a project switch');

      await option(PAUSE).click();
      await button('Antworten').click();
      await chip(first.wish).waitFor();
      await chip(second.wish).waitFor();
      await page.waitForTimeout(3_000);
      const last = (await items()).at(-1);
      assert.deepEqual(last.answered, { 'next-page': ['pause'] }, 'the pause starts no agent turn');
      await shot('2-paused');

      await reload();
      await chip(first.wish).waitFor({ timeout: 60_000 });
      assert.equal((await openQuestions()).length, 0);
      assert.equal(await option(PAUSE).count(), 0, 'an answered question does not come back');

      await switchAwayAndBack();
      await chip(first.wish).waitFor({ timeout: 60_000 });
      assert.equal((await openQuestions()).length, 0);
      assert.equal(await option(PAUSE).count(), 0, 'an answered question does not come back after a project switch');

      await chip(first.wish).click();
      await shows('r1:a:desktop', first.text);
      await studio.take('r1:b');
      await row(first.name).first().waitFor();
      await asks([second.wish]);

      await studio.say('Kurz warten.');
      await chip(second.wish).waitFor({ timeout: 60_000 });
      assert.equal(await option(PAUSE).count(), 0, 'a typed message closes the question');
      assert.equal((await openQuestions()).length, 0);
      await waitFor(
        async () => {
          const all = await items();
          const sent = all.findIndex((item) => item.kind === 'user' && item.text === 'Kurz warten.');

          return sent >= 0 && all.slice(sent + 1).some((item) => item.kind === 'agent');
        },
        'the agent answers the typed message',
        60_000,
      );
    },
  );
}

for (const one of CASES.slice(1)) {
  test(
    `${one.id}: the next-page question can be answered as soon as it appears after a repair`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-question-repair-'));
      const log = join(dir, 'turns.jsonl');
      const previousLog = process.env.FAKE_AGENT_TURN_LOG;
      const restoreLog = () => {
        if (previousLog === undefined) delete process.env.FAKE_AGENT_TURN_LOG;
        else process.env.FAKE_AGENT_TURN_LOG = previousLog;
      };
      process.env.FAKE_AGENT_TURN_LOG = log;
      const studio = await studioOf(t, one).finally(() =>
        t.after(async () => {
          restoreLog();
          await rm(dir, { recursive: true, force: true });
        }),
      );
      const checkedFile = 'foundations/colors/colors.json';
      const clean = await studio.read(checkedFile);
      const fixGate = join(dirname(studio.project), 'fix');
      const repair = 'Korrigiere sie.';
      const turns = async () => completeJsonlLines(await readFile(log, 'utf8').catch(() => ''));
      await studio.script([
        { when: 'Startseite „', files: { [checkedFile]: '{' }, say: 'Fertig.' },
        { when: repair, gate: fixGate, files: { [checkedFile]: clean }, say: 'Korrigiert.' },
      ]);
      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');

      const chat = studio.page.locator('et-chat-panel');
      const question = chat.getByText(QUESTION, { exact: true });
      const pause = chat.getByRole('radio', { name: PAUSE, exact: true });
      await waitFor(async () => (await turns()).some((text) => text.includes(repair)), 'the hidden repair starts');
      assert.equal(await question.count(), 0);

      await writeFile(fixGate, '');
      await question.waitFor({ timeout: 60_000 });
      assert.equal(await question.count(), 1);
      assert.equal(await pause.isEnabled(), true);
      await studio.shot('g12-after-repair');
      await pause.click();
      await studio.button('Antworten').click();
      await waitFor(
        async () =>
          JSON.parse(await studio.read('start/chat.json')).some(
            (item) => item.answered?.['next-page']?.[0] === 'pause',
          ),
        'the answer is saved',
      );
      assert.equal((await turns()).filter((text) => text.includes(repair)).length, 1);
    },
  );
}
