import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { PICKS, writeComponentPick } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const productOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-component-round-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { dir: round } = await writeComponentPick(dir, one);
  const { section, piece } = one;
  const { tag } = JSON.parse(await readFile(join(dir, `components/${piece}/${piece}.json`), 'utf8'));
  const paths = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter(
      (path) => /^(?:elements|components)\/|^pages\/start\/page\.|^parts\.json$/u.test(path) && !path.startsWith(round),
    );
  const files = Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
  delete files[`components/${piece}/changes.json`];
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

  return { files, round, from: join(dir, round) };
};

for (const one of PICKS) {
  const { name, piece } = one;
  test(
    `${name}: a component has a round in place, and its pick holds at every use`,
    { timeout: 300_000 },
    async (t) => {
      const { files, round, from } = await productOf(t, one);
      const app = await openProduct(t, files);
      const { page, product, canvas } = app;
      const label = JSON.parse(files[`components/${piece}/${piece}.json`]).name;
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
      const allNew = (frame) =>
        waitFor(async () => {
          const uses = await usesIn(frame);

          return uses.length > 1 && uses.every(Boolean) ? uses : null;
        }, `every use in ${frame} is new`);
      await waitFor(async () => (await usesIn('page:desktop')).length > 1, 'the page paints').catch(async (error) => {
        await app.shot(`component-${name}-error`);
        throw new Error(`${error.message} ${await canvas().locator('body').innerText()} ${app.errors.join('\n')}`);
      });
      assert.ok((await usesIn('page:desktop')).every((isNew) => !isNew));
      await app.shot(`component-${name}-1-before`);

      const folder = page.locator('[role="treeitem"]').filter({ hasText: 'Bausteine' }).last();
      if ((await folder.getAttribute('aria-expanded')) === 'false')
        await folder.locator('et-tree-marker').first().click();
      await row(label).first().click();
      await canvas().locator(`[data-frame-box^="component-${piece}:"]`).first().waitFor();

      await mkdir(join(product, round), { recursive: true });
      await writeFile(join(product, `components/${piece}/changes.json`), JSON.stringify({ asked: [piece] }));
      for (const file of await readdir(from))
        if (/^nested\./u.test(file)) await cp(join(from, file), join(product, round, file));
      await writeFile(join(product, round, 'zweite.html'), '<p class="neu"><i>{{ text() }}</i></p>');
      await writeFile(join(product, round, 'zweite.css'), ':host { display: block; } .neu { color: rgb(160 40 20); }');
      await cp(join(from, 'nested.component.ts'), join(product, round, 'zweite.component.ts'));
      await writeFile(join(product, round, 'zweite.json'), JSON.stringify({ name: 'Zweite', why: 'Weil.' }));

      const shown = `component:${piece}:r1:nested:desktop`;
      await allNew(shown).catch(async (error) => {
        await app.shot(`component-${name}-error`);
        const said = await canvas().locator('body').innerText();
        throw new Error(`${error.message}: ${said.slice(0, 1500)} ${app.errors.join('\n').slice(0, 1500)}`);
      });
      await allNew(`component:${piece}:r1:zweite:desktop`);
      const readThrough = await canvas()
        .locator(`[data-frame-box="${shown}"] [data-gelesen]`)
        .evaluate((element) => element.textContent.trim());
      assert.ok(readThrough, 'a viewChild reads the component through its element');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1000);
      await app.shot(`component-${name}-2-round`);

      const box = await canvas().locator(`[data-frame-box="${shown}"]`).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        async () =>
          /studio-component-marke/u.test(await readFile(join(product, `components/${piece}/${piece}.html`), 'utf8')),
        'the pick is written',
      );
      await row('Startseite').first().click();
      await allNew('page:desktop').catch(async (error) => {
        await app.shot(`component-${name}-error`);
        const frames = (await app.framesOf()).map(({ id, ready }) => `${id} ${ready}`).join(', ');
        const uses = await usesIn('page:desktop').catch(() => 'no page');
        throw new Error(`${error.message}: ${uses} in ${frames}; ${app.errors.join(' ').slice(0, 500)}`);
      });
      assert.ok(await canvas().locator('[data-frame-box="page:desktop"] [studio-component-marke]').count());
      await app.shot(`component-${name}-3-after`);
    },
  );
}
