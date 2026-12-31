import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { partVariantsRowIn } from './fixtures/explorer-rows.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { chipSettled, chooseProduct, openProduct } from './fixtures/split-canvas.mjs';
import { stepButtonsOf, workOf } from './fixtures/step-buttons.mjs';
import { filesOf, pageIn, roundIn, SHOTS, studioOn } from './fixtures/step-view.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';
import { THEMES_FILE, themesIn, themesTextOf } from './product-themes.mjs';

for (const one of PICKS) {
  test(`${one.name}: undo leads to the first of two hidden changed sections`, { timeout: 240_000 }, async (t) => {
    const files = await filesOf(t, one, { named: true });
    const sections = one.name === 'lagerleitstand' ? ['kennzahlen', 'auftraege'] : ['leistungen', 'fragen'];
    const paths = sections.map((id) => `elements/${id}/${id}.html`);
    const changed = Object.fromEntries(paths.map((path) => [path, `${files[path]}\n<p>Gemeinsamer Stand</p>`]));
    files['pages/start/page.html'] += '<section data-section="abstand" style="min-height: 1600px">Abstand</section>';
    const wish = 'Bitte beide Bereiche ergänzen.';
    const agent = await toldAgent([{ when: wish, files: changed, say: 'Fertig.' }]);
    t.after(agent.clear);
    const { page, product, canvas } = await openProduct(t, files);
    const { undoOnce, undo } = stepButtonsOf(page);
    const { isFree } = workOf(page);
    const shot = async (of, name) => {
      if (!SHOTS || name !== 'undone') return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-many-${one.name}.png`) });
    };
    const { settled, sectionSeen } = studioOn(page, shot);
    const isWritten = async (version) =>
      (
        await Promise.all(paths.map(async (path) => (await readFile(join(product, path), 'utf8')) === version[path]))
      ).every(Boolean);
    await settled('opened');
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    await waitFor(() => isWritten(changed), 'both sections changed');
    await waitFor(isFree, 'the agent finished');
    await waitFor(() => undo.isEnabled(), 'the change can be undone');
    const desktop = canvas().locator('[data-frame-box="page:desktop"]');
    await waitFor(
      async () => (await desktop.getByText('Gemeinsamer Stand', { exact: true }).count()) === 2,
      'both changes painted',
    );
    for (let time = 0; time < 4; time++) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await settled('zoomed');
    const tail = (await sectionSeen('abstand')).boxes.find(({ device }) => device === 'desktop');
    assert.ok(tail, 'the page has an unchanged section to scroll to');
    await page.evaluate((top) => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      canvas.viewMovedByHand();
      canvas.viewMoved = true;
      canvas.ty.update((ty) => ty - top - 40);
    }, tail.top);
    const left = await settled('scrolled away');
    assert.ok(pageIn(left));
    for (const section of sections) assert.equal((await sectionSeen(section)).isSeen, false);

    await undoOnce();
    await waitFor(() => isWritten(files), 'both sections restored by one undo');
    await waitFor(
      async () => (await desktop.getByText('Gemeinsamer Stand', { exact: true }).count()) === 0,
      'both restored sections painted',
    );
    const after = await settled('undone');
    assert.ok((await sectionSeen(sections[0])).isSeen, 'the first changed section in page order is in sight');
    assert.equal(after.view[0], left.view[0], 'the zoom stays');
  });
}

for (const one of PICKS) {
  test(`${one.name}: undo and redo leave zoom and place of the canvas alone`, { timeout: 240_000 }, async (t) => {
    const { section } = one;
    const files = await filesOf(t, one);
    const app = await openProduct(t, files);
    const { page } = app;
    let at = 0;
    const shot = async (of, name) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `${one.name}-${++at}-${name}.png`) });
    };
    const { undo, redo, settled, step, wheel, sectionSeen } = studioOn(page, shot);
    const part = async (name, run) => {
      t.diagnostic(name);
      await run();
    };
    const chip = `section:${section}:r1:fresh:desktop`;
    const zoom = async (name, times) => {
      for (let time = 0; time < times; time++) await page.getByRole('button', { name, exact: true }).click();
    };

    await partVariantsRowIn(page).click();
    await chipSettled(app, chip);
    await settled('opened');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await waitFor(() => undo.isEnabled(), 'picked');
    const fitted = await settled('picked');

    await part('the round shows', async () => {
      for (const time of [1, 2]) {
        const back = await step(undo, `undo-${time}`);
        assert.ok(roundIn(back));
        assert.deepEqual(back.view, fitted.view);
        assert.deepEqual((await step(redo, `redo-${time}`)).view, fitted.view);
      }
    });

    await page.getByRole('button', { name: 'Einpassen' }).click();
    await zoom('Vergrößern', 4);
    const near = await settled('near');

    await part('zoomed in, the round is out of view', async () => {
      const back = await step(undo, 'near-undo');
      assert.ok((await sectionSeen(section)).isSeen, 'the undone section on the page is in sight');
      assert.equal(back.view[0], near.view[0]);
      assert.deepEqual((await step(redo, 'near-redo')).view, near.view);
    });

    await part('zoomed in, moved by hand between the steps', async () => {
      await step(undo, 'moved-undo');
      await wheel({ x: 30 });
      const moved = await settled('moved');
      const after = await step(redo, 'moved-redo');
      assert.equal(after.view[0], moved.view[0]);
      assert.notDeepEqual(after.view, near.view);
      assert.ok(pageIn(after));
    });

    await part('the way back in the chat line', async () => {
      const before = await settled('chat-before');
      const back = await step(undo, 'chat-undo');
      assert.ok((await sectionSeen(section)).isSeen, 'the undone section on the page is in sight');
      assert.equal(back.view[0], before.view[0]);
      const way = page.locator('et-chat-panel').getByRole('button', { name: 'Zurück zu diesem Stand', exact: true });
      const after = await step(way.last(), 'chat-way-back');
      assert.deepEqual(after.view, before.view);
    });

    await part('a restart between undo and redo', async () => {
      const left = await step(undo, 'restart-undo');
      await app.stop();
      const { page: again } = await launchCanvasApp(t, { dir: app.dir, project: app.project });
      await chooseProduct(again, /Produkt A/u);
      const next = studioOn(again, shot);
      await partVariantsRowIn(again).click();
      await waitFor(async () => (await next.read()).isOpen, 'the round shows again');
      const opened = await next.settled('restarted');
      const after = await next.step(next.redo, 'restart-redo');
      t.diagnostic(JSON.stringify({ left, opened, after }));
      assert.equal(after.view[0], opened.view[0]);
      assert.ok(pageIn(after));
    });
  });
}

for (const one of PICKS) {
  test(`${one.name}: only the undo that reopens a round leads to it`, { timeout: 240_000 }, async (t) => {
    const design = join(checkedInCase, '.ethlete', 'design');
    const [id] = Object.keys(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
    const original = await readFile(join(design, id, THEMES_FILE), 'utf8');
    const themes = themesIn(original);
    const color = themes.colorThemes.find((theme) => theme.isDefault).primary.color;
    color.default = color.default
      .split(' ')
      .map((channel) => (Number(channel) + 1) % 256)
      .join(' ');
    const changed = themesTextOf(themes);
    const wish = 'Bitte nur die Hauptfarbe ändern.';
    const agent = await toldAgent([{ when: wish, files: { [THEMES_FILE]: changed }, say: 'Fertig.' }]);
    t.after(agent.clear);
    const app = await openProduct(t, await filesOf(t, one));
    const { page, product } = app;
    const shot = async (of, name) => {
      if (!SHOTS || name !== 'colour undone') return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-once-${one.name}.png`) });
    };
    const { undo, redo, settled, step } = studioOn(page, shot);
    const { undoOnce } = stepButtonsOf(page);
    const { isFree } = workOf(page);
    const colorIs = async (text) => (await readFile(join(product, THEMES_FILE), 'utf8')) === text;

    await partVariantsRowIn(page).click();
    await chipSettled(app, `section:${one.section}:r1:fresh:desktop`);
    await settled('opened');
    assert.ok(await colorIs(original));
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    await waitFor(() => colorIs(changed), 'only the foundation colour changed');
    await waitFor(isFree, 'the colour change finished');
    await settled('colour changed');
    const drop = page.locator('[data-row="round-1"]').getByRole('button', { name: 'Verwerfen', exact: true });
    await step(drop, 'discarded');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    for (let time = 0; time < 6; time++) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();

    const leave = async () => {
      await page.evaluate(() => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        const standing = canvas.layout().frames.find(({ id }) => id === 'page:desktop');
        canvas.viewMovedByHand();
        canvas.viewMoved = true;
        canvas.ty.set(24 - standing.y * canvas.scale());
      });
      const left = await settled('scrolled away');
      assert.ok(pageIn(left));
      assert.equal(roundIn(left), false, 'the round is out of sight');

      return left;
    };

    const before = await leave();
    const opened = await step(undo, 'undo reopens round');
    assert.ok(roundIn(opened), 'undo 1 leads to the reopened round');
    assert.equal(opened.view[0], before.view[0]);
    const left = await leave();
    await undoOnce();
    await waitFor(() => colorIs(original), 'undo 2 restores only the colour');
    const undone = await settled('colour undone');
    assert.ok(undone.isOpen, 'undo 2 leaves the round open');
    assert.deepEqual(undone.view, left.view, 'undo 2 leaves the view where the person put it');
    await waitFor(() => redo.isEnabled(), 'the colour change can be redone');
    await redo.click();
    await waitFor(() => colorIs(changed), 'redo changes only the colour');
    const redone = await settled('colour redone');
    assert.ok(redone.isOpen, 'redo leaves the round open');
    assert.deepEqual(redone.view, left.view, 'redo leaves the view where the person put it');
  });
}

for (const one of PICKS) {
  test(`${one.name}: undoing Verwerfen brings the hidden round into view`, { timeout: 240_000 }, async (t) => {
    const app = await openProduct(t, await filesOf(t, one));
    const { page } = app;
    const { undo, settled, step } = studioOn(page, () => undefined);

    await partVariantsRowIn(page).click();
    await chipSettled(app, `section:${one.section}:r1:fresh:desktop`);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    const drop = page.locator('[data-row="round-1"]').getByRole('button', { name: 'Verwerfen', exact: true });
    await step(drop, 'discarded');

    await page.getByRole('button', { name: 'Einpassen' }).click();
    for (let time = 0; time < 6; time++) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    const pageFillsView = await page.evaluate(() => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const standing = canvas.layout().frames.find(({ id }) => id === 'page:desktop');
      if (!standing) return false;
      canvas.viewMovedByHand();
      canvas.viewMoved = true;
      canvas.ty.set(24 - standing.y * canvas.scale());

      return 24 + standing.h * canvas.scale() >= canvas.viewport().nativeElement.clientHeight;
    });
    assert.ok(pageFillsView, 'the restored round will be below the view');
    const left = await settled('left-on-page');
    assert.ok(pageIn(left));
    assert.equal(roundIn(left), false);

    const back = await step(undo, 'undo-verwerfen');
    assert.ok(roundIn(back), 'the restored round is in sight');
    assert.equal(back.view[0], left.view[0], 'the zoom stays');
  });
}
