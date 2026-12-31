import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { startStateOf } from './product-state.mjs';
import { renderedFindingLinesOf } from './round-render.mjs';
import { beforeFirstPage } from './fixtures/before-first-page.mjs';
import { fixtureLooks } from './fixtures/looks.mjs';
import { stopApp } from './fixtures/stop-app.mjs';
import { appPort, freePort } from './fixtures/free-port.mjs';
import { quietBrowser } from './headless-electron.mjs';

const port = await appPort('STUDIO_V3_PORT');
const cdpPort = await freePort();
const shot = process.env['STUDIO_V3_ROUND_RENDER_SHOT'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const project = fileURLToPath(new URL('./fixtures/b1946-test-4/', import.meta.url));
const variants = fileURLToPath(new URL('./fixtures/b1968-free-round-1/', import.meta.url));
const LOOKS = fixtureLooks();
const BRIEF = {
  variants: [
    {
      id: 'kinosaal',
      name: 'Kinosaal',
      recommended: true,
      direction: 'Für Paare am Abend, dunkel und ruhig.',
      why: 'Ein ruhiger Abend.',
      foundations: LOOKS[0],
    },
    {
      id: 'seitenleiste',
      name: 'Seitenleiste',
      direction: 'Für Filmfans, die stöbern, sachlich.',
      why: 'Ein Regal zum Stöbern.',
      foundations: LOOKS[1],
    },
    {
      id: 'zwei-spalten',
      name: 'Bühne mit Spalte',
      direction: 'Für Familien, warm und verspielt.',
      why: 'Ein Sofa für alle.',
      foundations: LOOKS[2],
    },
  ],
};
const SIZES = `<section data-section="groessen">
<p class="css" style="font-size: 7px">Klein gesetzt</p>
<div style="transform: scale(0.5)"><p class="skaliert" style="font-size: 12px">Klein skaliert</p></div>
<div style="zoom: 0.5"><p class="gezoomt" style="font-size: 12px">Klein gezoomt</p></div>
<p class="gedreht-klein" style="font-size: 12px; scale: 0.5; transform: rotate(90deg); width: 120px">Klein und gedreht</p>
<svg viewBox="0 0 800 200" width="200" height="50"><defs><text class="ablage" x="9000" y="40" style="font-size: 20px">Nur abgelegt</text></defs><text class="achse" y="40" style="font-size: 20px">Klein im Bild</text>
<text class="gross" y="180" style="font-size: 60px">Groß im Bild</text></svg>
<p class="gedreht" style="font-size: 12px; transform: rotate(-90deg); width: 60px; margin: 40px 0">Gedreht</p>
<p class="vergroessert" style="font-size: 6px; transform: scale(2); margin-left: 100px; width: 100px">Vergrößert</p>
<p class="zeichen" style="font-size: 6px">•</p>
<p class="schmuck" style="font-size: 6px" aria-hidden="true">Nur Schmuck</p>
<svg viewBox="0 0 100 20" width="100" height="20" style="overflow: visible"><clipPath id="rand"><rect width="100" height="20"/></clipPath>
<g class="gruppe"><g clip-path="url(#rand)"><path d="M0 5H4000V8H0z"/></g></g><g class="weit"><path d="M0 12H3000V15H0z"/></g></svg>
</section>`;
const REPAIR = 'Studio hat deine Variante nicht übernommen';

const BROKEN = `export class Seitenleiste {
  protected readonly werte: string[] = JSON.parse('kaputt');
}
`;

const fakeClaudeOf = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const argv = process.argv.slice(2);
const worker = argv.includes('--tools') && argv[argv.indexOf('--tools') + 1] === 'Read,Write,Edit,Glob,Grep';
fs.appendFileSync(${JSON.stringify(join(dir, 'launches.jsonl'))}, JSON.stringify({ worker, argv }) + '\\n');
let variant = null;
let repliedAt = null;
const imagesOf = (text) =>
  [...text.matchAll(/^- (Desktop|Mobil(?:, erster Bildschirm)?) \\((\\d+)×(\\d+) px\\): (.+\\.png)$/gmu)].map(([, device, width, height, file]) => {
    const bytes = fs.readFileSync(file);
    if (${JSON.stringify(shot ?? '')}) fs.writeFileSync(path.join(${JSON.stringify(shot ?? '')}, 'review-' + path.basename(file)), bytes);
    return {
      device,
      stated: [Number(width), Number(height)],
      file,
      bytes: bytes.length,
      png: bytes.subarray(1, 4).toString('latin1') === 'PNG',
      size: [bytes.readUInt32BE(16), bytes.readUInt32BE(20)],
    };
  });
const reply = (text) => {
  repliedAt = Date.now();
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id: 'm' + Math.random(), content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
};
let buffer = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    if (worker && !variant) {
      variant = /id \`([a-z0-9-]+)\`/.exec(text)[1];
      for (const ext of ['html', 'css']) {
        const file = new RegExp('\`([^\`]+\\\\.' + ext + ')\`').exec(text)[1];
        fs.writeFileSync(path.join(process.cwd(), file), fs.readFileSync(path.join(${JSON.stringify(variants)}, variant + '.' + ext)));
        if (ext === 'css' && variant === 'seitenleiste' && path.basename(process.cwd()) === 'produkt-b')
          fs.writeFileSync(path.join(process.cwd(), file.replace(/css$/, 'component.ts')), ${JSON.stringify(BROKEN)});
      }
    }
    const images = worker ? imagesOf(text) : [];
    const waited = worker && repliedAt ? Date.now() - repliedAt : null;
    fs.appendFileSync(${JSON.stringify(join(dir, 'turns.jsonl'))}, JSON.stringify({ worker, variant, text, images, waited }) + '\\n');
    if (!worker) reply(${JSON.stringify(JSON.stringify(BRIEF))});
    else reply('Die Seite steht.');
  }
});
setInterval(() => undefined, 1000);
`;

const LATE = `<section data-section="nachzug"><p class="stand">Stand 1</p><img class="nachzug" src="assets/nie-da.png" alt="" />
<div style="width: 20px; height: 20px; background-image: url(/@fs/fehlt/flaeche.png)"></div></section>`;

/** Runs in the render window: renders the variant and holds its background check until the edited page mounts again with an image that still loads. */
const renderAcrossRemount = async (input) => {
  const createElement = document.createElement;
  const imageOf = () => document.querySelector('[data-frame-box$=":phone"] [data-ready] img.nachzug');
  const seen = { remounted: false, loading: false };
  document.createElement = function (name, ...rest) {
    const element = createElement.call(this, name, ...rest);
    if (name !== 'img' || !new Error().stack.includes('loadsOf')) return element;
    const before = imageOf();
    let answer = null;
    Object.defineProperty(element, 'onload', { set: () => undefined });
    Object.defineProperty(element, 'onerror', { set: (listener) => (answer = listener) });
    const observer = new MutationObserver(() => {
      const image = imageOf();
      if (!image || image === before) return;
      observer.disconnect();
      Object.assign(seen, { remounted: true, loading: !image.complete });
      answer();
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true });
    window.backgroundHeld = true;
    return element;
  };
  try {
    const { findings } = await window.studioRoundRender.render(input);
    return { ...seen, findings };
  } finally {
    document.createElement = createElement;
    window.backgroundHeld = false;
  }
};

/** Runs in the render window: renders the variant while its late image never ends to load. */
const renderWithEndlessImage = async (input) => {
  const { prototype } = HTMLImageElement;
  const complete = Object.getOwnPropertyDescriptor(prototype, 'complete');
  const decode = prototype.decode;
  const endless = (image) => image.classList.contains('nachzug');
  Object.defineProperty(prototype, 'complete', {
    ...complete,
    get() {
      return !endless(this) && complete.get.call(this);
    },
  });
  prototype.decode = function () {
    return endless(this) ? new Promise(() => undefined) : decode.call(this);
  };
  try {
    return await Promise.race([
      window.studioRoundRender.render(input).then(({ findings }) => findings),
      new Promise((resolve) => setTimeout(() => resolve(null), 20_000)),
    ]);
  } finally {
    Object.defineProperty(prototype, 'complete', complete);
    prototype.decode = decode;
  }
};

const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    let failure;
    const value = await (async () => check())().catch((error) => {
      failure = error;
    });
    if (value) return value;
    if (Date.now() > end) {
      throw new Error(`timed out: ${what}${failure ? `, last error: ${failure}` : ''}`, { cause: failure });
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'the rendered round check sends the measured phone defects of three free pages to each worker in its one repair turn',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-round-render-'));
    const copy = join(dir, 'project');
    const bin = join(dir, 'bin');
    await cp(project, copy, { recursive: true });
    const products = join(copy, '.ethlete', 'design');
    await beforeFirstPage(join(products, 'tomflix'));
    await cp(join(products, 'tomflix'), join(products, 'produkt-b'), { recursive: true });
    await writeFile(join(products, 'produkt-b', 'product.json'), JSON.stringify({ name: 'Produkt B' }));
    const config = JSON.parse(await readFile(join(products, 'config.json'), 'utf8'));
    config.products['produkt-b'] = config.products.tomflix;
    await writeFile(join(products, 'config.json'), JSON.stringify(config));
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeClaudeOf(dir), { mode: 0o755 });
    const app = spawn('node', [headless, `--remote-debugging-port=${cdpPort}`], {
      env: {
        ...process.env,
        PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
        CODEX_HOME: join(dir, 'codex-config'),
        STUDIO_V3_PROJECT: copy,
        STUDIO_V3_PORT: String(port),
        STUDIO_V3_RECORD: '',
      },
      stdio: ['ignore', openSync(join(dir, 'app.log'), 'a'), openSync(join(dir, 'app.log'), 'a')],
      detached: true,
    });
    let passed = false;
    t.after(async () => {
      await stopApp(app);
      if (passed) await rm(dir, { recursive: true, force: true });
      else console.log(`kept ${dir}`);
    });
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`), 'CDP');
    const page = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().startsWith('http') && !candidate.url().includes('canvas.html')),
      'Studio window',
    );
    await waitFor(() => page.evaluate(() => !!window.studioV3), 'preload');
    const request = { key: 'round-render-e2e', productId: 'tomflix' };
    await page.evaluate((request) => window.studioV3.watchProduct(request), request);
    await page.evaluate(
      (request) => window.studioV3.adopt({ ...request, step: 'logo', round: 1, id: 'a', text: 'Logo „a“ übernommen.' }),
      request,
    );
    const turns = () => readFile(join(dir, 'turns.jsonl'), 'utf8').then(completeJsonlLines, () => []);
    const repairs = await waitFor(async () => {
      const found = (await turns()).filter(({ worker, text }) => worker && text.startsWith(REPAIR));
      return found.length === 3 ? found : null;
    }, 'three repair turns');
    const repairOf = (id) => repairs.find(({ variant }) => variant === id).text;
    console.log(repairs.map(({ text }) => text).join('\n\n'));
    console.log(
      `render + shots before the review turn, ms per variant: ${repairs.map(({ variant, waited }) => `${variant} ${waited}`).join(', ')}`,
    );

    const workerLaunches = (await readFile(join(dir, 'launches.jsonl'), 'utf8').then(completeJsonlLines)).filter(
      ({ worker }) => worker,
    );
    for (const { variant, text, images } of repairs) {
      assert.match(text, /wenn du sie besser machen kannst/u, `${variant}: judgement line`);
      assert.deepEqual(
        images.map(({ device }) => device),
        ['Desktop', 'Mobil', 'Mobil, erster Bildschirm'],
        `${variant}: the review turn carries a desktop, a phone and a phone first-screen shot`,
      );
      for (const image of images) {
        assert.ok(image.png, `${variant} ${image.device}: a PNG`);
        assert.ok(
          image.bytes > 10_000,
          `${variant} ${image.device}: a painted shot, not an empty one (${image.bytes} B)`,
        );
        assert.deepEqual(image.size, image.stated, `${variant} ${image.device}: the stated size`);
        assert.ok(!image.file.startsWith(copy), `${variant} ${image.device}: not in the product folder`);
        assert.ok(
          workerLaunches.some(({ argv }) => argv[argv.indexOf('--add-dir') + 1] === dirname(image.file)),
          `${variant}: the worker may read its shot folder`,
        );
      }
      assert.equal(images[0].size[0], 1280, `${variant}: the desktop frame width`);
      assert.equal(images[1].size[0], 390, `${variant}: the phone frame width`);
      assert.ok(
        images.every(({ size }) => size[1] >= 600),
        `${variant}: the whole page, not a sliver`,
      );
    }

    assert.match(repairOf('kinosaal'), /Mobil, Abschnitt „beliebt“, h3\.titel: Text abgeschnitten/u);
    assert.match(repairOf('seitenleiste'), /Mobil, Abschnitt „leiste“, aside\.leiste: ragt über den Rand/u);
    assert.match(
      repairOf('zwei-spalten'),
      /Mobil, Abschnitt „buehne“, img\.poster: Bild fehlt oder lädt nicht .* – „assets\/images\/fehlt\.png“/u,
    );
    for (const { text } of repairs) {
      assert.doesNotMatch(text, /Abschnitt „neu“|ul\.reihe/u, 'a scroll row is no finding');
      assert.doesNotMatch(text, /img\.logo/u, 'a product asset loads');
    }

    const folder = join(copy, '.ethlete', 'design', 'tomflix');
    await waitFor(
      async () => (await startStateOf(folder, { pageId: 'start' })).layoutRounds[0]?.variants.length === 3,
      'the round shows all three variants after the one repair',
    );

    const state = await startStateOf(folder, { pageId: 'start' });
    const renderPage = await waitFor(
      async () =>
        browser
          .contexts()
          .flatMap((context) => context.pages())
          .find((candidate) => candidate.url().endsWith('/canvas.html')),
      'the hidden round render window',
    );
    const timed = await renderPage.evaluate(async (state) => {
      const ms = {};
      for (const { id } of state.layoutRounds[0].variants) {
        const start = performance.now();
        await window.studioRoundRender.render({ state, round: 1, variantId: id });
        ms[id] = Math.round(performance.now() - start);
      }
      return ms;
    }, state);
    console.log(`render ms per variant: ${JSON.stringify(timed)}`);

    const rendered = await renderPage.evaluate(async (state) => {
      const result = await window.studioRoundRender.render({ state, round: 1, variantId: 'kinosaal' });
      const pageOf = (device) => {
        const site = document.querySelector(`[data-frame-box$=":${device}"] et-design-component-site`);
        const body = site?.querySelector('[data-design-host][data-free-root] > [data-free-body]');
        return {
          frameHeight: site?.offsetHeight ?? 0,
          contentHeight: site?.querySelector('[data-free-root]')?.scrollHeight ?? 0,
          sections: [...(body?.querySelectorAll('[data-section]') ?? [])].map((element) => [
            element.dataset.section,
            Math.round(element.getBoundingClientRect().height),
          ]),
          logo: body?.querySelector('img.logo')?.naturalWidth ?? 0,
        };
      };
      return { frames: result.frames, phone: pageOf('phone'), desktop: pageOf('desktop') };
    }, state);
    console.log(`kinosaal rendered: ${JSON.stringify(rendered)}`);
    for (const device of ['phone', 'desktop']) {
      const { frameHeight, contentHeight, sections, logo } = rendered[device];
      assert.deepEqual(
        sections.map(([id]) => id),
        ['kopf', 'buehne', 'neu', 'beliebt', 'fuss'],
        `${device}: the free page renders its sections`,
      );
      assert.ok(
        sections.every(([, height]) => height > 0),
        `${device}: every section has a height`,
      );
      assert.ok(logo > 0, `${device}: the product logo loads in the frame`);
      assert.ok(frameHeight >= contentHeight, `${device}: the frame grows to its content (${frameHeight} px)`);
      const frame = rendered.frames.find((candidate) => candidate.device === device);
      assert.equal(frame.contentHeight, frameHeight, `${device}: the round render measures the grown frame`);
    }
    assert.ok(rendered.phone.frameHeight > 844, `phone: taller than one screen (${rendered.phone.frameHeight} px)`);

    const roundDir = join(folder, 'pages', 'start', 'layouts-round-1');
    const lateInputOf = async (variantId) => ({
      state: await startStateOf(folder, { pageId: 'start' }),
      round: 1,
      variantId,
    });
    const foundLate = {};
    for (const id of ['kinosaal', 'seitenleiste']) {
      const file = join(roundDir, `${id}.html`);
      const html = await readFile(file, 'utf8');
      await writeFile(file, `${html}\n${LATE}`);
      let stand = 1;
      const late = await waitFor(
        async () => {
          await renderPage.evaluate((input) => window.studioRoundRender.render(input), await lateInputOf(id));
          if (!(await renderPage.locator('[data-frame-box$=":phone"] img.nachzug').count())) return null;
          const rendering = renderPage.evaluate(renderAcrossRemount, await lateInputOf(id));
          await renderPage.waitForFunction(() => window.backgroundHeld, undefined, { timeout: 20_000 });
          stand += 1;
          await writeFile(file, `${html}\n${LATE.replace('Stand 1', `Stand ${stand}`)}`);
          const result = await rendering;
          console.log(`${id} across a remount: ${JSON.stringify(result)}`);
          return result.remounted && result.loading ? result : null;
        },
        `${id} mounts again while its backgrounds load`,
        60_000,
      );
      foundLate[id] = late.findings.some(({ kind, element }) => kind === 'broken-image' && element === 'img.nachzug');
      if (id === 'kinosaal') {
        const findings = await renderPage.evaluate(renderWithEndlessImage, await lateInputOf(id));
        assert.ok(findings, 'an image that never ends to load does not hold the round check');
        assert.ok(
          findings.some(({ kind, element }) => kind === 'cut' && element === 'h3.titel'),
          `the other findings of its page stay: ${JSON.stringify(findings)}`,
        );
      }
      await writeFile(file, html);
    }
    assert.deepEqual(
      foundLate,
      { kinosaal: true, seitenleiste: true },
      'a broken image that a remount loads again is still found',
    );

    const posterFile = join(roundDir, 'zwei-spalten.html');
    const posterHtml = (await readFile(posterFile, 'utf8')).replace(/<img class="poster"[^>]*>/u, '');
    await writeFile(posterFile, `${posterHtml}\n${SIZES}`);
    const sizeLines = await waitFor(
      async () => {
        const sized = await startStateOf(folder, { pageId: 'start' });
        const { findings } = await renderPage.evaluate(
          (state) => window.studioRoundRender.render({ state, round: 1, variantId: 'zwei-spalten' }),
          sized,
        );
        return findings.some(({ kind }) => kind === 'tiny')
          ? renderedFindingLinesOf(findings.filter(({ kind }) => kind !== 'section-space'))
          : null;
      },
      'the texts drawn too small are found',
      30_000,
    );
    assert.deepEqual(sizeLines, [
      'Mobil, Abschnitt „groessen“, g.weit: ragt über den Rand (1–3001 px bei 392 px Breite)',
      ...[
        ['p.css', '7', 'Klein gesetzt'],
        ['p.skaliert', '6', 'Klein skaliert'],
        ['p.gezoomt', '6', 'Klein gezoomt'],
        ['p.gedreht-klein', '6', 'Klein und gedreht'],
        ['text.achse', '5', 'Klein im Bild'],
      ].map(
        ([element, size, text]) =>
          `Mobil, Abschnitt „groessen“, ${element}: Text nur ${size} px groß gezeichnet, zu klein zum Lesen – „${text}“`,
      ),
    ]);
    await writeFile(posterFile, posterHtml);
    const cleanResult = await waitFor(
      async () => {
        const clean = await startStateOf(folder, { pageId: 'start' });
        const result = await renderPage.evaluate(
          (state) => window.studioRoundRender.render({ state, round: 1, variantId: 'zwei-spalten' }),
          clean,
        );
        return result.findings.some(({ kind }) => kind !== 'section-space') ? null : result;
      },
      'a clean variant has no finding but its section spaces',
      30_000,
    );
    assert.equal(cleanResult.frames.length, 2);

    const heldModules = [];
    const isPageModule = (url) => url.pathname.includes('zwei-spalten') && url.searchParams.has('t');
    await renderPage.route(isPageModule, (route) => void heldModules.push(route));
    const posterSource = posterFile.replace(/html$/u, 'component.ts');
    await writeFile(posterSource, `${await readFile(posterSource, 'utf8')}\n// neu\n`);
    await waitFor(() => heldModules.length > 0, 'the changed page is drawn again', 30_000);
    const redrawn = await renderPage.evaluate(
      (state) => window.studioRoundRender.render({ state, round: 1, variantId: 'zwei-spalten' }),
      await startStateOf(folder, { pageId: 'start' }),
    );
    await Promise.all(heldModules.map((route) => route.continue()));
    await renderPage.unroute(isPageModule);
    assert.deepEqual(
      renderedFindingLinesOf(redrawn.findings.filter(({ kind }) => kind === 'still-drawing')),
      ['Desktop', 'Mobil'].map(
        (device) =>
          `${device}, Abschnitt „Seite“, Seite: wird auch nach 10 s noch neu gezeichnet: das Bild zeigt sie, wie sie gerade steht`,
      ),
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('et-select').first().click();
    await page
      .locator('et-select-option')
      .filter({ hasText: /Produkt B/u })
      .first()
      .click();
    await page.evaluate(() =>
      window.studioV3.adopt({
        key: 'produkt-b',
        productId: 'produkt-b',
        step: 'logo',
        round: 1,
        id: 'a',
        text: 'Logo „a“ übernommen.',
      }),
    );
    const chat = page.locator('et-chat-panel');
    await chat
      .getByText('„Seitenleiste“ ist nicht dabei, weil der Entwurf nicht gelungen ist.')
      .waitFor({ timeout: 90_000 });
    await page.getByText('Startseite', { exact: true }).first().click();
    const canvas = await waitFor(
      async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
      'the canvas',
    );
    await waitFor(async () => (await canvas.locator('[data-frame-box] [data-ready]').count()) >= 4, 'the drawn round');
    const boxes = await canvas
      .locator('[data-frame-box]')
      .evaluateAll((all) => all.map((box) => [box.dataset.frameBox, !!box.querySelector('[data-ready]')]));
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await page.waitForTimeout(1_000);
    if (shot) await page.screenshot({ path: join(shot, 'dropped-variant.png') });
    assert.equal(boxes.length, 4, 'desktop and phone of the two variants that stand, no slot of the dropped one');
    assert.ok(boxes.every(([, ready]) => ready));
    assert.equal(await canvas.getByText('Seitenleiste', { exact: true }).count(), 0);
    if (shot) {
      // The hidden render window paints no frame, so the shot renders the same canvas page in a visible Chromium.
      const viewer = await chromium.launch(quietBrowser);
      const view = await viewer.newPage({ viewport: { width: 1920, height: 1200 } });
      await view.goto(new URL('canvas.html', page.url()).href);
      await view.waitForFunction(() => !!window.studioRoundRender);
      const shots = [...state.layoutRounds[0].variants.map(({ id }) => ({ name: id, state, id }))];
      for (const { name, state, id } of shots) {
        const result = await view.evaluate((input) => window.studioRoundRender.render(input), {
          state,
          round: 1,
          variantId: id,
        });
        await view.evaluate((findings) => {
          for (const { selector, device } of findings) {
            const body = document
              .querySelector(`[data-frame-box$=":${device}"]`)
              ?.querySelector('[data-design-host][data-free-root] > [data-free-body]');
            for (const element of body?.querySelectorAll(selector) ?? []) {
              element.style.outline = '3px solid #ff2d55';
              element.style.outlineOffset = '-2px';
            }
          }
        }, result.findings);
        for (const device of ['phone', 'desktop']) {
          await view
            .locator(`[data-frame-box$=":${device}"]`)
            .screenshot({ path: join(shot, `${name}-${device}.png`) });
        }
      }
      await viewer.close();
    }
    await browser.close().catch(() => undefined);
    passed = true;
  },
);
