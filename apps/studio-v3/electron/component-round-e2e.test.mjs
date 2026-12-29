import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeComponentPick } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { standingSplitOf } from './split-names-write.mjs';
import { finishedSplitOf } from './split-start-page.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const buttonOf = (icon) => `<button et-button type="button">Los <studio-icon name="${icon}"></studio-icon></button>`;
const WISHES = ['Bitte ruhiger.', 'Mehr Abstand hier.', 'Davon eine kräftigere Fassung.'];

/** A `claude` that answers the n-th wish with round n of the component `piece`, drawn from the files in `from`. */
const agentOf = async ({ piece, from }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-component-agent-'));
  const nested = Object.fromEntries(
    await Promise.all(
      ['component.ts', 'css', 'html', 'json'].map(async (type) => [
        type,
        await readFile(join(from, `nested.${type}`), 'utf8'),
      ]),
    ),
  );
  nested.html += buttonOf('check');
  const script = WISHES.map((when, index) => {
    const at = `components/${piece}/${piece}-round-${index + 1}`;

    return {
      when,
      say: `Runde ${index + 1}.`,
      files: {
        ...Object.fromEntries(Object.entries(nested).map(([type, text]) => [`${at}/nested.${type}`, text])),
        [`${at}/zweite.html`]: '<p class="neu"><i>{{ text() }}</i></p>' + buttonOf('arrow-right'),
        [`${at}/zweite.css`]: ':host { display: block; } .neu { color: rgb(160 40 20); }',
        [`${at}/zweite.component.ts`]: nested['component.ts'],
        [`${at}/zweite.json`]: JSON.stringify({ name: 'Zweite', why: 'Weil.' }),
      },
    };
  });
  const [bin, scriptPath, turns] = ['bin', 'script.json', 'turns.log'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(scriptPath, JSON.stringify(script));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: scriptPath,
    FAKE_AGENT_TURN_LOG: turns,
    STUDIO_V3_RECORD: '',
  });
  const clear = async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  };

  return { turns: () => readFile(turns, 'utf8').catch(() => ''), clear };
};

/** The id the component `piece` of `files` gets when Studio opens the product. */
const openedIdOf = async (t, files, piece) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-component-opened-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  const split = await standingSplitOf(dir, { written: [], open: new Map() });
  const { renamed } = split ? finishedSplitOf(split, { names: {} }) : { renamed: {} };

  return renamed[`components/${piece}`] ?? piece;
};

const productOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-component-round-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { dir: round } = await writeComponentPick(dir, one);
  const { section, piece } = one;
  const { tag } = JSON.parse(await readFile(join(dir, `components/${piece}/${piece}.json`), 'utf8'));
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) => /^(?:elements|components)\/|^pages\/start\/page\./u.test(path) && !path.startsWith(round));
  const files = Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
  delete files[`components/${piece}/changes.json`];
  files[`components/${piece}/${piece}.html`] += buttonOf('arrow-right');
  const member = (path, text) =>
    (files[path] = (files[path] ?? 'export class Teil {}').replace(/(export class [^{]*\{)/u, `$1 ${text}`));
  member('pages/start/page.component.ts', "protected readonly aussen = viewChild<any>('aussenRef');");
  member(`elements/${section}/${section}.component.ts`, "public readonly innen = viewChild<any>('innenRef');");
  files['pages/start/page.html'] = `${files['pages/start/page.html'].replace(
    `studio-element-${section}`,
    '$& #aussenRef',
  )}<p data-gelesen>{{ aussen()?.innen()?.text() }}</p>`;
  files[`elements/${section}/${section}.html`] = files[`elements/${section}/${section}.html`].replace(
    `studio-component-${piece}`,
    '$& #innenRef',
  );
  Object.assign(files, {
    'pages/team/page.json': JSON.stringify({ free: true, split: true, name: 'Team' }),
    'pages/team/content.html': `<section data-section="gruppe" data-name="Gruppe"><${tag} studio-component-${piece} text="Weiter"></${tag}></section>`,
    'pages/team/content.css': '',
    'pages/team/content.component.ts': 'export class Team {}',
  });

  return { files, from: join(dir, round), openedId: await openedIdOf(t, files, piece) };
};

for (const one of PICKS.slice(1)) {
  const { name } = one;
  test(
    `${name}: a wish and pins on a component each bring a round in place, and a pick holds on every page`,
    { timeout: 420_000 },
    async (t) => {
      const { files, from, openedId: piece } = await productOf(t, one);
      const agent = await agentOf({ piece, from });
      const app = await openProduct(t, files).finally(() => t.after(agent.clear));
      const { page, product, canvas } = app;
      const label = JSON.parse(files[`components/${one.piece}/${one.piece}.json`]).name;
      const row = (text) => page.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${text}"]`) });
      const usesIn = (frame) =>
        canvas()
          .locator(`[data-frame-box="${frame}"]`)
          .evaluate(
            (box, id) =>
              [...box.querySelectorAll(`[studio-component-${id}]`)].map(
                (use) => !!use.querySelector('.neu, [studio-component-marke]'),
              ),
            piece,
          );
      const iconsIn = (frame) =>
        canvas().evaluate(
          (icons) => [
            ...new Set([...document.querySelectorAll(icons)].map((icon) => getComputedStyle(icon).maskImage)),
          ],
          `[data-frame-box="${frame}"] [studio-component-${piece}] button[et-button] studio-icon`,
        );
      const allNew = (frame, least = frame.startsWith('component:') ? 1 : 2) =>
        waitFor(async () => {
          const uses = await usesIn(frame);

          return uses.length >= least && uses.every(Boolean) ? uses : null;
        }, `every use in ${frame} is new`);
      await waitFor(async () => (await usesIn('page:desktop')).length > 1, 'the page paints').catch(async (error) => {
        await app.shot(`component-${name}-error`);
        throw new Error(`${error.message} ${await canvas().locator('body').innerText()} ${app.errors.join('\n')}`);
      });
      assert.ok((await usesIn('page:desktop')).every((isNew) => !isNew));
      const oldIcon = await iconsIn('page:desktop');
      assert.match(oldIcon.join(), /^url\([^,]+,[^,]*\)$/u);
      await app.shot(`component-${name}-1-before`);

      await componentRowsIn(page, label).first().click();
      // The frame keeps the id the row had at the click: the window can learn the new names later than the canvas.
      const drawing = canvas()
        .locator([piece, one.piece].map((id) => `[data-frame-box^="drawing-${id}-"]`).join(', '))
        .filter({ has: canvas().locator(`[studio-component-${piece}]`) })
        .first();
      await drawing.waitFor();

      const told = (text) =>
        waitFor(async () => (await agent.turns()).includes(text), `the agent is told ${text}`).catch(async (error) => {
          throw new Error(`${error.message}: ${await agent.turns()}`);
        });
      const pinOn = async (frame, text) => {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(1000);
        const at = await canvas().locator(`[data-frame-box="${frame}"]`).first().boundingBox();
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(at.x + at.width / 3, at.y + at.height / 2);
        const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
        await field.fill(text);
        await field.press('Enter');
        await page
          .locator(`[data-pin][title="${text}"]`)
          .waitFor()
          .catch(async (error) => {
            await app.shot(`component-${name}-error`);
            throw new Error(`${error.message}: ${JSON.stringify(at)}`);
          });
        await page.getByRole('button', { name: '1 Kommentar senden' }).click();
        await page.getByRole('button', { name: 'Bewegen (V)' }).click();
        await told(text);
      };
      const answered = (text) =>
        waitFor(
          async () => !(await page.locator(`[data-pin][title="${text}"]`).count()),
          `the round answers the pin „${text}“`,
        );
      await page.getByLabel('Nachricht an den Agent').fill(WISHES[0]);
      await page.getByLabel('Nachricht an den Agent').press('Enter');
      await told(`(Komponente ${piece}).`);

      const shown = `component:${piece}:r1:nested:desktop`;
      await allNew(shown).catch(async (error) => {
        await app.shot(`component-${name}-error`);
        const said = await canvas().locator('body').innerText();
        throw new Error(`${error.message}: ${said.slice(0, 1500)} ${app.errors.join('\n').slice(0, 1500)}`);
      });
      await allNew(`component:${piece}:r1:zweite:desktop`);
      await allNew(`component:${piece}:r1:nested:phone`);
      await allNew(`component:${piece}:r1:zweite:phone`);
      const newIcon = await iconsIn(shown);
      assert.equal(newIcon.length, 1);
      assert.notDeepEqual(newIcon, oldIcon);
      assert.deepEqual(await iconsIn(`component:${piece}:r1:zweite:desktop`), oldIcon);
      const readThrough = await canvas()
        .locator(`[data-frame-box="${shown}"] [data-gelesen]`)
        .evaluate((element) => element.textContent.trim());
      assert.ok(readThrough, 'a viewChild reads the component through its element');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1000);
      await app.shot(`component-${name}-2-round`);

      await pinOn(await drawing.getAttribute('data-frame-box'), WISHES[1]);
      await told(`Komponente ${piece}, Breite`);
      await allNew(`component:${piece}:r2:nested:desktop`);
      await answered(WISHES[1]);
      await pinOn(`component:${piece}:r2:zweite:desktop`, WISHES[2]);
      await told(`aus Runde 2, `);
      await allNew(`component:${piece}:r3:nested:desktop`);
      await answered(WISHES[2]);

      const further = `component:${piece}:r3:nested:desktop`;
      const drawnIn = (frame) =>
        canvas()
          .locator(`[data-frame-box="${frame}"]`)
          .evaluate((box) => ({
            sections: [...box.querySelectorAll('[data-section]')].map(({ dataset }) => dataset.section),
            text: box.innerText,
          }));
      const openedFromHome = await drawnIn(further);
      await row('Team').first().click();
      await canvas().locator('[data-frame-box="page:desktop"] [data-section="gruppe"]').first().waitFor();
      await componentRowsIn(page, label).last().click();
      await allNew(further);
      assert.deepEqual(await drawnIn(further), openedFromHome);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1000);
      await app.shot(`component-${name}-3-further`);

      const box = await canvas().locator(`[data-frame-box="${further}"]`).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        async () =>
          /studio-component-marke/u.test(await readFile(join(product, `components/${piece}/${piece}.html`), 'utf8')),
        'the pick is written',
      );
      await waitFor(
        async () => (await canvas().locator(`[data-frame-box^="component:${piece}:"]`).count()) === 0,
        'the round closes after the pick',
      );
      await row('Startseite').first().click();
      await allNew('page:desktop').catch(async (error) => {
        await app.shot(`component-${name}-error`);
        const frames = (await app.framesOf()).map(({ id, ready }) => `${id} ${ready}`).join(', ');
        const uses = await usesIn('page:desktop').catch(() => 'no page');
        throw new Error(`${error.message}: ${uses} in ${frames}; ${app.errors.join(' ').slice(0, 500)}`);
      });
      assert.ok(await canvas().locator('[data-frame-box="page:desktop"] [studio-component-marke]').count());
      assert.deepEqual(await iconsIn('page:desktop'), newIcon);
      await app.shot(`component-${name}-4-after`);
      await row('Team').first().click();
      await canvas().locator('[data-frame-box="page:desktop"] [data-section="gruppe"]').first().waitFor();
      await allNew('page:desktop', 1);
      await app.shot(`component-${name}-5-further-after`);
    },
  );
}

for (const [width, height] of [
  [1600, 1000],
  [1280, 720],
]) {
  const [one] = PICKS.slice(1);
  test(
    `${one.name}: a round keeps its heading in view when the component above it is measured only then, ${width} x ${height}`,
    { timeout: 240_000 },
    async (t) => {
      const { files, from, openedId: piece } = await productOf(t, one);
      const { clear } = await agentOf({ piece, from });
      const gateDir = await mkdtemp(join(tmpdir(), 'studio-component-names-'));
      t.after(() => rm(gateDir, { recursive: true, force: true }));
      process.env.FAKE_AGENT_NAMES_GATE = join(gateDir, 'names');
      const { page, product, canvas, shot } = await openProduct(t, files).finally(() => t.after(clear));
      await page.setViewportSize({ width, height });
      const label = JSON.parse(files[`components/${one.piece}/${one.piece}.json`]).name;
      const settled = async (id) => {
        await canvas().locator(`[data-frame-id^="${id}"][data-ready]`).first().waitFor({ timeout: 60_000 });
        await page.waitForTimeout(3_000);
      };
      const headingTop = async () => {
        const view = await page.locator('iframe[title="Canvas"]').boundingBox();

        return (await page.locator('[data-row="round-1"]').boundingBox()).y - view.y;
      };
      await componentRowsIn(page, label).first().click({ timeout: 60_000 });
      await settled(`drawing-${one.piece}-`);

      await writeFile(process.env.FAKE_AGENT_NAMES_GATE, '');
      await waitFor(
        () => readFile(join(product, `components/${piece}/${piece}.html`), 'utf8').catch(() => null),
        'the names land',
      );
      await page.getByLabel('Nachricht an den Agent').fill(WISHES[0]);
      await page.getByLabel('Nachricht an den Agent').press('Enter');
      await settled(`component:${piece}:r1:zweite:desktop`);
      await shot(`component-${one.name}-heading-${width}`);
      const top = await headingTop();
      assert.ok(Math.abs(top - 72) <= 2, `the new round stands ${top} below the top of the canvas`);
    },
  );
}
