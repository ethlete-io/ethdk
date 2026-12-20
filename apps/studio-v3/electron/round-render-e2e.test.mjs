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
import { stopApp } from './fixtures/stop-app.mjs';

const port = Number(process.env['STUDIO_V3_PORT'] ?? 4713);
const shot = process.env['STUDIO_V3_ROUND_RENDER_SHOT'];
const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const project = fileURLToPath(new URL('./fixtures/b1946-test-4/', import.meta.url));
const variants = fileURLToPath(new URL('./fixtures/b1946-test-4-round-1/', import.meta.url));
const grid = fileURLToPath(new URL('./fixtures/b1945-grid/', import.meta.url));
const BRIEF = {
  variants: [
    { id: 'kinosaal', name: 'Kinosaal', recommended: true, structure: 'Glasleiste oben, großes Titelbild, Regale.' },
    { id: 'seitenleiste', name: 'Seitenleiste', structure: 'Feste Seitenleiste links, Regale rechts.' },
    { id: 'zwei-spalten', name: 'Bühne mit Spalte', structure: 'Kopfzeile, Bühne mit Weiterschauen daneben.' },
  ],
};
const REPAIR = 'Studio hat deine Variante nicht übernommen';

const fakeClaudeOf = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const argv = process.argv.slice(2);
const worker = argv.includes('--tools') && argv[argv.indexOf('--tools') + 1] === 'Read,Glob,Grep';
fs.appendFileSync(${JSON.stringify(join(dir, 'launches.jsonl'))}, JSON.stringify({ worker, argv }) + '\\n');
let variant = null;
let repliedAt = null;
const imagesOf = (text) =>
  [...text.matchAll(/^- (Desktop|Mobil) \\((\\d+)×(\\d+) px\\): (.+\\.png)$/gmu)].map(([, device, width, height, file]) => {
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
    if (worker && !variant) variant = /id \`([a-z0-9-]+)\`/.exec(text)[1];
    const images = worker ? imagesOf(text) : [];
    const waited = worker && repliedAt ? Date.now() - repliedAt : null;
    fs.appendFileSync(${JSON.stringify(join(dir, 'turns.jsonl'))}, JSON.stringify({ worker, variant, text, images, waited }) + '\\n');
    if (!worker) reply(${JSON.stringify(JSON.stringify(BRIEF))});
    else reply(fs.readFileSync(path.join(${JSON.stringify(variants)}, variant + '.json'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

const waitFor = async (check, what, ms = 120_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check().catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
};

test(
  'the rendered round check sends the measured phone defects of test-4 round 1 to each worker in its one repair turn',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-round-render-'));
    const copy = join(dir, 'project');
    const bin = join(dir, 'bin');
    await cp(project, copy, { recursive: true });
    await mkdir(bin);
    await writeFile(join(bin, 'claude'), fakeClaudeOf(dir), { mode: 0o755 });
    const app = spawn('node', [headless, `--remote-debugging-port=${port + 1000}`], {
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
    const browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${port + 1000}`), 'CDP');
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
      (request) =>
        window.studioV3.adopt({ ...request, step: 'icons', round: 1, id: 'a', text: 'Icons „a“ übernommen.' }),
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
      assert.match(
        text,
        /als Gestalter gegen die Richtung .* nicht gegen eine Regelliste/u,
        `${variant}: judgement line`,
      );
      assert.deepEqual(
        images.map(({ device }) => device),
        ['Desktop', 'Mobil'],
        `${variant}: the review turn carries a desktop and a phone shot`,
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

    assert.match(repairOf('kinosaal'), /Mobil, Abschnitt „[a-z-]+“, h3 \(Teil poster-card\): Text abgeschnitten/u);
    assert.match(repairOf('seitenleiste'), /Mobil, Abschnitt „seitenleiste“, [^:]+: ragt über den Rand/u);
    assert.match(
      repairOf('seitenleiste'),
      /Mobil, Abschnitt „weiterschauen“, [^:]+\(Teil continue-card\): (schmaler als sein Inhalt|Text abgeschnitten)/u,
    );
    assert.match(repairOf('zwei-spalten'), /Mobil, Abschnitt „kopfzeile“, nav\.links: schmaler als sein Inhalt/u);
    for (const { text } of repairs) {
      assert.match(text, /Desktop, Abschnitt „Seite“, \.page-areas: kein Inhaltsrahmen angegeben/u);
      assert.match(text, /Mobil, Abschnitt „Seite“, \.page-areas: kein Inhaltsrahmen angegeben/u);
    }
    for (const { text } of repairs) {
      assert.doesNotMatch(
        text,
        /div\.slide|div\.stage|„genre-reihen“, (?!Abstand nach)/u,
        'a scroll row or a carousel slide is no finding',
      );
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

    const roundStateOf = async (name, from) => {
      const root = join(dir, name);
      await cp(project, root, { recursive: true });
      const product = join(root, '.ethlete', 'design', 'tomflix');
      await cp(from, join(product, 'pages', 'start', 'layouts-round-1'), { recursive: true });

      return startStateOf(product, { pageId: 'start' });
    };
    const renderedFindingsOf = (state, variantId) =>
      renderPage
        .evaluate((input) => window.studioRoundRender.render(input), { state, round: 1, variantId })
        .then(({ findings }) => findings);
    const framed = await roundStateOf('framed', join(grid, 'framed'));
    const kinosaal = await renderedFindingsOf(framed, 'kinosaal');
    console.log(renderedFindingLinesOf(kinosaal).join('\n'));
    for (const device of ['desktop', 'phone']) {
      for (const sectionId of ['neu', 'merkliste', 'krimi', 'familie', 'empfehlungen']) {
        assert.ok(
          kinosaal.some(
            (finding) => finding.device === device && finding.kind === 'grid-edge' && finding.sectionId === sectionId,
          ),
          `kinosaal ${device}: the ${sectionId} card row is not flush with its heading`,
        );
      }
    }
    assert.match(
      renderedFindingLinesOf(kinosaal).join('\n'),
      /Desktop, Abschnitt „neu“, h3 \(Teil poster-card\): Inhaltskante bei 89 px, Rahmenkante bei 64 px/u,
    );
    const stage = await renderedFindingsOf(framed, 'zwei-spalten');
    assert.match(
      renderedFindingLinesOf(stage).join('\n'),
      /Desktop, Abschnitt „genre-reihen“, Abstand nach „neu-und-merkliste“: Abschnittsabstand 61 px ist kein Abstände-Token/u,
    );
    const framedClean = await roundStateOf('framed-clean', join(grid, 'clean'));
    assert.deepEqual(
      renderedFindingLinesOf(await renderedFindingsOf(framedClean, 'kinosaal')),
      [],
      'a variant on its stated frame with a deliberate breakout has no grid finding',
    );

    const clean = structuredClone(state);
    const noHeader = clean.layoutRounds[0].variants.find(({ id }) => id === 'zwei-spalten');
    noHeader.page.sections = noHeader.page.sections.filter(({ id }) => id !== 'kopfzeile');
    const cleanResult = await renderPage.evaluate(
      (state) => window.studioRoundRender.render({ state, round: 1, variantId: 'zwei-spalten' }),
      clean,
    );
    assert.deepEqual(
      renderedFindingLinesOf(cleanResult.findings.filter(({ kind }) => !kind.startsWith('grid-'))),
      [],
      'a clean variant has no rendered finding',
    );
    assert.equal(cleanResult.frames.length, 2);

    if (shot) {
      // The hidden render window paints no frame, so the shot renders the same canvas page in a visible Chromium.
      const viewer = await chromium.launch();
      const view = await viewer.newPage({ viewport: { width: 1920, height: 1200 } });
      await view.goto(new URL('canvas.html', page.url()).href);
      await view.waitForFunction(() => !!window.studioRoundRender);
      const shots = [
        ...state.layoutRounds[0].variants.map(({ id }) => ({ name: id, state, id })),
        ...framed.layoutRounds[0].variants.map(({ id }) => ({ name: `framed-${id}`, state: framed, id })),
        { name: 'framed-clean-kinosaal', state: framedClean, id: 'kinosaal' },
      ];
      for (const { name, state, id } of shots) {
        const result = await view.evaluate((input) => window.studioRoundRender.render(input), {
          state,
          round: 1,
          variantId: id,
        });
        await view.evaluate((findings) => {
          for (const { selector, device } of findings) {
            for (const element of document.querySelectorAll(`[data-frame-box$=":${device}"] ${selector}`)) {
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
