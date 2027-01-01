import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { markSectionIn, pageRowIn, partVariantsRowIn } from './fixtures/explorer-rows.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { chipSettled, openProduct } from './fixtures/split-canvas.mjs';
import { workOf } from './fixtures/step-buttons.mjs';
import { BESIDE, filesOf, pageIn, SHOTS, studioOn } from './fixtures/step-view.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

for (const one of PICKS) {
  test(`${one.name}: a step whose section is out of sight leads to it on the page`, { timeout: 240_000 }, async (t) => {
    const { section } = one;
    const app = await openProduct(t, await filesOf(t, one));
    const { page } = app;
    const shot = async (of, name) => {
      if (!SHOTS || !name.startsWith('shot-')) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-view2-${one.name}-${name.slice(5)}.png`) });
    };
    const { undo, redo, settled, step, sectionSeen } = studioOn(page, shot);
    const chip = `section:${section}:r1:fresh:desktop`;

    await partVariantsRowIn(page).click();
    await chipSettled(app, chip);
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await chipSettled(app, chip);
    await page.locator(`[data-chip="${chip}"] [role="button"]`).click();
    await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
    await waitFor(() => undo.isEnabled(), 'picked');
    await settled('picked');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    for (let time = 0; time < 4; time++) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await settled('near');

    /** Moves the view as a hand does; a drag over the page would move its marked section. */
    const drag = (y) =>
      page.evaluate((by) => {
        const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
        canvas.viewMovedByHand();
        canvas.viewMoved = true;
        canvas.ty.update((ty) => ty + by);
      }, y);
    const leave = async () => {
      for (const y of [500, -500])
        for (let time = 0; time < 10; time++) {
          await drag(y);
          const at = await settled('left');
          if (!pageIn(at)) break;
          if (!(await sectionSeen(section)).isSeen) return at;
        }

      return assert.fail('the section leaves the view while the page stays in it');
    };
    const way = page.locator('et-chat-panel').getByRole('button', { name: 'Zurück zu diesem Stand', exact: true });
    for (const [name, button] of [
      ['undo', () => undo],
      ['redo', () => redo],
      ['undo-again', () => undo],
      ['back', () => way.last()],
    ]) {
      const left = await leave();
      await step(button(), name);
      await waitFor(async () => (await sectionSeen(section)).isWhole, `${name} leads to the section`, 30_000);
      const after = await settled(`shot-${name}`);
      const seen = await sectionSeen(section);
      t.diagnostic(JSON.stringify({ name, left: left.view, after: after.view, seen }));
      assert.ok(seen.isWhole, `${name}: the section is in sight on the page`);
      assert.equal(after.view[0], left.view[0], `${name}: the zoom stays`);
    }
  });
}

for (const one of PICKS) {
  test(`${one.name}: a step from another page leads sideways to its section`, { timeout: 240_000 }, async (t) => {
    const { id, name, words, css } = BESIDE[one.name];
    const files = Object.fromEntries(
      Object.entries(await filesOf(t, one, { named: true })).filter(([file]) => !file.includes('-round-1/')),
    );
    const path = `elements/${id}/${id}.html`;
    const changed = files[path].replace(...words);
    assert.notEqual(changed, files[path]);
    files['pages/start/page.css'] = `${files['pages/start/page.css'] ?? ''}\n${css}`;
    files['pages/team/page.json'] = JSON.stringify({ free: true, split: true, name: 'Team' });
    files['pages/team/content.html'] = '<section data-section="leute" data-name="Leute"><h1>Leute</h1></section>';
    const wish = 'Bitte den Bereich anders nennen.';
    const agent = await toldAgent([{ when: wish, files: { [path]: changed }, say: 'Fertig.' }]);
    t.after(agent.clear);
    const { page, product, canvas } = await openProduct(t, files);
    const shot = async (of, step) => {
      if (!SHOTS || !step.startsWith('beside-')) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-side-${one.name}-${step.slice(7)}.png`) });
    };
    const { undo, redo, read, settled, sectionSeen } = studioOn(page, shot);
    const desktop = canvas().locator('[data-frame-box="page:desktop"]');
    const showsTeam = async () => (await desktop.getByRole('heading', { name: 'Leute', exact: true }).count()) === 1;
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    await waitFor(async () => (await readFile(join(product, path), 'utf8')) === changed, 'the section changed');
    await waitFor(workOf(page).isFree, 'the agent finished');
    await settled('changed');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await settled('fitted');
    while ((await read()).view[0] < 1.4) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await settled('zoomed');
    const toLeftEdge = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const { x, y } = view.layout().frames.find((frame) => frame.id === 'page:desktop');
        view.viewMovedByHand();
        view.viewMoved = true;
        view.tx.set(24 - x * view.scale());
        view.ty.set(24 - y * view.scale());
      });
    const leave = async () => {
      await pageRowIn(page, 'Team').click();
      await waitFor(showsTeam, 'the other page shows');
      await settled('other page');
    };
    const go = async (button, step, text) => {
      await button.click();
      await waitFor(async () => (await readFile(join(product, path), 'utf8')) === text, `${step} written`);
      await waitFor(async () => !(await showsTeam()), `${step} opens the page`);
      await waitFor(() => (button === undo ? redo : undo).isEnabled(), `${step} is done`);

      return settled(`beside-${step}`);
    };

    for (const [step, button, text] of [
      ['undo', undo, files[path]],
      ['redo', redo, changed],
    ]) {
      await toLeftEdge();
      const left = await settled('left edge');
      assert.ok(left.view[0] >= 1.4, `${step}: the page stands close`);
      assert.equal((await sectionSeen(id)).isSeen, false, `${step}: the section is out of sight before`);
      await leave();
      await go(button, step, text);
      await waitFor(async () => (await sectionSeen(id)).isSeen, `${step} leads to the section`, 10_000);
      const after = await settled(`beside-${step}`);
      assert.ok((await sectionSeen(id)).isSeen, `${step}: the section is in sight`);
      assert.equal(after.view[0], left.view[0], `${step}: the zoom stays`);
    }

    const kept = await settled('in sight');
    await leave();
    assert.deepEqual((await go(undo, 'in-sight', files[path])).view, kept.view, 'a section in sight moves nothing');

    await toLeftEdge();
    await settled('left edge');
    assert.equal((await sectionSeen(id)).isSeen, false);
    await markSectionIn(page, name);
    await settled('row');
    assert.ok((await sectionSeen(id)).isSeen, 'a click on its row leads to the section');
  });
}

for (const one of PICKS) {
  test(`${one.name}: a step stays with the copy of the page that was in view`, { timeout: 400_000 }, async (t) => {
    const { id, words, css } = BESIDE[one.name];
    const files = Object.fromEntries(
      Object.entries(await filesOf(t, one, { named: true })).filter(([file]) => !file.includes('-round-1/')),
    );
    const path = `elements/${id}/${id}.html`;
    const changed = files[path].replace(...words);
    assert.notEqual(changed, files[path]);
    files['pages/start/page.css'] = `${files['pages/start/page.css'] ?? ''}\n${css}`;
    files['pages/team/page.json'] = JSON.stringify({ free: true, split: true, name: 'Team' });
    files['pages/team/content.html'] = '<section data-section="leute" data-name="Leute"><h1>Leute</h1></section>';
    const wish = 'Bitte den Bereich anders nennen.';
    const agent = await toldAgent([{ when: wish, files: { [path]: changed }, say: 'Fertig.' }]);
    t.after(agent.clear);
    const { page, product, canvas } = await openProduct(t, files);
    const shot = async (of, step) => {
      if (!SHOTS || !step.startsWith('beside-')) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-copy-${one.name}-${step.slice(7)}.png`) });
    };
    const { undo, redo, read, settled, sectionSeen } = studioOn(page, shot);
    const desktop = canvas().locator('[data-frame-box="page:desktop"]');
    const showsTeam = async () => (await desktop.getByRole('heading', { name: 'Leute', exact: true }).count()) === 1;
    const input = page.getByLabel('Nachricht an den Agent');
    await input.fill(wish);
    await input.press('Enter');
    await waitFor(async () => (await readFile(join(product, path), 'utf8')) === changed, 'the section changed');
    await waitFor(workOf(page).isFree, 'the agent finished');
    await settled('changed');
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await settled('fitted');
    while ((await read()).view[0] < 2.4) await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await settled('zoomed');
    const leave = async () => {
      await pageRowIn(page, 'Team').click();
      await waitFor(showsTeam, 'the other page shows');
      await settled('other page');
    };
    const copiesInView = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const { clientWidth } = view.viewport().nativeElement;
        const [scale, tx] = [view.scale(), view.tx()];

        return view
          .layout()
          .frames.filter(({ variant, x, w }) => !variant && tx + (x + w) * scale > 0 && tx + x * scale < clientWidth)
          .map(({ device }) => device);
      });
    const choose = (name) => page.getByRole('radio', { name, exact: true }).click();
    const standAt = async (device, { section, isStrip = false } = {}) => {
      const box = section && (await sectionSeen(section)).boxes.find((of) => of.device === device);
      await page.evaluate(
        ([shown, top, isOnlyStrip]) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          const pages = view.layout().frames.filter(({ variant }) => !variant);
          const { x, y, w } = pages.find((frame) => frame.id === `page:${shown}`);
          const { clientWidth } = view.viewport().nativeElement;
          const strip = clientWidth / 5;
          const isLast = pages.every((frame) => frame.x <= x);
          view.viewMovedByHand();
          view.viewMoved = true;
          const left = isLast ? strip - w * view.scale() : clientWidth - strip;
          view.tx.set((isOnlyStrip ? left : 24) - x * view.scale());
          view.ty.update((ty) => (top === null ? 24 - y * view.scale() : ty + 60 - top));
        },
        [device, box ? box.top : null, isStrip],
      );
      const stood = await settled(`beside-${isStrip ? 'strip' : 'at'}-${device}`);
      if (isStrip) assert.deepEqual(await copiesInView(), [device], 'only a strip of this copy is in view');

      return stood;
    };
    const versions = [files[path], changed];
    let at = 1;
    const press = {
      button: () => [undo, redo][at].click(),
      keys: () => page.keyboard.press(at ? 'Control+Shift+z' : 'Control+z'),
    };
    const stepBy = async (way, name, { movesFrom } = {}) => {
      at = 1 - at;
      await press[way]();
      await waitFor(async () => (await readFile(join(product, path), 'utf8')) === versions[at], `${name} written`);
      await waitFor(() => [redo, undo][at].isEnabled(), `${name} is done`);
      await waitFor(async () => !(await showsTeam()), `${name} shows the page`);
      if (movesFrom)
        await waitFor(async () => (await read()).view[2] !== movesFrom.view[2], `${name} moves the view`, 10_000);

      return settled(`beside-${name}`);
    };

    for (const [chosen, stood] of [
      ['Desktop', 'phone'],
      ['Mobil', 'desktop'],
    ])
      for (const way of ['button', 'keys'])
        for (const isAway of [true, false])
          for (const isStrip of [false, true]) {
            const name = `${isStrip ? 'strip-' : ''}${stood}-${way}-${isAway ? 'away' : 'open'}`;
            await choose(chosen);
            const left = await standAt(stood, { isStrip });
            assert.equal((await sectionSeen(id)).isSeen, false, `${name}: the section is out of sight before`);
            if (isAway) await leave();
            const after = await stepBy(way, name, { movesFrom: left });
            assert.deepEqual((await sectionSeen(id)).devices, [stood], `${name}: the section shows in the copy left`);
            assert.equal(after.view[0], left.view[0], `${name}: the zoom stays`);
          }

    await choose('Desktop');
    const kept = await standAt('phone', { section: id });
    assert.deepEqual((await sectionSeen(id)).devices, ['phone']);
    await leave();
    assert.deepEqual((await stepBy('button', 'in-sight')).view, kept.view, 'a section in sight moves nothing');
  });
}
