import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { filesOf, handOf, PRODUCTS } from './fixtures/native-modal.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, openProduct } from './fixtures/split-canvas.mjs';
import { quietBrowser } from './headless-electron.mjs';

const COMMANDS = `<p><button type="button" class="befehl-frueh" command="show-modal" commandfor="auftrag">Früh</button>
<button type="button" class="befehl-spaet" command="show-modal" commandfor="auftrag">Spät</button>`;
const DRAWN = `<dialog id="auftrag" class="fenster auftrag"><button type="button" class="befehl-weg" command="close" commandfor="auftrag">Zu</button></dialog>`;
const DESIGNED = `${COMMANDS} <button type="button" class="befehl-schalter" (click)="steht.set(!steht())">Umschalten</button></p>@if (steht()) {${DRAWN}}`;
const PLAIN = `<!doctype html>${COMMANDS} <button type="button" class="befehl-schalter">Umschalten</button></p><div class="befehl-ort"></div><script>
const ort = document.querySelector('.befehl-ort');
document.querySelector('.befehl-schalter').onclick = () => (ort.innerHTML = ort.innerHTML ? '' : ${JSON.stringify(DRAWN)});
</script>`;

const commandsIn = async (page, root) => {
  const { click } = handOf(page);
  const dialog = root.locator('.auftrag');
  const isDrawn = async () => (await dialog.count()) > 0;
  const isShown = async () => (await isDrawn()) && (await dialog.evaluate((element) => element.open));
  const press = async (name, isDone) => {
    await click(root.locator(name));
    const end = Date.now() + 600;
    while (Date.now() < end && !(await isDone())) await page.waitForTimeout(50);
    await page.waitForTimeout(100);
  };
  const toggle = async () => {
    const wasDrawn = await isDrawn();
    await press('.befehl-schalter', async () => (await isDrawn()) !== wasDrawn);
  };
  const opens = async (name) => {
    await press(name, isShown);
    const isOpen = await isShown();
    if (isOpen) await press('.befehl-weg', async () => !(await isShown()));
    const isClosed = !(await isShown());

    return { isOpen, isClosed };
  };
  const seen = { 'no dialog yet': await opens('.befehl-frueh') };
  await toggle();
  seen['first click with the dialog'] = await opens('.befehl-spaet');
  seen['first click came before the dialog'] = await opens('.befehl-frueh');
  await toggle();
  seen['dialog removed'] = await opens('.befehl-spaet');
  await toggle();
  assert.equal(await dialog.count(), 1, 'the dialog is drawn anew');
  seen['dialog drawn anew'] = await opens('.befehl-spaet');

  return seen;
};

for (const product of PRODUCTS)
  test(
    `${product.id}: a button opens the dialog that stands now, as in a browser tab`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const tab = await browser.newPage();
      await tab.setContent(PLAIN);
      const wanted = await commandsIn(tab, tab);
      t.diagnostic(`tab: ${JSON.stringify(wanted)}`);
      assert.equal(wanted['dialog drawn anew'].isOpen, true, 'the browser opens the new dialog');

      const files = await filesOf(product);
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${DESIGNED}${files['pages/start/page.html']}`,
        'pages/start/page.component.ts': files['pages/start/page.component.ts'].replace(
          'export class Seite {',
          'export class Seite {\n  protected steht = signal(false);',
        ),
      });
      const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.befehl-frueh').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      const tested = { page, canvas: canvas() };
      const seen = {};
      for (const device of BOTH) {
        const box = await openPrototype(tested, device);
        seen[device] = await commandsIn(page, box);
        await shot(`${product.id}-${device}-commands`);
        const others = canvas().locator('.auftrag[open]');
        assert.equal(await others.count(), 0, `${device}: no dialog of another frame opens`);
        // The page keeps its state when only the size changes; each device starts anew here, as the tab did.
        await leavePrototype(tested);
      }
      t.diagnostic(`frame: ${JSON.stringify(seen)}`);
      assert.deepEqual(seen, Object.fromEntries(BOTH.map((device) => [device, wanted])));
      assert.deepEqual(errors, []);
    },
  );
