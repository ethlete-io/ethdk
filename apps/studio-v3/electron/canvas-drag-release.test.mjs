import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { namedSplitOf } from './fixtures/named-split.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { splitOf } from './split-start-page.mjs';

const SLIDES = Array.from({ length: 12 }, (_, index) => index);

const filesOf = async ({ name, section }) => {
  const read = (ext) =>
    readFile(
      new URL(`./fixtures/split-pages/${name}/pages/start/layouts-round-1/seite.${ext}`, import.meta.url),
      'utf8',
    );
  const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(read));
  const { files } = namedSplitOf(splitOf({ html, css, source }));
  const dir = `elements/${section}/${section}`;

  return {
    ...files,
    [`${dir}.html`]: `
      <et-scrollable class="zug" etScrollableDrag itemSize="auto">
        ${SLIDES.map((index) => `<div class="feld">${index}</div>`).join('')}
      </et-scrollable>
      <et-carousel class="folge" itemSize="auto">
        <ng-template [etCarouselSlide]="[${SLIDES}]" let-one><div class="feld">{{ one }}</div></ng-template>
      </et-carousel>`,
    [`${dir}.css`]: `
      :host { display: grid; gap: 24px; padding: 24px; }
      :host > * { min-width: 0; }
      .feld { width: 420px; height: 260px; background: rgb(20 90 160); color: white; }`,
  };
};

const middleOf = ({ x, y, width, height }) => [x + width / 2, y + height / 2];

for (const fixture of PICKS.slice(1)) {
  test(`${fixture.name}: a drag that leaves the prototype ends on release`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, await filesOf(fixture));
    const drawn = canvas().locator('[data-frame-box="page:desktop"]');
    const drawnSection = drawn.locator(`[data-section="${fixture.section}"]`);
    await drawnSection.locator('.folge .feld').first().waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await waitFor(async () => {
      const before = await drawnSection.boundingBox();
      await page.waitForTimeout(500);

      return JSON.stringify(before) === JSON.stringify(await drawnSection.boundingBox());
    }, 'the canvas stands');

    const marks = () => drawn.locator('.outline-4').count();
    await page.mouse.click(...middleOf(await drawnSection.boundingBox()));
    const marksBefore = await waitFor(marks, 'the click marks the section');
    const box = await openPrototype({ page, canvas: canvas() });
    const section = box.locator(`[data-section="${fixture.section}"]`);
    await section.scrollIntoViewIfNeeded();
    const view = await page.locator('et-canvas iframe').boundingBox();
    const chat = await page.locator('et-chat-panel').boundingBox();
    await canvas().evaluate(() => {
      window.ends = [];
      for (const type of ['pointerup', 'pointercancel', 'mouseup'])
        document.addEventListener(type, () => window.ends.push(type));
    });
    const endsOf = () => canvas().evaluate(() => window.ends.splice(0));

    const frame = await box.boundingBox();
    assert.ok(frame.x - 12 > view.x, 'there is canvas beside the frame');
    const outside = [frame.x - 12, frame.y + 40];
    const overChat = middleOf(chat);
    const ways = {
      canvas: { end: outside, steps: 6, ends: ['pointerup', 'mouseup'] },
      // CDP gives each event to the document under the pointer: unlike a real mouse, the canvas never sees this release.
      chat: { end: overChat, steps: 6, ends: [] },
    };

    for (const part of ['zug', 'folge']) {
      const track = section.locator(`.${part}`);
      const left = () =>
        track.evaluate((element) => Math.max(...[...element.querySelectorAll('*')].map((one) => one.scrollLeft)));
      const settled = () =>
        waitFor(async () => {
          const before = await left();
          await page.waitForTimeout(400);

          return before === (await left()) ? { left: before } : null;
        }, `${part} stands still`);

      for (const [where, { end, steps, ends }] of Object.entries(ways)) {
        const at = await track.boundingBox();
        const y = at.y + at.height / 2;
        const from = at.x + at.width * 0.8;
        const start = await settled();
        await page.mouse.move(from, y);
        await page.mouse.down();
        await page.mouse.move(from - at.width * 0.3, y, { steps: 6 });
        await waitFor(async () => (await left()) > start.left + 20, `${part} follows the drag`, 5_000);
        await endsOf();
        await page.mouse.move(...end, { steps });
        await page.mouse.up();
        const released = await settled();
        assert.deepEqual(await endsOf(), ends, `${part}: what the page sees of the release over the ${where}`);
        const seen = [];
        for (const x of [at.x + at.width * 0.2, frame.x - 12, at.x + at.width * 0.5]) {
          await page.mouse.move(x, y, { steps: 4 });
          seen.push((await settled()).left);
        }
        // A carousel goes to its slide when the drag ends, which for an unseen release is on the way back.
        const rest = ends.length ? released.left : seen[0];
        assert.deepEqual(seen, [rest, rest, rest], `${part}, released over the ${where}`);
        assert.deepEqual(await endsOf(), ends.length ? [] : ['pointercancel', 'mouseup'], `${part}: one end per drag`);
        assert.equal(await box.count(), 1, `${part}: the release over the ${where} keeps the prototype open`);
        assert.equal(await marks(), marksBefore, `${part}: the release over the ${where} selects nothing`);
      }
    }
    await shot(`g34-${fixture.name}`);

    const target = middleOf(await section.locator('.zug').boundingBox());
    await page.mouse.move(...target);
    await canvas().evaluate(() => {
      window.reached = [];
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
        document.addEventListener(type, () => window.reached.push(type), { capture: true });
    });
    await page.mouse.move(...outside);
    await page.mouse.down();
    await page.mouse.move(...target, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.deepEqual(await canvas().evaluate(() => window.reached), [], 'a press from outside stays with Studio');
  });
}
