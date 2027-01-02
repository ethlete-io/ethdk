import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.PIECE_PULL_SHOTS;
/** Longer than a written drop needs to draw its page anew. */
const HELD_MS = 1500;

const part = (dir, id, { css = '', html, source, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  ...(source && { [`${dir}/${id}/${id}.component.ts`]: source }),
});
const section = (id, meta) => part('elements', id, { tag: 'section', page: 'start', ...meta });
const placed = (id, name) => `<section studio-element-${id} data-section="${id}" data-name="${name}"></section>\n`;

const PRODUCTS = [
  {
    name: 'workshop',
    components: { keys: ['auftrag', 'preis', 'notiz'], names: ['Auftrag', 'Preis', 'Notiz'], isUnique: true },
    elements: { keys: ['hobel', 'leim', 'zwinge'], names: ['Hobel', 'Leim', 'Zwinge'], isCtrl: true },
    component: 'auftrag',
    alone: {
      file: 'components/auftrag/auftrag.html',
      keys: ['eins', 'zwei', 'drei'],
      names: ['Eiche', 'Eiche', 'Buche'],
    },
    files: {
      'pages/start/page.html': `${placed('kopf', 'Kopf')}<section data-section="bank" data-name="Bank">\n<h2>Werkbank frei</h2>\n<div>\n<b data-k="hobel">Hobel</b>\n<b data-k="leim">Leim</b>\n<b data-k="zwinge">Zwinge</b>\n</div>\n</section>
<section data-section="holz" data-name="Holz">\n<h2>Holz im Lager</h2>\n<div>\n<div studio-component-auftrag data-k="auftrag"></div>\n<div studio-component-preis data-k="preis"></div>\n<div studio-component-notiz data-k="notiz"></div>\n</div>\n</section>\n`,
      'pages/start/page.css': 'b { display: block; padding: 20px; font-size: 32px; }',
      ...section('kopf', { name: 'Kopf', html: '<h1>Werkstatt</h1>' }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: `<p data-k="eins">Eiche</p>\n<p data-k="zwei">Eiche</p>\n<p data-k="drei">Buche</p>`,
        css: ':host { display: block; padding: 24px; font-size: 28px; } p { margin: 0; padding: 12px; }',
      }),
      ...part('components', 'preis', {
        name: 'Preis',
        tag: 'div',
        html: '<p>Achtzig Euro</p>',
        css: ':host { display: block; padding: 24px; font-size: 28px; }',
      }),
      ...part('components', 'notiz', {
        name: 'Notiz',
        tag: 'div',
        html: '<p>Bis Freitag</p>',
        css: ':host { display: block; padding: 24px; font-size: 28px; }',
      }),
    },
  },
  {
    name: 'choir',
    components: { keys: ['montag', 'mittwoch', 'freitag'], names: ['Mo', 'Mi', 'Fr'] },
    elements: { keys: ['bach', 'reger', 'distler'], names: ['Bach', 'Reger', 'Distler'], isCtrl: true },
    component: 'probe',
    alone: { file: 'components/probe/probe.html', keys: ['eins', 'zwei', 'drei'], names: ['Aula', 'Aula', 'Chor'] },
    files: {
      'pages/start/page.html': `${placed('kopf', 'Kopf')}<main>\n<section data-section="stimmen" data-name="Stimmen">\n<div class="reihe">\n<span data-k="bach">Bach</span>\n<span data-k="reger">Reger</span>\n<span data-k="distler">Distler</span>\n</div>\n</section>
<div class="reihe">\n<article studio-component-probe data-k="montag" [tag]="'Mo'"></article>\n<article studio-component-probe data-k="mittwoch" [tag]="'Mi'"></article>\n<article studio-component-probe data-k="freitag" [tag]="'Fr'"></article>\n</div>\n</main>\n`,
      'pages/start/page.css':
        'body { background: rgb(24, 28, 48); color: rgb(240, 236, 220); } .reihe { display: flex; gap: 8px; margin: 16px; } span { padding: 24px 8px; font-size: 28px; } @media (max-width: 600px) { .reihe { flex-direction: column; } }',
      ...section('kopf', { name: 'Kopf', html: '<h2>Sopran</h2>' }),
      ...part('components', 'probe', {
        name: 'Probe',
        tag: 'article',
        html: `<h3>{{ tag() }}</h3>\n<div class="zeile">\n<i data-k="eins">Aula</i>\n<i data-k="zwei">Aula</i>\n<i data-k="drei">Chor</i>\n</div>`,
        css: ':host { display: block; padding: 16px; font-size: 24px; } .zeile { display: flex; } i { padding: 8px; }',
        source: 'export class Probe { public tag = input.required<string>(); }',
      }),
    },
  },
];

const file2 = (id) => `components/${id}/${id}.html`;
const moved = (keys, to) => keys.slice(1).toSpliced(to, 0, keys[0]);
const squeezed = (text) => text.replace(/\s+/gu, ' ').trim();

const opened = async (t, { name, files }) => {
  let product = '';
  const { page, canvas } = await openProduct(t, files, {
    prepare: (design) => {
      product = join(design, 'produkt-a');
    },
  });
  await page.setViewportSize({ width: 1500, height: 950 });
  const pieceOf = (frame, key) => canvas().locator(`[data-frame-box="${frame}"] [data-k="${key}"]`).first();
  const sourceOf = (file) => readFile(join(product, file), 'utf8');
  const orderOf = async (file, keys) => {
    const text = await sourceOf(file);

    return keys.toSorted((a, b) => text.indexOf(`data-k="${a}"`) - text.indexOf(`data-k="${b}"`));
  };
  const looks = (keys) =>
    canvas()
      .locator('body')
      .evaluate((body, all) => {
        const marksNow = () =>
          [...body.querySelectorAll('[data-frame-box]')].map((frame) => {
            const pieces = all.map((key) => [key, frame.querySelector(`[data-k="${key}"]`)]).filter(([, one]) => one);
            const boxes = [...frame.querySelectorAll('.outline-et-tone-brand-fill')].map((one) =>
              one.getBoundingClientRect(),
            );
            const wears = (one) => one.getAnimations().length && getComputedStyle(one).outlineStyle === 'solid';
            const isOn = (box, one) => {
              const at = one.getBoundingClientRect();

              return ['left', 'top', 'width', 'height'].every((side) => Math.abs(at[side] - box[side]) < 2);
            };
            const marked = pieces.filter(([, one]) => wears(one) || boxes.some((box) => isOn(box, one)));
            const isLifted = ([, one]) => getComputedStyle(one).viewTransitionName === 'studio-lifted';
            const order = pieces
              .map(([key, one]) => [key, one.getBoundingClientRect()])
              .sort(([, a], [, b]) => a.left + 10 * a.top - b.left - 10 * b.top)
              .map(([key]) => key);

            return {
              frame: frame.dataset.frameBox,
              marked: marked.map(([key]) => key).join(),
              others: boxes.filter((box) => !pieces.some(([, one]) => isOn(box, one))).length,
              order: order.join(),
              isGliding: pieces.some((one) => isLifted(one) && !wears(one[1])),
              values: body.querySelector('et-element-values').textContent.trim(),
            };
          });
        window.marksNow = marksNow;

        return marksNow();
      }, keys);
  const watch = async (keys) => {
    await looks(keys);
    await canvas().evaluate(() => {
      const seen = [];
      window.seenMarks = seen;
      window.glided = [];
      // Read after every animation frame callback and the layout, so what is read is what the browser paints.
      const painted = new ResizeObserver(() => {
        const marks = window.marksNow();
        if (marks.some(({ isGliding }) => isGliding)) window.glided.push(performance.now());
        const now = JSON.stringify(marks);
        if (seen.at(-1) !== now) seen.push(now);
      });
      const look = () => {
        painted.disconnect();
        if (window.seenMarks !== seen) return;
        painted.observe(document.body);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  };
  const seen = async () =>
    (
      await canvas().evaluate(() => {
        const { seenMarks } = window;
        window.seenMarks = null;

        return seenMarks;
      })
    ).map((one) => JSON.parse(one));
  const rests = async (keys) => {
    let last = '';
    await waitFor(async () => {
      const now = JSON.stringify([
        await looks(keys),
        await canvas()
          .locator('[data-k]')
          .evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON())),
      ]);
      const isSame = now === last;
      last = now;
      await page.waitForTimeout(400);

      return isSame;
    }, 40_000);
  };
  const said = async () => ({
    context: (await page.getByText(/^Im Kontext:/u).allInnerTexts()).map(squeezed).join(),
    rows: await page
      .locator('et-tree[aria-label="Aufbau"] .et-tree-node')
      .evaluateAll((all) =>
        all.map(
          (one) =>
            `${one.getAttribute('aria-selected') === 'true' ? '>' : ''}${one.querySelector('[title]')?.title ?? ''}`,
        ),
      ),
  });
  const pointOn = async (frame, key) => {
    const { x, y, width, height } = await pieceOf(frame, key).boundingBox();

    return { x: x + Math.min(6, width / 2), y: y + height / 2 };
  };
  const markedIn = async (frame, keys) => (await looks(keys)).find((one) => one.frame === frame)?.marked;
  const mark = async ({ frame, keys, key = keys[0], isCtrl, clicks = 4 }) => {
    for (let tries = 0; tries < clicks && (await markedIn(frame, keys)) !== key; tries++) {
      await rests(keys);
      const at = await pointOn(frame, key);
      await page.mouse.move(at.x, at.y);
      if (isCtrl) await page.keyboard.down('Control');
      await page.mouse.down();
      await page.mouse.up();
      if (isCtrl) await page.keyboard.up('Control');
      await page.waitForTimeout(700);
    }
    await rests(keys);
    assert.equal(await markedIn(frame, keys), key, 'the piece is marked before the pull');
  };
  const shot = async (what) => {
    if (!SHOTS) return;
    await mkdir(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, `${name}-${what}.png`) });
  };
  const onlyOn = (frames, key, why) =>
    assert.deepEqual(
      frames.flat().filter(({ marked }) => marked && marked !== key),
      [],
      why,
    );
  const stands = async (file, keys, order) => {
    await waitFor(async () => (await orderOf(file, keys)).join() === order.join(), 20_000).catch(async () =>
      assert.fail(`${await orderOf(file, keys)} instead of ${order}: ${JSON.stringify(await said())}`),
    );
    await waitFor(async () => (await looks(keys)).every((one) => !one.order || one.order === order.join()), 30_000);
    await rests(keys);
  };
  const watchContext = () =>
    page.evaluate(() => {
      const seen = (window.seenContext = []);
      const look = () => {
        if (window.seenContext !== seen) return;
        const [now = ''] = document.querySelector('aside:last-of-type').innerText.match(/Im Kontext:[^\n]*/u) ?? [];
        if (seen.at(-1) !== now) seen.push(now);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  const holdAnswer = async (frame, keys) => {
    const drawn = await pieceOf(frame, keys[0]).elementHandle();
    await page.evaluate(() => {
      const bridge = window.ng.getComponent(document.querySelector('et-canvas')).bridge();
      const { pieceAnswered } = bridge;
      window.heldAnswer = null;
      bridge.pieceAnswered = (answer) => {
        bridge.pieceAnswered = pieceAnswered;
        window.heldAnswer = () => pieceAnswered(answer);
      };
    });

    return async () => {
      await waitFor(() => page.evaluate(() => !!window.heldAnswer), 30_000);
      await page.waitForTimeout(HELD_MS);
      const { order } = (await looks(keys)).find((one) => one.frame === frame);
      assert.equal(order, moved(keys, keys.length - 1).join(), 'the piece stands at its new place before the answer');
      assert.ok(await drawn.evaluate((one) => one.isConnected), 'no page is drawn anew before the answer');
      await shot('held');
      await page.evaluate(() => window.heldAnswer());
      await waitFor(() => drawn.evaluate((one) => !one.isConnected), 30_000);
    };
  };
  const drag = async ({ file, frame, keys, shots, word, isAnswerLate }) => {
    const start = await pointOn(frame, keys[0]);
    const beyond = await pointOn(frame, keys.at(-1));
    if (shots) await shot(`${shots}-1-before`);
    await watch(keys);
    await watchContext();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(beyond.x + 12, beyond.y + 12, { steps: 12 });
    await page.waitForTimeout(500);
    if (shots) await shot(`${shots}-2-during`);
    const letAnswerGo = isAnswerLate && (await holdAnswer(frame, keys));
    await page.mouse.up();
    if (letAnswerGo) await letAnswerGo();
    await stands(file, keys, moved(keys, keys.length - 1));
    const contexts = await page.evaluate(() => window.seenContext);
    t.diagnostic(`context: ${JSON.stringify(contexts)}`);
    if (word)
      assert.deepEqual(
        contexts.filter((text) => !text.trim().endsWith(word)),
        [],
        'the context names the dragged piece all the time',
      );
    const frames = await seen();
    t.diagnostic(
      `drag: ${JSON.stringify(frames.map((all) => all.map((one) => Object.values(one).join(' ')).join(' | ')))}`,
    );
    if (shots) await shot(`${shots}-3-after`);
    onlyOn(frames, keys[0], 'only the dragged piece looks marked, in every frame');
    const glided = await canvas().evaluate(() => window.glided);
    t.diagnostic(`glide: ${Math.round(glided.at(-1) - glided[0])} ms in ${glided.length} frames`);
    const own = frames.map((all) => all.find((one) => one.frame === frame));
    const [letGo, last] = [own.findIndex((one) => one.isGliding), own.findLastIndex((one) => one.isGliding)];
    assert.ok(letGo > 0, 'the glide was seen');
    assert.deepEqual(
      own.slice(letGo, last + 1).filter(({ marked, others, values }) => marked || others || values),
      [],
      'no mark and no values while the piece glides',
    );
    assert.deepEqual(
      own.slice(last + 1).filter(({ marked }) => marked !== keys[0]),
      [],
      'the mark is there from the first frame at rest',
    );
    const beside = frames[0].filter((one) => one.frame !== frame && one.marked).map((one) => one.frame);
    assert.deepEqual(
      frames.flat().filter((one) => beside.includes(one.frame) && !one.marked),
      [],
      'the other device keeps its mark',
    );
    if (file === PAGE) assert.equal(beside.length, frames[0].length - 1, 'each device of the page has the mark');
    for (const { frame: one, marked } of await looks(keys))
      assert.equal(marked, [frame, ...beside].includes(one) ? keys[0] : '', `${one}: the mark went with the piece`);
  };
  const step = async ({ file, keys, order, by = 'Control+z', back, what }) => {
    await watch(keys);
    if (back) await jumpBack(back);
    else {
      const button = by === 'Control+z' ? 'Rückgängig' : 'Wiederholen';
      const step = page.locator('[data-canvas-header]').getByRole('button', { name: button, exact: true });
      await waitFor(() => step.isEnabled(), 20_000);
      await page.keyboard.press(by);
    }
    await stands(file, keys, order);
    const frames = await seen();
    t.diagnostic(
      `${what}: ${JSON.stringify(frames.map((all) => all.map((one) => Object.values(one).join(' ')).join(' | ')))}`,
    );
    t.diagnostic(`${what} said: ${JSON.stringify(await said())}`);
    onlyOn(frames, keys[0], `${what}: no sibling looks marked, in every frame`);
  };

  const names = async (words, at, why) => {
    const isNamed = ({ rows }) => rows.join().includes(words.with(at, `>${words[at]}`).join());
    await waitFor(async () => isNamed(await said()), 'the Aufbau follows', 20_000).catch(() => null);
    const { context, rows } = await said();
    t.diagnostic(`${why}: ${context} ${rows}`);
    assert.ok(isNamed({ rows }), `${why}: Aufbau marks ${rows}`);
    assert.ok(context.endsWith(` ${words[at]}`), `${why}: ${context}`);
  };
  const jumpBack = async (by) => {
    await page.locator('[data-canvas-header]').getByRole('button', { name: 'Verlauf', exact: true }).click();
    const lines = page.getByRole('menuitemradio');
    await lines.first().waitFor();
    const at = await lines.evaluateAll((all) => all.findIndex((one) => one.getAttribute('aria-checked') === 'true'));
    await lines.nth(at + by).click();
  };

  return {
    page,
    product: () => product,
    sourceOf,
    pointOn,
    names,
    looks,
    said,
    mark,
    drag,
    step,
    shot,
    rests,
    markedIn,
    pieceOf,
    watch,
    seen,
    onlyOn,
  };
};

const PAGE = 'pages/start/page.html';

describe('the mark of a pulled piece', { concurrency: 3 }, () => {
  for (const product of PRODUCTS) {
    const { name, components, elements, component, alone, files } = product;
    for (const [what, frame, kind] of [
      ['a component', 'page:desktop', components],
      ['a ctrl-clicked element', 'page:desktop', elements],
      ['a component on the phone', 'page:phone', components],
    ].filter(([, , { isUnique }]) => !isUnique))
      test(`the ${name}: ${what} of a page keeps its mark over a pull`, { timeout: 300_000 }, async (t) => {
        const { keys, names, isCtrl } = kind;
        const app = await opened(t, product);
        await app.pieceOf(frame, keys[0]).waitFor({ timeout: 60_000 });
        await app.mark({ frame, keys, isCtrl });
        const shots = isCtrl ? '' : `component-${frame.split(':')[1]}`;
        await app.drag({ file: PAGE, frame, keys, shots, word: names[0], isAnswerLate: frame === 'page:phone' });
        await app.names(moved(names, 2), 2, 'after the drop');
        await app.step({ file: PAGE, keys, order: keys, what: 'undo' });
        if (shots) await app.shot(`${shots}-4-undone`);
      });

    test(`the ${name}: pieces that look alike in a component alone`, { timeout: 300_000 }, async (t) => {
      const app = await opened(t, product);
      const { page } = app;
      const { keys, names, file } = alone;
      await app.pieceOf('page:desktop', components.keys[0]).waitFor({ timeout: 60_000 });
      await app.mark({ frame: 'page:desktop', keys: components.keys });
      const { x, y } = await app.pointOn('page:desktop', components.keys[0]);
      await page.mouse.click(x, y, { button: 'right' });
      await page.getByRole('menuitem', { name: 'Zur Komponente' }).click();
      await app.pieceOf('page:desktop', components.keys[1]).waitFor({ state: 'detached', timeout: 30_000 });
      const frame = (await app.looks(keys)).find(({ order }) => order)?.frame;
      t.diagnostic(`alone ${component}: ${JSON.stringify([await app.looks(keys), frame])}`);
      await app.mark({ frame, keys });
      await app.drag({ file, frame, keys, shots: 'alone', word: names[0] });
      await app.names(moved(names, 2), 2, 'after the drop');
      const after = moved(keys, 2);
      await app.mark({ frame, keys, key: keys[1], clicks: 1 });
      await app.names(moved(names, 2), 0, 'a click on the sibling at the old place');
      await app.mark({ frame, keys });
      await app.step({ file, keys, order: keys, what: 'undo' });
      await app.mark({ frame, keys });
      await app.step({ file, keys, order: after, by: 'Control+Shift+z', what: 'redo' });
    });

    test(`the ${name}: a colour, a text and a jump`, { timeout: 300_000 }, async (t) => {
      const app = await opened(t, product);
      const { keys } = components;
      const frame = 'page:desktop';
      await app.pieceOf(frame, keys[0]).waitFor({ timeout: 60_000 });
      await app.mark({ frame, keys });
      const css = `components/${component}/${component}.css`;
      const shown = () => app.pieceOf(frame, keys[0]).evaluate((one) => getComputedStyle(one).color + one.innerText);
      const first = await shown();
      for (const [path, text] of [
        [css, `${files[css]} :host { color: rgb(200, 40, 40); }`],
        [file2(component), files[file2(component)].replaceAll('Eiche', 'Esche').replaceAll('Aula', 'Dom')],
      ]) {
        const before = await app.sourceOf(path);
        await app.watch(keys);
        await writeFile(join(app.product(), path), text);
        await waitFor(async () => (await shown()) !== first, 30_000);
        await app.rests(keys);
        assert.equal(await app.markedIn(frame, keys), keys[0], `${path}: the change leaves the mark`);
        await app.page.keyboard.press('Control+z');
        await waitFor(
          async () => (await app.sourceOf(path)) === before && (await shown()) === first,
          `${path}: the undo is back`,
        );
        await app.rests(keys);
        app.onlyOn(await app.seen(), keys[0], `${path}: no sibling is marked`);
        assert.equal(await app.markedIn(frame, keys), keys[0], `${path}: its undo leaves the mark`);
      }
      await app.drag({ file: PAGE, frame, keys });
      await writeFile(join(app.product(), css), `${files[css]} :host { color: rgb(40, 160, 40); }`);
      await waitFor(async () => (await shown()) !== first, 30_000);
      const isListed = () =>
        window.ng
          .getComponent(document.querySelector('et-state-list'))
          .chat()
          .states.some(({ isCurrent, isOutside }) => isCurrent && isOutside);
      await waitFor(() => app.page.evaluate(isListed), 'the edit stands in the history');
      await app.mark({ frame, keys });
      await app.step({ file: PAGE, keys, order: keys, back: 2, what: 'jump' });
    });
  }
});
