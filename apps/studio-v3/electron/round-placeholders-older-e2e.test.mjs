import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn } from './fixtures/explorer-rows.mjs';
import { alternativeOf } from './fixtures/further-studio.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { shot, viewOf, cameraOf, settled, taken, written, fakeAgentOf, SPLIT } from './fixtures/placeholder-rounds.mjs';

const SAID = {
  regal: ['{{ titel() }}', 'Heute frisch'],
  sorte: [' Euro', ' Taler'],
  spieltag: ['Spieltag', 'Heimrunde'],
  spiel: ['Gegen ', 'Zu Gast: '],
};

for (const { id, files, section, component } of SPLIT)
  for (const [kind, name] of [
    ['section', section],
    ['component', component],
  ])
    test(
      `${id}: an option of the older ${kind} round is picked while the newer one is drawn, which stays open`,
      { timeout: 300_000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), 'studio-v3-older-round-'));
        t.after(() => rm(dir, { recursive: true, force: true }));
        const script = join(dir, 'script.json');
        const gate = join(dir, 'gate');
        await fakeAgentOf(t, { dir, project: dir, script });
        const { page, product, pick, canvas } = await openProduct(t, files);
        const home = `${kind === 'component' ? 'components' : 'elements'}/${name}/${name}`;
        const [html, css, source] = ['html', 'css', 'component.ts'].map((type) => files[`${home}.${type}`]);
        const [from, to] = SAID[name];
        const said = html.replace(from, to);
        assert.notEqual(said, html);
        const roundOf = (number) =>
          ['a', 'b'].map((key) =>
            alternativeOf(
              `${kind === 'component' ? `components/${name}` : 'pages/start'}/${name}-round-${number}`,
              key,
              { html: number === 1 && key === 'b' ? said : html, css, source },
            ),
          );
        const [older, newer] = [roundOf(1), roundOf(2)];
        const say = 'Gezeichnet.';
        await writeFile(
          script,
          JSON.stringify([
            { when: 'Bitte ruhiger.', files: Object.assign({}, ...older), say },
            {
              when: 'Und jetzt lauter.',
              steps: [{ starts: Object.keys(newer[0]), files: newer[0] }],
              gate,
              files: Object.assign({}, ...newer),
              say,
            },
            { when: 'bernommen', files: {}, say: 'Gut.' },
          ]),
        );
        await waitFor(
          async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
          'the page paints',
        );
        await taken(page, 'page:desktop');
        const title = name[0].toUpperCase() + name.slice(1);
        if (kind === 'section') await markSectionIn(page, title);
        else await pick(title);
        const input = page.getByLabel('Nachricht an den Agent');
        const framesOf = async (number) =>
          (await viewOf(page)).frames.filter((frame) => frame.id.startsWith(`${kind}:${name}:r${number}:`));
        const row = (number) => page.locator(`[data-row="round-${number}"]`);
        const chip = (key) => page.locator(`[data-chip="${key}"]`);
        const button = page.getByRole('button', { name: 'Übernehmen', exact: true });
        const status = page.locator('et-chat-panel span.whitespace-pre-line');
        const read = () => readFile(join(product, `${home}.html`), 'utf8');

        await input.fill('Bitte ruhiger.');
        await input.press('Enter');
        await waitFor(async () => (await framesOf(1)).length === 4, 'the older round stands', 60_000);
        await waitFor(async () => (await status.count()) === 0, 'the agent is free', 60_000);
        await input.fill('Und jetzt lauter.');
        await input.press('Enter');
        await waitFor(async () => (await framesOf(2)).length === 2, 'the newer round is in work', 60_000);
        await waitFor(async () => (await framesOf(1)).length === 0, 'the older round folds');
        await settled(page);

        await row(1)
          .getByRole('button', { name: /Runde 1/u })
          .click();
        await waitFor(async () => (await framesOf(1)).length === 4, 'the older round opens');
        await settled(page);
        const olderFrame = `${kind}:${name}:r1:b:desktop`;
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await settled(page);
        assert.equal(await row(1).getByText('Empfehlung').count(), 0);
        assert.equal(await chip(`${kind}:${name}:r1:a:desktop`).getByText('Empfehlung').count(), 0);
        await chip(olderFrame).locator('[role="button"]').click();
        await shot(page, `${id}-${kind}-older-1-chosen`);
        await button.click({ timeout: 20_000 });
        await waitFor(async () => (await read()).includes(to), 'the older option is taken', 30_000);
        await waitFor(async () => (await row(1).count()) === 0, 'the picked round closes', 20_000);
        await settled(page);
        await shot(page, `${id}-${kind}-older-2-picked`);
        assert.equal(await status.count(), 1, 'the agent still works');
        assert.deepEqual(
          (await framesOf(2)).map(({ inWork }) => inWork),
          [true, true],
          'the newer round stays, in work',
        );

        await writeFile(gate, '');
        await waitFor(
          async () => {
            const frames = await framesOf(2);

            return frames.length === 4 && frames.every(({ inWork }) => !inWork);
          },
          'the newer round lands open',
          60_000,
        );
        await shot(page, `${id}-${kind}-older-3-landed`);
        assert.ok((await read()).includes(to), 'the pick stands');
      },
    );

for (const { id, files, section } of SPLIT) {
  test(
    `${id}: a view moved past the page while the agent draws stays there when the round lands`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-moved-past-'));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const script = join(dir, 'script.json');
      const gate = join(dir, 'gate');
      await fakeAgentOf(t, { dir, project: dir, script });
      const { page, product, canvas } = await openProduct(t, files);
      const [html, css, source] = ['html', 'css', 'component.ts'].map(
        (type) => files[`elements/${section}/${section}.${type}`],
      );
      const alternatives = ['a', 'b', 'c'].map((key) =>
        alternativeOf(`pages/start/${section}-round-1`, key, { html, css, source }),
      );
      const when = 'Bitte ruhiger.';
      const turn = { when, gate, steps: [{ files: alternatives[0] }], files: Object.assign({}, ...alternatives) };
      await writeFile(script, JSON.stringify([{ ...turn, say: 'Gezeichnet.' }]));
      await waitFor(
        async () => (await canvas().locator('[data-frame-box="page:desktop"] [data-ready]').count()) > 0,
        'the page paints',
      );
      await taken(page, 'page:desktop');
      await markSectionIn(page, section[0].toUpperCase() + section.slice(1));
      await settled(page);
      const input = page.getByLabel('Nachricht an den Agent');
      await input.fill(when);
      await input.press('Enter');
      await written(join(product, Object.keys(alternatives[0]).at(-1)));
      await settled(page);
      const area = await page.locator('et-canvas').boundingBox();
      const isPast = ({ scale, ty, frames }) => frames.every(({ y }) => ty + y * scale > area.height);
      for (let drag = 0; drag < 6 && !isPast(await viewOf(page)); drag += 1) {
        await page.mouse.move(area.x + 12, area.y + 100);
        await page.mouse.down();
        await page.mouse.move(area.x + 12, area.y + area.height - 150, { steps: 5 });
        await page.mouse.up();
      }
      const moved = await settled(page);
      assert.ok(isPast(moved), 'no frame is in view');
      await shot(page, `${id}-moved-past-1`);
      await writeFile(gate, '');
      const ofRound = ({ frames }) => frames.filter((frame) => frame.id.startsWith('section:'));
      await waitFor(async () => ofRound(await viewOf(page)).length === 6, 'the whole round stands', 60_000);
      const after = await settled(page);
      await shot(page, `${id}-moved-past-2`);
      assert.deepEqual(cameraOf(after), cameraOf(moved), 'the view stays where the person left it');
    },
  );
}
