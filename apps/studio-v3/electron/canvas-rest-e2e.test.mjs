import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, SHOP } from './fixtures/further-canvas.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const CLASS_FILE = 'pages/start/page.component.ts';
const MOTION = `<div class="probe"><button class="taste" type="button">Zeiger</button> <a class="weg" href="#" data-page="team">Team</a>
<p class="herein">Herein</p><p class="endlos">Endlos</p><p class="skript">Skript</p><div class="luft"></div>
<p class="spaet" [class.da]="gesehen()">Spaet</p><p class="blick">Blick</p></div>`;
const MOTION_CSS = `
.probe { padding: 90px 40px 20px; } .probe p { font: 700 32px/2 sans-serif; margin: 0; }
.taste { pointer-events: auto; font-size: 24px; background: rgb(0, 90, 200); color: white; }
.taste:hover, .taste:focus { background: rgb(200, 0, 0); }
.herein { animation: herein 5s 500ms both; } .endlos { width: 200px; animation: endlos 1s infinite alternate; }
.luft { height: 1500px; } .spaet { opacity: 0; transition: opacity 5s; } .spaet.da { opacity: 1; }
.blick { animation: herein linear both; animation-timeline: view(); animation-range: entry; }
@keyframes herein { from { opacity: 0; translate: 0 60px; } to { opacity: 1; translate: 0 0; } }
@keyframes endlos { from { background: rgb(240, 200, 0); } to { background: rgb(0, 160, 90); translate: 300px 0; } }`;
const MOTION_CLASS = `
  protected readonly gesehen = signal(false);
  private readonly wirt = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly start = afterNextRender(() => {
    const seite = this.wirt.nativeElement;
    seite.querySelector('.skript')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 5000, fill: 'both' });
    const wache = new IntersectionObserver(([eins]) => { if (eins?.isIntersecting) this.gesehen.set(true); });
    const ziel = seite.querySelector('.spaet');
    if (ziel) wache.observe(ziel);
  });
`;
const withMotion = (files) => ({
  ...files,
  'pages/start/page.html': MOTION + files['pages/start/page.html'],
  'pages/start/page.css': files['pages/start/page.css'] + MOTION_CSS,
  [CLASS_FILE]:
    `import { afterNextRender, ElementRef, inject, signal } from '@angular/core';\n` +
    files[CLASS_FILE].replace(/export class \w+ \{/u, (head) => head + MOTION_CLASS),
});
const MOVING = ['herein', 'endlos', 'skript', 'spaet', 'blick'];

const lookOf = (box) =>
  box.evaluate(
    (element, names) =>
      names.map((name) => {
        const { opacity, translate, backgroundColor } = getComputedStyle(element.querySelector(`.${name}`));

        return [name, opacity, translate === 'none' ? '0px' : translate, backgroundColor].join(' ');
      }),
    MOVING,
  );
const opacities = (look) => look.map((line) => line.split(' ')[1]);

for (const [name, files] of Object.entries({ shop: SHOP, club: CLUB }))
  test(`${name}: the design rests on the canvas and lives in the prototype`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, errors } = await openProduct(t, withMotion(files));
    const shot = (what) => (shotDir ? page.screenshot({ path: join(shotDir, `rest-${name}-${what}.png`) }) : undefined);
    const frame = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
    for (const device of ['desktop', 'phone'])
      await waitFor(() => frame(device).locator('.blick').count(), `the ${device} page`, 60_000);
    await page.waitForTimeout(300);

    for (const device of ['desktop', 'phone']) {
      const looks = new Set();
      for (let at = 0; at < 30; at++) {
        looks.add((await lookOf(frame(device))).join('\n'));
        await page.waitForTimeout(100);
      }
      assert.equal(looks.size, 1, `${device} moves for 3 s: ${[...looks].slice(0, 3).join('\n--\n')}`);
      assert.deepEqual(opacities(await lookOf(frame(device))), ['1', '1', '1', '1', '1'], `${device} is finished`);
    }

    const button = frame('desktop').locator('.taste');
    const colour = (of) => of.evaluate((element) => getComputedStyle(element).backgroundColor);
    const at = await button.boundingBox();
    const middle = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.move(...middle, { steps: 4 });
    await page.waitForTimeout(300);
    await shot('canvas-pointer');
    assert.equal(await colour(button), 'rgb(0, 90, 200)', 'no hover on the canvas');
    await page.mouse.dblclick(...middle);
    await page.waitForTimeout(300);
    assert.equal(await colour(button), 'rgb(0, 90, 200)', 'no focus on the canvas');
    const scale = () => page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).scale());
    const before = await scale();
    await page.mouse.wheel(0, -200);
    await waitFor(async () => (await scale()) > before, 'the wheel zooms after a double click');

    await page.getByRole('button', { name: 'Prototyp', exact: true }).click();
    const screen = canvas().locator('[data-screen]');
    await waitFor(() => screen.locator('.taste').isVisible(), 'the prototype', 20_000);
    assert.ok(Number(opacities(await lookOf(screen))[0]) < 1, 'the entrance runs from its start');
    await screen.locator('.taste').hover();
    await waitFor(async () => (await colour(screen.locator('.taste'))) === 'rgb(200, 0, 0)', 'hover in the prototype');
    await shot('prototype-hover');
    assert.equal(opacities(await lookOf(screen))[3], '0', 'what is below waits for the scroll');
    await screen.locator('.blick').evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await waitFor(
      async () => opacities(await lookOf(screen)).every((opacity) => opacity === '1'),
      'the prototype ends as the canvas stands',
      15_000,
    );

    await screen.locator('.weg').click();
    const header = page.locator('[data-canvas-header]');
    await waitFor(async () => /Team/u.test(await header.innerText()), 'the header names the linked page');
    await shot('after-link');
    await page.keyboard.press('Alt+ArrowLeft');
    await waitFor(async () => !/Team/u.test(await header.innerText()), 'the header names the first page again');
    assert.deepEqual(errors, []);
  });
