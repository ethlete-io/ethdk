import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, SHOP } from './fixtures/further-canvas.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const CLASS_FILE = 'pages/start/page.component.ts';
/** Shorter than every motion below, longer than a page needs to be drawn. */
const LOOK_MS = 700;
const FINISHED = { zahl: '1250', takt: '40', sicht: '1250', spaet: 'da', kette: '5', effekt: '5', sdk: '1250' };
const AT_START = { wechsel: 'A0', frist: '30', reihe: 'A0', dreh: 'A1' };
const LATE = { bild: '1250', handler: '1250' };
const SDK = ['sdk', 'frist'];
const NAMES = Object.keys({ ...FINISHED, ...AT_START, ...LATE });

const MARKUP = `<div class="probe">${NAMES.map(
  (name) => `<p>${name} <b class="p-${name}">{{ ${name}() }}</b></p>`,
).join('')}<img class="p-foto" alt="" (load)="zaehle(bild)"></div>`;
const CLASS = `
  ${NAMES.filter((name) => !SDK.includes(name))
    .map((name) => `protected readonly ${name} = signal<string | number>(${name in AT_START ? "'A0'" : 0});`)
    .join('\n  ')}
  private readonly sdkZahl = signalAnimatedNumber(signal(1250), { duration: 2000 });
  protected readonly sdk = this.sdkZahl;
  private readonly ende = Date.now() + 30_000;
  private readonly restzeit = signalCountdown(() => this.ende);
  protected readonly frist = () => this.restzeit()?.totalSeconds;
  private readonly wirt = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly schritt = effect((ende) => { const n = Number(this.effekt()); if (n >= 5) return; const t = setTimeout(() => this.effekt.set(n + 1), 300); ende(() => clearTimeout(t)); });
  protected readonly zaehle = (ziel: typeof this.zahl) => { const von = performance.now(); const lauf = () => { const teil = Math.min(1, (performance.now() - von) / 2000); ziel.set(Math.round(1250 * teil)); if (teil < 1) requestAnimationFrame(lauf); }; requestAnimationFrame(lauf); };
  private readonly start = afterNextRender(() => {
    this.sdkZahl.play();
    this.zaehle(this.zahl);
    const uhr = setInterval(() => { this.takt.update((n) => Number(n) + 1); if (Number(this.takt()) >= 40) clearInterval(uhr); }, 50);
    const wache = new IntersectionObserver(([eins]) => { if (eins?.isIntersecting) { wache.disconnect(); this.zaehle(this.sicht); } });
    wache.observe(this.wirt.nativeElement.querySelector('.p-sicht') as Element);
    const foto = this.wirt.nativeElement.querySelector<HTMLImageElement>('.p-foto'); if (foto) foto.onload = () => this.zaehle(this.handler);
    setTimeout(() => this.spaet.set('da'), 1500);
    void (async () => { for (let i = 1; i <= 5; i++) { await new Promise((ok) => setTimeout(ok, 300)); this.kette.set(i); } })();
    let w = 0; setInterval(() => this.wechsel.set('A' + ++w), 1000);
    let r = 0; const weiter = () => { this.reihe.set('A' + ++r); setTimeout(weiter, 900); }; setTimeout(weiter, 900);
    let d = 0; const drehe = () => { this.dreh.set('A' + ++d); requestAnimationFrame(drehe); }; requestAnimationFrame(drehe);
  });
`;
const withMotion = (files) => ({
  ...files,
  'pages/start/page.html': MARKUP + files['pages/start/page.html'],
  'pages/start/page.css': `${files['pages/start/page.css']}\n.probe { padding: 24px; font: 20px sans-serif; } .probe p { margin: 0; }`,
  [CLASS_FILE]: `import { afterNextRender, effect, ElementRef, inject, signal } from '@angular/core';\nimport { signalAnimatedNumber, signalCountdown } from '@ethlete/core';\n${files[CLASS_FILE].replace(/export class \w+ \{/u, (head) => head + CLASS)}`,
});
const look = (box, names = NAMES) =>
  box.evaluate(
    (element, all) => Object.fromEntries(all.map((name) => [name, element.querySelector(`.p-${name}`)?.textContent])),
    names,
  );
/** Lets the picture of the page arrive now, long after the page was drawn. */
const loadPicture = (box) =>
  box.locator('.p-foto').evaluate((picture) => void picture.dispatchEvent(new Event('load')));
const frameOf = (canvas, device) => canvas().locator(`[data-frame-box="page:${device}"]`);
const isReady = (canvas, device) => waitFor(() => frameOf(canvas, device).locator('[data-ready]').count(), device);

for (const [name, files] of [
  ['shop', SHOP],
  ['club', CLUB],
])
  test(`the motion of a page's own timers has run on the canvas: ${name}`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, product, errors } = await openProduct(t, withMotion(files));
    const devices = ['desktop', 'phone'];
    for (const device of devices) await isReady(canvas, device);
    await wait(LOOK_MS);
    for (const device of devices)
      assert.deepEqual(
        await look(frameOf(canvas, device), Object.keys({ ...FINISHED, ...AT_START })),
        { ...FINISHED, ...AT_START },
        device,
      );
    for (const device of devices) await loadPicture(frameOf(canvas, device));
    await wait(LOOK_MS);
    for (const device of devices)
      assert.deepEqual(await look(frameOf(canvas, device)), { ...FINISHED, ...AT_START, ...LATE }, `${device}, late`);

    const source = await readFile(join(product, CLASS_FILE), 'utf8');
    await writeFile(join(product, CLASS_FILE), source.replaceAll('1250', '4000'));
    await waitFor(async () => (await look(frameOf(canvas, 'desktop'))).zahl === '4000', 'the edited class', 20_000);
    await wait(LOOK_MS);
    const edited = { ...FINISHED, ...AT_START, zahl: '4000', sicht: '4000', sdk: '4000' };
    assert.deepEqual(await look(frameOf(canvas, 'desktop'), Object.keys(edited)), edited, 'edited');

    const screen = await openPrototype({ page, canvas: canvas() });
    const early = await look(screen);
    assert.ok(Number(early.zahl) < 4000, `the prototype counts in real time: ${early.zahl}`);
    await wait(3000);
    const after = await look(screen);
    assert.equal(after.zahl, '4000');
    assert.notEqual(after.wechsel, early.wechsel);
    assert.notEqual(after.dreh, early.dreh);
    assert.deepEqual(errors, []);
  });

const SLOW_MS = 1500;
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40"/></svg>';
const rowsOf = (count) =>
  JSON.stringify({
    name: 'Posten',
    fields: { titel: 'Titel' },
    rows: Array.from({ length: count }, (_, at) => ({ titel: `Posten ${at + 1}` })),
  });
const SDK_MARKUP = `<div class="sdk">
<et-carousel [autoplay]="true" [autoplayTime]="1500" [loop]="true" itemSize="full"><ng-template [etCarouselSlide]="['Eins', 'Zwei', 'Drei']" let-one><p class="folie">{{ one }}</p></ng-template></et-carousel>
<div etMenu><button et-button etMenuTrigger class="oeffner" type="button">Mehr</button><ng-template etMenuSurface><et-menu><button et-menu-item type="button">Teilen</button></et-menu></ng-template></div>
@defer (on timer(1200ms)) {<p class="p-frist">spät</p>}
@defer (on viewport) {<p class="p-sicht">gesehen</p>} @placeholder {<p>noch nicht</p>}
<p class="p-foto">{{ foto() }}</p><img src="assets/images/langsam.svg" alt="" (load)="geladen()"></div>`;
const SDK_CLASS = `
  protected readonly foto = signal(0);
  protected geladen() { const lauf = () => { this.foto.update((n) => n + 1); if (this.foto() < 90) requestAnimationFrame(lauf); }; requestAnimationFrame(lauf); }
`;
const SUM_CLASS = `
  public posten = input.required<unknown[]>();
  protected readonly summe = signal(0);
  private readonly zaehlen = effect((ende) => { const ziel = this.posten().length * 10; const uhr = setInterval(() => { if (this.summe() >= ziel) clearInterval(uhr); else this.summe.update((n) => n + 1); }, 60); ende(() => clearInterval(uhr)); });
`;
const withSdk = (files, element) => {
  const at = `elements/${element}/${element}`;

  return {
    ...files,
    'data/posten.json': rowsOf(3),
    'assets/images/langsam.svg': PICTURE,
    'pages/start/page.html':
      SDK_MARKUP +
      files['pages/start/page.html'].replace(
        `data-section="${element}"`,
        `data-section="${element}" [posten]="posten()"`,
      ),
    [CLASS_FILE]: `import { signal } from '@angular/core';\n${files[CLASS_FILE].replace(/export class \w+ \{/u, (head) => head + SDK_CLASS)}`,
    [`${at}.html`]: `${files[`${at}.html`]}<p class="p-summe">{{ summe() }}</p>`,
    [`${at}.component.ts`]: (files[`${at}.component.ts`] ?? `export class ${element} {}`)
      .replace(/export class \w+ \{/u, (head) => head + SUM_CLASS)
      .replace(/^/u, "import { effect, input, signal } from '@angular/core';\n"),
  };
};
const SDK_LOOKS = { frist: 'spät', sicht: 'gesehen', foto: '90', summe: '30' };
/** The slide that stands in the middle of the carousel, whether it is the slide or its copy at the seam. */
const slideOf = (box) =>
  box.locator('et-carousel').evaluate((carousel) => {
    const { left, width } = carousel.getBoundingClientRect();

    return [...carousel.querySelectorAll('.folie')].find((one) => {
      const slide = one.getBoundingClientRect();

      return slide.left <= left + width / 2 && slide.right > left + width / 2;
    })?.textContent;
  });
/** So slow that the pages behind the prototype are still drawn while its carousel starts to count. */
const SLOW_RATES = [15, 10, 8, 15, 10, 8];
const carouselPlays = async (screen, how) => {
  const seen = new Set();
  await waitFor(
    async () => seen.add(await slideOf(screen)).size > 1,
    `the carousel plays in the prototype, ${how}`,
    10_000,
  );
};

for (const [name, files, element] of [
  ['shop', SHOP, 'regal'],
  ['club', CLUB, 'spieltag'],
])
  test(`SDK components, late content and new rows on a resting page: ${name}`, { timeout: 240_000 }, async (t) => {
    let slow = 0;
    const { page, canvas, product, errors } = await openProduct(t, withSdk(files, element), {
      beforeProduct: (window) =>
        window.route(/langsam/u, async (route) => {
          slow++;
          await wait(SLOW_MS);
          await route.continue();
        }),
    });
    const devices = ['desktop', 'phone'];
    const names = Object.keys(SDK_LOOKS);
    for (const device of devices) await isReady(canvas, device);
    await wait(LOOK_MS + SLOW_MS);
    for (const device of devices) {
      const box = frameOf(canvas, device);
      assert.deepEqual(await look(box, names), SDK_LOOKS, device);
      const slides = [];
      for (let at = 0; at < 10; at++) {
        slides.push(await slideOf(box));
        await wait(300);
      }
      assert.deepEqual([...new Set(slides)], ['Eins'], `${device}: the carousel stands on its first slide`);
    }
    assert.ok(slow > 0, 'the picture came late');

    await writeFile(join(product, 'data/posten.json'), rowsOf(9));
    await waitFor(
      async () => (await look(frameOf(canvas, 'desktop'), ['summe'])).summe === '90',
      'the new rows',
      20_000,
    );
    assert.equal(await slideOf(frameOf(canvas, 'desktop')), 'Eins');

    const slowed = await page
      .context()
      .newCDPSession(page.frames().find((frame) => frame.url().includes('canvas.html')));
    for (const rate of SLOW_RATES) {
      await slowed.send('Emulation.setCPUThrottlingRate', { rate });
      const opened = await openPrototype({ page, canvas: canvas() });
      await slowed.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await carouselPlays(opened, `opened ${rate} times slower`);
      await leavePrototype({ page, canvas: canvas() });
    }
    const screen = await openPrototype({ page, canvas: canvas() });
    await carouselPlays(screen, 'opened at full speed');
    await screen.locator('.oeffner').click();
    const menu = canvas().locator('et-menu');
    await waitFor(() => menu.count(), 'the menu', 10_000);
    await wait(LOOK_MS);
    assert.equal(await menu.evaluate((node) => getComputedStyle(node).opacity), '1');
    await menu.getByText('Teilen').click();
    await waitFor(async () => !(await menu.count()), 'the menu closes', 10_000);
    assert.deepEqual(errors, []);
  });
