import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { filesOf, handOf, PRODUCTS, SCALE } from './fixtures/native-modal.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, openProduct } from './fixtures/split-canvas.mjs';
import { quietBrowser } from './headless-electron.mjs';

const STATES = { zeigen: 'erste', wechseln: 'zweite', ziel: 'dritte' };
const panelsOf = (show, toggle) => `<div class="tafeln">
<button type="button" id="zeigen" ${show}>Zeigen</button>
<button type="button" id="wechseln" ${toggle}>Wechseln</button>
<button type="button" id="ziel" popovertarget="dritte">Ziel</button>
<div #erste class="tafel erste" popover>Erste<div class="tafel innen" popover="auto">Innen</div></div>
<div #zweite class="tafel zweite" popover="auto">Zweite</div>
<div id="dritte" class="tafel dritte" popover="auto">Dritte</div>
<div class="tafel hinweis" popover="hint">Hinweis</div>
<div class="tafel frei" popover="manual">Frei</div>
<dialog class="tafel dialog">Dialog</dialog></div>`;
const CSS = `
.tafeln { padding-top: 90px; }
.tafel { position: absolute; position-area: bottom span-right; margin: 0; padding: 8px; border: 1px solid rgb(0, 0, 0); }
[popover] { padding-left: 11px; }
[popover=''] { padding-left: 12px; }
[popover=auto] { padding-top: 13px; }
.tafeln > [popover='auto']:popover-open { padding-right: 14px; }
[popover='manual'] { padding-bottom: 15px; }
.tafel:not([popover='auto'], dialog) { border-top-width: 6px; }
.tafel:popover-open { border-left-width: 7px; }`;
const DESIGNED = panelsOf('(click)="erste.showPopover()"', '(click)="zweite.togglePopover()"');

/** What a page's own script and styles see while its popovers open and close. */
const behaviourIn = (root) =>
  root.evaluate(async (panels) => {
    const all = [...panels.querySelectorAll('.tafel')];
    const nameOf = (element) => element.classList[1];
    const of = (name) => panels.querySelector(`.${name}`);
    // The late `toggle` of a dialog comes before those of the popovers it closed in a tab, after them in a frame.
    const typesOf = (element) => (element.matches('dialog') ? ['beforetoggle'] : ['beforetoggle', 'toggle']);
    const seen = [];
    let events = [];
    const hear = ({ type, target, newState }) => events.push(`${type} ${nameOf(target)} ${newState}`);
    for (const element of all) for (const type of typesOf(element)) element.addEventListener(type, hear);
    const step = async (what, act) => {
      const result = act();
      await new Promise((resolve) => setTimeout(resolve, 60));
      seen.push({
        what,
        result: typeof result === 'boolean' ? result : null,
        events,
        open: all.filter((element) => element.matches(':popover-open, [open]')).map(nameOf),
        kinds: all.map((element) => [element.popover, element.getAttribute('popover')]),
        looks: all.map((element) => {
          const { padding, borderWidth } = getComputedStyle(element);

          return `${padding} / ${borderWidth}`;
        }),
      });
      events = [];
    };
    await step('first', () => of('erste').showPopover());
    await step('nested keeps its parent', () => of('innen').showPopover());
    await step('hint keeps both', () => of('hinweis').showPopover());
    await step('second closes all', () => of('zweite').togglePopover());
    await step('target closes second', () => panels.querySelector('#ziel').click());
    await step('target closes itself', () => panels.querySelector('#ziel').click());
    await step('manual', () => of('frei').showPopover());
    await step('first again', () => of('erste').showPopover());
    await step('nested again', () => of('innen').showPopover());
    await step('a parent takes the nested along', () => of('erste').hidePopover());
    of('zweite').addEventListener('beforetoggle', (event) => event.preventDefault(), { once: true });
    await step('first a third time', () => of('erste').showPopover());
    await step('a prevented one closes nothing', () => of('zweite').togglePopover());
    await step('opened by its button', () => of('dritte').showPopover({ source: of('erste') }));
    await step('a dialog closes autos', () => of('dialog').show());
    await step('dialog closed', () => of('dialog').close());
    await step('first a last time', () => of('erste').showPopover());
    await step('a modal closes it', () => of('dialog').showModal());
    await step('modal closed', () => of('dialog').close());
    await step('second', () => of('zweite').showPopover());
    await step('same kind written', () => of('zweite').setAttribute('popover', 'auto'));
    await step('other kind written', () => (of('zweite').popover = 'manual'));
    await step('manual now', () => of('zweite').showPopover());
    await step('stays beside an auto', () => of('erste').showPopover());
    await step('end', () => all.forEach((element) => element.matches(':popover-open') && element.hidePopover()));
    for (const element of all) for (const type of typesOf(element)) element.removeEventListener(type, hear);

    return seen;
  });

const opacities = (locator) => locator.evaluateAll((all) => all.map((element) => getComputedStyle(element).opacity));

const layersOf = (locator) => locator.evaluateAll((all) => all.map((element) => getComputedStyle(element).overlay));

for (const product of PRODUCTS)
  test(
    `${product.id}: an open popover stays open in every frame, and inside one frame they act as in a browser`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const tab = await browser.newPage();
      await tab.setContent(`<!doctype html><style>${CSS}</style>${panelsOf('', '')}`);
      const wanted = await behaviourIn(tab.locator('.tafeln'));

      const files = await filesOf(product);
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${DESIGNED}${files['pages/start/page.html']}`,
        'pages/start/page.css': files['pages/start/page.css'] + CSS,
        'pages/start/page.drawings.html': Object.keys(STATES)
          .map((press) => `<page data-drawing="${press}" data-press="${press}"></page>`)
          .join('\n'),
      });
      const frames = () => canvas().locator('[data-frame-box^="page"]');
      const openIn = () =>
        frames().evaluateAll((boxes) =>
          boxes.map((box) =>
            [...box.querySelectorAll('.tafel')]
              .filter((element) => element.matches(':popover-open'))
              .map((element) => element.classList[1])
              .join(),
          ),
        );
      const wantedOpen = ['', '', ...Object.values(STATES).flatMap((name) => [name, name])];
      const settled = async (what) => {
        await waitFor(async () => `${await openIn()}` === `${wantedOpen}`, what, 30_000).catch(() => undefined);
        assert.deepEqual(await openIn(), wantedOpen, what);
      };
      await waitFor(async () => (await frames().count()) === wantedOpen.length, 'all states', 90_000);
      await settled('each state is open on both devices');
      await page.waitForTimeout(2500);
      await settled('and stays so');
      await shot(`${product.id}-popover`);

      const free = await canvas()
        .locator('body')
        .evaluate(() => {
          for (let y = innerHeight - 8; y > 0; y -= 12)
            for (let x = 8; x < innerWidth; x += 12) {
              const isIn = [...document.querySelectorAll('[data-frame-box], .tafel:popover-open')].some((element) => {
                const { left, right, top, bottom } = element.getBoundingClientRect();

                return x > left - 30 && x < right + 30 && y > top - 60 && y < bottom + 30;
              });
              if (!isIn) return { x, y };
            }

          return null;
        });
      assert.ok(free, 'a free place on the canvas');
      const place = await page.locator('iframe').first().boundingBox();
      await page.mouse.move(place.x + free.x, place.y + free.y, { steps: 5 });
      await page.mouse.click(place.x + free.x, place.y + free.y);
      await page.waitForTimeout(500);
      await settled('a press on the canvas closes none');

      for (const [index, device] of BOTH.entries()) {
        const seen = await behaviourIn(frames().nth(index).locator('.tafeln'));
        for (const [at, one] of seen.entries()) assert.deepEqual(one, wanted[at], `${device}: as in a browser tab`);
        assert.equal(seen.length, wanted.length, `${device}: as in a browser tab`);
        await settled(`${device}: the other frames keep theirs`);
      }

      for (const device of BOTH) {
        const screen = await openPrototype({ page, canvas: canvas() }, device);
        const second = screen.locator('.zweite');
        const isOpen = () => second.evaluate((element) => element.matches(':popover-open'));
        const resting = canvas().locator('[data-frame-box]:not([data-screen]) .tafel:popover-open');
        assert.deepEqual(await opacities(frames()), Array(8).fill('0'), 'out of sight with their frames');
        assert.deepEqual(await layersOf(resting), Array(6).fill('none'), 'and in no layer above them');
        await screen.locator('#wechseln').click();
        assert.ok(await isOpen(), `${device}: opens in the prototype`);
        assert.equal(await second.evaluate((one) => one.attributes.popover.value), 'auto', 'left to the browser');
        await shot(`${product.id}-popover-prototype-${device}`);
        await screen.locator('#zeigen').click();
        assert.ok(!(await isOpen()), `${device}: one at a time`);
        await screen.locator('#wechseln').click();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        assert.ok(!(await isOpen()), `${device}: Escape closes it`);
        await screen.locator('#wechseln').click();
        const { x, y, height } = await screen.boundingBox();
        await page.mouse.click(x + 6, y + height - 6);
        assert.ok(!(await isOpen()), `${device}: a press beside it closes it`);
        await leavePrototype({ page, canvas: canvas() });
        await settled(`${device}: the states are open after the prototype`);
        assert.deepEqual(await opacities(frames()), Array(8).fill('1'));
      }
      assert.deepEqual(errors, []);
    },
  );

const PLACED = {
  ohne: '',
  mitlaufend: 'position: absolute; margin: 0;',
  unten: 'position: absolute; inset: auto 12px 24px auto; margin: 0;',
  rand: 'inset: 20px 30px auto auto; margin: 0;',
  anteil: 'inset: 10% auto auto 25%; width: 50%; height: 20%; margin: 0;',
  hinaus: 'inset: 45% -40px auto auto; margin: 0;',
  grund: 'margin: auto 0 0 auto;',
  knopf: 'position-area: bottom span-right; margin: 4px 0 0;',
  knopfkante: 'position-anchor: auto; inset: anchor(bottom) auto auto anchor(right); margin: 0;',
  knopfohne: '',
  name: 'position-anchor: --ort; position-area: right center; margin: 0 0 0 8px;',
  namekante: 'position-anchor: --ort; inset: calc(anchor(top) - 70px) auto auto anchor(left); margin: 0;',
  sanft: 'inset: 300px auto auto 10px; margin: 0;',
};
const PLACES = `<div class="pop-orte"><span class="pop-ort">Ort</span>${Object.keys(PLACED)
  .map(
    (id) =>
      `<button type="button" class="pop-auf" id="auf-${id}" popovertarget="p-${id}">${id}</button><div class="pop-karte"><div popover="manual" class="pop-tafel" id="p-${id}">${id}</div></div>`,
  )
  .join('')}</div>`;
const PLACE_CSS = `
.pop-orte { position: relative; height: 700px; padding: 200px 0 0 40px; box-sizing: border-box; }
.pop-ort { position: absolute; left: 60px; top: 420px; width: 80px; height: 30px; anchor-name: --ort; }
.pop-auf { display: inline-block; box-sizing: border-box; width: 70px; height: 30px; padding: 0; font: 10px/1 monospace; }
.pop-karte { position: relative; overflow: hidden; transform: translateY(0); z-index: 1; height: 0; }
.pop-tafel { box-sizing: border-box; min-width: 90px; min-height: 44px; font: 12px/16px monospace; padding: 6px; border: 2px solid rgb(0, 0, 0); background: rgb(255, 220, 120); color: rgb(0, 0, 0); }
#p-grund::backdrop { background: rgb(0 60 200 / 15%); }
#p-sanft { opacity: 0.1; transition: opacity 0.2s, display 0.2s allow-discrete, overlay 0.2s allow-discrete; }
#p-sanft:popover-open { opacity: 1; }
@starting-style { #p-sanft:popover-open { opacity: 0.4; } }
${Object.entries(PLACED)
  .map(([id, css]) => `#p-${id} { ${css} }`)
  .join('\n')}`;
const BY_BUTTON = ['knopf', 'knopfkante', 'knopfohne'];
const toggleAll = (root) =>
  root.evaluate((orte, byButton) => {
    for (const one of orte.querySelectorAll('.pop-tafel')) {
      const id = one.id.slice(2);
      if (byButton.includes(id)) orte.querySelector(`#auf-${id}`).click();
      else one.togglePopover();
    }
  }, BY_BUTTON);

/** The box of every popover from the start of the screen, in px of the page, and its scale. */
const placesIn = (root) =>
  root.evaluate((orte) => {
    const box = orte.closest('[data-frame-box]');
    const outer = box?.getBoundingClientRect();
    const zoom = box ? outer.width / box.offsetWidth : 1;
    const held = box ? parseFloat(box.style.getPropertyValue('--studio-screen-top')) || 0 : 0;
    const left = box ? outer.left / zoom + box.clientLeft : 0;
    const top = box ? outer.top / zoom + box.clientTop + held : 0;

    return Object.fromEntries(
      [...orte.querySelectorAll('.pop-tafel')].map((one) => {
        const { x, y, width, height } = one.getBoundingClientRect();
        const isOpen = one.matches(':popover-open');

        return [
          one.id.slice(2),
          [x / zoom - left, y / zoom - top, width / zoom, height / zoom, isOpen].map(
            (one) => Math.round(Number(one)) + 0,
          ),
        ];
      }),
    );
  });
const motionOf = (root) =>
  root.evaluate(async (orte) => {
    const one = orte.querySelector('#p-sanft');
    const seen = [];
    const hear = ({ type, propertyName }) => seen.push(`${type} ${propertyName}`);
    for (const type of ['transitionrun', 'transitionend']) one.addEventListener(type, hear);
    one.showPopover();
    const start = getComputedStyle(one).opacity;
    await Promise.all(one.getAnimations().map(({ finished }) => finished));
    const end = getComputedStyle(one).opacity;
    await new Promise((resolve) => setTimeout(resolve, 100));
    one.hidePopover();
    const { display } = getComputedStyle(one);
    await new Promise((resolve) => setTimeout(resolve, 500));

    return {
      start,
      end,
      display,
      after: getComputedStyle(one).display,
      seen: seen.filter((name) => !name.endsWith('overlay')).sort(),
    };
  });

for (const product of PRODUCTS)
  test(
    `${product.id}: a popover stands in its frame where it stands in a browser tab, at the scale of the frame`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const files = await filesOf(product);
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${PLACES}${files['pages/start/page.html']}`,
        'pages/start/page.css': files['pages/start/page.css'] + PLACE_CSS,
      });
      const { panBy, panTo, zoomTo } = handOf(page);
      const boxOf = (index) => canvas().locator('[data-frame-box^="page"]').nth(index);
      for (const index of [0, 1])
        await waitFor(() => boxOf(index).locator('.pop-tafel').count(), `frame ${index}`, 60_000);
      await page.waitForTimeout(2000);
      await zoomTo(SCALE);
      const seen = {};
      const wanted = {};
      const tabLike = async (box) => {
        const { left, top, width, height, all } = await box.evaluate((node) => {
          const orte = node.querySelector('.pop-orte').getBoundingClientRect();
          const outer = node.getBoundingClientRect();
          const zoom = outer.width / node.offsetWidth;
          const { scrollTop, scrollHeight } = node.querySelector('[data-frame-scroll]');

          return {
            left: (orte.left - outer.left) / zoom - node.clientLeft,
            top: (orte.top - outer.top) / zoom - node.clientTop + scrollTop,
            width: orte.width / zoom,
            height: parseFloat(getComputedStyle(node).getPropertyValue('--studio-vh')) * 100,
            all: scrollHeight,
          };
        });
        const tab = await browser.newPage({ viewport: { width: Math.round(width), height: Math.round(height) } });
        await tab.setContent(`<!doctype html><style>body { margin: 0; box-sizing: border-box; height: ${all}px; padding: ${top}px 0 0 ${left}px; }
${PLACE_CSS}</style>${PLACES}`);

        return tab;
      };
      const compare = async (what, root, tab) => {
        wanted[what] = await placesIn(tab.locator('.pop-orte'));
        seen[what] = await placesIn(root);
      };
      for (const [index, device] of BOTH.entries()) {
        const box = boxOf(index);
        const root = box.locator('.pop-orte');
        const tab = await tabLike(box);
        for (const frameY of [0, 260]) {
          await panTo(box, { frameY, below: frameY ? 0 : 60 });
          await toggleAll(root);
          const held = await box.evaluate(
            (node) => parseFloat(node.style.getPropertyValue('--studio-screen-top')) || 0,
          );
          if (frameY) assert.ok(held > 100, `${device}: the screen stands further down (${held})`);
          await tab.evaluate((top) => scrollTo(0, top), held);
          await toggleAll(tab.locator('.pop-orte'));
          await page.waitForTimeout(400);
          await compare(`canvas ${device} at ${frameY}`, root, tab);
          await shot(`${product.id}-place-${device}-${frameY}`);
          await zoomTo(0.4);
          await panBy(90, 40);
          await compare(`canvas ${device} at ${frameY}, zoomed and panned`, root, tab);
          await shot(`${product.id}-place-${device}-${frameY}-zoomed`);
          await zoomTo(SCALE);
          await toggleAll(root);
          await toggleAll(tab.locator('.pop-orte'));
          await page.waitForTimeout(400);
        }
        await tab.close();
      }
      for (const device of BOTH) {
        const box = await openPrototype({ page, canvas: canvas() }, device);
        const root = box.locator('.pop-orte');
        const tab = await tabLike(box);
        const scrollTo = async (top) => {
          await box.locator('[data-frame-scroll]').evaluate((node, to) => node.scrollTo(0, to), top);
          await tab.evaluate((to) => window.scrollTo(0, to), top);
          await page.waitForTimeout(300);
        };
        await scrollTo(120);
        await toggleAll(root);
        await toggleAll(tab.locator('.pop-orte'));
        await page.waitForTimeout(400);
        await compare(`prototype ${device}`, root, tab);
        await shot(`${product.id}-place-prototype-${device}`);
        await scrollTo(200);
        await compare(`prototype ${device}, scrolled while open`, root, tab);
        await toggleAll(root);
        await toggleAll(tab.locator('.pop-orte'));
        await page.waitForTimeout(400);
        seen[`motion ${device}`] = await motionOf(root);
        wanted[`motion ${device}`] = await motionOf(tab.locator('.pop-orte'));
        await scrollTo(0);
        await tab.close();
        await leavePrototype({ page, canvas: canvas() });
      }
      for (const [what, places] of Object.entries(wanted))
        for (const [id, place] of Object.entries(places))
          if (`${place}` !== `${seen[what][id]}`) t.diagnostic(`${what} ${id}: tab ${place} frame ${seen[what][id]}`);
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
