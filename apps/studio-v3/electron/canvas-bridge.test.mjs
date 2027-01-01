import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openPrototype } from './fixtures/prototype.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { canvasProductOf, launchCanvasApp, openCanvas } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';

const shot = process.env['STUDIO_V3_CANVAS_BRIDGE_SHOT'];
const remountShot = process.env['STUDIO_V3_FRAME_REMOUNT_SHOT'];
const cdpPort = await freePort();
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const round = fileURLToPath(new URL('./fixtures/design-component-round/layouts-round-1', import.meta.url));

const waitFor = async (check, what, ms = 90_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await (async () => check())().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const productOf = async (dir) => {
  const project = join(dir, 'project');
  await cp(checkedInCase, project, { recursive: true });
  const design = join(project, '.ethlete', 'design');
  const [[name, entry]] = Object.entries(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  await rename(join(design, name), join(design, 'produkt-a'));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products: { 'produkt-a': entry } }, null, 2));
  await writeFile(join(design, 'produkt-a', 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const start = join(design, 'produkt-a', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(round, join(start, 'layouts-round-1'), { recursive: true });
  for (const ext of ['json', 'html', 'css', 'component.ts'])
    await rm(join(start, 'layouts-round-1', `variante-fehler.${ext}`));

  return { project, roundDir: join(start, 'layouts-round-1') };
};

test(
  'the canvas runs on its own origin: design frames paint, an html edit lands by HMR on a free port, a comment draft opens, and a forged hello that takes the port over is replaced by the real canvas again',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-bridge-'));
    const { project, roundDir } = await productOf(dir);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: '0',
      },
      stdio: 'ignore',
      detached: true,
    });
    t.after(async () => {
      await stopApp(app);
      await rm(dir, { recursive: true, force: true });
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    t.after(() => browser.close().catch(() => undefined));
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http')),
      'Studio window',
    );
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

    const host = (frameId) => `[data-frame-id="${frameId}"] [data-design-host="${frameId}"]`;
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      if (!frame) return null;
      const painted = await frame
        .locator(
          `[data-frame-id="r1:variante-a:desktop"][data-ready] [data-design-host="r1:variante-a:desktop"] .marke`,
        )
        .count();

      return painted === 1 ? frame : null;
    }, 'an Angular variant painted');
    assert.match(root.url(), /^studio-canvas:\/\/canvas\//u, 'the canvas is served from its own origin');
    assert.equal(await root.evaluate(() => location.ancestorOrigins[0]), new URL(page.url()).origin);
    assert.equal(
      await root.evaluate(() => {
        try {
          return String(window.parent.document);
        } catch {
          return 'blocked';
        }
      }),
      'blocked',
      'the canvas cannot reach into the shell document',
    );

    const nestedHellos = await root.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const hellos = [];
          const listener = (event) => {
            if (event.data?.studioCanvas === 'hello') hellos.push(event.origin);
          };
          window.addEventListener('message', listener);
          const nested = document.createElement('iframe');
          nested.src = location.href;
          nested.style.cssText = 'position: fixed; left: -2000px; width: 400px; height: 300px';
          document.body.append(nested);
          const end = Date.now() + 30_000;
          const poll = setInterval(() => {
            const booted = !!nested.contentDocument?.querySelector('et-canvas-frames')?.childElementCount;
            if (!booted && Date.now() < end) return;
            clearInterval(poll);
            setTimeout(() => {
              window.removeEventListener('message', listener);
              nested.remove();
              if (booted) resolve(hellos);
              else reject(new Error('the nested canvas did not boot'));
            }, 1_500);
          }, 50);
        }),
    );
    assert.deepEqual(nestedHellos, [], 'a canvas embedded by a document other than the shell offers it no bridge');

    const text = (frameId, selector) => root.locator(`${host(frameId)} ${selector}`).textContent();
    assert.equal((await text('r1:variante-a:desktop', '.marke')).trim(), 'a0');
    await root.evaluate(() => {
      window.studioCanvasBridgeMarker = 'kept';
    });
    await root.locator(`${host('r1:variante-a:desktop')} > *`).evaluate((element) => {
      window.ng.getComponent(element).count.update((value) => value + 2);
    });
    await waitFor(async () => (await text('r1:variante-a:desktop', '.zaehler')).includes('2'), 'the counter counts');
    await page.evaluate(() => {
      let isRead = false;
      const stop = window.studioV3.onEvent((event) => {
        isRead ||= event.type === 'start' && JSON.stringify(event).includes('>a1<');
        if (!isRead || event.type !== 'stands') return;
        window.hasEditLanded = true;
        stop();
      });
    });
    const htmlFile = join(roundDir, 'variante-a.html');
    await writeFile(htmlFile, (await readFile(htmlFile, 'utf8')).replace('>a0<', '>a1<'));
    await waitFor(
      async () => (await text('r1:variante-a:desktop', '.marke')).trim() === 'a1',
      'an html edit lands through the canvas origin',
      30_000,
    );
    assert.equal(await root.evaluate(() => window.studioCanvasBridgeMarker), 'kept', 'the edit did not reload');
    assert.match(await text('r1:variante-a:desktop', '.zaehler'), /2/u, 'the edit kept the component state');

    const commentField = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    const openDraftOn = async (frameId, afterClick) => {
      const target = await root.locator(`${host(frameId)} .marke`).boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(target.x + 4, target.y + target.height / 2);
      await afterClick?.();
      await commentField.waitFor({ state: 'visible', timeout: 10_000 });
      assert.match(await page.locator('et-canvas .w-80 .truncate').first().textContent(), /Variante A/u);
      await page.getByRole('button', { name: 'Abbrechen', exact: true }).click();
      await commentField.waitFor({ state: 'hidden', timeout: 10_000 });
    };
    const desktop = 'r1:variante-a:desktop';
    const box = root.locator(`[data-frame-box="${desktop}"]`);
    const initialHeight = await box.evaluate((element) => element.offsetHeight);
    await root.evaluate(
      (spacer) => {
        const postMessage = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (message, ...rest) {
          if (message.kind !== 'answer') return postMessage.call(this, message, ...rest);

          MessagePort.prototype.postMessage = postMessage;
          window.releaseCommentAnswer = () => postMessage.call(this, message, ...rest);
          // The frame can render its component anew after an edit, so the spacer is looked up only now.
          document.querySelector(spacer).style.height = '2400px';
        };
      },
      `${host(desktop)} .hoehe`,
    );
    await openDraftOn(desktop, async () => {
      await waitFor(
        () => box.evaluate((element, height) => element.offsetHeight > height, initialHeight),
        'the shell applies the new height before the comment answer arrives',
        5_000,
      );
      await root.evaluate(() => window.releaseCommentAnswer());
    });

    const phone = 'r1:variante-a:phone';
    const phoneScroll = root.locator(`[data-frame-scroll="${phone}"]`);
    // Order: HMR shows the edit before the shell has read it, and that read sends content of its own, which may come as late as the zoom.
    await waitFor(
      () => page.evaluate(() => window.hasEditLanded),
      'the shell has read the html edit and kept its state',
      30_000,
    );
    await page.evaluate((phoneId) => {
      const postMessage = MessagePort.prototype.postMessage;
      window.canvasCommands = [];
      window.hasPhoneHeight = false;
      MessagePort.prototype.postMessage = function (message, ...rest) {
        if (message.kind === 'view' || message.kind === 'content') window.canvasCommands.push(message.kind);
        if (message.kind === 'content')
          window.hasPhoneHeight ||= message.content.frames.some(
            ({ id, contentH }) => id === phoneId && contentH >= 4800,
          );

        return postMessage.call(this, message, ...rest);
      };
      window.restoreCanvasPostMessage = () => (MessagePort.prototype.postMessage = postMessage);
    }, phone);
    await root.locator(`${host(phone)} .hoehe`).evaluate((element) => (element.style.height = '4800px'));
    await waitFor(
      () => page.evaluate(() => window.hasPhoneHeight),
      'the shell sends the phone height back to the canvas',
    );
    await page.evaluate(() => window.canvasCommands.splice(0));
    await dragScrollbar(page, { frame: root.locator(`[data-frame-box="${phone}"]`), distance: 100 });
    await waitFor(() => phoneScroll.evaluate((element) => element.scrollTop > 0), 'the phone scrolls');
    const scrollCommands = await page.evaluate(() => window.canvasCommands.splice(0));
    const width = await box.evaluate((element) => element.getBoundingClientRect().width);
    await page.getByRole('button', { name: 'Verkleinern' }).click();
    await waitFor(
      () => box.evaluate((element, before) => element.getBoundingClientRect().width < before, width),
      'the canvas zooms',
    );
    const zoomCommands = await page.evaluate(() => {
      window.restoreCanvasPostMessage();

      return window.canvasCommands;
    });
    assert.ok(zoomCommands.includes('view'), 'zoom sends a view update');
    assert.deepEqual(
      { scroll: scrollCommands.includes('content'), zoom: zoomCommands.includes('content') },
      { scroll: false, zoom: false },
      'scroll and zoom leave the content snapshot alone',
    );
    assert.ok(scrollCommands.includes('view'), 'scroll sends a view update');

    const forged = await root.evaluate(
      () =>
        new Promise((resolve) => {
          const document = 'forged-document-1';
          const listener = (event) => {
            const forgedPort = event.ports[0];
            if (!forgedPort || event.data?.document !== document) return;
            window.removeEventListener('message', listener);
            clearTimeout(noPort);
            forgedPort.postMessage('garbage');
            forgedPort.postMessage({ kind: 'input', input: { type: 'wheel', deltaY: 'x'.repeat(5000) } });
            forgedPort.postMessage({ kind: 'measure', measure: { heights: { ['__proto__']: 1 } } });
            forgedPort.postMessage({ kind: 'answer', id: Number.NaN, answer: null });
            forgedPort.postMessage({ kind: 'answer', id: 1, answer: new Array(5000).fill(0) });
            forgedPort.addEventListener('close', () => resolve('closed'));
            forgedPort.start();
            forgedPort.postMessage({ kind: 'ready', document });
            setTimeout(() => resolve('open'), 5_000);
          };
          window.addEventListener('message', listener);
          const noPort = setTimeout(() => resolve('no port'), 5_000);
          window.parent.postMessage({ studioCanvas: 'hello', document }, location.ancestorOrigins[0]);
        }),
    );
    assert.equal(
      forged,
      'closed',
      'the shell connects a forged hello, and drops it again when the real canvas document says hello once more',
    );
    await page.waitForTimeout(300);
    await openDraftOn('r1:variante-a:desktop');
    assert.deepEqual(pageErrors, [], 'no page error in the shell');

    if (shot) {
      await page.keyboard.press('Shift+Digit1');
      await page.waitForTimeout(800);
      await page.locator('et-canvas').screenshot({ path: shot });
    }
  },
);

test(
  'saving a flat variant companion keeps the native input in its sibling variant',
  { timeout: 180_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-frame-remount-'));
    const { project, roundDir } = await canvasProductOf(dir);
    for (const [id, markup] of [
      ['variante-a', '<input aria-label="Notiz">'],
      ['variante-b', '<p class="etikett">{{ label }}</p>'],
    ]) {
      await writeFile(
        join(roundDir, `${id}.html`),
        `<section class="kopf" data-section="kopf"><p class="marke">${id}</p>${markup}</section>`,
      );
      await writeFile(
        join(roundDir, `${id}.css`),
        ':host { background: white; color: black; } p, input { font: 80px sans-serif; } input { width: min(100%, 850px); }',
      );
      await writeFile(
        join(roundDir, `${id}.component.ts`),
        "export class Variant { protected readonly label = 'Vorher'; }\n",
      );
    }
    const { page } = await launchCanvasApp(t, { dir, project });
    t.after(() => rm(dir, { recursive: true, force: true }));
    const canvas = await openCanvas(page);
    const hostA = canvas.locator('[data-design-host="r1:variante-a:desktop"]');
    const hostB = canvas.locator('[data-design-host="r1:variante-b:desktop"]');
    await hostA.getByRole('textbox', { name: 'Notiz' }).waitFor();
    await page.locator('[data-chip="r1:variante-a:desktop"] [role="button"]').click();
    const input = (await openPrototype({ page, canvas })).getByRole('textbox', { name: 'Notiz' });
    await input.click();
    await input.pressSequentially('Eingabe bleibt');
    assert.equal(await input.inputValue(), 'Eingabe bleibt');
    assert.equal((await hostB.locator('.etikett').textContent()).trim(), 'Vorher');

    const file = join(roundDir, 'variante-b.component.ts');
    await writeFile(file, (await readFile(file, 'utf8')).replace("'Vorher'", "'Nachher'"));
    await waitFor(
      async () => (await hostB.locator('.etikett').textContent()).trim() === 'Nachher',
      'variant B remounted',
      20_000,
    );
    assert.equal(await input.inputValue(), 'Eingabe bleibt');
    if (remountShot) await page.locator('et-canvas').screenshot({ path: remountShot });
  },
);
