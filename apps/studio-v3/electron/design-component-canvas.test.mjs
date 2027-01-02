import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { dragIntoView } from './fixtures/drag-into-view.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';

const shot = process.env['STUDIO_V3_DESIGN_COMPONENT_SHOT'];
const port = await appPort('STUDIO_V3_PORT');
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
  const data = join(design, 'produkt-a', 'data');
  await mkdir(data, { recursive: true });
  await writeFile(
    join(data, 'titel.json'),
    JSON.stringify({
      name: 'Titel',
      fields: { titel: 'Titel' },
      rows: [{ titel: 'Erster Titel' }, { titel: 'Zweiter Titel' }, { titel: 'Dritter Titel' }],
    }),
  );
  const start = join(design, 'produkt-a', 'pages', 'start');
  await rm(start, { recursive: true, force: true });
  await cp(round, join(start, 'layouts-round-1'), { recursive: true });

  return { project, roundDir: join(start, 'layouts-round-1') };
};

test(
  'Angular design variants paint in the one canvas next to an HTML variant; html and css edits keep their state, a ts edit re-creates only its frames, a throwing variant stays in its own frame',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-design-component-'));
    const { project, roundDir } = await productOf(dir);
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: project,
        STUDIO_V3_PORT: String(port),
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
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('et-select').first().click({ timeout: 90_000 });
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt A/u })
      .first()
      .click();
    const opened = Date.now();
    await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });

    const host = (frameId) => `[data-frame-id="${frameId}"] [data-design-host="${frameId}"]`;
    const angularFrames = ['variante-a', 'variante-b'].flatMap((id) => [`r1:${id}:desktop`, `r1:${id}:phone`]);
    const loaded = [];
    page.on('request', (request) => loaded.push(decodeURIComponent(new URL(request.url()).pathname)));
    const root = await waitFor(async () => {
      const frame = page.frames().find((candidate) => candidate.url().includes('canvas.html'));
      if (!frame) return null;
      const counts = await Promise.all(
        angularFrames.map((id) =>
          frame.locator(`[data-frame-id="${id}"][data-ready] [data-design-host="${id}"] .marke`).count(),
        ),
      );

      return counts.every((count) => count === 1) ? frame : null;
    }, 'two Angular variants painted on desktop and phone');
    const coldMs = Date.now() - opened;

    const text = (frameId, selector) => root.locator(`${host(frameId)} ${selector}`).textContent();
    assert.equal((await text('r1:variante-a:desktop', '.marke')).trim(), 'a0');
    assert.equal((await text('r1:variante-b:phone', '.marke')).trim(), 'b0');
    const freeFrames = ['desktop', 'phone'].map((device) => `r1:variante-c:${device}`);
    for (const id of freeFrames) {
      assert.equal(
        await root.locator(`${host(id)}[data-free-root] > [data-free-body] .marke`).count(),
        1,
        `the HTML variant paints as a scaffolded component in the same round (${id})`,
      );
    }
    assert.match(
      await readFile(join(roundDir, 'variante-c.component.ts'), 'utf8'),
      /templateUrl: '\.\/variante-c\.html',\n {2}styleUrl: '\.\/variante-c\.css',/u,
    );
    const scaffolded = await readFile(join(roundDir, 'variante-a.component.ts'), 'utf8');
    assert.match(scaffolded, /export class DesignProduktAStartLayoutsRound1VarianteA \{/u);
    assert.match(scaffolded, /selector: 'studio-design-produkt-a-start-layouts-round-1-variante-a'/u);

    const styleOf = (frameId, selector) =>
      readInFrame(root, `${host(frameId)} ${selector}`, (element) => {
        const style = getComputedStyle(element);

        return { color: style.color, decoration: style.textDecorationLine, height: element.offsetHeight };
      });
    const desktopText = await styleOf('r1:variante-a:desktop', '.schmal');
    const phoneText = await styleOf('r1:variante-a:phone', '.schmal');
    assert.equal(desktopText.color, 'rgb(0, 200, 0)', 'a max-width media rule does not match the desktop frame');
    assert.equal(phoneText.color, 'rgb(255, 0, 0)', 'a max-width media rule matches the phone frame');
    assert.equal(desktopText.decoration, 'none', 'a min-height media rule is judged against the desktop screen');
    assert.equal(phoneText.decoration, 'underline', 'a min-height media rule is judged against the phone screen');
    assert.equal((await styleOf('r1:variante-a:desktop', '.hoehe')).height, 400, '50vh is half the desktop screen');
    assert.equal((await styleOf('r1:variante-a:phone', '.hoehe')).height, 422, '50vh is half the phone screen');
    const widthOf = (frameId) => readInFrame(root, `${host(frameId)} .breite`, (element) => element.offsetWidth);
    assert.equal(await widthOf('r1:variante-a:desktop'), 640, 'an inline 50vw is half the desktop screen');
    assert.equal(await widthOf('r1:variante-a:phone'), 195, 'an inline 50vw is half the phone screen');
    const painted = await root
      .locator('[data-design-host]')
      .evaluateAll((hosts) =>
        [...document.querySelectorAll('*')]
          .filter((element) => getComputedStyle(element).backgroundColor === 'rgb(1, 2, 3)')
          .map((element) => element.matches('[data-design-host] > *') && hosts.some((h) => h.contains(element))),
      );
    assert.ok(painted.length >= 2 && painted.every(Boolean), 'a body rule paints the component host only');
    const hostHeight = (frameId) => readInFrame(root, `${host(frameId)} > *`, (element) => element.offsetHeight);
    assert.ok((await hostHeight('r1:variante-a:phone')) >= 844, 'the host fills the phone screen');
    const failed = await waitFor(
      () => root.locator('[data-design-error="r1:variante-fehler:desktop"]').textContent(),
      'the throwing variant shows its error',
    );
    assert.match(failed, /Variante Fehler wirft/u);
    assert.equal(await root.locator('[data-design-error="r1:variante-a:desktop"]').count(), 0);

    const count = (frameId) => text(frameId, '.zaehler');
    const bump = (frameId) =>
      readInFrame(root, `${host(frameId)} > *`, (element) => {
        const component = window.ng.getComponent(element);
        component.count.update((value) => value + 1);
      });
    await bump('r1:variante-a:desktop');
    await bump('r1:variante-a:desktop');
    await waitFor(async () => (await count('r1:variante-a:desktop')).includes('2'), 'the counter counts');

    const variantFile = (ending) => join(roundDir, `variante-a.${ending}`);
    const edit = async (name, change, landed, what) => {
      const file = variantFile(name);
      const started = Date.now();
      await writeFile(file, change(await readFile(file, 'utf8')));
      await waitFor(landed, what, 30_000);

      return Date.now() - started;
    };
    const markeVar = (frameId) =>
      root
        .locator(`${host(frameId)} .marke`)
        .evaluate((element) => getComputedStyle(element).getPropertyValue('--marke').trim());

    const htmlMs = await edit(
      'html',
      (html) => html.replace('>a0<', '>a1<'),
      async () => (await text('r1:variante-a:phone', '.marke')).trim() === 'a1',
      'an html edit lands',
    );
    assert.match(await count('r1:variante-a:desktop'), /2/u, 'an html edit keeps the component state');
    const cssMs = await edit(
      'css',
      (css) => css.replace('--marke: 0;', '--marke: 7;'),
      async () => (await markeVar('r1:variante-a:desktop')) === '7',
      'a css edit lands',
    );
    assert.match(await count('r1:variante-a:desktop'), /2/u, 'a css edit keeps the component state');
    await bump('r1:variante-b:desktop');
    await waitFor(async () => (await count('r1:variante-b:desktop')).includes('1'), 'the other counter counts');
    const tsMs = await edit(
      'component.ts',
      (ts) => ts.replace("'Etikett 0'", "'Etikett 1'"),
      async () => (await text('r1:variante-a:desktop', '.etikett')).trim() === 'Etikett 1',
      'a ts edit lands',
    );
    assert.match(await count('r1:variante-a:desktop'), /0/u, 'a ts edit re-creates the component');
    assert.match(await count('r1:variante-b:desktop'), /1/u, 'a ts edit leaves the other variant alone');
    assert.equal((await text('r1:variante-b:desktop', '.etikett')).trim(), 'Etikett 0');

    const afterFault = await edit(
      'html',
      (html) => html.replace('>a1<', '>a2<'),
      async () => (await text('r1:variante-a:desktop', '.marke')).trim() === 'a2',
      'an html edit lands while the throwing variant is open',
    );
    assert.equal(await root.locator('[data-design-error]').count(), 2, 'only the throwing variant shows an error');
    console.log(JSON.stringify({ coldMs, htmlMs, cssMs, tsMs, afterFault }));
    const shotOf = async (path, from, to) => {
      await page.setViewportSize({ width: 2400, height: 1100 });
      await page.waitForTimeout(500);
      const first = await root.locator(`[data-frame-box="${from}"]`).boundingBox();
      const last = await root.locator(`[data-frame-box="${to}"]`).boundingBox();
      const clip = await page.evaluate(
        ({ start, end }) => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          const view = canvas.viewport().nativeElement.getBoundingClientRect();
          const left = view.left + 24;
          const factor = Math.min(4, (view.right - 24 - left) / (end - start));
          const origin = (start * factor - left) / (factor - 1);
          canvas.zoomBy(factor, { x: origin - view.left, y: 0 });

          return { x: view.left, y: view.top, width: view.width, height: view.height };
        },
        { start: first.x, end: last.x + last.width },
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path, clip });
    };
    if (shot) await shotOf(shot, 'r1:variante-b:phone', 'r1:variante-c:desktop');
    const framesShot = process.env['STUDIO_V3_DESIGN_FRAMES_SHOT'];
    if (framesShot) await shotOf(framesShot, 'r1:variante-a:desktop', 'r1:variante-a:phone');
    const freeShot = process.env['STUDIO_V3_FREE_VARIANT_SHOT'];
    if (freeShot) await shotOf(freeShot, 'r1:variante-c:desktop', 'r1:variante-c:phone');

    const dataFrames = ['r1:variante-a:desktop', 'r1:variante-a:phone'];
    await writeFile(
      variantFile('component.ts'),
      (await readFile(variantFile('component.ts'), 'utf8'))
        .replace(
          '\n\n@Component',
          "\nimport { injectStudioData, injectStudioFrame } from 'studio:design';\n\n@Component",
        )
        .replace(
          "protected readonly label = 'Etikett 1';",
          `protected readonly label = 'Etikett 1';
  protected readonly data = injectStudioData();
  protected readonly frame = injectStudioFrame();`,
        ),
    );
    const dataImport = await waitFor(async () => {
      const failures = await root.locator('[data-design-error^="r1:variante-a:"]').allTextContents();
      if (failures.length) return { failures };
      const mounted = await root
        .locator(`${host(dataFrames[0])} > *`)
        .evaluate((element) => typeof window.ng.getComponent(element).data === 'function', undefined, { timeout: 500 });

      return mounted ? { failures: [] } : null;
    }, 'the variant imports the data and frame helpers');
    assert.deepEqual(dataImport.failures, []);
    await writeFile(
      variantFile('html'),
      (await readFile(variantFile('html'), 'utf8')).replace(
        '<div class="hoehe"></div>',
        `<p class="geraet">{{ frame.device() }} · {{ frame.width() }} px</p>
        <ul>
          @for (r of data().titel; track $index) { <li class="zeile">{{ r.titel }}</li> }
        </ul>
        <div class="hoehe"></div>`,
      ),
    );
    const rowsOf = () => Promise.all(dataFrames.map((id) => root.locator(`${host(id)} .zeile`).allTextContents()));
    await waitFor(
      async () => (await rowsOf()).every((rows) => rows.length === 3),
      'injected rows paint in both frames',
      30_000,
    );
    const initialRows = ['Erster Titel', 'Zweiter Titel', 'Dritter Titel'];
    assert.deepEqual(await rowsOf(), [initialRows, initialRows]);
    assert.deepEqual(await Promise.all(dataFrames.map((id) => text(id, '.geraet'))), [
      'desktop · 1280 px',
      'phone · 390 px',
    ]);
    const mounted = await Promise.all(dataFrames.map((id) => root.locator(`${host(id)} > *`).elementHandle()));
    const nextRows = ['Neuer Titel', 'Zweiter Titel'];
    const change = { shown: initialRows.map((titel) => ({ titel })), titel: nextRows[0] };
    await page.evaluate(({ shown, titel }) => {
      const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));

      const edit = { key: shell.chat().key, productId: 'produkt-a', id: 'titel', shown };

      return window.studioV3
        .setDataRow({ ...edit, at: 0, fields: { titel } })
        .then(() => window.studioV3.setDataRow({ ...edit, at: 2, fields: null }));
    }, change);
    await waitFor(
      async () => (await rowsOf()).every((rows) => rows.length === 2),
      'a data edit reaches both frames',
      30_000,
    );
    assert.deepEqual(await rowsOf(), [nextRows, nextRows]);
    for (const [index, id] of dataFrames.entries()) {
      assert.equal(
        await root.locator(`${host(id)} > *`).evaluate((element, before) => element === before, mounted[index]),
        true,
        `the data edit keeps the component mounted (${id})`,
      );
    }
    const dataShot = process.env['STUDIO_V3_DESIGN_DATA_SHOT'];
    if (dataShot) {
      const viewport = page.viewportSize();
      await shotOf(dataShot, ...dataFrames);
      await page.setViewportSize(viewport);
      await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).fit('all'));
    }

    for (const ending of ['json', 'html', 'css', 'component.ts']) await rm(join(roundDir, `variante-fehler.${ending}`));
    await waitFor(
      async () => (await root.locator('[data-frame-box^="r1:variante-fehler"]').count()) === 0,
      'a round of three variants has no open finding, so its frames can be used',
      30_000,
    );
    const freeHtml = join(roundDir, 'variante-c.html');
    await writeFile(
      freeHtml,
      (await readFile(freeHtml, 'utf8')).replace(
        '</section>',
        `<p class="hidden" onclick="document.body.dataset.freeRan = 'ja'">Text</p><span class="flex">Wort</span>
  <a class="verweis" href="javascript:void 0">Verweis</a>
  <a class="weg" href="/about">Weg</a>
  <input #schalter class="schalter" type="checkbox" (click)="true" />
  @if (schalter.checked) {
    <p class="offen">offen</p>
  }
</section>`,
      ),
    );
    for (const id of freeFrames) {
      await waitFor(
        async () => (await root.locator(`${host(id)} .schalter`).count()) === 1,
        `the free page template edit lands (${id})`,
        30_000,
      );
      const clickToggle = async (toggle) => {
        await toggle.evaluate((element) => {
          window.toggleClicks = [];
          element.addEventListener('click', (event) => window.toggleClicks.push(event.isTrusted));
        });
        const at = await toggle.boundingBox();
        await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);

        return toggle.evaluate((element) => ({ clicks: window.toggleClicks, checked: element.checked }));
      };
      const toggle = root.locator(`${host(id)} .schalter`);
      await dragIntoView(page, () => toggle.boundingBox());
      assert.deepEqual(
        await clickToggle(toggle),
        { clicks: [], checked: false },
        `the canvas holds a click before the page sees it (${id})`,
      );
      assert.equal(await root.locator(`${host(id)} .offen`).count(), 0, `@if starts closed (${id})`);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.locator(`[data-chip="${id}"] [role=button]`).click();
      const screen = await openPrototype({ page, canvas: root }, id.split(':').at(-1));
      const used = screen.locator('.schalter');
      await used.scrollIntoViewIfNeeded();
      assert.deepEqual(
        await clickToggle(used),
        { clicks: [true], checked: true },
        `in the prototype the same click reaches the page (${id})`,
      );
      await waitFor(
        async () => (await screen.locator('.offen').count()) === 1,
        `in the prototype a (click) binding re-renders the @if block (${id})`,
        10_000,
      );
      const own = await screen.locator('p.hidden').evaluate((element) => {
        element.click();
        const flex = element.parentElement.querySelector('span.flex');
        const css = [...document.styleSheets]
          .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
          .join('\n');
        flex.classList.add('whitespace-pre-line');
        const shell = [
          css.includes('.whitespace-pre-line'),
          css.includes('[data-design-host] .whitespace-pre-line'),
          getComputedStyle(flex).whiteSpace,
        ];
        flex.classList.remove('whitespace-pre-line');

        return {
          hidden: [getComputedStyle(element).display, getComputedStyle(element).opacity],
          flex: getComputedStyle(flex).display,
          shell,
          utility: [...document.styleSheets].some((sheet) =>
            [...sheet.cssRules].some((rule) => /\[data-design-host\] \.hidden/u.test(rule.cssText)),
          ),
          onclick: element.getAttribute('onclick'),
          href: element.parentElement.querySelector('.verweis').getAttribute('href'),
          ran: document.body.dataset.freeRan ?? null,
        };
      });
      assert.deepEqual(
        own,
        {
          hidden: ['block', '0.5'],
          flex: 'flex',
          shell: [true, false, 'normal'],
          utility: true,
          onclick: null,
          href: null,
          ran: null,
        },
        `the page's own classes keep their meaning only, handlers and script urls are dropped (${id})`,
      );
      await screen.locator('a.weg').evaluate((element, frameId) => {
        window.sameDocument = frameId;
        element.click();
      }, id);
      await page.waitForTimeout(500);
      assert.equal(await root.evaluate(() => window.sameDocument), id, `the canvas document stays (${id})`);
      assert.match(
        root.url(),
        /canvas\.html$/u,
        `in the prototype an ordinary link does not navigate the canvas (${id})`,
      );
      await leavePrototype({ page, canvas: root });
    }

    const kopf = root.locator(`${host('r1:variante-c:desktop')} [data-section="kopf"]`);
    const kopfBefore = await kopf.boundingBox();
    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    const at = { x: kopfBefore.x + 12, y: kopfBefore.y + 12 };
    await page.mouse.click(at.x, at.y);
    const label = await page.locator('et-canvas .w-80 .truncate').first().textContent();
    assert.match(label, /kopf/iu, 'a comment on a scaffolded free variant names the section under the click');
    const pinText = 'Pin am Kopf';
    const commentField = page.getByRole('textbox', { name: 'Kommentar', exact: true });
    await commentField.fill(pinText);
    await waitFor(
      () => page.getByRole('button', { name: 'Hinzufügen', exact: true }).isEnabled(),
      'comment is ready to add',
      5_000,
    );
    await commentField.press('Enter');
    const pinBefore = await page.locator(`[data-pin][title="${pinText}"]`).boundingBox({ timeout: 15_000 });
    assert.ok(Math.abs(pinBefore.y + pinBefore.height - at.y) < 3, `pin ${JSON.stringify(pinBefore)} at ${at.y}`);
    await page.keyboard.press('v');
    await writeFile(
      freeHtml,
      `<section class="vorspann" data-section="vorspann" style="height: 300px">Vorspann</section>\n${await readFile(freeHtml, 'utf8')}`,
    );
    const kopfAfter = await waitFor(
      async () => {
        const box = await kopf.boundingBox();

        return box && box.y > kopfBefore.y + 10 ? box : null;
      },
      'the kopf section moves down',
      30_000,
    );
    const pinAfter = await waitFor(
      async () => {
        const box = await page.locator(`[data-pin][title="${pinText}"]`).boundingBox();

        return box && Math.abs(box.y - pinBefore.y - (kopfAfter.y - kopfBefore.y)) < 3 ? box : null;
      },
      'the pin follows its section on the scaffolded free variant',
      15_000,
    );
    console.log(JSON.stringify({ kopfBefore, kopfAfter, pinBefore, pinAfter }));
    const pinShot = process.env['STUDIO_V3_FREE_PIN_SHOT'];
    if (pinShot) {
      const frame = await root.locator('[data-frame-box="r1:variante-c:desktop"]').boundingBox();
      await page.screenshot({
        path: pinShot,
        clip: { x: frame.x - 40, y: frame.y - 40, width: Math.min(frame.width + 80, 1200), height: 700 },
      });
    }

    const tailwindStyle = (frameId, selector, properties) =>
      readInFrame(
        root,
        `${host(frameId)} ${selector}`,
        (element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element)[name]])),
        properties,
      );
    const tailwindFrames = ['desktop', 'phone'].map((device) => `r1:variante-b:${device}`);
    await waitFor(async () => {
      const counts = await Promise.all(tailwindFrames.map((id) => root.locator(`${host(id)} .tw-wurzel`).count()));

      return counts.every((count) => count === 1);
    }, 'the Tailwind classes paint on both devices');
    const [wideRoot, narrowRoot] = await Promise.all(
      tailwindFrames.map((id) => tailwindStyle(id, '.tw-wurzel', ['paddingTop', 'height', 'backgroundColor'])),
    );
    assert.equal(wideRoot.paddingTop, '40px', 'md:p-10 applies on the desktop frame');
    assert.equal(narrowRoot.paddingTop, '16px', 'p-4 stays on the phone frame, which is below md');
    assert.equal(wideRoot.height, '800px', 'h-screen is the desktop frame height');
    assert.equal(narrowRoot.height, '844px', 'h-screen is the phone frame height');
    assert.equal(
      wideRoot.backgroundColor,
      'rgb(133, 165, 248)',
      'bg-et-tone-fill is the product colour, not Studio brand',
    );
    const [wideText, narrowText] = await Promise.all(
      tailwindFrames.map((id) => tailwindStyle(id, '.tw-breite', ['fontSize'])),
    );
    assert.equal(wideText.fontSize, '28px', 'md:text-2xl is the product type scale on the desktop frame');
    assert.equal(narrowText.fontSize, '14px', 'text-sm is the product type scale on the phone frame');
    const shape = await tailwindStyle(tailwindFrames[0], '.tw-rund', ['borderRadius', 'paddingTop']);
    assert.equal(shape.borderRadius, '8px', 'rounded-md is the product radius');
    assert.equal(shape.paddingTop, '7px', 'an arbitrary value is generated');
    const [wideApplied, narrowApplied] = await Promise.all(
      tailwindFrames.map((id) => tailwindStyle(id, '.tw-angewandt', ['paddingTop', 'height'])),
    );
    assert.equal(wideApplied.paddingTop, '24px', 'an @apply md:p-6 in the stylesheet applies on the desktop frame');
    assert.equal(narrowApplied.paddingTop, '12px', 'an @apply p-3 stays on the phone frame, which is below md');
    assert.equal(wideApplied.height, '800px', 'an @apply h-screen is the desktop frame height');
    assert.equal(narrowApplied.height, '844px', 'an @apply h-screen is the phone frame height');
    const chrome = await root
      .locator(`[data-frame-box="${tailwindFrames[0]}"]`)
      .evaluate((element) => getComputedStyle(element).borderRadius);
    assert.notEqual(chrome, '10px', "a design's theme does not reach Studio's own utilities");
    const htmlFile = join(roundDir, 'variante-b.html');
    const tailwindEditStarted = Date.now();
    await writeFile(
      htmlFile,
      (await readFile(htmlFile, 'utf8')).replace('tw-rund', 'tw-rund ml-[13px] border-l-[5px] lg:mt-[21px]'),
    );
    await waitFor(
      async () => (await tailwindStyle(tailwindFrames[0], '.tw-rund', ['marginLeft'])).marginLeft === '13px',
      'a class first written after start is generated',
      30_000,
    );
    const tailwindMs = Date.now() - tailwindEditStarted;
    assert.equal(
      (await tailwindStyle(tailwindFrames[0], '.tw-rund', ['marginTop'])).marginTop,
      '21px',
      'lg: applies on the desktop frame',
    );
    assert.equal(
      (await tailwindStyle(tailwindFrames[1], '.tw-rund', ['marginTop'])).marginTop,
      '0px',
      'lg: is off on the phone frame',
    );
    console.log(JSON.stringify({ tailwindMs }));
    const sheetHas = (fragment) =>
      root.evaluate(
        (text) =>
          [...document.styleSheets].some((sheet) => {
            try {
              return [...sheet.cssRules].some((rule) => rule.cssText.includes(text));
            } catch {
              return false;
            }
          }),
        fragment,
      );
    await writeFile(join(roundDir, 'neu.html'), '<div class="mt-[37px]"></div>');
    await waitFor(
      () => sheetHas('mt-\\[37px\\]'),
      'a class in a template file created after start is generated',
      30_000,
    );
    const tsFile = join(roundDir, 'variante-a.component.ts');
    await writeFile(tsFile, `${await readFile(tsFile, 'utf8')}\nexport const INLINE_KLASSE = 'pb-[53px]';\n`);
    await waitFor(() => sheetHas('pb-\\[53px\\]'), 'a class added to a .ts template is generated', 30_000);
    const tailwindShot = process.env['STUDIO_V3_DESIGN_TAILWIND_SHOT'];
    if (tailwindShot) await shotOf(tailwindShot, tailwindFrames[0], tailwindFrames[1]);

    const editVariant = async (id, change, landed, what) => {
      const file = join(roundDir, `${id}.component.ts`);
      await writeFile(file, change(await readFile(file, 'utf8')));
      await waitFor(landed, what, 30_000);
    };
    await editVariant(
      'variante-b',
      (ts) =>
        ts.replace("'Etikett 0'", "'Etikett 4'").replace(
          'protected readonly count = signal(0);',
          `protected readonly count = signal(0);
  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      throw new Error('onDestroy wirft');
    });
    const page = inject(DOCUMENT);
    inject(DestroyRef).onDestroy(() => (page.body.dataset['destroyedClean'] = 'ja'));
  }
  public ngOnDestroy() {
    throw new Error('ngOnDestroy wirft');
  }`,
        ),
      async () => (await text('r1:variante-b:desktop', '.etikett')).trim() === 'Etikett 4',
      'a variant with a throwing ngOnDestroy mounts',
    );
    await root.evaluate(() => delete document.body.dataset.destroyedClean);
    await editVariant(
      'variante-b',
      (ts) => ts.replace("'Etikett 4'", "'Etikett 5'"),
      async () => (await text('r1:variante-b:desktop', '.etikett')).trim() === 'Etikett 5',
      'the variant re-creates after its ts edit',
    );
    assert.equal(
      await root.evaluate(() => document.body.dataset.destroyedClean),
      'ja',
      'a throwing ngOnDestroy does not skip the rest of the frame cleanup',
    );
    assert.equal(
      await root.locator('[data-design-error="r1:variante-b:desktop"]').count(),
      0,
      'a throwing DestroyRef callback does not block the replacement mount',
    );

    const loadedFile = loaded.findLast((path) => path.endsWith('/layouts-round-1/variante-a.component.ts'));
    assert.ok(loadedFile, 'the canvas loaded the variant');
    await root.locator(host('r1:variante-a:desktop')).dispatchEvent('pointerdown');
    await root.evaluate((file) => {
      void Promise.reject(new Error(`Fehler in ${file}`));
    }, loadedFile);
    await waitFor(
      async () => (await root.locator('[data-design-error="r1:variante-a:desktop"]').count()) === 1,
      'an error after an interaction marks the frame that was used',
    );
    assert.equal(
      await root.locator('[data-design-error="r1:variante-a:phone"]').count(),
      0,
      'the other device frame of the same variant stays clean',
    );

    const helperFile = join(roundDir, 'shared.ts');
    await writeFile(helperFile, "export const HILFE = 'Hilfe 0';\n");
    await editVariant(
      'variante-b',
      (ts) => `import { HILFE } from './shared';\n${ts.replace(/'Etikett \d'/u, 'HILFE')}`,
      async () => (await text('r1:variante-b:desktop', '.etikett')).trim() === 'Hilfe 0',
      'a variant importing a helper next to it mounts',
    );
    await writeFile(helperFile, "export const HILFE = 'Hilfe 1';\n");
    await waitFor(
      async () => (await text('r1:variante-b:desktop', '.etikett')).trim() === 'Hilfe 1',
      'a shared helper edit reaches the frames that import it',
      30_000,
    );
    assert.equal(
      (await text('r1:variante-b:phone', '.etikett')).trim(),
      'Hilfe 1',
      'every frame of the importing variant takes the new helper',
    );

    await editVariant(
      'variante-a',
      (ts) => ts.replace("'Etikett 1'", "'Etikett 8'"),
      async () => (await text('r1:variante-a:desktop', '.etikett')).trim() === 'Etikett 8',
      'a ts edit lands again',
    );
    const fenceFile = join(roundDir, 'variante-a.component.ts');
    const unfenced = await readFile(fenceFile, 'utf8');
    const hasLeft = async () => (await root.locator('[data-frame-box="r1:variante-a:desktop"]').count()) === 0;
    await writeFile(fenceFile, '');
    await page.waitForTimeout(2500);
    assert.deepEqual(
      [
        (await text('r1:variante-a:desktop', '.etikett')).trim(),
        await root.locator('[data-design-error="r1:variante-a:desktop"]').count(),
      ],
      ['Etikett 8', 0],
      'a variant whose class file is empty while it is written keeps its last picture',
    );
    assert.equal(await readFile(fenceFile, 'utf8'), '', 'Studio writes no class into a file that is being written');
    await writeFile(fenceFile, unfenced.replace("'Etikett 8'", "'Etikett 9'"));
    await waitFor(
      async () => (await text('r1:variante-a:desktop', '.etikett')).trim() === 'Etikett 9',
      'the variant draws the class that was written',
      30_000,
    );
    await writeFile(
      fenceFile,
      `${unfenced}\nexport const SHELL = () => parent;\n(globalThis as any).fenceRan = true;\n`,
    );
    await waitFor(hasLeft, 'a variant using a banned global leaves the choice', 30_000);
    const fenced = roundFindingsOf({
      state: await startStateOf(dirname(dirname(dirname(roundDir))), { pageId: 'start' }),
    });
    assert.ok(
      fenced.some(
        ({ round, variantId, text }) =>
          round === 'layout:1' && variantId === 'variante-a' && /"parent" ist im Design-Code nicht erlaubt/u.test(text),
      ),
      `the round check names the banned global: ${JSON.stringify(fenced)}`,
    );
    assert.equal(await root.evaluate(() => globalThis.fenceRan), undefined, 'the refused file never runs');
    await writeFile(fenceFile, unfenced);
    await waitFor(
      async () =>
        (await text('r1:variante-a:desktop', '.etikett')).trim() === 'Etikett 8' &&
        (await root.locator('[data-design-error="r1:variante-a:desktop"]').count()) === 0,
      'the variant mounts again once the banned global is gone',
      30_000,
    );
    await cp(roundDir, join(dirname(roundDir), 'layouts-round-2'), { recursive: true });
    await waitFor(
      async () => (await root.locator('[data-frame-id="r2:variante-a:desktop"][data-ready]').count()) === 1,
      'a newer round collapses the first one',
    );
    await editVariant(
      'variante-a',
      (ts) => ts.replace("'Etikett 8'", "'Etikett 9'"),
      async () => (await readFile(join(roundDir, 'variante-a.component.ts'), 'utf8')).includes('Etikett 9'),
      'the collapsed round source changes',
    );
    await page
      .locator('button[aria-expanded="false"]')
      .filter({ hasText: /Runde 1/u })
      .evaluate((button) => button.click());
    await waitFor(
      async () => (await text('r1:variante-a:desktop', '.etikett').catch(() => '')).trim() === 'Etikett 9',
      'a reopened round imports the current module',
    );

    const freeProduct = dirname(dirname(dirname(roundDir)));
    const sectioned = await readFile(freeHtml, 'utf8');
    await writeFile(
      freeHtml,
      sectioned.replace(
        '</section>',
        `<img class="kaputt" src="assets/fehlt.png" alt="" /><div class="breit" style="width: 2000px">breit</div>
        <div class="geladen" style="width: 20px; height: 20px; background-image: url(/@fs${join(freeProduct, 'assets/logo.svg')})"></div>
        <div class="ungeladen" style="width: 20px; height: 20px; background-image: url(/@fs/fehlt/flaeche.png)"></div></section>`,
      ),
    );
    await waitFor(
      async () => (await root.locator(`${host('r1:variante-c:phone')} img.kaputt`).count()) === 1,
      'the broken image lands',
      30_000,
    );
    // Timing: after an edit, Studio's own state can take the frames of a running render away; the next render gets them.
    const roundFindingsOfVariant = () =>
      waitFor(
        async () => {
          const { findings } = await root.evaluate((input) => window.studioRoundRender.render(input), {
            state: await startStateOf(freeProduct, { pageId: 'start' }),
            round: 1,
            variantId: 'variante-c',
          });
          const wasTakenAway = findings.some(({ kind, text }) => kind === 'not-drawn' && text === null);

          return wasTakenAway ? null : findings.map(({ kind, element }) => `${kind} ${element}`);
        },
        'the round check reads the frames it drew',
        30_000,
      );
    const kinds = await roundFindingsOfVariant();
    assert.ok(
      kinds.some((line) => /^broken-image img\.kaputt/u.test(line)),
      `the round check finds the broken image on a scaffolded free variant: ${JSON.stringify(kinds)}`,
    );
    assert.ok(
      kinds.some((line) => /^overflow div\.breit/u.test(line)),
      `the round check finds the overflow on a scaffolded free variant: ${JSON.stringify(kinds)}`,
    );
    assert.ok(
      kinds.some((line) => /^broken-image div\.ungeladen/u.test(line)),
      `the round check finds a background that does not load: ${JSON.stringify(kinds)}`,
    );
    assert.ok(
      !kinds.some((line) => /^broken-image div\.geladen/u.test(line)),
      `a loaded asset background is no broken image: ${JSON.stringify(kinds)}`,
    );

    await writeFile(freeHtml, '<section class="ohne-id" [attr.data-section]="null">Inhalt</section>');
    await waitFor(
      async () => (await root.locator(`${host('r1:variante-c:phone')} section.ohne-id`).count()) === 1,
      'a bound section without an id renders',
      30_000,
    );
    const unnamed = await roundFindingsOfVariant();
    assert.ok(
      unnamed.some((line) => /^section-error /u.test(line)),
      `a rendered section error is a round finding the worker repairs: ${JSON.stringify(unnamed)}`,
    );
    await writeFile(freeHtml, sectioned);
    await waitFor(
      async () => (await root.locator(`${host('r1:variante-c:phone')} section.ohne-id`).count()) === 0,
      'the free variant renders its sections again',
      30_000,
    );

    await writeFile(freeHtml, sectioned.replace('</section>', '<p>{{ nichtDa() }}</p></section>'));
    await waitFor(
      async () => /nichtDa/u.test(await root.locator('[data-design-error="r1:variante-c:desktop"]').textContent()),
      'the throwing template names its error in its own frame',
      30_000,
    );
    assert.deepEqual(
      (
        await root
          .locator('[data-design-error*=":variante-"]')
          .evaluateAll((list) =>
            list.filter((node) => node.textContent.includes('nichtDa')).map((node) => node.dataset['designError']),
          )
      ).filter((id) => !id.includes(':variante-c:')),
      [],
      'a template that throws does not mark the other variants of its round',
    );
    await writeFile(freeHtml, sectioned);

    const round2 = join(dirname(roundDir), 'layouts-round-2');
    const html2 = join(round2, 'variante-c.html');
    const c2 = 'r2:variante-c:desktop';
    await writeFile(
      html2,
      (await readFile(html2, 'utf8')).replace(
        '</section>',
        '<button et-button class="sdk-knopf">Los</button></section>',
      ),
    );
    await waitFor(
      async () => (await root.locator(`${host(c2)} button.sdk-knopf`).count()) === 1,
      'the SDK button lands in the free variant',
      30_000,
    );
    assert.deepEqual(
      await root.locator(`${host(c2)}`).evaluate((element) => ({
        sdk: element.querySelector('button.sdk-knopf').hasAttribute('data-free-el'),
        own: element.querySelector('.marke').hasAttribute('data-free-el'),
      })),
      { sdk: false, own: true },
      'only the template own elements are marked, never an SDK host',
    );

    const parseable = await readFile(html2, 'utf8');
    const readable = ['r2:variante-a:desktop', 'r2:variante-b:desktop'];
    const offersIn2 = async (ids) =>
      isDeepStrictEqual(
        await root
          .locator('[data-frame-id^="r2:"][data-frame-id$=":desktop"][data-ready]')
          .evaluateAll((frames) => frames.map((frame) => frame.dataset['frameId'])),
        ids,
      );
    const leavesTheChoice = async (reason, what) => {
      await waitFor(() => offersIn2(readable), `${what} leaves the choice, the other variants stay`, 30_000);
      const findings = roundFindingsOf({ state: await startStateOf(freeProduct, { pageId: 'start' }) });
      assert.ok(
        findings.some(
          ({ round, variantId, text }) => round === 'layout:2' && variantId === 'variante-c' && reason.test(text),
        ),
        `the round check names the refusal of ${what}: ${JSON.stringify(findings)}`,
      );
    };
    await writeFile(html2, parseable.replace('</section>', '<p class="offen">{ offen</p></section>'));
    await leavesTheChoice(/Die Vorlage ist fehlerhaft/u, 'an unparseable free variant');
    await writeFile(html2, parseable);
    await waitFor(
      async () =>
        (await offersIn2([...readable, c2])) &&
        (await root.locator(`[data-design-error="${c2}"]`).count()) === 0 &&
        (await root.locator(`${host(c2)} button.sdk-knopf`).count()) === 1,
      'the free variant mounts again once it parses',
      30_000,
    );

    await writeFile(html2, parseable.replace('</section>', '<et-buton>Los</et-buton></section>'));
    await leavesTheChoice(/<et-buton> ist kein SDK-Element/u, 'a free variant with an unknown element');
    const repeat = (set) =>
      `<div class="titel-liste">@for (one of ${set}(); track one.titel) {<p class="titel-zeile" [attr.data-row]="one.titel">{{ one.titel }}</p>}</div></section>`;
    const threeTitles = ['Erster Titel', 'Zweiter Titel', 'Dritter Titel'];
    await page.evaluate(
      ({ shown, titles }) => {
        const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
        const edit = { key: shell.chat().key, productId: 'produkt-a', id: 'titel', shown };

        return window.studioV3
          .setDataRow({ ...edit, at: 0, fields: { titel: titles[0] } })
          .then(() => window.studioV3.setDataRow({ ...edit, at: null, fields: { titel: titles[2] } }));
      },
      { shown: nextRows.map((titel) => ({ titel })), titles: threeTitles },
    );
    await root.evaluate(() => {
      window.everShown = new Set();
      new MutationObserver(() => {
        for (const node of document.querySelectorAll('[data-design-error]')) window.everShown.add(node.textContent);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await writeFile(html2, parseable.replace('</section>', repeat('titel')));
    for (const device of ['desktop', 'phone']) {
      const frameId = `r2:variante-c:${device}`;
      await waitFor(
        async () => (await root.locator(`${host(frameId)} [data-row]`).count()) === 3,
        `a loop renders its three rows on the Angular path in the ${device} frame`,
        30_000,
      );
      assert.equal(
        (await root.locator(`${host(frameId)} .titel-zeile[data-row]`).allTextContents())
          .map((line) => line.trim())
          .join('|'),
        threeTitles.join('|'),
      );
    }
    const repeatShot = process.env['STUDIO_V3_REPEAT_SHOT'];
    if (repeatShot) await shotOf(repeatShot, c2, 'r2:variante-c:phone');
    const errorsBefore = await root
      .locator('[data-design-error]')
      .evaluateAll((list) => list.map((node) => [node.dataset['designError'], node.textContent]));
    await writeFile(
      html2,
      parseable.replace('</section>', '@for (one of gibtsNicht(); track $index) {<p>{{ one.titel }}</p>}</section>'),
    );
    await leavesTheChoice(/Datensatz "gibts-nicht"/u, 'a loop over a missing set');
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    const errors = await root
      .locator('[data-design-error]')
      .evaluateAll((list) => list.map((node) => [node.dataset['designError'], node.textContent]));
    assert.deepEqual(
      errors.filter(([, text]) => !/Datensatz "gibts-nicht"/u.test(text)),
      errorsBefore,
      `no frame shows an error of the missing set's page under another name: ${JSON.stringify(errors)}`,
    );
    assert.deepEqual(
      await root.evaluate(() =>
        [...window.everShown].filter((text) => text.includes('is not a function') && !text.includes('nichtDa')),
      ),
      [],
      'no frame ever draws a new loop with the class that has no member for it yet',
    );
    await writeFile(html2, parseable);
    await waitFor(
      async () =>
        (await offersIn2([...readable, c2])) &&
        (await root.locator(`[data-design-error="${c2}"]`).count()) === 0 &&
        (await root.locator(`${host(c2)} button.sdk-knopf`).count()) === 1,
      'the free variant mounts again once its refusals are gone',
      30_000,
    );

    const ts2 = join(round2, 'variante-c.component.ts');
    // Ordering: the frame shows the copy, which can lose the loop's member before the product's own class does.
    const emptyClass = await waitFor(
      async () => {
        const source = await readFile(ts2, 'utf8');

        return /\{\}\s*$/u.test(source) ? source : null;
      },
      "the class loses the loop's member",
      30_000,
    );
    await writeFile(ts2, emptyClass.replace(/\{\}\s*$/u, '{\n  protected readonly showHero = true;\n}\n'));
    await writeFile(
      html2,
      parseable.replace('<section class="kopf"', '@if (showHero) {<h1 class="held">Held</h1>}\n<section class="kopf"'),
    );
    await waitFor(
      async () => (await root.locator(`${host(c2)} h1.held`).count()) === 1,
      'the hero inside @if shows in the free variant',
      30_000,
    );
    const { adoptOption } = await import('./adopt.mjs');
    await adoptOption(dirname(dirname(dirname(roundDir))), { step: 'startseite', round: 2, id: 'variante-c' });
    const adopted = await waitFor(
      async () => {
        const at = root.locator('[data-frame-id="page:desktop"][data-ready] [data-design-host="page:desktop"]');

        return (await at.locator('[data-free-body] h1', { hasText: 'Held' }).count()) === 1 ? at : null;
      },
      'the adopted page renders on the Angular path with the hero of its @if',
      60_000,
    );
    assert.doesNotMatch(await adopted.textContent(), /@if|showHero/u, 'no control flow shows as text');
    const adoptedShot = process.env['STUDIO_V3_ADOPTED_SHOT'];
    if (adoptedShot) await shotOf(adoptedShot, 'page:desktop', 'page:phone');
  },
);
