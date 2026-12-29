import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.PIECE_PULL_SHOTS;
/** Longer than a written drop needs to draw its page anew. */
const HELD_MS = 1500;
const BUSY = 'Verschieben geht wieder, sobald der Agent fertig ist.';

const part = (dir, id, { css = '', html, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; } ${css}`,
});
const section = (id, meta) => part('elements', id, { tag: 'section', page: 'start', ...meta });
const placed = (id, name) => `<section studio-element-${id} data-section="${id}" data-name="${name}"></section>\n`;

const PRODUCTS = [
  {
    name: 'workshop',
    page: { file: 'pages/start/page.html', texts: ['Werkbank frei', 'Holz im Lager', 'Offen bis sechs'], onto: 2 },
    component: {
      file: 'components/auftrag/auftrag.html',
      texts: ['Tisch abschleifen', 'Eiche', 'Bis Freitag'],
      onto: 2,
    },
    rows: ['Zeile Hobel', 'Zeile Leim'],
    files: {
      'pages/start/page.html': placed('bank', 'Bank') + placed('holz', 'Holz') + placed('zeiten', 'Zeiten'),
      ...section('bank', { name: 'Bank', html: '<h1>Werkbank frei</h1>' }),
      ...section('holz', { name: 'Holz', html: '<h2>Holz im Lager</h2><div studio-component-auftrag></div>' }),
      ...section('zeiten', { name: 'Zeiten', html: '<p>Offen bis sechs</p>' }),
      ...part('components', 'auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: `<h3>Tisch abschleifen</h3>\n<p>Eiche</p>\n<em>Bis Freitag</em>\n<div>@for (one of ['Zeile Hobel', 'Zeile Leim'].slice(); track one) {<b>{{ one }}</b>}</div>`,
        css: 'em, b { display: block; padding: 8px; }',
      }),
    },
  },
  {
    name: 'choir',
    page: { file: 'pages/start/page.html', texts: ['Sopran', 'Alt und Tenor', 'Bass'], onto: 2 },
    component: { file: 'components/probe/probe.html', texts: ['Montag', 'Aula', 'Kantate'], onto: 2 },
    rows: ['Zeile Bach', 'Zeile Reger'],
    files: {
      'pages/start/page.html': `<main class="reihe">\n${placed('sopran', 'Sopran')}${placed('alt', 'Alt')}${placed('bass', 'Bass')}</main>`,
      'pages/start/page.css':
        'body { background: rgb(24, 28, 48); color: rgb(240, 236, 220); } .reihe { display: grid; grid-template-columns: 1fr 1fr 1fr; }',
      ...section('sopran', { name: 'Sopran', html: '<h2>Sopran</h2>' }),
      ...section('alt', { name: 'Alt', html: '<h2>Alt und Tenor</h2><article studio-component-probe></article>' }),
      ...section('bass', { name: 'Bass', html: '<h2>Bass</h2>' }),
      ...part('components', 'probe', {
        name: 'Probe',
        tag: 'article',
        html: `<div class="zeile"><span>Montag</span> <span>Aula</span> <span>Kantate</span></div><div>@for (one of ['Zeile Bach', 'Zeile Reger'].slice(); track one) {<i>{{ one }}</i>}</div>`,
        css: '.zeile { display: flex; gap: 8px; } i { display: block; padding: 8px; }',
      }),
    },
  },
];

const orderIn = (text, words) => [...words].sort((a, b) => text.indexOf(a) - text.indexOf(b));
const moved = (words, to) => words.slice(1).toSpliced(to, 0, words[0]);

for (const { name, files, page: onPage, component, rows } of PRODUCTS) {
  test(`the ${name}: a pull on the marked piece writes its new place`, { timeout: 500_000 }, async (t) => {
    let product = '';
    const { page, canvas } = await openProduct(t, files, {
      prepare: (design) => {
        product = join(design, 'produkt-a');
      },
    });
    const ids = Object.fromEntries(
      onPage.texts.map((text) => [
        text,
        Object.keys(files)
          .find((path) => path.startsWith('elements/') && files[path].includes(`>${text}<`))
          .split('/')[1],
      ]),
    );
    const sourceOf = (file) => readFile(join(product, file), 'utf8');
    const drawn = (text) => canvas().locator('[data-frame-box]').getByText(text, { exact: true }).first();
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return { tx: view.tx(), ty: view.ty(), scale: view.scale() };
      });
    const boxesOf = async (texts) => Promise.all(texts.map((text) => drawn(text).boundingBox()));
    const drawnOrder = async (texts) => {
      const boxes = await boxesOf(texts);

      return texts
        .map((text, at) => ({ text, at: boxes[at].x + 10 * boxes[at].y * (name === 'workshop') }))
        .sort((a, b) => a.at - b.at)
        .map(({ text }) => text);
    };
    const rests = async (texts) => {
      let last = '';
      await waitFor(async () => {
        const now = JSON.stringify([await viewOf(), await boxesOf(texts).catch(() => Math.random())]);
        const isSame = now === last;
        last = now;
        await page.waitForTimeout(500);

        return isSame;
      }, 40_000);
    };
    const pointOn = async (text) => {
      const { x, y, width, height } = await drawn(text).boundingBox();

      return { x: x + Math.min(6, width / 2), y: y + height / 2 };
    };
    const mark = async (text, texts) => {
      await rests(texts);
      const at = await pointOn(text);
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(800);
      await rests(texts);
    };
    const shot = async (what) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `${name}-${what}.png`) });
    };
    const pull = async (from, to, { during } = {}) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 12 });
      await page.waitForTimeout(400);
      await during?.();
      await page.mouse.up();
      await page.waitForTimeout(600);
    };
    const stands = async (file, words, order) => {
      await waitFor(async () => {
        const now = orderIn(await sourceOf(file), words);

        return now.join() === order.join();
      }, 20_000).catch(async () => {
        await shot('stuck');
        const said = await page.locator('aside').last().innerText();
        assert.fail(`${orderIn(await sourceOf(file), words)} instead of ${order}: ${said.slice(-600)}`);
      });
      await waitFor(async () => (await drawnOrder(current)).join() === shownOrder.join(), 30_000);
    };
    const valuesShown = async () => (await canvas().locator('et-element-values').allInnerTexts()).join('').trim();
    const markedText = (texts) =>
      canvas()
        .locator('body')
        .evaluate((body, words) => {
          const box = body.querySelector('[data-frame-box] .outline-et-tone-brand-fill')?.getBoundingClientRect();
          if (!box) return null;
          const sizes = [...body.querySelector('[data-frame-box]').querySelectorAll('*')].flatMap((one) => {
            const { left, top, width, height } = one.getBoundingClientRect();
            const isSame = [left - box.left, top - box.top, width - box.width, height - box.height].every(
              (by) => Math.abs(by) < 2,
            );

            return isSame ? words.filter((word) => one.textContent.includes(word)) : [];
          });

          return [...new Set(sizes)].join();
        }, texts);
    const follows = async (text, texts, why) => {
      await waitFor(async () => (await markedText(texts)) === text, 5000).catch(() => null);
      assert.equal(await markedText(texts), text, why);
    };
    const saidMark = () =>
      page.evaluate(() => {
        const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));

        return JSON.stringify([shell.markedElement(), shell.outlineValue()]);
      });
    const watchFrames = (texts) =>
      canvas()
        .locator('body')
        .evaluate((body, words) => {
          const seen = [];
          body.ownerDocument.defaultView.seenFrames = seen;
          let first = null;
          const wearsMark = (one) => {
            for (let at = one; at && at !== body; at = at.parentElement)
              if (at.getAnimations().length && getComputedStyle(at).outlineStyle === 'solid') return true;

            return false;
          };
          const isLifted = (one) => {
            for (let at = one; at && at !== body; at = at.parentElement)
              if (getComputedStyle(at).viewTransitionName === 'studio-lifted') return true;

            return false;
          };
          // Read after every animation frame callback and the layout, so what is read is what the browser paints.
          const painted = new ResizeObserver(() => {
            painted.disconnect();
            const frame = body.querySelector('[data-frame-box]');
            const all = [...frame.querySelectorAll('*')];
            const found = words.map((word) => all.findLast((one) => one.textContent.trim() === word));
            first ??= found[0];
            const boxes = found.map((one) => one?.getBoundingClientRect());
            const order = words
              .map((word, at) => [word, boxes[at]?.height ? boxes[at].left + 10 * boxes[at].top : null])
              .filter(([, at]) => at !== null)
              .sort((a, b) => a[1] - b[1])
              .map(([word]) => word);
            const mark = frame.querySelector('.outline-et-tone-brand-fill')?.getBoundingClientRect();
            const [piece] = boxes;
            const holds =
              !!mark &&
              !!piece &&
              mark.top <= piece.top + 2 &&
              mark.bottom >= piece.bottom - 2 &&
              mark.left <= piece.left + 2 &&
              mark.right >= piece.right - 2;
            const worn = words.filter((_, at) => found[at] && wearsMark(found[at]));
            const boxed = !!mark;
            const isGliding = !worn.length && !!found[0] && isLifted(found[0]);
            const isNew = found[0] !== first;
            const now = JSON.stringify({ order: order.join(), worn, boxed, holds, isGliding, isNew });
            if (seen.at(-1)?.now !== now) seen.push({ at: Date.now(), now });
          });
          const look = () => {
            if (body.ownerDocument.defaultView.seenFrames !== seen) return;
            painted.observe(body);
            requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }, texts);
    const framesSeen = () =>
      canvas()
        .locator('body')
        .evaluate((body) => {
          const { seenFrames } = body.ownerDocument.defaultView;
          body.ownerDocument.defaultView.seenFrames = null;

          return seenFrames.map(({ at, now }) => ({ at, ...JSON.parse(now) }));
        });
    const marksOnlyAtRest = (frames) => {
      assert.ok(
        frames.some(({ isGliding }) => isGliding),
        'the glide was seen',
      );
      assert.deepEqual(
        frames.filter(({ isGliding, boxed, holds }) => (isGliding ? boxed : !holds)),
        [],
        'no mark while the piece glides, and none missing from the first frame at rest',
      );
    };
    let current = onPage.texts;
    let shownOrder = onPage.texts;
    const idsOf = (texts) => texts.map((text) => `data-section="${ids[text]}"`);
    const holdAnswer = () =>
      page.evaluate(() => {
        const bridge = window.ng.getComponent(document.querySelector('et-canvas')).bridge();
        const { pieceAnswered } = bridge;
        window.heldAnswer = null;
        bridge.pieceAnswered = (answer) => {
          bridge.pieceAnswered = pieceAnswered;
          window.heldAnswer = () => pieceAnswered(answer);
        };
      });
    const lastSeen = () =>
      canvas()
        .locator('body')
        .evaluate((body) => JSON.parse(body.ownerDocument.defaultView.seenFrames.at(-1)?.now ?? '{}'));
    const staysUntilAnswer = async (texts, after) => {
      await waitFor(() => page.evaluate(() => !!window.heldAnswer), 30_000);
      await page.waitForTimeout(HELD_MS);
      assert.deepEqual(await drawnOrder(texts), after, 'the piece stands at its new place before the answer');
      assert.equal((await lastSeen()).isNew, false, 'no page is drawn anew before the answer');
      await page.evaluate(() => window.heldAnswer());
      await waitFor(async () => (await lastSeen()).isNew, 30_000);
    };
    const holdEscape = () =>
      page.evaluate(() => {
        const bridge = window.ng.getComponent(document.querySelector('et-canvas')).bridge();
        const { cancelPieceDrag, pieceAnswered } = bridge;
        window.escapes = [];
        bridge.cancelPieceDrag = () => {
          bridge.cancelPieceDrag = cancelPieceDrag;
          window.escapes.push('held');
        };
        bridge.pieceAnswered = (answer) => {
          bridge.pieceAnswered = pieceAnswered;
          window.escapes.push(answer.isWritten ? 'written' : 'refused');
          cancelPieceDrag();
          pieceAnswered(answer);
        };
      });
    const drags = async ({ file, texts, onto, words, isAnswerLate }, shots) => {
      const source = await sourceOf(file);
      const after = moved(texts, onto);
      current = texts;
      shownOrder = after;
      await mark(texts[0], texts);
      if (shots) await shot(`${shots}-1-before`);
      const beyond = await pointOn(texts[onto]);
      const target = { x: beyond.x + 12, y: beyond.y + 12 };
      const before = await viewOf();

      const start = await pointOn(texts[0]);
      await pull(start, target, {
        during: async () => {
          if (shots) await shot(`${shots}-2-during`);
          assert.equal(await valuesShown(), '', 'the values do not cover the piece that is dragged');
          await watchFrames(texts);
          await page.waitForTimeout(100);
          await page.keyboard.press('Escape');
        },
      });
      const cancelled = await framesSeen();
      marksOnlyAtRest(cancelled.slice(cancelled.findIndex(({ worn }) => !worn.length)));
      assert.equal(await sourceOf(file), source, 'Escape writes nothing');
      assert.deepEqual(await drawnOrder(texts), texts, 'Escape puts the piece back');
      if (shots === 'component') await waitFor(async () => !!(await valuesShown()), 10_000);

      await pull(start, target, {
        during: async () => {
          await holdEscape();
          await page.keyboard.press('Escape');
        },
      });
      await waitFor(() => page.evaluate(() => window.escapes.length === 2), 20_000);
      assert.deepEqual(
        await page.evaluate(() => window.escapes),
        ['held', 'refused'],
        'a release that overtakes its Escape writes nothing',
      );
      assert.equal(await sourceOf(file), source, 'a release that overtakes its Escape leaves the file');
      await waitFor(async () => (await drawnOrder(texts)).join() === texts.join(), 5000);
      await follows(texts[0], texts, 'the refused piece keeps its mark');

      await pull(start, target, {
        during: async () => {
          await watchFrames(texts);
          await page.keyboard.press('Escape');
          await canvas().waitForFunction(() => window.seenFrames.some(({ now }) => !JSON.parse(now).worn.length));
          await page.mouse.up();
          await page.mouse.move(start.x, start.y);
          await page.mouse.down();
          await watchFrames(texts);
          await page.mouse.move(start.x + 20, start.y + 20, { steps: 3 });
          await page.waitForTimeout(100);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(400);
        },
      });
      const caught = await framesSeen();
      t.diagnostic(`caught in its glide: ${JSON.stringify(caught.slice(0, 3))}`);
      assert.ok(
        caught.some(({ worn }) => worn.join() === texts[0]),
        'a piece caught in its glide wears its mark',
      );

      await pull(start, { x: start.x + 5, y: start.y + 5 });
      assert.equal(await sourceOf(file), source, 'the old place writes nothing');
      assert.deepEqual(await viewOf(), before, 'the view did not move');

      const isById = file === onPage.file;
      const saidBefore = await saidMark();
      await follows(texts[0], texts, 'the piece is marked before the pull');
      await pull(start, target, {
        during: async () => {
          await watchFrames(texts);
          if (isAnswerLate) await holdAnswer();
          await page.waitForTimeout(400);
        },
      });
      if (isAnswerLate) await staysUntilAnswer(texts, after);
      await stands(file, words(texts), words(after));
      await rests(texts);
      const seen = await framesSeen();
      const dropped = seen.findIndex(({ worn }) => !worn.length);
      t.diagnostic(`${file}: ${JSON.stringify(seen.map((one) => ({ ...one, at: one.at - seen[0].at })))}`);
      assert.deepEqual(
        seen.slice(dropped).filter(({ order }) => order !== after.join()),
        [],
        'no frame shows an empty or the old order',
      );
      assert.ok(dropped > 0, 'the drag and the drop were seen');
      assert.deepEqual(
        seen.slice(0, dropped).filter(({ worn, boxed }) => boxed || worn.join() !== texts[0]),
        [],
        'only the dragged piece looks marked',
      );
      marksOnlyAtRest(seen.slice(dropped));
      await follows(texts[0], texts, 'the mark goes with the piece');
      if (!isById) {
        await waitFor(async () => (await saidMark()) !== saidBefore, 8000).catch(() => null);
        assert.notEqual(await saidMark(), saidBefore, 'Aufbau names the new place');
      }
      if (shots) await shot(`${shots}-3-after`);
      assert.deepEqual(await viewOf(), before, 'the view did not move with the piece');
      await rests(texts);
      await page.keyboard.press('Control+z');
      shownOrder = texts;
      await stands(file, words(texts), words(texts));
      assert.equal(await sourceOf(file), source, 'undo brings the file back');
      await rests(texts);
      await follows(texts[0], texts, 'undo leaves the mark on the piece');
      if (shots) await shot(`${shots}-4-undone`);
      await page.keyboard.press('Control+Shift+z');
      shownOrder = after;
      await stands(file, words(texts), words(after));
      await rests(texts);
      await follows(texts[0], texts, 'redo leaves the mark on the piece');
      await page.keyboard.press('Control+z');
      shownOrder = texts;
      await stands(file, words(texts), words(texts));
    };
    const panned = async (from, why) => {
      const before = await viewOf();
      await pull(from, { x: from.x + 40, y: from.y + 30 });
      const { tx, ty } = await viewOf();
      assert.deepEqual([Math.round(tx - before.tx), Math.round(ty - before.ty)], [40, 30], why);
    };

    await page.setViewportSize({ width: 1500, height: 950 });
    await drawn(onPage.texts[0]).waitFor({ timeout: 60_000 });

    await rests(onPage.texts);
    await panned(await pointOn(onPage.texts[0]), 'nothing is marked: the view moves');
    await drags({ ...onPage, words: idsOf }, 'page');
    await drags({ ...onPage, words: idsOf, isAnswerLate: true });
    await mark(onPage.texts[0], onPage.texts);
    await panned(await pointOn(onPage.texts[2]), 'beside the marked piece the view moves');

    await page.evaluate(() => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.bridge().setInputMode({ cursor: 'default', busy: true });
    });
    await panned(await pointOn(onPage.texts[0]), 'while an agent works the view moves');
    await page.evaluate((sentence) => {
      const { bridge } = window.ng.getComponent(document.querySelector('et-studio-shell'));
      const { api } = bridge;
      bridge.api = Object.assign(Object.create(api), {
        orderPieces: () => {
          bridge.api = api;

          return Promise.reject(Object.assign(new Error(sentence), { name: 'RefusalError' }));
        },
      });
    }, BUSY);
    await mark(onPage.texts[1], onPage.texts);
    await mark(onPage.texts[0], onPage.texts);
    await pull(await pointOn(onPage.texts[0]), await pointOn(onPage.texts[2]));
    await page.getByText(BUSY).waitFor({ timeout: 10_000 });
    await waitFor(async () => (await drawnOrder(onPage.texts)).join() === onPage.texts.join(), 10_000);
    await follows(onPage.texts[0], onPage.texts, 'a refusal leaves the mark');

    await page.evaluate(() => {
      const { bridge } = window.ng.getComponent(document.querySelector('et-studio-shell'));
      const { api } = bridge;
      window.orders = 0;
      const drawnAgain = new Promise((resolve) => (window.letOrderGo = resolve));
      bridge.api = Object.assign(Object.create(api), {
        orderPieces: async (request) => {
          window.orders++;
          await drawnAgain;
          bridge.api = api;

          return api.orderPieces(request);
        },
      });
    });
    const untouched = await sourceOf(onPage.file);
    await mark(onPage.texts[1], onPage.texts);
    await mark(onPage.texts[0], onPage.texts);
    await pull(await pointOn(onPage.texts[0]), await pointOn(onPage.texts[2]));
    current = onPage.texts;
    shownOrder = moved(onPage.texts, 2);
    assert.deepEqual(await drawnOrder(onPage.texts), shownOrder, 'the piece stays where it was let go');
    await panned(await pointOn(onPage.texts[0]), 'before the page is drawn anew a second pull moves the view');
    assert.equal(await page.evaluate(() => window.orders), 1, 'only the first pull is an order');
    assert.equal(await sourceOf(onPage.file), untouched);
    await page.evaluate(() => window.letOrderGo());
    await stands(onPage.file, idsOf(onPage.texts), idsOf(shownOrder));
    await rests(onPage.texts);
    await page.keyboard.press('Control+z');
    shownOrder = onPage.texts;
    await stands(onPage.file, idsOf(onPage.texts), idsOf(onPage.texts));
    assert.equal(await sourceOf(onPage.file), untouched);

    const own = await sourceOf(component.file);
    await mark(component.texts[1], component.texts);
    await mark(component.texts[1], component.texts);
    await mark(component.texts[1], component.texts);
    await panned(await pointOn(component.texts[1]), 'a piece of a component on a page: the view moves');
    assert.equal(await sourceOf(component.file), own);

    await rests(component.texts);
    const inside = await pointOn(component.texts[1]);
    await page.mouse.click(inside.x, inside.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Zur Komponente' }).click();
    await waitFor(
      () => page.evaluate(() => !!window.ng.getComponent(document.querySelector('et-studio-shell')).aloneComponent()),
      30_000,
    );
    await drawn(onPage.texts[0]).waitFor({ state: 'detached' });
    await drawn(component.texts[0]).waitFor();
    await drags({ ...component, words: (texts) => texts }, 'component');
    await drags({ ...component, words: (texts) => texts, isAnswerLate: true });

    await mark(rows[0], rows);
    const last = await pointOn(rows[1]);
    await pull(await pointOn(rows[0]), { x: last.x + 4, y: last.y + 12 });
    await page.getByText(`Setze „${rows[0]}“ an Platz 2 von 2.`, { exact: true }).first().waitFor({ timeout: 10_000 });
    assert.equal(await page.getByText('Zeilen einer Schleife').count(), 0, 'the reason is for the agent only');
    await shot('unclear');
    const [first, second] = await boxesOf(rows);
    assert.ok(first.y < second.y, 'the piece is back');
    assert.equal(await sourceOf(component.file), own);
  });
}
