import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { pageRowIn } from './fixtures/explorer-rows.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const HEARING = `import { afterNextRender, ElementRef, inject, signal } from '@angular/core';
export class Seite {
  public readonly offen = signal(true);
  public readonly zeilen = signal(['Eins', 'Zwei', 'Drei', 'Vier', 'Fuenf', 'Sechs', 'Sieben', 'Acht']);
  private readonly wirt = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly start = afterNextRender(() => {
    const seite = this.wirt.nativeElement;
    const gehoert: string[] = ((seite as unknown as { gehoert: string[] }).gehoert = []);
    new MutationObserver((alle) => gehoert.push(...alle.map((eins) => 'dom ' + eins.type))).observe(seite, { subtree: true, childList: true, attributes: true });
    for (const art of ['pointermove', 'pointerdown', 'scroll', 'toggle', 'animationstart', 'transitionrun', 'focusin'])
      seite.addEventListener(art, () => gehoert.push(art), true);
  });
}`;
const COLUMN = {
  'pages/start/page.html': `<section class="auftakt" data-section="auftakt" data-name="Auftakt"><h1>Holz und Licht</h1><p>Seit 1984 in der Weststadt</p></section>
<section class="streifen" data-section="streifen" data-name="Streifen"><h2>Offene Tage</h2><p>Freitag bis Sonntag, zehn bis achtzehn Uhr</p></section>
@if (offen()) {<section class="hinweis" data-section="hinweis" data-name="Hinweis"><p>Heute offen</p></section>}
<section class="felder" data-section="felder" data-name="Felder">@for (zeile of zeilen(); track zeile) {<p>{{ zeile }}</p>}</section>
<section class="reihe" data-section="reihe" data-name="Reihe"><b>Kurz</b><b class="lang">Ein langes Wort</b><b>Mittel hier</b><b>Noch eins</b><b>Letztes</b></section>`,
  'pages/start/page.css': `body { --ton: rgb(255, 226, 120); font: 20px/1.5 Georgia, serif; color: rgb(40, 30, 20); background: linear-gradient(rgb(250, 240, 220), rgb(190, 215, 230)); }
section { padding: 48px 60px; } h1, h2, p { margin: 0; } h1 { font-size: 64px; }
.streifen { background: rgb(20, 70, 90); color: var(--ton); box-shadow: 0 6px 18px rgb(0 0 0 / 40%); margin: 24px 0; }
@container (min-width: 900px) { .streifen h2 { font-size: 56px; } } section:nth-child(2) { letter-spacing: 1px; }
.felder { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; } .felder p { background: white; padding: 20px; transition: translate 3s, scale 3s; }
.reihe { display: flex; flex-wrap: wrap; gap: 12px; width: 420px; } .reihe b { padding: 12px 20px; background: rgb(200, 60, 40); color: white; }`,
  'pages/start/page.component.ts': HEARING,
};
const AREAS = {
  'pages/start/page.html': `<main><aside class="wahl" data-section="wahl" data-name="Wahl"><p>Aufnahmen</p><p>Schnitt</p></aside>
<section class="liste" data-section="liste" data-name="Liste">@for (zeile of zeilen(); track zeile) {<div>{{ zeile }}</div>}</section>
@if (offen()) {<section class="blatt" data-section="blatt" data-name="Blatt"><h2>Spur</h2><p>Zwei Kanaele</p></section>}</main>`,
  'pages/start/page.css': `body { font: 14px/1.4 Arial, sans-serif; background: rgb(24, 24, 30); color: rgb(225, 225, 235); }
main { display: grid; grid-template-columns: 220px 320px 1fr; height: 600px; overflow: hidden; border-radius: 14px; background: rgb(32, 32, 40); }
.wahl { padding: 20px; border-right: 1px solid rgb(70, 70, 80); } .liste { overflow: auto; background: rgb(44, 44, 56); }
.liste div { padding: 24px 16px; } .liste div + div { border-top: 1px solid rgb(90, 90, 110); } .blatt { padding: 30px; view-transition-name: blatt; }`,
  'pages/start/page.component.ts': HEARING,
};
const CASES = {
  column: {
    files: COLUMN,
    pieces: [
      ['.auftakt', 1],
      ['.streifen', 3],
      ['.felder p:nth-child(2)', 6],
      ['.reihe b:nth-child(2)', 4],
    ],
  },
  areas: {
    files: AREAS,
    pieces: [
      ['.wahl', 2],
      ['.liste', 0],
      ['.liste div:nth-child(2)', 4],
    ],
  },
};
const FRAME = '[data-frame-box="page:desktop"]';

/** Up to zoom 1 the lifted piece is drawn the same to 0.08 %. Above it the browser rounds each letter anew: up to 1.9 % of a small piece, its box stays. */
const mostDifferent = (scale) => (scale > 1 ? 0.02 : 0.001);
const SUBPIXEL = 64;
const differenceOf = (one, other) => {
  const [a, b] = [PNG.sync.read(one).data, PNG.sync.read(other).data];
  assert.equal(a.length, b.length);
  let count = 0;
  let most = 0;
  for (let at = 0; at < a.length; at++) {
    const by = Math.abs(a[at] - b[at]);
    if (by > SUBPIXEL) count++;
    most = Math.max(most, by);
  }

  return { share: count / a.length, most };
};

/** A product with one page, and what a drag on it needs. */
const openDrag = async (t, name, files) => {
  let productDir = '';
  const { page, canvas, errors } = await openProduct(t, files, {
    exactPixels: true,
    // Studio draws letters with coloured edges where the system asks for it, a lifted piece always without: only the shapes are compared.
    args: ['--disable-lcd-text'],
    prepare: async (design) => (productDir = join(design, 'produkt-a')),
  });
  await waitFor(() => canvas().locator(`${FRAME} [data-section]`).count(), 'the page', 90_000);
  await page.waitForTimeout(1500);
  const shot = async (what) => shotDir && page.screenshot({ path: join(shotDir, `drag-${name}-${what}.png`) });
  const look = (scale, tx, ty) =>
    page.evaluate(
      (view) => {
        const of = window.ng.getComponent(document.querySelector('et-canvas'));
        for (const [key, value] of Object.entries(view)) of[key].set(value);
        window.ng.applyChanges(of);
      },
      { scale, tx, ty },
    );
  await page.exposeFunction('panShell', ({ x, y }) =>
    page.evaluate(
      (by) => {
        const of = window.ng.getComponent(document.querySelector('et-canvas'));
        of.tx.set(of.tx() + by.x);
        of.ty.set(of.ty() + by.y);
      },
      { x, y },
    ),
  );
  const at = await page.locator('iframe[src*="canvas.html"]').first().boundingBox();
  /** The next press in the canvas drags the piece. */
  const arm = (selector) =>
    canvas().evaluate(
      async ([frame, wanted]) => {
        const { startSectionDrag } = await import('/src/canvas/section-drag.ts');
        const { holdPointer } = await import('/src/canvas/pointer-hold.ts');
        const piece = document.querySelector(`${frame} ${wanted}`);
        const parent = piece.parentElement;
        const host = document.querySelector(`${frame} [data-free-root] > *`);
        window.probe = {
          piece,
          parent,
          nodes: [...parent.childNodes],
          html: host.outerHTML,
          host,
          drops: [],
          cancels: 0,
          ends: 0,
          moves: 0,
          frames: [],
        };
        host.gehoert?.splice(0);
        const letGo = holdPointer((event) => {
          if (event.type === 'pointermove') window.probe.moves++;
          if (event.type !== 'pointerdown') return false;
          letGo();
          window.focus();
          startSectionDrag({
            piece,
            pointer: { id: event.pointerId, x: event.clientX, y: event.clientY },
            panBy: (by) => window.panShell(by),
            dropped: ({ from, to }) => window.probe.drops.push([from, to]),
            cancelled: () => window.probe.cancels++,
            ended: () => window.probe.ends++,
          });

          return true;
        });
      },
      [FRAME, selector],
    );
  const stateOf = () =>
    canvas().evaluate(() => {
      const { piece, parent, nodes, html, host, drops, cancels } = window.probe;
      const { x, y, width, height } = piece.getBoundingClientRect();
      const now = [...parent.childNodes];

      return {
        rect: { x, y, width, height },
        isSameDom: now.every((node, index) => node === nodes[index]) && host.outerHTML === html,
        index: [...parent.children].indexOf(piece),
        heard: [...(host.gehoert ?? ['no listener'])],
        isLifted: getComputedStyle(document.documentElement, '::view-transition-group(studio-lifted)').width !== 'auto',
        sheets: document.adoptedStyleSheets.length,
        held: document.getAnimations().filter(({ playState }) => playState === 'paused').length,
        drops,
        cancels,
      };
    });
  const rangesOf = () =>
    canvas().evaluate(() => {
      const ranges = [];
      for (let one = window.probe.parent; one; one = one.parentElement)
        ranges.push(
          [one.scrollWidth, one.scrollHeight, one.clientWidth, one.clientHeight, one.scrollLeft, one.scrollTop].join(),
        );

      return ranges;
    });
  const settled = async () => {
    const isEnded = () => canvas().evaluate(() => window.probe.ends > 0);
    await waitFor(async () => (await isEnded()) && !(await stateOf()).isLifted, 'the piece lies in its place', 5000);
    assert.equal(await canvas().evaluate(() => window.probe.ends), 1, 'the end is told once');
  };
  /** Moves the pointer to `at` until the canvas hears it. After a screenshot the browser hands the first moves, and a press, to the shell instead (159 of 160 times, without one 0 of 160). */
  const reach = ([x, y]) =>
    waitFor(async () => {
      await page.mouse.move(x + 1, y);
      await page.mouse.move(x, y);

      return canvas().evaluate(() => window.probe.moves);
    }, 'the canvas hears the pointer');

  return { page, canvas, errors, productDir, shot, look, at, arm, stateOf, rangesOf, settled, reach };
};

for (const [name, { files, pieces }] of Object.entries(CASES))
  test(`${name}: a piece is dragged among its siblings`, { timeout: 600_000 }, async (t) => {
    const { page, canvas, errors, productDir, shot, look, at, arm, stateOf, rangesOf, settled, reach } = await openDrag(
      t,
      name,
      files,
    );
    const unlike = [];
    for (const scale of [0.5, 1, 1.5])
      for (const [selector, to] of pieces) {
        const what = `${selector} at ${scale}`;
        await look(scale, 0, 0);
        await page.waitForTimeout(150);
        const first = await canvas().locator(`${FRAME} ${selector}`).boundingBox();
        await look(scale, Math.round(at.x + 260 - first.x), Math.round(at.y + 330 - first.y));
        await page.waitForTimeout(700);
        const box = await canvas().locator(`${FRAME} ${selector}`).boundingBox();
        const grip = [box.x + Math.min(30, box.width / 2), box.y + Math.min(20, box.height / 2)];
        const room = { width: at.x + at.width - 10, height: at.y + at.height - 120 };
        const clip = {
          x: Math.ceil(box.x),
          y: Math.ceil(box.y),
          width: Math.floor(Math.min(box.width - 2, room.width - box.x)),
          height: Math.floor(Math.min(box.height - 2, room.height - box.y)),
        };
        await page.mouse.move(...grip);
        await arm(selector);
        const before = await stateOf();
        const ranges = await rangesOf();
        const inPlace = await page.screenshot({ clip });
        await reach(grip);
        await page.mouse.down();
        await page.waitForTimeout(300);
        assert.ok(
          (await stateOf()).isLifted,
          `${what}: lifted, ${JSON.stringify([await stateOf(), at, grip, errors])}`,
        );
        const lifted = await page.screenshot({ clip });
        const difference = differenceOf(inPlace, lifted);
        t.diagnostic(`${what}: ${JSON.stringify(difference)}`);
        if (difference.share > mostDifferent(scale)) {
          unlike.push([what, difference]);
          if (shotDir)
            for (const [when, picture] of Object.entries({ inPlace, lifted }))
              await writeFile(
                join(shotDir, `unlike-${name}-${selector.replace(/\W+/gu, '-')}-${scale}-${when}.png`),
                picture,
              );
        }

        const away = [at.x + 120, at.y + 150];
        await page.mouse.move(...away, { steps: 12 });
        await page.waitForTimeout(350);
        assert.deepEqual(await rangesOf(), ranges, `${what}: nothing that scrolls changes`);
        await shot(`${selector.replace(/\W+/gu, '-')}-${scale}-away`);
        const during = await stateOf();
        assert.deepEqual(during.heard, [], `${what}: the page hears nothing`);
        await page.keyboard.press('Escape');
        await settled();
        await page.mouse.up();
        const after = await stateOf();
        assert.ok(after.isSameDom, `${what}: Escape gives the DOM back`);
        assert.deepEqual(
          [after.cancels, after.drops, after.heard, after.sheets, after.held],
          [1, [], [], before.sheets, before.held],
          what,
        );
        assert.deepEqual(await rangesOf(), ranges);

        // The place wanted is read from the page: the middle of the sibling that stands there now.
        await arm(selector);
        const [target, own] = await canvas().evaluate((index) => {
          const flow = [...window.probe.parent.children].filter((one) => one.getClientRects().length);
          const rectOf = (one) => {
            const { x, y } = one.getBoundingClientRect();
            return { x, y };
          };
          return [rectOf(flow[index]), rectOf(window.probe.piece)];
        }, to);
        const goal = [grip[0] + target.x - own.x, grip[1] + target.y - own.y];
        const reachable =
          goal[0] > at.x + 70 &&
          goal[0] < at.x + at.width - 70 &&
          goal[1] > at.y + 70 &&
          goal[1] < at.y + at.height - 70;
        if (!reachable) {
          await page.mouse.down();
          await page.mouse.up();
          await settled();
          t.diagnostic(`${what}: ${to} is out of the window`);
          continue;
        }
        await page.mouse.move(...grip);
        await page.mouse.down();
        await page.mouse.move(...goal, { steps: 15 });
        await page.waitForTimeout(400);
        await shot(`${selector.replace(/\W+/gu, '-')}-${scale}-over`);
        await page.mouse.up();
        await settled();
        const dropped = await stateOf();
        t.diagnostic(`${what}: dropped ${JSON.stringify(dropped.drops)}, wanted ${to}`);
        assert.equal(dropped.drops.length, 1);
        assert.notEqual(dropped.drops[0][0], dropped.drops[0][1], `${what} changes its place`);
        assert.equal(dropped.index, dropped.drops[0][1], `${what} stands where it was reported`);
        await canvas().evaluate(() => {
          const { parent, nodes, piece } = window.probe;
          parent.insertBefore(piece, nodes[nodes.indexOf(piece) + 1] ?? null);
        });
      }

    assert.deepEqual(unlike, [], 'every lifted piece looks as in its place');

    const [slow] = pieces;
    await look(1, 0, 0);
    await page.waitForTimeout(300);
    const start = await canvas().locator(`${FRAME} ${slow[0]}`).boundingBox();
    await look(1, Math.round(at.x + 260 - start.x), Math.round(at.y + 200 - start.y));
    await page.waitForTimeout(500);
    await arm(slow[0]);
    const grip = [at.x + 440, at.y + 220];
    await page.mouse.move(...grip);
    await page.mouse.down();
    await waitFor(async () => (await stateOf()).isLifted, 'the lift');
    await canvas().evaluate(() => {
      let last = performance.now();
      const next = (now) => {
        window.probe.frames.push(now - last);
        last = now;
        if (window.probe.frames.length < 90) requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    });
    for (let step = 0; step < 60; step++) {
      await page.mouse.move(grip[0] + step * 3, grip[1] + step * 5);
      await page.waitForTimeout(8);
    }
    await page.waitForTimeout(700);
    const frames = await canvas().evaluate(() => window.probe.frames.slice(2).sort((a, b) => a - b));
    t.diagnostic(
      `frames: middle ${frames[frames.length >> 1]} ms, 95 % ${frames[Math.floor(frames.length * 0.95)]} ms, most ${frames.at(-1)} ms`,
    );
    const shellAt = () => page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).ty());
    const ty = await shellAt();
    await page.mouse.move(at.x + 500, at.y + at.height - 5, { steps: 5 });
    await page.waitForTimeout(500);
    t.diagnostic(`edge: ${ty} to ${await shellAt()}`);
    if (name === 'column') assert.ok((await shellAt()) < ty - 50, 'the canvas scrolls along');
    await page.mouse.up();
    await settled();

    const updated = await canvas().evaluate(async () => {
      const { host } = window.probe;
      const one = window.ng.getComponent(host);
      one.offen.set(false);
      one.zeilen.update((all) => [...all.slice(3).reverse(), 'Neu']);
      await new Promise((done) => setTimeout(done, 300));
      const text = host.innerText;
      one.offen.set(true);
      await new Promise((done) => setTimeout(done, 300));

      return [text, host.innerText, host.gehoert.some((one) => one === 'dom childList')];
    });
    assert.match(updated[0], /Neu/u);
    assert.ok(updated[1].length > updated[0].length, 'the part behind a condition comes back');
    assert.ok(updated[2], 'observers hear again');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await arm(slow[0]);
    const box = await canvas().locator(`${FRAME} ${slow[0]}`).boundingBox();
    await page.mouse.move(box.x + 20, Math.max(at.y + 100, box.y + 10));
    await page.mouse.down();
    await waitFor(async () => (await stateOf()).isLifted, 'the lift');
    await page.mouse.move(at.x + 700, at.y + 300, { steps: 4 });
    await page.waitForTimeout(60);
    const glides = await canvas().evaluate(() =>
      [...window.probe.parent.children].map((one) => getComputedStyle(one).translate).filter((one) => one !== 'none'),
    );
    assert.deepEqual(glides, [], 'nothing glides with reduced motion');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await settled();

    const file = join(productDir, 'pages/start/page.html');
    await writeFile(file, (await readFile(file, 'utf8')).replace('</section>', '<p>Ganz neu</p></section>'));
    await waitFor(
      async () => (await canvas().locator(FRAME).innerText()).includes('Ganz neu'),
      'the page drawn anew',
      30_000,
    );
    assert.deepEqual(
      errors.filter((error) => !/Failed to load resource/u.test(error)),
      [],
    );
  });

const TURN = `import { DOCUMENT, ElementRef, inject, signal } from '@angular/core';
export class Seite {
  public readonly offen = signal(false);
  private readonly wirt = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly dokument = inject(DOCUMENT);
  public wechsle(wo: 'document' | 'element', warten = 0) {
    if (wo === 'element') this.wirt.nativeElement.querySelector<HTMLElement>('.mitte')!.style.viewTransitionName = 'mitte';
    const ziel = (wo === 'document' ? this.dokument : this.wirt.nativeElement) as Document;
    return ziel.startViewTransition(async () => {
      if (warten) await new Promise((weiter) => setTimeout(weiter, warten));
      this.offen.update((vorher) => !vorher);
    });
  }
}`;
const TURNING = {
  'pages/start/page.html': `<section class="kopf" data-section="kopf" data-name="Kopf"><h1>Werkstatt</h1></section><section class="mitte" data-section="mitte" data-name="Mitte"><p>Montag</p></section>
<section class="fuss" data-section="fuss" data-name="Fuss"><p>Dienstag</p></section>@if (offen()) {<p class="neu">Mittwoch</p>}`,
  'pages/start/page.css': `section { padding: 40px; background: rgb(230, 220, 200); } .mitte { background: rgb(40, 80, 90); color: white; }`,
  'pages/start/page.component.ts': TURN,
};

test('a page that runs a view transition of its own', { timeout: 300_000 }, async (t) => {
  const { page, canvas, errors, arm, stateOf, settled, reach, look, at } = await openDrag(t, 'turning', TURNING);
  const first = await canvas().locator(`${FRAME} .kopf`).boundingBox();
  await look(0.5, Math.round(at.x + 260 - first.x), Math.round(at.y + 260 - first.y));
  await page.waitForTimeout(700);
  const box = await canvas().locator(`${FRAME} .kopf`).boundingBox();
  const grip = [box.x + 40, box.y + 20];
  const turn = (where, wait) =>
    canvas().evaluate(
      ([wo, warten]) => {
        const own = window.ng.getComponent(window.probe.host).wechsle(wo, warten);
        window.turn = { ends: 'open' };
        own.ready.then(
          () => {
            for (const one of document.getAnimations())
              if (one.playState === 'running' && one.effect.pseudoElement?.startsWith('::view-transition'))
                one.effect.updateTiming({ duration: 4000 });
          },
          () => undefined,
        );
        own.finished.then(
          () => (window.turn.ends = 'done'),
          (error) => (window.turn.ends = String(error)),
        );
      },
      [where, wait],
    );
  const turnEnds = () =>
    waitFor(
      async () =>
        (await canvas().evaluate(() => window.turn.ends)) !== 'open' && canvas().evaluate(() => window.turn.ends),
      'the transition of the page ends',
      12_000,
    );
  const isOpen = () => canvas().evaluate(() => window.ng.getComponent(window.probe.host).offen());
  const texts = () => canvas().evaluate(() => [...window.probe.parent.children].map((one) => one.textContent).join());
  const down = async () => {
    await arm('.kopf');
    await reach(grip);
    await page.mouse.down();
    const { isLifted } = await waitFor(async () => {
      const state = await stateOf();

      return (state.isLifted || state.cancels) && state;
    }, 'the lift');
    if (!isLifted) return false;
    await page.mouse.move(grip[0], grip[1] + box.height * 1.1, { steps: 6 });
    await waitFor(async () => (await stateOf()).index === 1, 'the others make room');

    return true;
  };
  const atRest = async (what, { sheets, held }) => {
    await settled();
    await page.mouse.up();
    await turnEnds();
    await page.waitForTimeout(200);
    const after = await stateOf();
    t.diagnostic(`${what}: ${JSON.stringify([after.cancels, await texts(), await turnEnds()])}`);
    assert.deepEqual([after.index, after.sheets, after.held, after.isLifted], [0, sheets, held, false], what);
    assert.ok(after.cancels <= 1, what);
    assert.deepEqual(after.drops, [], what);
  };

  await arm('.kopf');
  const rest = await stateOf();
  for (const where of ['document', 'element'])
    for (const wait of [0, 600]) {
      const what = `${where}, ${wait} ms`;
      const wasOpen = await isOpen();
      assert.ok(await down(), what);
      await turn(where, wait);
      await page.waitForTimeout(150);
      const { cancels } = await stateOf();
      if (where === 'document') assert.equal(cancels, 1, `${what}: the drag ends by itself`);
      if (!cancels) await page.keyboard.press('Escape');
      await atRest(`the page turns during a drag, ${what}`, rest);
      assert.equal(await isOpen(), !wasOpen, `${what}: the page has turned`);

      await arm('.kopf');
      await turn(where, wait);
      await page.waitForTimeout(150);
      // A page at rest ends the motion inside itself at once, so on an element only the wait is left.
      if (where === 'document' || wait)
        assert.equal(await canvas().evaluate(() => window.turn.ends), 'open', `${what}: the page is turning`);
      // The browser cannot draw a piece whose page stands still for its own transition: that drag ends like an Escape.
      const isLifted = await down();
      assert.ok(isLifted || (where === 'element' && wait), `${what}: lifted`);
      if (isLifted) await page.keyboard.press('Escape');
      await atRest(`a drag while the page turns, ${what}`, rest);
      assert.equal(await isOpen(), wasOpen, `${what}: the page has turned back`);
    }

  assert.ok(await down(), 'the next drag');
  await page.mouse.up();
  await settled();
  const { drops, index } = await stateOf();
  assert.deepEqual([drops, index], [[[0, 1]], 1], 'the next drag lands');
  // The browser says so when it gives up one of two transitions that want the same element.
  assert.deepEqual(
    errors.filter((error) => !/Failed to load resource|cannot participate in multiple transitions/u.test(error)),
    [],
  );
});

const TWO_PAGES = {
  ...COLUMN,
  'pages/start/page.html': `${COLUMN['pages/start/page.html']}<div popover="manual" class="tipp">Tipp</div>`,
  'pages/zwei/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite Seite' }),
  'pages/zwei/content.html': '<main data-section="zwei" data-name="Zwei"><h1>Ganz woanders</h1></main>',
  'pages/zwei/content.css': '',
  'pages/zwei/content.component.ts': 'export class Seite {}',
};

for (const kind of ['plain', 'with an open popover'])
  test(`a page left during a drag ends it, ${kind}`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, errors, arm, stateOf, settled, reach, look, at } = await openDrag(t, 'left', TWO_PAGES);
    const first = await canvas().locator(`${FRAME} .auftakt`).boundingBox();
    await look(0.5, Math.round(at.x + 260 - first.x), Math.round(at.y + 260 - first.y));
    await page.waitForTimeout(700);
    const box = await canvas().locator(`${FRAME} .auftakt`).boundingBox();
    const grip = [box.x + 40, box.y + 20];
    if (kind !== 'plain') {
      await canvas().evaluate((frame) => document.querySelector(`${frame} .tipp`).showPopover(), FRAME);
      await waitFor(() => canvas().locator(`${FRAME} [data-studio-placed]`).count(), 'the popover');
    }
    await page.mouse.move(...grip);
    // The row takes the focus, which ends a drag by itself; an agent or a key changes the page without that.
    await canvas().evaluate(() => addEventListener('blur', (event) => event.stopImmediatePropagation(), true));
    await arm('.auftakt');
    const before = await stateOf();
    await reach(grip);
    await page.mouse.down();
    await waitFor(async () => (await stateOf()).isLifted, 'the lift');
    await page.mouse.move(grip[0], grip[1] + 160, { steps: 10 });
    await waitFor(async () => (await stateOf()).index > 0, 'another place');
    await pageRowIn(page, 'Zweite Seite')
      .first()
      .evaluate((row) => row.click());
    await waitFor(() => canvas().locator('[data-kept]').count(), 'the page is kept', 30_000);
    await settled();
    const after = await stateOf();
    await page.mouse.up();
    assert.deepEqual([after.cancels, after.drops, after.index, after.heard, after.held], [1, [], 0, [], before.held]);
    assert.ok(after.isSameDom, 'the kept page has its order back');
    assert.deepEqual(errors, []);
  });
