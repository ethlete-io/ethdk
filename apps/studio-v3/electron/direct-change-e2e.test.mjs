import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { BOTH, CLUB, copyOf, openProduct, roundIds, SHOP } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { storedFilesIn } from './fixtures/stored-files.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    id: 'fuss',
    label: 'Fuss',
    gone: '<p>Versand ab 39 Euro frei</p>',
    to: '<p>Versand</p>',
  },
  { name: 'club', files: CLUB, id: 'verein', label: 'Verein', gone: '<h2>Kommt vorbei</h2>', to: '' },
];

const agentOf = async (t, script) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-direct-agent-'));
  await mkdir(join(dir, 'bin'));
  await writeFile(join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(dir, 'bin', 'claude'), 0o755);
  await writeFile(join(dir, 'script.json'), JSON.stringify(script));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: join(dir, 'script.json'),
    STUDIO_V3_RECORD: '',
    FAKE_AGENT_TURN_LOG: join(dir, 'turns.jsonl'),
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });
};

const textOf = (markup) => markup.replace(/<[^>]+>/gu, '');

const pageFilesIn = (product) =>
  storedFilesIn(product, { wanted: /^(?!.*(?:-round-|\.page\.))(?:elements|components|pages)\//u });

for (const { name, files, id, label, gone, to } of PRODUCTS.slice(0, 1)) {
  test(
    `${name}: a clear wish changes the page at once and is undone, a broken one leaves it`,
    { timeout: 240_000 },
    async (t) => {
      const drawn = (number, html) => ({
        ...Object.fromEntries(
          Object.entries(copyOf(files, id).files).map(([ending, text]) => [
            `pages/start/${id}-round-${number}/a.${ending}`,
            ending === 'html' ? html : text,
          ]),
        ),
        [`pages/start/${id}-round-${number}/a.json`]: JSON.stringify({
          name: 'Text gekürzt',
          why: 'Weil.',
          direct: true,
        }),
      });
      const html = files[`elements/${id}/${id}.html`];
      await agentOf(t, [
        { when: 'Kürze den Text', files: drawn(1, html.replace(gone, to)), say: 'Fertig.' },
        { when: 'Nimm den Text weg', files: drawn(1, html.replace(gone, '')), say: 'Fertig.' },
        { when: 'Mach es kaputt', files: drawn(1, '<p>{{ fehlt }}</p>'), say: 'Fertig.' },
      ]);
      const app = await openProduct(t, files);
      const { page, product, canvas, pick, shot, framesOf } = app;
      const { undo, undoOnce } = stepButtonsOf(page);
      const canUndo = async (what, ms) => {
        let seen;
        await waitFor(
          async () => {
            seen = await undo.evaluateAll((buttons) =>
              buttons.map(({ disabled }) => (disabled ? 'disabled' : 'enabled')),
            );

            return seen.length === 1 && seen[0] === 'enabled';
          },
          what,
          ms,
        ).catch((error) => {
          throw new Error(`${error.message}; undo buttons seen last: ${seen?.length} [${seen}]`);
        });
      };
      const read = async () => (await pageFilesIn(product))[`elements/${id}/${id}.html`];
      const send = async (text) => {
        const input = page.getByLabel('Nachricht an den Agent');
        // Text and Enter in one task: a pasted text can be sent before the next render.
        await input.evaluate((field, value) => {
          field.focus();
          field.value = value;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }, text);
        await page.getByText(text, { exact: true }).first().waitFor();
        assert.equal(await input.inputValue(), '', 'the sent text leaves the input');
      };
      const isStillSelected = async () => {
        assert.equal(await page.getByText(`Im Kontext: Startseite › ${label}`, { exact: true }).count(), 1);
      };
      const pageText = async () => {
        const frame = (await framesOf()).find(({ id }) => id === 'page:desktop');
        assert.ok(frame, 'the page is on the canvas');

        return frame.text;
      };
      const goneText = textOf(gone);
      await pick(label);
      await waitFor(async () => (await framesOf()).some((frame) => frame.ready), 'the page paints');
      const before = await pageFilesIn(product);
      const seenAt = (frame, wanted) =>
        frame.evaluate(
          ({ line, gone }) =>
            new Promise((resolve) => {
              const look = () => {
                const box = document.querySelector('[data-frame-box="page:desktop"]');
                const isThere = line ? document.body.innerText.includes(line) : box && !box.innerText.includes(gone);
                if (isThere) resolve(Date.now());
                else requestAnimationFrame(look);
              };
              look();
            }),
          wanted,
        );
      const shown = Promise.all([
        seenAt(page.mainFrame(), { line: `${label}: Text gekürzt.` }),
        seenAt(canvas(), { gone: goneText }),
      ]);
      await shot(`direct-${name}-1-before`);

      await send('Kürze den Text');
      await canUndo('the change can be undone', 60_000);
      await shot(`direct-${name}-2a-line`);
      assert.equal(await page.getByText(`${label}: Text gekürzt.`).count(), 1);
      assert.equal(textOf(await read()), textOf(html.replace(gone, to)));
      assert.equal(await page.locator(`[data-chip^="section:${id}:r"]`).count(), 0, 'no alternatives');
      await waitFor(async () => !(await pageText()).includes(goneText), 'the page shows the change');
      const [lineAt, pageAt] = await shown;
      // An order and no time limit, because a slow machine draws later; ctime dates the rename that saves, mtime only the temporary file.
      const { ctimeMs: savedAt } = await stat(join(product, `elements/${id}/${id}.html`));
      t.diagnostic(`${name}: saved ${lineAt - savedAt} ms before the line, the page ${pageAt - lineAt} ms after it`);
      assert.ok(savedAt <= lineAt, `the line came ${savedAt - lineAt} ms before the change was saved`);
      assert.ok(lineAt <= pageAt, `the page changed ${lineAt - pageAt} ms before the line came`);
      await isStillSelected();
      await shot(`direct-${name}-2-after`);

      await undoOnce();
      await waitFor(async () => (await pageText()).includes(goneText), 'the page is back');
      const { 'pages/start/changes.json': asked, ...restored } = await pageFilesIn(product);
      const { 'pages/start/changes.json': askedBefore, ...original } = before;
      assert.deepEqual(restored, original);
      assert.deepEqual(JSON.parse(asked).settledAt ?? {}, JSON.parse(askedBefore).settledAt ?? {});
      await waitFor(() => page.getByLabel('Nachricht an den Agent').isEnabled(), 'the agent is done');

      await markSectionIn(page, label);
      await send('Nimm den Text weg');
      await waitFor(async () => !(await pageText()).includes(goneText), 'the text is gone from the page', 60_000);
      assert.equal(textOf(await read()), textOf(html.replace(gone, '')));
      await canUndo('the removal can be undone');
      await undo.click();
      await waitFor(async () => (await pageText()).includes(goneText), 'the removed text is back');
      const afterRemoval = await pageFilesIn(product);
      delete afterRemoval['pages/start/changes.json'];
      assert.deepEqual(afterRemoval, original);
      await waitFor(() => page.getByLabel('Nachricht an den Agent').isEnabled(), 'the agent is done again');

      await markSectionIn(page, label);
      await send('Mach es kaputt');
      const failed = page.getByText('Die Änderung „Text gekürzt“ hat nicht geklappt. Die Seite bleibt, wie sie war.');
      await failed.waitFor({ timeout: 60_000 });
      assert.equal(await failed.count(), 1);
      assert.equal(await read(), html);
      assert.equal(await page.getByText('Du kannst sie trotzdem wählen').count(), 0);
      await shot(`direct-${name}-3-failed`);
    },
  );
}

for (const { name, files, id, label, gone, to } of PRODUCTS.slice(1)) {
  test(
    `${name}: while the agent works the page stands still, then a direct change or a whole round is there`,
    { timeout: 240_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-direct-gate-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const html = files[`elements/${id}/${id}.html`];
      const { css = '', 'component.ts': source } = copyOf(files, id).files;
      const roundOf = (number, keys, extra) =>
        Object.fromEntries(
          keys.flatMap((key) => {
            const at = `pages/start/${id}-round-${number}/${key}`;

            return [
              [`${at}.html`, html.replace(gone, to)],
              [`${at}.css`, css],
              ...(source ? [[`${at}.component.ts`, source]] : []),
              [`${at}.json`, JSON.stringify({ name: `Weg ${key}`, why: 'Weil.', ...extra })],
            ];
          }),
        );
      const recommendedIn = (round, key) =>
        Object.fromEntries(
          Object.entries(round).map(([path, text]) => [
            path,
            path.endsWith(`/${key}.json`) ? JSON.stringify({ ...JSON.parse(text), recommended: true }) : text,
          ]),
        );
      const turns = [
        ['Kürze den Text', 'direct', roundOf(1, ['a'], { direct: true })],
        ['Andere Wege', 'round', recommendedIn(roundOf(2, ['a', 'b', 'c'], {}), 'a')],
        ['Noch mehr Wege', 'unnamed', roundOf(3, ['a', 'b', 'c'], {})],
      ].map(([when, kind, all]) => {
        const gates = { json: join(dir, `${kind}-json`), end: join(dir, `${kind}-end`) };
        const paths = Object.keys(all);
        const json = paths.find((path) => path.endsWith('a.json'));
        const steps = [
          { starts: [paths[0]] },
          {
            gate: gates.json,
            starts: paths.slice(1).filter((path) => path.endsWith('.html')),
            files: { [paths[0]]: all[paths[0]], [json]: all[json] },
          },
        ];

        return { when, kind, json, gates, steps, gate: gates.end, files: all, say: 'Fertig.' };
      });
      await agentOf(t, [...turns, { when: 'Korrigiere die Runden-Dateien', files: {}, say: 'Fertig.' }]);
      const { page, product, canvas, pick, shot, framesOf } = await openProduct(t, files);
      const isPageChanged = async () => {
        const frame = (await framesOf()).find(({ id }) => id === 'page:desktop');

        return !!frame?.ready && !frame.text.includes(textOf(gone));
      };
      const inRound = (number) => page.locator(`[data-chip^="section:${id}:r${number}:"]`).count();
      const drawn = () => canvas().locator('[data-drawing]').count();
      const changing = () => page.locator('[data-changing]').count();
      const inWork = () => page.locator('[data-in-work]').allInnerTexts();
      const heading = () => page.getByText(/^Runde \d/u).count();
      const alternatives = () => page.getByText(/^\s*Alternative \d/u).count();
      await pick(label);
      await waitFor(async () => (await canvas().locator('[data-ready]').count()) > 0, 'the page paints');
      const standing = async () => ({
        frames: (await framesOf()).map(({ id: frame, text }) => [frame, text]),
        drawn: await drawn(),
        changing: await changing(),
        headings: await heading(),
        alternatives: await alternatives(),
      });
      const shownPage = async () => {
        const pages = (await framesOf()).filter(({ id: frame }) => frame.startsWith('page:'));

        return pages.map(({ id: frame, text, box }) => ({
          frame,
          text,
          placeFromFirstPage: [box.x - pages[0].box.x, box.y - pages[0].box.y, box.width, box.height].map(Math.round),
        }));
      };
      for (const [at, { when, kind, json, gates }] of turns.entries()) {
        const roundFrames = roundIds(id, ['a', 'b', 'c'], BOTH).map((frame) => frame.replace(':r1:', `:r${at + 1}:`));
        await waitFor(() => page.getByLabel('Nachricht an den Agent').isEnabled(), 'the agent is free');
        const before = await standing();
        const pageBefore = await shownPage();
        const input = page.getByLabel('Nachricht an den Agent');
        const context = page.getByText(`Im Kontext: Startseite › ${label}`, { exact: true });
        assert.equal(await context.count(), 1, `${label} is still selected before „${when}“`);
        await input.fill(when);
        await input.press('Enter');
        await page.getByText(when, { exact: true }).first().waitFor();
        assert.deepEqual(await standing(), before, 'nothing moves as the agent begins');
        await writeFile(gates.json, '');
        await waitFor(() => readFile(join(product, json), 'utf8'), 'the agent has written the first alternative');
        await page.waitForTimeout(1500);
        if (kind === 'direct')
          assert.deepEqual(
            await standing(),
            { ...before, changing: 2 },
            'nothing but the mark on both sizes comes while the agent writes',
          );
        else {
          assert.deepEqual(
            await standing(),
            {
              ...before,
              frames: [
                ...before.frames.filter(([frame]) => frame.startsWith('page:')),
                ...roundFrames.map((frame) => [frame, 'Zeichnet eine Alternative']),
              ],
              drawn: roundFrames.length,
              headings: before.headings + 1,
              alternatives: before.alternatives + 2,
            },
            'nothing but the heading and the empty frames of the new round comes while the agent writes',
          );
          assert.deepEqual(
            await inWork(),
            roundFrames.map(() => 'Wird gezeichnet'),
            'every frame of the new round carries its mark',
          );
          assert.deepEqual(await shownPage(), pageBefore, 'the shown page stands still');
        }
        await shot(`g24-${name}-${kind}-2-running`);
        await writeFile(gates.end, '');
        if (kind === 'direct') await waitFor(isPageChanged, 'the page shows the change', 60_000);
        else
          await waitFor(
            async () => (await inRound(at + 1)) === 6 && (await heading()) === at,
            'the whole round',
            60_000,
          ).catch(async (error) => {
            throw new Error(`${error.message}: ${await inRound(at + 1)} chips, ${JSON.stringify(await standing())}`);
          });
        if (kind !== 'direct') {
          await waitFor(async () => !(await inWork()).length, 'every alternative can be picked', 60_000);
          await waitFor(async () => {
            const ready = (await framesOf()).filter((frame) => frame.ready).map(({ id: frame }) => frame);

            return roundFrames.every((frame) => ready.includes(frame));
          }, 'every alternative is painted');
          assert.deepEqual(await shownPage(), pageBefore, 'the round leaves the shown page as it was');
        }
        await waitFor(() => input.isEnabled(), 'the agent is free again');
        await page.waitForTimeout(1500);
        assert.equal(await context.count(), 1, `${label} is still selected after „${when}“`);
        assert.deepEqual([await drawn(), await changing()], [0, 0]);
        if (kind !== 'direct') assert.equal(await inRound(at + 1), 6, 'the whole round still stands');
        assert.equal(await page.locator('[data-in-work]').count(), 0, 'nothing is left in work');
        const marks = await page.getByText('Empfehlung', { exact: true }).count();
        assert.equal(marks > 0, kind !== 'direct', `${marks} recommendations after „${when}“`);
        const errors = await page.locator('et-chat-panel .text-et-tone-danger-text').allInnerTexts();
        assert.deepEqual(errors, [], 'the person misses nothing, so the chat names nothing');
        await shot(`g24-${name}-${kind}-3-landed`);
      }
    },
  );
}
