import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { markSectionIn, pageRowIn, partVariantsRowIn } from './fixtures/explorer-rows.mjs';
import { PICKS, writeSectionPick } from './fixtures/section-pick.mjs';
import { chipSettled, chooseProduct, openProduct } from './fixtures/split-canvas.mjs';
import { stepButtonsOf, workOf } from './fixtures/step-buttons.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';
import { THEMES_FILE, themesIn, themesTextOf } from './product-themes.mjs';

const SHOTS = process.env.STEP_SHOTS;

const filesOf = async (t, one, { named = false } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-step-view-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { replaces: true, named });
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) =>
      /^(?:elements|components|data)\/|^pages\/start\/(?:page\.|[^/]+-round-1\/(?!.*seite\.))|^parts\.json$/u.test(
        path,
      ),
    );

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

const studioOn = (page, shot) => {
  const bar = page.locator('[data-canvas-header]');
  const [undo, redo] = ['Rückgängig', 'Wiederholen'].map((name) => bar.getByRole('button', { name, exact: true }));
  const read = () =>
    page.evaluate(() => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const { clientHeight } = canvas.viewport().nativeElement;
      const [scale, tx, ty] = [canvas.scale(), canvas.tx(), canvas.ty()];
      const shown = canvas
        .layout()
        .frames.filter(({ y, h }) => ty + (y + h) * scale > 0 && ty + y * scale < clientHeight)
        .map(({ id }) => id);
      const isOpen = canvas.layout().frames.some(({ id }) => id.startsWith('section:'));

      return { isOpen, view: [scale, tx, ty].map((value) => Math.round(value * 1000) / 1000), shown };
    });
  /** The view once it stood still for a second. */
  const settled = async (name) => {
    let last = '';
    let since = Date.now();
    const seen = await waitFor(async () => {
      const now = await read();
      if (JSON.stringify(now) !== last) [last, since] = [JSON.stringify(now), Date.now()];

      return Date.now() - since > 1_500 ? now : null;
    }, `the view stands still after ${name}`);
    await shot(page, name);

    return seen;
  };
  /** Clicks `button` and waits until the round is there, or gone. */
  const step = async (button, name) => {
    const { isOpen } = await read();
    await waitFor(() => button.isEnabled(), name);
    await button.click();
    await waitFor(async () => (await read()).isOpen !== isOpen, `${name} changes the round`, 30_000);

    return settled(name);
  };
  const wheel = async ({ x = 0, y = 0 }) => {
    const { x: left, y: top, width } = await page.locator('et-canvas').boundingBox();
    await page.mouse.move(left + width / 2, top + 20);
    await page.mouse.wheel(x, y);
  };

  /** Where the page shows `section` in the viewport: whether a part one can see is there, whether all of it is, and on which device. */
  const readSection = (section) =>
    page.evaluate(async (id) => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const view = canvas.viewport().nativeElement.getBoundingClientRect();
      const offset = canvas.canvasOffset();
      const rects = await new Promise((done) =>
        canvas
          .bridge()
          .sectionRectsOf$(id)
          .subscribe({ next: done, complete: () => done(null) }),
      );
      if (!rects) return null;
      const pages = canvas.layout().frames.filter(({ variant }) => !variant);
      const boxes = rects.flatMap((rect) => {
        const frame = pages.find((one) => one.id === rect.frameId);
        if (!frame) return [];
        const top = rect.top + offset.top - view.top;
        const bottom = rect.bottom + offset.top - view.top;
        const [left, right] = [rect.left + offset.left, rect.right + offset.left];
        const isBeside = right <= view.left || left >= view.right;
        const shown = isBeside ? 0 : Math.min(bottom, view.height) - Math.max(top, 0);

        return [{ device: frame.device, top, bottom, shown, height: view.height }];
      });
      const seen = boxes.filter(({ top, bottom, shown, height }) => shown >= Math.min(bottom - top, height / 4) - 1);

      return {
        isSeen: seen.length > 0,
        devices: seen.map(({ device }) => device),
        isWhole: seen.some(({ top, bottom, shown, height }) => shown >= Math.min(bottom - top, height * 0.6) - 1),
        boxes,
      };
    }, section);
  /** Asks again when Studio's own question took the place of this one: that ends without an answer. */
  const sectionSeen = (section) => waitFor(() => readSection(section), `the canvas tells where ${section} is`);

  return { undo, redo, read, settled, step, wheel, sectionSeen };
};

const roundIn = ({ shown }) => shown.some((id) => id.startsWith('section:'));
const pageIn = ({ shown }) => shown.some((id) => id.startsWith('page:'));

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
      const after = await step(button(), `shot-${name}`);
      const seen = await sectionSeen(section);
      t.diagnostic(JSON.stringify({ name, left: left.view, after: after.view, seen }));
      assert.ok(seen.isWhole, `${name}: the section is in sight on the page`);
      assert.equal(after.view[0], left.view[0], `${name}: the zoom stays`);
    }
  });
}

const BESIDE = {
  lagerleitstand: { id: 'einzelheit', name: 'Einzelheit', words: ['Auftrag {{', 'Bestellung {{'], css: '' },
  tischlerei: {
    id: 'anfrage',
    name: 'Anfrage',
    words: ['Deine Anfrage', 'Schreib uns'],
    css: '@media (min-width: 1000px) { [data-section="anfrage"] { box-sizing: border-box; width: 30%; margin-left: 70%; } }',
  },
};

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
      const after = await go(button, step, text);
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
    const stepBy = async (way, name) => {
      at = 1 - at;
      await press[way]();
      await waitFor(async () => (await readFile(join(product, path), 'utf8')) === versions[at], `${name} written`);
      await waitFor(async () => !(await showsTeam()), `${name} shows the page`);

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
            const after = await stepBy(way, name);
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

const boxCssOf = (id) => `
  @media (min-width: 1000px) {
    [data-section="${id}"] { width: 0 !important; min-width: 0 !important; margin-left: 62% !important; padding-inline: 0 !important; overflow: visible !important; }
    [data-section="${id}"] > * { width: 340px !important; min-width: 340px !important; max-width: none !important; }
  }
  @media (max-width: 767px) {
    [data-section="${id}"] { box-sizing: border-box; width: 1500px !important; max-width: none !important; }
  }`;

const AT_DESKTOP = { chosen: 'Desktop', stand: { device: 'desktop', isPast: false } };
const placeCssOf = (id, width) => `
  @media (min-width: 1000px) {
    [data-section="${id}"] { position: relative; width: ${width} !important; min-width: 0 !important; margin-left: 62% !important; padding-inline: 0 !important; overflow: visible !important; }
  }`;
const piecesIn = (html) => `<div class="huelle"><div class="innen">${html}</div></div><div class="menue">Menü</div>`;
const SEEN = [
  {
    what: 'whatever its box',
    cssOf: boxCssOf,
    stands: [
      { name: 'zero', ...AT_DESKTOP },
      { name: 'wide', chosen: 'Mobil', stand: { device: 'phone', isPast: true } },
    ],
  },
  {
    what: 'not what nobody sees in it',
    markup: piecesIn,
    look: '.innen { width: 340px; } .menue { position: absolute; top: 0; left: -900px; width: 880px; height: 200px; background: teal; opacity: 0; }',
    cssOf: (id) => placeCssOf(id, '340px'),
    stands: [{ name: 'unseen', ...AT_DESKTOP }],
  },
  {
    what: 'also what stands free of a box that cuts off',
    markup: piecesIn,
    look: '.menue { display: none; } .huelle { height: 0; overflow: hidden; } .innen { position: absolute; width: 340px; }',
    cssOf: (id) => placeCssOf(id, '0'),
    stands: [{ name: 'free', ...AT_DESKTOP }],
  },
  {
    what: 'also what a box cuts off only the other way',
    markup: piecesIn,
    look: '.menue { display: none; } .huelle { width: 0; overflow-y: clip; } .innen { width: 340px; }',
    cssOf: (id) => placeCssOf(id, '0'),
    stands: [{ name: 'axis', ...AT_DESKTOP }],
  },
];

for (const [one, { what: seenOf, markup = (html) => html, look = '', cssOf, stands }] of PICKS.flatMap((pick) =>
  SEEN.map((look) => [pick, look]),
)) {
  test(`${one.name}: a step shows what is seen of a section, ${seenOf}`, { timeout: 400_000 }, async (t) => {
    const { id, words } = BESIDE[one.name];
    const files = Object.fromEntries(
      Object.entries(await filesOf(t, one, { named: true })).filter(([file]) => !file.includes('-round-1/')),
    );
    const path = `elements/${id}/${id}.html`;
    files[path] = markup(files[path]);
    const changed = files[path].replace(...words);
    files['pages/start/page.css'] = `${files['pages/start/page.css'] ?? ''}\n${cssOf(id)}`;
    files[`elements/${id}/${id}.css`] += look;
    files['pages/team/page.json'] = JSON.stringify({ free: true, split: true, name: 'Team' });
    files['pages/team/content.html'] = '<section data-section="leute" data-name="Leute"><h1>Leute</h1></section>';
    const wish = 'Bitte den Bereich anders nennen.';
    const agent = await toldAgent([{ when: wish, files: { [path]: changed }, say: 'Fertig.' }]);
    t.after(agent.clear);
    const { page, product, canvas } = await openProduct(t, files);
    const shot = async (of, step) => {
      if (!SHOTS || !step.startsWith('box-')) return;
      await mkdir(SHOTS, { recursive: true });
      await of.screenshot({ path: join(SHOTS, `undo-${step}-${one.name}.png`) });
    };
    const { undo, redo, read, settled } = studioOn(page, shot);
    const desktop = canvas().locator('[data-frame-box="page:desktop"]');
    const showsTeam = async () => (await desktop.getByRole('heading', { name: 'Leute', exact: true }).count()) === 1;
    /** How much of the section the frame of `device` shows, and how much of that is in the viewport. */
    const drawnOn = async (device) => {
      const view = await page.locator('et-canvas').first().boundingBox();
      const offset = await page.locator('et-canvas iframe').first().boundingBox();

      return canvas().evaluate(
        ([section, of, seen, origin]) => {
          const frame = document.querySelector(`[data-frame-box="page:${of}"]`);
          const drawn = [...frame.querySelectorAll(`[data-section="${section}"]`)].find((el) => el.checkVisibility());
          const edge = frame.getBoundingClientRect();
          const boxes = [...drawn.querySelectorAll('*')]
            .filter((child) => child.checkVisibility({ opacityProperty: true }))
            .map((child) => child.getBoundingClientRect())
            .filter(({ width, height }) => width && height);
          const left = Math.max(edge.left, Math.min(...boxes.map((box) => box.left)));
          const right = Math.min(edge.right, Math.max(...boxes.map((box) => box.right)));
          const top = Math.min(...boxes.map((box) => box.top));
          const from = seen.x - origin.x;
          const shown = Math.min(right, from + seen.width) - Math.max(left, from);

          return {
            width: right - left,
            shown: Math.max(0, shown),
            room: seen.width,
            isTopIn: top >= seen.y - origin.y && top < seen.y - origin.y + seen.height,
            top: top - seen.y + origin.y,
          };
        },
        [id, device, view, offset],
      );
    };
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
    const standAt = async ({ device, isPast }) => {
      const { top } = await drawnOn(device);
      await page.evaluate(
        ([of, past, down]) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          const { x, y, w } = view.layout().frames.find((frame) => frame.id === `page:${of}`);
          view.viewMovedByHand();
          view.viewMoved = true;
          view.tx.set(past ? -12 - (x + w) * view.scale() : 24 - x * view.scale());
          view.ty.update((ty) => (past ? ty + 80 - down : 24 - y * view.scale()));
        },
        [device, isPast, top],
      );

      return settled('left');
    };
    const texts = [files[path], changed];
    let at = 1;

    for (const { name, chosen, stand } of stands)
      for (const isAway of [true, false])
        for (const step of ['undo', 'redo']) {
          const what = `box-${name}-${step}-${isAway ? 'away' : 'open'}`;
          await page.getByRole('radio', { name: chosen, exact: true }).click();
          const left = await standAt(stand);
          assert.equal((await drawnOn(stand.device)).shown, 0, `${what}: nothing of the section is in view before`);
          if (isAway) {
            await pageRowIn(page, 'Team').click();
            await waitFor(showsTeam, 'the other page shows');
            await settled('other page');
          }
          at = 1 - at;
          await (step === 'undo' ? undo : redo).click();
          await waitFor(async () => (await readFile(join(product, path), 'utf8')) === texts[at], `${what} written`);
          await waitFor(async () => !(await showsTeam()), `${what} shows the page`);
          const after = await settled(what);
          const seen = await drawnOn(stand.device);
          assert.equal(after.view[0], left.view[0], `${what}: the zoom stays`);
          assert.ok(seen.isTopIn, `${what}: the section shows from its top`);
          assert.ok(seen.shown >= Math.min(seen.width, seen.room * 0.9) - 1, `${what}: all of it is in view`);
        }

    const boxesOnTheWayIn = await canvas().evaluate((section) => {
      const menue = document.querySelector('[data-frame-box="page:desktop"] .menue');
      if (!menue?.checkVisibility()) return [];
      const { site } = window.ng
        .getComponent(document.querySelector('et-canvas-frames'))
        .pageSites()
        .find(({ element }) => element.contains(menue));
      const widthOf = () =>
        site.sectionDom.sectionRectOf(section).map(({ left, right }) => Math.round(right - left))[0];
      const motion = menue.animate([{ opacity: 0 }, { opacity: 1 }], 60_000);
      const start = widthOf();
      motion.currentTime = 30_000;
      const middle = widthOf();
      motion.cancel();

      return [start, middle, widthOf()];
    }, id);
    t.diagnostic(`on the way in ${JSON.stringify(boxesOnTheWayIn)}`);
    const [first, half, hidden] = boxesOnTheWayIn;
    assert.equal(first, half, 'what comes in counts from its first moment');
    if (first) assert.ok(hidden < first, 'what stays clear does not count');
  });
}
