import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { filesOf, PRODUCTS } from './fixtures/native-modal.mjs';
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
        assert.deepEqual(await opacities(resting), Array(6).fill('0'));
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
        assert.deepEqual(await opacities(resting), Array(6).fill('1'));
      }
      assert.deepEqual(errors, []);
    },
  );
