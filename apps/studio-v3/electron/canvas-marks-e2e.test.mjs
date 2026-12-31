import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { namedSplitOf } from './fixtures/named-split.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { splitOf } from './split-start-page.mjs';

const set = (name) => JSON.stringify({ name, fields: { text: 'Text' }, rows: [{ text: name }] });
const loop = (id) => `@for (row of ${id}(); track row.text) { <div>{{ row.text }}</div> }`;

const filesOf = async ({ name, section }) => {
  const read = (ext) =>
    readFile(
      new URL(`./fixtures/split-pages/${name}/pages/start/layouts-round-1/seite.${ext}`, import.meta.url),
      'utf8',
    );
  const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(read));
  const { files } = namedSplitOf(splitOf({ html, css, source }));
  const dir = `elements/${section}/${section}`;

  return {
    ...files,
    'data/eins.json': set('Eins'),
    'data/zwei.json': set('Zwei'),
    [`${dir}.html`]: `
      <div class="zeilen"><div>${loop('eins')}</div><div>${loop('zwei')}</div></div>
      <div class="schmuck" aria-hidden="true">${loop('eins')}</div>
      <div studio-component-bewegung></div>`,
    [`${dir}.css`]: `
      :host { position: relative; display: block; min-height: 220px; padding: 48px 24px 24px; }
      .zeilen { display: grid; width: 140px; pointer-events: none; }
      .zeilen > div { grid-area: 1 / 1; }
      .schmuck { position: absolute; inset: 0; pointer-events: none; }
      .schmuck > div { width: 100%; height: 100%; }`,
    'components/bewegung/bewegung.json': JSON.stringify({ tag: 'div', name: 'Bewegung' }),
    'components/bewegung/bewegung.html': `
      <div [class.versetzt]="versetzt">
        <button et-button type="button" (click)="versetzt = true">Verschieben</button>
      </div>`,
    'components/bewegung/bewegung.css': `
      :host { display: block; width: max-content; margin-top: 24px; transition: transform 400ms; }
      :host:has(.versetzt) { transform: translateX(64px); }`,
    'components/bewegung/bewegung.component.ts': 'export class Bewegung { protected versetzt = false; }',
  };
};

const pickSection = async (page, section) =>
  page
    .locator('nav[aria-label="Explorer"] .et-tree-node-label')
    .filter({ has: page.locator(`[title="${await section.getAttribute('data-name')}"]`) })
    .last()
    .click({ timeout: 60_000 });

const sameBox = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((side) => Math.abs(a[side] - b[side]) < 1);

const bringIntoView = (page, element) =>
  waitFor(async () => {
    const { x, y } = await element.boundingBox();
    if (Math.abs(x - 620) < 1 && Math.abs(y - 390) < 1) return true;
    await page.evaluate(
      ({ x, y }) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.tx.update((tx) => tx + 620 - x);
        view.ty.update((ty) => ty + 390 - y);
      },
      { x, y },
    );
    return false;
  }, 'the element in view');

const viewOf = (page) =>
  page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const marked = view.layout().frames.find((frame) => frame.marked)?.marked;
    const [tx, ty, scale] = [view.tx(), view.ty(), view.scale()];
    return { tx, ty, scale, marked, component: view.markedComponent(), element: view.markedElement() };
  });

// The drawing takes no pointer, so elementFromPoint cannot see into it.
const under = ({ x, y }) => {
  const walk = (root) =>
    [...root.querySelectorAll('*')].flatMap((node) => {
      const box = node.getBoundingClientRect();
      const own = x >= box.left && x < box.right && y >= box.top && y < box.bottom ? [node.cloneNode(false)] : [];
      return [...own, ...(node.shadowRoot ? walk(node.shadowRoot) : [])];
    });
  return walk(document)
    .slice(-4)
    .map((node) => node.outerHTML.replace(/ _ng[\w-]+=""/g, '').slice(0, 100));
};

// A lost click: the press never reached the drawing or the canvas, the answer never reached the shell, or the rows came late.
const recordPress = async ({ page, canvas }) => {
  await canvas().evaluate(() => {
    const frames = window.ng.getComponent(document.querySelector('et-canvas-frames'));
    const seen = (window.pressSeen = { arrived: [], sent: [] });
    const { forwardPointer, input } = frames;
    frames.forwardPointer = (event) => {
      if (event.type !== 'pointermove') seen.arrived.push([event.type, Date.now()]);
      forwardPointer.call(frames, event);
    };
    frames.input =
      input &&
      ((sent) => {
        if (sent.type !== 'pointermove') seen.sent.push([sent.type, Date.now()]);
        input(sent);
      });
  });
  await page.evaluate(() => {
    const view = window.ng.getComponent(document.querySelector('et-canvas'));
    const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
    const seen = (window.pressSeen = { canvas: [], outlines: [], picks: [] });
    const rowsName = () => JSON.stringify([...shell.outlineRows()]).includes('bewegung');
    const { startPan, endPan } = view;
    const { outlined, pickSection } = shell;
    view.startPan = (event) => {
      seen.canvas.push([event.type, Date.now()]);
      startPan.call(view, event);
    };
    view.endPan = (event) => {
      seen.canvas.push([event.type, Date.now()]);
      endPan.call(view, event);
    };
    shell.outlined = (outline) => {
      outlined.call(shell, outline);
      seen.outlines.push([Date.now(), rowsName()]);
    };
    shell.pickSection = (picked) => {
      const { section, components } = picked;
      const ids = components.map(({ id }) => id);
      seen.picks.push({ at: Date.now(), section, ids, rowsNamedIt: rowsName() });
      pickSection.call(shell, picked);
    };
  });
  return async () => ({
    drawing: await canvas().evaluate(() => window.pressSeen),
    studio: await page.evaluate(() => window.pressSeen),
  });
};

const redFacts = async ({ page, canvas, click, parts, ...known }) => {
  const boxes = {};
  for (const [key, part] of Object.entries(parts))
    boxes[key] = await part.boundingBox({ timeout: 1_000 }).catch(String);
  const frame = await (await canvas().frameElement()).boundingBox();
  const hit = ({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 100);
  const shell = await page.evaluate(hit, click);
  const drawing = await canvas().evaluate(under, { x: click.x - frame.x, y: click.y - frame.y });
  return JSON.stringify({ click, boxes, shell, drawing, ...known, viewAtEnd: await viewOf(page) });
};

for (const fixture of PICKS) {
  test(`${fixture.name}: one hint per set and the mark follows a transform`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, shot, errors } = await openProduct(t, await filesOf(fixture));
    const desktop = canvas().locator('[data-frame-id="page:desktop"][data-ready]');
    const section = desktop.locator(`[data-section="${fixture.section}"]`);
    const component = section.locator('[studio-component-bewegung]');
    const button = component.getByRole('button', { name: 'Verschieben' });
    const mark = desktop.locator('.outline-4');
    const badges = desktop.locator('[data-set-badge]');
    await button.waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await pickSection(page, section);
    await waitFor(async () => sameBox(await mark.boundingBox(), await section.boundingBox()), 'section marked');
    await bringIntoView(page, button);

    const viewBefore = await viewOf(page);
    const { x, y, width, height } = await button.boundingBox();
    const pressSeen = await recordPress({ page, canvas });
    await page.mouse.click(x + width / 2, y + height / 2);
    const marked = async () => sameBox(await mark.boundingBox(), await component.boundingBox());
    await waitFor(marked, 'component marked').catch(async (error) => {
      const click = { x: x + width / 2, y: y + height / 2 };
      const press = await pressSeen().catch(String);
      const known = { buttonBefore: { x, y, width, height }, viewBefore, errors, press };
      const parts = { button, mark, component };
      error.message += ` ${await redFacts({ page, canvas, click, parts, ...known }).catch(String)}`;
      throw error;
    });

    const rows = await Promise.all(
      ['eins', 'zwei'].map((id) => section.locator(`.zeilen [data-set="${id}"]`).boundingBox()),
    );
    assert.ok(sameBox(...rows), 'the visible rows overlap');
    const hints = await badges.all();
    assert.deepEqual((await badges.allTextContents()).map((text) => text.trim()).sort(), [
      'Serverdaten · Eins',
      'Serverdaten · Zwei',
    ]);
    const [above, below] = (await Promise.all(hints.map((hint) => hint.boundingBox()))).sort((a, b) => a.y - b.y);
    assert.ok(above.y + above.height <= below.y + 0.1, 'both names are readable');
    const rings = await desktop.locator('[data-set-outline]').all();
    assert.equal(rings.length, 2);
    for (const ring of rings) assert.ok(sameBox(await ring.boundingBox(), rows[0]), 'the outline excludes decoration');

    await shot(`g27-${fixture.name}-vor`);
    const before = await component.boundingBox();
    await component.locator('> div').evaluate((element) => element.classList.add('versetzt'));
    await waitFor(
      () => component.evaluate((element) => element.matches(':has(.versetzt)') && element.getAnimations().length === 0),
      'transform transition finished',
    );
    const after = await component.boundingBox();
    assert.ok(after.x > before.x + 5, 'the component moved');
    assert.ok(Math.abs(after.width - before.width) < 1 && Math.abs(after.height - before.height) < 1);
    await waitFor(
      async () => sameBox(await mark.boundingBox(), after),
      'the mark follows the component to within 1 px',
      5_000,
    );
    await shot(`g27-${fixture.name}-nach`);
  });
}

/** Keeps what the canvas tells of its pages from Studio until `window.freeOutlines()`, as a busy canvas does. */
const holdOutlines = async (page) => {
  await page.waitForFunction(() => window.ng?.getComponent(document.querySelector('et-studio-shell')));
  await page.evaluate(() => {
    const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
    const held = [];
    shell.outlined = (outline) => held.push(outline);
    window.freeOutlines = () => {
      delete shell.outlined;
      for (const outline of held) shell.outlined(outline);
      return held.length;
    };
  });
};

for (const fixture of PICKS) {
  test(`${fixture.name}: a component clicked before its rows are known is marked`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, await filesOf(fixture), { beforeProduct: holdOutlines });
    const desktop = canvas().locator('[data-frame-id="page:desktop"][data-ready]');
    const section = desktop.locator(`[data-section="${fixture.section}"]`);
    const component = section.locator('[studio-component-bewegung]');
    const button = component.getByRole('button', { name: 'Verschieben' });
    const mark = desktop.locator('.outline-4');
    await button.waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await pickSection(page, section);
    await waitFor(async () => sameBox(await mark.boundingBox(), await section.boundingBox()), 'section marked');
    await bringIntoView(page, button);

    const { x, y, width, height } = await button.boundingBox();
    await page.evaluate(() => {
      const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
      const pick = shell.pickSection;
      shell.pickSection = (picked) => {
        window.picked = picked;
        pick.call(shell, picked);
      };
    });
    await page.mouse.click(x + width / 2, y + height / 2);
    const picked = await waitFor(() => page.evaluate(() => window.picked), 'the click is answered');
    assert.deepEqual(
      picked.components.map(({ id }) => id),
      ['bewegung'],
    );
    assert.ok((await page.evaluate(() => window.freeOutlines())) > 0, 'the rows come after the click');
    await waitFor(
      async () => sameBox(await mark.boundingBox(), await component.boundingBox()),
      'component marked',
      10_000,
    ).catch(async (error) => {
      error.message += ` ${JSON.stringify(await viewOf(page))}`;
      throw error;
    });
    assert.equal((await viewOf(page)).component?.id, 'bewegung');
    await shot(`lost-click-${fixture.name}`);
  });
}

const besideOf = async (t, fixture, columns) => {
  const files = await filesOf(fixture);
  const css = `elements/${fixture.section}/${fixture.section}.css`;
  files[css] += `
      .zeilen { grid-template-columns: ${columns}; column-gap: 8px; width: max-content; }
      .zeilen > div { grid-area: auto; }`;
  const product = await openProduct(t, files);
  const desktop = product.canvas().locator('[data-frame-id="page:desktop"][data-ready]');
  const section = desktop.locator(`[data-section="${fixture.section}"]`);
  await section.waitFor({ timeout: 60_000 });
  await product.page.getByRole('button', { name: 'Einpassen' }).click();
  await pickSection(product.page, section);

  const hintsOf = async () => {
    const boxes = async (locator) =>
      (await Promise.all((await locator.all()).map((element) => element.boundingBox()))).sort((a, b) => a.x - b.x);

    return [await boxes(desktop.locator('[data-set-badge]')), await boxes(desktop.locator('[data-set-outline]'))];
  };

  return { ...product, hintsOf };
};

const onOwnOutline = (badge, ring) => Math.abs(badge.x - ring.x) < 1 && Math.abs(badge.y + badge.height - ring.y) < 1;

for (const fixture of PICKS) {
  test(`${fixture.name}: sets side by side keep each hint at its own outline`, { timeout: 240_000 }, async (t) => {
    const { hintsOf, shot } = await besideOf(t, fixture, '320px 320px');
    await waitFor(
      async () => {
        const [badges, rings] = await hintsOf();

        return badges.length === 2 && rings.length === 2 && badges.every((badge, i) => onOwnOutline(badge, rings[i]));
      },
      'both hints on their own outline',
      10_000,
    );
    await shot(`g27-${fixture.name}-nebeneinander`);
  });

  test(
    `${fixture.name}: hints of narrow sets side by side do not cover each other`,
    { timeout: 240_000 },
    async (t) => {
      const { hintsOf, shot } = await besideOf(t, fixture, '40px 40px');
      await waitFor(
        async () => {
          const [badges, rings] = await hintsOf();
          if (badges.length !== 2 || rings.length !== 2) return false;
          const [first, second] = badges.sort((a, b) => a.y - b.y);

          return onOwnOutline(first, rings[0]) && first.y + first.height <= second.y + 0.1;
        },
        'the second hint moves below the first',
        10_000,
      );
      await shot(`g27-${fixture.name}-schmal`);
    },
  );
}

const SHELL_MARKS = 'et-canvas [data-pin], et-canvas [data-draft-marker], et-canvas textarea[aria-label="Kommentar"]';
const FRAME_MARKS = '.outline-4, [data-set-outline], [data-set-badge]';

/** The marks a person sees, by name: those Studio draws in each frame and those it lays over the canvas. */
const marksSeen = async ({ page, canvas }) => {
  const seenIn = (elements) =>
    elements
      .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map(
        (element) =>
          element.dataset.setBadge ??
          (element.matches('[data-set-outline]') ? 'outline' : null) ??
          (element.matches('[data-pin]') ? element.title : null) ??
          (element.matches('textarea') ? `draft: ${element.value}` : null) ??
          (element.matches('[data-draft-marker]') ? 'draft marker' : 'mark'),
      )
      .sort();
  const of = (box) => canvas().locator(box).locator(FRAME_MARKS).evaluateAll(seenIn);

  return {
    desktop: await of('[data-frame-box="page:desktop"]'),
    phone: await of('[data-frame-box="page:phone"]'),
    prototype: await of('[data-screen]'),
    shell: await page.locator(SHELL_MARKS).evaluateAll(seenIn),
  };
};

for (const fixture of PICKS) {
  test(`${fixture.name}: the prototype shows only the design`, { timeout: 280_000 }, async (t) => {
    const files = await filesOf(fixture);
    const path = `elements/${fixture.section}/${fixture.section}`;
    files[`${path}.html`] += '<div class="rolle"><p>Ende</p></div>';
    files[`${path}.css`] += `
      .rolle { width: 300px; height: 160px; margin-top: 24px; overflow-y: auto; background: rgb(120 130 140); }
      .rolle p { margin: 600px 0 0; }`;
    const { page, canvas, shot } = await openProduct(t, files);
    const boxOf = (id) => canvas().locator(`[data-frame-box="${id}"]`);
    const sectionIn = (id) => boxOf(id).locator(`[data-section="${fixture.section}"]`);
    const desktop = sectionIn('page:desktop');
    const button = desktop.getByRole('button', { name: 'Verschieben' });
    await button.waitFor({ timeout: 60_000 });
    await sectionIn('page:phone').waitFor();

    const fit = async () => {
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await waitFor(async () => {
        const before = await desktop.boundingBox();
        await page.waitForTimeout(500);

        return sameBox(before, await desktop.boundingBox());
      }, 'the canvas stands');
    };
    const pointIn = async (locator, [x, y] = [0.5, 0.5]) => {
      const box = await locator.boundingBox();

      return [box.x + box.width * x, box.y + box.height * y];
    };
    const comment = async (at, text) => {
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(...at);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill(text);
    };
    const add = async (text) => {
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await page.locator(`[data-pin][title="${text}"]`).waitFor();
    };

    await pickSection(page, desktop);
    await boxOf('page:desktop').locator('.outline-4').waitFor();
    await fit();
    await comment(await pointIn(button, [0.2, 0.9]), 'Am Knopf');
    await add('Am Knopf');
    await comment(await pointIn(boxOf('page:phone')), 'Am Telefon');
    await add('Am Telefon');
    await comment(await pointIn(desktop, [0.8, 0.5]), 'Noch offen');
    await page.getByRole('button', { name: 'Bewegen (V)' }).click();

    const marks = () => marksSeen({ page, canvas });
    const before = await marks();
    assert.deepEqual(before.desktop, ['eins', 'mark', 'outline', 'outline', 'zwei']);
    assert.ok(before.phone.length, 'the phone frame has marks too');
    assert.deepEqual(before.shell, ['Am Knopf', 'Am Telefon', 'draft marker', 'draft: Noch offen']);
    const places = async () => ({
      section: await desktop.boundingBox(),
      mark: await boxOf('page:desktop').locator('.outline-4').boundingBox(),
      picked: await page.locator('nav[aria-label="Explorer"] [aria-selected="true"]').allTextContents(),
    });
    const placesBefore = await places();
    const assertPlacesStand = async (message) => {
      const now = await places();
      assert.ok(sameBox(now.section, placesBefore.section) && sameBox(now.mark, placesBefore.mark), message);
      assert.deepEqual(now.picked, placesBefore.picked, message);
    };
    await shot(`g33-${fixture.name}-1-before`);

    const screen = await openPrototype({ page, canvas: canvas() });
    const noMarks = { desktop: [], phone: [], prototype: [], shell: [] };
    assert.deepEqual(await marks(), noMarks, 'no hint, no mark and no pin while the prototype is open');
    assert.deepEqual((await places()).picked, placesBefore.picked, 'the selection stands');
    await shot(`g33-${fixture.name}-2-prototype`);

    const pinsHit = await page.locator('et-canvas [data-pin]').evaluateAll(
      (pins) =>
        pins.filter((pin) => {
          const { x, y, width, height } = pin.getBoundingClientRect();

          return pin.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }).length,
    );
    assert.equal(pinsHit, 0, 'a hidden pin takes no press');
    const used = screen.getByRole('button', { name: 'Verschieben' });
    await used.scrollIntoViewIfNeeded();
    await page.mouse.click(...(await pointIn(used)));
    await waitFor(() => screen.locator('.versetzt').count(), 'the click reaches the page', 5_000);
    const roll = screen.locator('.rolle');
    await roll.scrollIntoViewIfNeeded();
    await page.mouse.move(...(await pointIn(roll)));
    await page.mouse.wheel(0, 120);
    await waitFor(() => roll.evaluate((element) => element.scrollTop > 0), 'the wheel scrolls in the page', 5_000);
    assert.deepEqual(await marks(), noMarks, 'using the page brings no mark back');

    await leavePrototype({ page, canvas: canvas() });
    await waitFor(async () => (await marks()).desktop.length, 'the marks are back', 5_000);
    assert.deepEqual(await marks(), before);
    await assertPlacesStand('the same thing is still selected');
    await shot(`g33-${fixture.name}-3-after`);
  });
}

const movingProduct = async (t, fixture) => {
  const files = await filesOf(fixture);
  const path = `elements/${fixture.section}/${fixture.section}`;
  files[`${path}.html`] = files[`${path}.html`].replace(
    '<div studio-component-bewegung></div>',
    '<div class="bahn"><div studio-component-bewegung></div><p>Ende</p></div>',
  );
  files[`${path}.css`] += `
      .bahn { width: 320px; overflow-x: auto; }
      .bahn > div { margin-left: 120px; }
      .bahn p { width: 900px; animation: farbe 700ms infinite alternate; }
      @keyframes farbe { to { color: rgb(200 90 30); } }`;
  const product = await openProduct(t, files);
  const desktop = product.canvas().locator('[data-frame-id="page:desktop"][data-ready]');
  const section = desktop.locator(`[data-section="${fixture.section}"]`);
  const component = section.locator('[studio-component-bewegung]');
  await component.waitFor({ timeout: 60_000 });
  await product.page.getByRole('button', { name: 'Einpassen' }).click();
  await pickSection(product.page, section);

  return { ...product, desktop, section, component };
};

for (const fixture of PICKS) {
  test(`${fixture.name}: a mark and a hint follow every kind of move`, { timeout: 280_000 }, async (t) => {
    const { page, canvas, desktop, section, component, shot } = await movingProduct(t, fixture);
    const rows = section.locator('.zeilen');
    const ring = desktop.locator('[data-set-outline]').first();
    const mark = desktop.locator('.outline-4');
    const misses = [];
    const follows = async (name, [drawn, thing], move) => {
      const before = await thing.boundingBox();
      await move();
      await waitFor(async () => !sameBox(before, await thing.boundingBox()), `${name}: the thing moved`, 5_000);
      await page.waitForTimeout(900);
      const [at, wanted] = [await drawn.boundingBox(), await thing.boundingBox()];
      if (!sameBox(at, wanted)) misses.push(`${name}: ${JSON.stringify({ at, wanted })}`);
    };

    const row = section.locator('.zeilen [data-set="eins"]');
    await waitFor(async () => sameBox(await ring.boundingBox(), await row.boundingBox()), 'the hint on its rows');
    await follows('rows jump', [ring, row], () =>
      rows.evaluate((element) => (element.style.transform = 'translateX(150px)')),
    );

    await bringIntoView(page, component);
    const { x, y, width, height } = await component.boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2);
    await waitFor(async () => sameBox(await mark.boundingBox(), await component.boundingBox()), 'component marked');
    await shot(`g27-${fixture.name}-moves-1`);
    const pair = [mark, component];
    await follows('jump', pair, () =>
      component.evaluate((element) => {
        element.style.transition = 'none';
        element.style.transform = 'translateX(40px)';
      }),
    );
    await follows('scroll', pair, () => section.locator('.bahn').evaluate((element) => (element.scrollLeft = 60)));
    await follows('script animation', pair, () =>
      component.evaluate((element) => {
        element.animate([{ transform: 'translateX(-20px)' }], { duration: 300, fill: 'forwards' });
      }),
    );
    await follows('move above', pair, () =>
      section.evaluate((element) => (element.style.transform = 'translate(20px, 9px)')),
    );
    await shot(`g27-${fixture.name}-moves-2`);

    const late = await component.evaluate(async (element) => {
      const drawn = element.closest('et-design-component-site').querySelector('.outline-4');
      const lefts = [];
      for (const motion of element.getAnimations()) motion.cancel();
      const start = performance.now();
      for (let part = 0; part < 1;) {
        part = Math.min(1, (performance.now() - start) / 1500);
        element.style.transform = `translateX(${80 * part - 20}px)`;
        await new Promise((next) => requestAnimationFrame(next));
        lefts.push([element, drawn].map((box) => box.getBoundingClientRect().left));
      }
      const drawnLefts = new Set(lefts.map(([, left]) => Math.round(left)));

      return { most: Math.max(...lefts.map(([a, b]) => Math.abs(a - b))), places: drawnLefts.size };
    });
    t.diagnostic(`during a move: ${JSON.stringify(late)}`);
    if (late.places < 5) misses.push(`the mark stands while its thing moves: ${JSON.stringify(late)}`);
    await page.waitForTimeout(500);

    const readsAtRest = () =>
      canvas().evaluate(async () => {
        const read = Element.prototype.getBoundingClientRect;
        let count = 0;
        Element.prototype.getBoundingClientRect = function () {
          count++;

          return read.call(this);
        };
        await new Promise((done) => setTimeout(done, 1000));
        Element.prototype.getBoundingClientRect = read;

        return count;
      });
    const reads = {};
    for (const scrollLeft of [60, 130, 600]) {
      await section.locator('.bahn').evaluate((element, left) => (element.scrollLeft = left), scrollLeft);
      for (const scale of [0.13, 0.37, 0.81, 1, 1.7]) {
        await page.evaluate(
          (scale) => window.ng.getComponent(document.querySelector('et-canvas')).scale.set(scale),
          scale,
        );
        await page.waitForTimeout(600);
        reads[`${scrollLeft} at ${scale}`] = await readsAtRest();
      }
    }
    assert.deepEqual(
      Object.entries(reads).filter(([, count]) => count),
      [],
      'nothing is measured while nothing moves, at any zoom, also for a thing cut or out of sight',
    );
    assert.deepEqual(misses, []);
  });
}
