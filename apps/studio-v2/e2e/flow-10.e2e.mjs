import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { isPortTaken } from '../electron/server-ready.mjs';
import { watchOptimizerReloads } from '../server/optimizer-reload-guard.mts';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-project', import.meta.url));
const config = resolve(workspace, process.env['STUDIO_V2_CONFIG'] ?? 'apps/studio-v2/vite.config.mts');
const freePort = () =>
  new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => done(free));
    });
  });
const port = process.env['STUDIO_V2_E2E_PORT'] ? Number(process.env['STUDIO_V2_E2E_PORT']) : await freePort();

if (await isPortTaken(port)) {
  console.error(`flow 10 refused: another server holds port ${port}; unset STUDIO_V2_E2E_PORT to use a free port`);
  process.exit(1);
}
const shots = process.env['STUDIO_V2_E2E_SHOTS'] ?? null;
const base = `http://127.0.0.1:${port}`;
const scratch = join(tmpdir(), `studio-v2-flow10-${process.pid}`);
const design = join(scratch, '.ethlete', 'design');
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));

const product = 'tomflix';
const sketchName = 'wide-bar';
const sketch = 'components-wide-bar';
const target = 'components/wide-bar';
const leaked = 'rgb(255, 0, 0)';
const productSpacing = '0.7rem';
const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
};

const agent = (command, ...args) =>
  spawnSync(process.execPath, [agentScript, command, '--project', scratch, ...args], { encoding: 'utf8' });
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sketchDir = (sketch) => join(design, product, 'sketches', sketch);

const waitFor = async (check, what, timeout = 20000) => {
  for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 100))) {
    if (await check()) return true;
  }
  expect(false, `timed out: ${what}`);
  throw new Error(`timed out: ${what}`);
};

const startServer = async () => {
  const vite = join(workspace, 'node_modules', '.bin', 'vite');
  const server = spawn(vite, ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: workspace,
    env: { ...process.env, STUDIO_V2_PROJECT: scratch, STUDIO_V2_PORT: String(port), STUDIO_V2_WATCH: 'project' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const output = watchOptimizerReloads(server, (line) => expect(false, line));
  await waitFor(
    () => {
      if (server.exitCode !== null) throw new Error(`server exited:\n${output.log}`);
      return fetch(`${base}/`).then(
        (res) => res.ok,
        () => false,
      );
    },
    `server on :${port}\n${output.log}`,
    60000,
  );
  server.on('exit', () => output.log && !serverStopping && console.log(output.log));
  return server;
};

let serverStopping = false;

const stopServer = async (server) => {
  serverStopping = true;
  if (server.exitCode !== null) return;
  const exited = new Promise((done) => server.once('exit', done));
  process.kill(-server.pid, 'SIGTERM');
  const timer = setTimeout(() => process.kill(-server.pid, 'SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
};

const openSketch = async (page, target) => {
  await page.locator(`nav button[aria-label="${target}"]`).click();
  await page.locator('h2', { hasText: target }).waitFor();
};

const wideDirection = (key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-${sketchName}-${key}',
  template: '<p class="wide" style="width: 1800px; margin: 0">Breite Richtung ${key}</p>',
})
export default class DirectionComponent {}
`;

const logoPart = `import { Component } from '@angular/core';

@Component({
  selector: 'et-logo-mark',
  template: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="currentColor" /></svg>',
  styles: \`:host { display: inline-block; inline-size: 1em; block-size: 1em; } svg { display: block; }\`,
})
export class LogoMark {}

@Component({
  selector: 'et-tomflix-logo-board',
  imports: [LogoMark],
  template: '<section class="stage"><span class="word">t<et-logo-mark class="o" />mflix</span></section>',
  styles: \`.stage { color: rgb(0, 0, 0); padding: 24px; } .word { font-size: 64px; } .o { font-size: 0.56em; }\`,
})
export default class DirectionComponent {}
`;

const startDirection = (key) => `import { Component } from '@angular/core';
import { LogoMark } from '@design/foundations/logo';

@Component({
  selector: 'et-variant-${product}-pages-start-${key}',
  imports: [LogoMark],
  template: '<header><a class="word" href="/">t<et-logo-mark class="o" />mflix</a></header>',
  styles: \`.word { font-size: 32px; } .word .o { color: ${leaked}; }\`,
})
export default class DirectionComponent {}
`;

const spacingPart = `import { Component } from '@angular/core';

@Component({
  selector: 'et-tomflix-spacing-board',
  template: '<p>Abstand</p>',
  styles: \`:host { --et-spacing: ${productSpacing}; }\`,
})
export default class DirectionComponent {}
`;

const utilityDirection = (key, padding = 'p-4') => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-utility-card-${key}',
  template: '<article class="${padding} rounded-md" data-utility-card>Karte</article>',
})
export default class DirectionComponent {}
`;

const unpickedDirection = (key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-unpicked-card-${key}',
  template: '<article class="flex gap-4 p-4 rounded-md" data-unpicked-card><span>Eins</span><span>Zwei</span></article>',
})
export default class DirectionComponent {}
`;

const tint = 'rgb(1, 2, 3)';

const forcedDirection = (key) => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-hover-card-${key}',
  template: '<article class="hover:bg-surface-tint" data-hover-card data-et-force="hover">Karte</article><article class="hover:bg-surface-tint" data-rest-card>Karte</article>',
  styles: \`:host { --et-surface-tint: ${tint}; }\`,
})
export default class DirectionComponent {}
`;

const measure = (page) =>
  page.evaluate(() => {
    const scroller = document.querySelector('[data-sketch-title]').closest('.overflow-auto');
    const panel = document.querySelector('aside').getBoundingClientRect();
    const x = (selector) => document.querySelector(selector).getBoundingClientRect().x;
    return {
      scrollLeft: scroller.scrollLeft,
      panelRight: panel.right,
      scrollerLeft: scroller.getBoundingClientRect().left,
      header: x('[data-sketch-title]'),
      roundRow: x('[data-round="r1"] h3'),
      directionA: x('[data-round="r1"] et-direction-cell[data-direction="a"]'),
    };
  });

const playFlow = async (page) => {
  expect(
    agent('create', '--product', product, '--layer', 'components', '--name', sketchName).status === 0,
    `the agent creates ${target}`,
  );
  for (const key of ['a', 'b'])
    writeFileSync(join(sketchDir(sketch), key, 'direction.component.ts'), wideDirection(key));
  await openSketch(page, target);
  await page.locator('[data-round="r1"] et-direction-cell[data-direction="a"]').first().waitFor();
  await page.waitForTimeout(500);
  const rest = await measure(page);
  console.log(`rest ${JSON.stringify(rest)}`);
  expect(
    Math.abs(rest.header - rest.roundRow) < 1,
    `header x (${rest.header}) equals the round row x (${rest.roundRow})`,
  );
  await page.evaluate(() => {
    document.querySelector('[data-sketch-title]').closest('.overflow-auto').scrollLeft = 300;
  });
  await page.waitForTimeout(200);
  const scrolled = await measure(page);
  console.log(`scrolled ${JSON.stringify(scrolled)}`);
  expect(
    scrolled.scrollerLeft >= scrolled.panelRight,
    `the scroll area starts at ${scrolled.scrollerLeft}, right of the panel (${scrolled.panelRight}), so a wide direction never slides under it`,
  );
  expect(
    Math.abs(scrolled.header - scrolled.roundRow) < 1,
    `scrolled, header x (${scrolled.header}) equals the round row x (${scrolled.roundRow})`,
  );
  if (shots) await page.screenshot({ path: `${shots}.png` });
};

const mediaCount = 50;

const playSampleMedia = async (page) => {
  const samples = join(design, product, 'sample-data');
  mkdirSync(join(samples, 'media'), { recursive: true });
  const records = [];
  const imports = [];
  for (let index = 0; index < mediaCount; index++) {
    writeFileSync(
      join(samples, 'media', `poster-${index}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="#${index % 10}a${index % 10}a${index % 10}a"/></svg>`,
    );
    imports.push(`import poster${index} from './media/poster-${index}.svg';`);
    records.push(`  r${index}: { title: 'Film ${index}', poster: poster${index} },`);
  }
  writeFileSync(join(samples, 'shapes.ts'), 'export type Film = { title: string; poster: string };\n');
  writeFileSync(join(samples, 'films.ts'), `${imports.join('\n')}\nexport default {\n${records.join('\n')}\n};\n`);
  writeFileSync(
    join(samples, 'parts.json'),
    JSON.stringify({ 'components/film-card': { film: { shape: 'Film', records: 'films', cases: ['r0'] } } }),
  );
  const partDir = join(design, product, 'components/film-card');
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, 'direction.component.ts'),
    `import { Component, input } from '@angular/core';
import type { Film } from '@samples';

@Component({
  selector: 'et-merged-film-card',
  template: '<article><img [src]="film().poster" [alt]="film().title" width="40" height="60" /></article>',
})
export default class FilmCardComponent {
  readonly film = input.required<Film>();
}
`,
  );
  const mergedFile = join(design, product, 'merged.json');
  writeFileSync(
    mergedFile,
    JSON.stringify({
      ...JSON.parse(readFileSync(mergedFile, 'utf8')),
      'components/film-card': { variant: 'a', decidedBy: 'user', at: new Date().toISOString() },
    }),
  );

  const mediaRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('/sample-data/media/')) mediaRequests.push(request.url());
  });
  await page.locator(`nav button[data-product="${product}"][aria-label="components/film-card · gemergt"]`).click();
  const poster = page.locator('[data-part-grid] et-direction-cell article img').first();
  await poster.waitFor({ timeout: 30000 });
  await waitFor(() => poster.evaluate((image) => image.naturalWidth > 0), 'the drawn record shows its poster');
  await page.waitForTimeout(1500);
  expect(
    mediaRequests.length === 1,
    `a part drawing one of ${mediaCount} sample records loads one media file, not the whole set (${mediaRequests.length})`,
  );
};

const playStyleLeak = async (page) => {
  mkdirSync(join(design, product, 'foundations', 'logo'), { recursive: true });
  writeFileSync(join(design, product, 'foundations', 'logo', 'direction.component.ts'), logoPart);
  const merged = readJson(join(design, product, 'merged.json'));
  merged['foundations/logo'] = { variant: 'a', decidedBy: 'user', at: '2026-12-11T08:00:00.000Z' };
  writeFileSync(join(design, product, 'merged.json'), JSON.stringify(merged, null, 2));
  const created = agent('create', '--product', product, '--layer', 'pages', '--name', 'start');
  expect(created.status === 0, `the agent creates pages/start ${created.stderr}`);
  for (const key of ['a', 'b', 'c'])
    if (existsSync(join(design, product, 'sketches', 'pages-start', key)))
      writeFileSync(
        join(design, product, 'sketches', 'pages-start', key, 'direction.component.ts'),
        startDirection(key),
      );

  await page.reload();
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await openSketch(page, 'pages/start');
  const startO = page.locator('et-direction-cell[data-direction="a"] [data-direction-root] .word .o');
  await waitFor(async () => (await startO.count()) > 0, 'pages/start a renders the word mark');
  const startColour = await startO.first().evaluate((element) => getComputedStyle(element).color);
  expect(startColour === leaked, `pages/start a colours its .o ${leaked} (${startColour})`);

  await page.evaluate(() => {
    const seen = [];
    window.__styleLeakSamples = seen;
    const started = performance.now();
    const sample = () => {
      for (const element of document.querySelectorAll('et-tomflix-logo-board .word .o'))
        seen.push({ ms: Math.round(performance.now() - started), colour: getComputedStyle(element).color });
      if (performance.now() - started < 2500) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.locator('nav button[data-product="tomflix"][aria-label="foundations/logo · gemergt"]').click();
  await new Promise((done) => setTimeout(done, 2700));
  const samples = await page.evaluate(() => window.__styleLeakSamples);
  const leakedFrames = samples.filter(({ colour }) => colour === leaked);
  expect(samples.length > 0, `foundations/logo renders its .o within 2.5 s (${samples.length} frames)`);
  expect(
    leakedFrames.length === 0,
    `after pages/start, foundations/logo's .o is never ${leaked} (${leakedFrames.length} of ${samples.length} frames, ` +
      `last at ${leakedFrames.at(-1)?.ms ?? '-'} ms)`,
  );

  await new Promise((done) => setTimeout(done, 1500));
  const log = spawnSync(process.execPath, [agentScript, 'log', '--minutes', '5', '--project', scratch], {
    encoding: 'utf8',
  }).stdout;
  expect(log.includes('view    tomflix'), `the view log names the views (${log.length} chars)`);
};
const playUtilityCase = async (page) => {
  mkdirSync(join(design, product, 'foundations', 'spacing'), { recursive: true });
  writeFileSync(join(design, product, 'foundations', 'spacing', 'direction.component.ts'), spacingPart);
  const merged = readJson(join(design, product, 'merged.json'));
  merged['foundations/spacing'] = { variant: 'a', decidedBy: 'user', at: '2026-12-13T08:00:00.000Z' };
  writeFileSync(join(design, product, 'merged.json'), JSON.stringify(merged, null, 2));
  const created = agent('create', '--product', product, '--layer', 'components', '--name', 'utility-card');
  expect(created.status === 0, `the agent creates components/utility-card ${created.stderr}`);
  for (const key of ['a', 'b', 'c'])
    if (existsSync(join(design, product, 'sketches', 'components-utility-card', key)))
      writeFileSync(
        join(design, product, 'sketches', 'components-utility-card', key, 'direction.component.ts'),
        utilityDirection(key),
      );

  await page.reload();
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await openSketch(page, 'components/utility-card');
  const card = page.locator('et-direction-cell[data-direction="a"] [data-direction-root] [data-utility-card]');
  await waitFor(async () => (await card.count()) > 0, 'components/utility-card a renders its card');
  const expected = await page.evaluate(
    (spacing) => `${4 * parseFloat(spacing) * parseFloat(getComputedStyle(document.documentElement).fontSize)}px`,
    productSpacing,
  );
  const paddingOf = async (wanted) => {
    let padding = '';
    for (const started = Date.now(); padding !== wanted && Date.now() - started < 10000;) {
      padding = await card
        .first()
        .evaluate((element) => getComputedStyle(element).paddingTop)
        .catch(() => '');
      if (padding !== wanted) await new Promise((done) => setTimeout(done, 100));
    }
    return padding;
  };
  const padding = await paddingOf(expected);
  expect(padding === expected, `p-4 in a drawing pads ${expected}, 4 x --et-spacing ${productSpacing} (${padding})`);
  writeFileSync(
    join(design, product, 'sketches', 'components-utility-card', 'a', 'direction.component.ts'),
    utilityDirection('a', 'p-7'),
  );
  const grown = `${(parseFloat(expected) / 4) * 7}px`;
  const live = await paddingOf(grown);
  expect(live === grown, `a class the agent adds while Studio is open pads ${grown} without a reload (${live})`);
  const studioP4 = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.className = 'p-4';
    document.body.append(probe);
    const value = getComputedStyle(probe).paddingTop;
    probe.remove();
    return value;
  });
  expect(studioP4 !== expected, `p-4 outside a drawing keeps Studio's spacing (${studioP4})`);
};

const playUnpickedCase = async (page) => {
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { [product]: { themes: { surface: ['surface-1', 'surface-2'], color: ['accent'] } } } }),
  );
  const created = agent('create', '--product', product, '--layer', 'components', '--name', 'unpicked-card');
  expect(created.status === 0, `the agent creates components/unpicked-card ${created.stderr}`);
  for (const key of ['a', 'b', 'c'])
    if (existsSync(join(design, product, 'sketches', 'components-unpicked-card', key)))
      writeFileSync(
        join(design, product, 'sketches', 'components-unpicked-card', key, 'direction.component.ts'),
        unpickedDirection(key),
      );

  await page.reload();
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await openSketch(page, 'components/unpicked-card');
  const card = page.locator('et-direction-cell[data-direction="a"] [data-direction-root] [data-unpicked-card]');
  await waitFor(async () => (await card.count()) > 0, 'components/unpicked-card a renders its card');
  await page.waitForTimeout(500);
  const drawn = await card.first().evaluate((element) => {
    const style = getComputedStyle(element);
    const channels = (colour) => {
      const [red, green, blue, alpha = 1] = (colour.match(/[\d.]+/gu) ?? []).map(Number);
      return alpha > 0 ? [red, green, blue] : [];
    };
    let ground = element.closest('[data-direction-root]');
    while (ground && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(ground).backgroundColor))
      ground = ground.parentElement;

    return {
      gap: parseFloat(style.columnGap) || 0,
      padding: parseFloat(style.paddingTop) || 0,
      radius: parseFloat(style.borderTopLeftRadius) || 0,
      ground: ground ? channels(getComputedStyle(ground).backgroundColor) : [],
    };
  });
  const isDark = (rgb) => rgb.length === 3 && Math.max(...rgb) < 80;
  expect(drawn.gap > 0, `with nothing picked, gap-4 in a drawing has a gap (${drawn.gap}px)`);
  expect(drawn.padding > 0, `with nothing picked, p-4 in a drawing pads (${drawn.padding}px)`);
  expect(drawn.radius > 0, `with nothing picked, rounded-md in a drawing rounds (${drawn.radius}px)`);
  expect(isDark(drawn.ground), `with no theme part, the cell stands on the dark first surface (${drawn.ground})`);
  if (shots) await page.screenshot({ path: `${shots}-unpicked.png` });
  rmSync(join(design, 'config.json'));
};

const playForcedCase = async (page) => {
  const created = agent('create', '--product', product, '--layer', 'components', '--name', 'hover-card');
  expect(created.status === 0, `the agent creates components/hover-card ${created.stderr}`);
  for (const key of ['a', 'b', 'c'])
    if (existsSync(join(design, product, 'sketches', 'components-hover-card', key)))
      writeFileSync(
        join(design, product, 'sketches', 'components-hover-card', key, 'direction.component.ts'),
        forcedDirection(key),
      );

  await page.reload();
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await openSketch(page, 'components/hover-card');
  const cell = page.locator('et-direction-cell[data-direction="a"] [data-direction-root]');
  await waitFor(async () => (await cell.locator('[data-hover-card]').count()) > 0, 'components/hover-card a renders');
  const backgroundOf = (selector) =>
    cell
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).backgroundColor)
      .catch(() => '');
  let forced = '';
  for (const started = Date.now(); forced !== tint && Date.now() - started < 10000;) {
    forced = await backgroundOf('[data-hover-card]');
    if (forced !== tint) await new Promise((done) => setTimeout(done, 100));
  }
  expect(forced === tint, `hover:bg-surface-tint fills a card forced to hover with ${tint} (${forced})`);
  const rest = await backgroundOf('[data-rest-card]');
  expect(rest !== tint, `a card at rest keeps its background (${rest})`);
};

const themePart = `import { Component } from '@angular/core';

export const surfaceThemes = [
  { name: 'day', type: 'light', elevation: 0, isDefault: true, background: '200 230 200', color: '10 10 10', colorMuted: '60 60 60', colorSubtle: '80 80 80', border: '150 150 150' },
  { name: 'night', type: 'dark', elevation: 0, isDefault: true, background: '20 24 40', color: '240 240 240', colorMuted: '180 180 180', colorSubtle: '160 160 160', border: '60 60 80' },
];

@Component({ selector: 'et-variant-${product}-foundations-palette', template: '' })
export default class DirectionComponent {}
`;

const tilePart = `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-plain-tile',
  template: '<p data-plain-tile style="margin: 0">Kachel</p>',
})
export default class DirectionComponent {}
`;

const deadLinkDirection = (key, extra = '', extraStyles = '') => `import { Component } from '@angular/core';

@Component({
  selector: 'et-variant-${product}-components-home-${key}',
  template: \`
    <div class="page">
      <header class="top">
        <nav class="nav">
          <a class="current" href="#">Start</a>
          <a href="#">Filme</a>
          <a href="#">Serien</a>
          <a href="#">Bibliothek</a>
        </nav>
        <button class="search" type="button"><span>Suchen</span></button>
      </header>
      <section class="hero">
        <div class="actions">
          <button type="button">Details ansehen</button>
          <button type="button">Trailer</button>
        </div>
      </section>
      <section class="row">
        <div class="row-head"><h2>Neu bei Filmen</h2><a href="#">Alle anzeigen</a></div>
      </section>${extra}
    </div>
  \`,
  styles: \`.nav, .actions, .row-head { display: flex; gap: 16px; }${extraStyles}\`,
})
export default class DirectionComponent {}
`;

const DESIGNER_HINT_TEXTS = [
  'hat kein Ziel',
  'Richtung a:',
  'Richtung b:',
  'Abgeschnitten',
  'Kontrast unter WCAG AA',
  'Zu breit für',
];

const playDesignerHintsCase = async (page) => {
  const sketchId = 'components-home';
  const created = agent(
    'create',
    '--product',
    product,
    '--layer',
    'components',
    '--name',
    'home',
    '--directions',
    'a,b',
  );
  expect(created.status === 0, `the agent creates components/home ${created.stderr}`);
  for (const key of ['a', 'b']) {
    writeFileSync(join(sketchDir(sketchId), key, 'direction.component.ts'), deadLinkDirection(key));
    agent(
      ...['describe', '--product', product, '--sketch', sketchId, '--direction', key],
      ...['--description', `Startseite ${key}`, '--cost', 'klein'],
    );
  }
  const ready = agent('ready', '--product', product, '--sketch', sketchId);
  const said = ready.stdout + ready.stderr;
  expect(
    ['Start', 'Filme', 'Serien', 'Bibliothek', 'Suchen', 'Details ansehen', 'Trailer', 'Alle anzeigen'].every((label) =>
      new RegExp(`Richtung a: „${label}“ \\(Z\\. \\d+\\) hat kein Ziel`, 'u').test(said),
    ),
    `ready names every dead link of the sketch to the designer (exit ${ready.status}): ${said.slice(0, 1500)}`,
  );

  await page.reload();
  await page.locator('nav li').first().waitFor({ timeout: 30000 });
  await openSketch(page, 'components/home');
  await page.locator('et-direction-cell[data-direction="a"] [data-direction-root] .nav').first().waitFor();
  await page.locator('et-direction-cell[data-direction="a"] [data-direction-description]').first().waitFor();
  await page.waitForTimeout(1500);
  const shownHints = async () => {
    const text = await page.locator('body').innerText();
    return DESIGNER_HINT_TEXTS.filter((hint) => text.includes(hint));
  };
  const afterReady = await shownHints();
  expect(afterReady.length === 0, `Studio shows Tom no designer hint of the ready pass (${afterReady.join(' | ')})`);
  if (shots) await page.screenshot({ path: `${shots}-designer-hints.png` });

  writeFileSync(
    join(sketchDir(sketchId), 'b', 'direction.component.ts'),
    deadLinkDirection(
      'b',
      '<div class="clip"><p>Oben</p><p>Unten</p></div><p class="pale">Hell</p><div class="wide">Breit</div>',
      ' .clip { height: 20px; overflow: hidden; } .pale { color: rgb(200, 200, 200); background: rgb(250, 250, 250); }' +
        ' .wide { width: 900px; }',
    ),
  );
  const cellB = page.locator('et-direction-cell[data-direction="b"]').first();
  await cellB.locator('[data-direction-root] .pale').waitFor();
  await waitFor(async () => (await cellB.locator('[data-clipped-outline]').count()) > 0, 'cell b measured its clip');
  await page.waitForTimeout(1000);
  const afterLayout = await shownHints();
  expect(
    afterLayout.length === 0,
    `Studio shows Tom no clipping, contrast or width hint of a cell (${afterLayout.join(' | ')})`,
  );
};

const groundOf = (locator) =>
  locator.first().evaluate((element) => {
    let ground = element.closest('[data-direction-root]');
    while (ground && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(ground).backgroundColor))
      ground = ground.parentElement;

    return ground ? getComputedStyle(ground).backgroundColor : '';
  });

const playMergedThemeCase = async (page) => {
  const mergedFile = join(design, product, 'merged.json');
  const merged = readJson(mergedFile);
  writeFileSync(
    join(design, 'config.json'),
    JSON.stringify({ products: { [product]: { themes: { surface: ['night', 'midnight'], color: ['accent'] } } } }),
  );
  for (const [part, source] of [
    ['foundations/palette', themePart],
    ['components/plain-tile', tilePart],
  ]) {
    mkdirSync(join(design, product, part), { recursive: true });
    writeFileSync(join(design, product, part, 'direction.component.ts'), source);
  }
  writeFileSync(
    join(design, product, 'components/plain-tile', 'cases.json'),
    JSON.stringify([
      {
        id: 'base',
        row: 'base',
        column: 'base',
        inputs: {},
        interaction: 'rest',
        theme: { surface: null, color: null },
      },
    ]),
  );
  writeFileSync(
    mergedFile,
    JSON.stringify({
      ...merged,
      'foundations/palette': { variant: 'a', decidedBy: 'user', at: '2026-12-14T08:00:00.000Z' },
      'components/plain-tile': { variant: 'a', decidedBy: 'user', at: '2026-12-14T08:00:00.000Z' },
    }),
  );

  await page.reload();
  await page.locator('nav button[aria-label="components/plain-tile · gemergt"]').click();
  const tile = page.locator('[data-part-case="base"] [data-direction-root] [data-plain-tile]');
  await waitFor(async () => (await tile.count()) > 0, 'components/plain-tile shows its base case');
  await page.waitForTimeout(500);
  const unpicked = await groundOf(tile);
  expect(
    unpicked === 'rgb(20, 24, 40)',
    `with a light and a dark default, the cell stands on night, the first configured surface (${unpicked})`,
  );
  if (shots) await page.screenshot({ path: `${shots}-merged-theme.png` });

  const picker = page.getByLabel('Oberfläche');
  const offered = await picker.locator('option').allTextContents();
  expect(offered.includes('midnight'), `the surface pick offers midnight, a configured-only surface (${offered})`);
  if (offered.includes('midnight')) {
    await picker.selectOption('midnight');
    await page.waitForTimeout(1000);
    const picked = await tile
      .first()
      .evaluate((element) => getComputedStyle(element).getPropertyValue('--et-surface-background').trim());
    expect(
      picked === 'rgb(255 255 255)',
      `a picked surface no theme part registers takes its stand-in's background (${picked})`,
    );
    if (shots) await page.screenshot({ path: `${shots}-picked-surface.png` });
  }

  writeFileSync(mergedFile, JSON.stringify(merged));
  for (const part of ['foundations/palette', 'components/plain-tile'])
    rmSync(join(design, product, part), { recursive: true, force: true });
  rmSync(join(design, 'config.json'));
};

let server = null;
let browser = null;
const consoleLines = [];
const errors = [];

try {
  mkdirSync(scratch, { recursive: true });
  cpSync(fixture, scratch, { recursive: true });
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ name: 'flow-10-project', private: true }));
  const sdkDir = join(scratch, 'node_modules', '@ethlete', 'components');
  mkdirSync(join(sdkDir, 'fesm2022'), { recursive: true });
  writeFileSync(
    join(sdkDir, 'package.json'),
    JSON.stringify({
      name: '@ethlete/components',
      version: '0.0.0',
      exports: {
        './package.json': './package.json',
        '.': './src/index.ts',
        './bracket': './bracket/index.ts',
        './testing': './testing/index.ts',
      },
    }),
  );
  for (const entry of ['src', 'bracket', 'testing'])
    symlinkSync(join(workspace, 'libs/components', entry), join(sdkDir, entry));
  writeFileSync(
    join(sdkDir, 'fesm2022', 'ethlete-components.mjs'),
    'i0.ɵɵngDeclareComponent({ minVersion: "17.0.0", selector: "et-button, button[et-button]" });\n',
  );
  server = await startServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on(
    'console',
    (message) => message.type() !== 'debug' && consoleLines.push(`${message.type()}: ${message.text()}`),
  );
  await page.goto(`${base}/`);
  await page.locator('nav li').first().waitFor({ timeout: 30000 });

  const cases = {
    unpicked: playUnpickedCase,
    flow: playFlow,
    'sample-media': playSampleMedia,
    'style-leak': playStyleLeak,
    utility: playUtilityCase,
    forced: playForcedCase,
    'merged-theme': playMergedThemeCase,
    'designer-hints': playDesignerHintsCase,
  };
  const only = process.argv.includes('--case') ? process.argv[process.argv.indexOf('--case') + 1] : null;
  if (only && !cases[only]) throw new Error(`no case ${only}; cases: ${Object.keys(cases).join(', ')}`);
  for (const [name, play] of Object.entries(cases)) if (!only || name === only) await play(page);
} catch (error) {
  failures.push(String(error));
  if (shots)
    await browser
      ?.contexts()[0]
      ?.pages()[0]
      ?.screenshot({ path: `${shots}-failure.png` })
      .catch(() => undefined);
  console.log(`FAIL ${error}`);
  console.log(`console at the failure:\n${consoleLines.slice(-8).join('\n').slice(0, 1500)}`);
} finally {
  await browser?.close();
  if (server) await stopServer(server);
  rmSync(scratch, { recursive: true, force: true });
}

expect(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
console.log(failures.length ? `${failures.length} failure(s)` : 'flow 10 passed');
process.exit(failures.length ? 1 : 0);
