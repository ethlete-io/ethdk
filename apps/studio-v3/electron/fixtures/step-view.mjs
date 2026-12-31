import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitFor } from './canvas-app.mjs';
import { writeSectionPick } from './section-pick.mjs';

export const SHOTS = process.env.STEP_SHOTS;

export const filesOf = async (t, one, { named = false } = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-step-view-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeSectionPick(dir, one, { replaces: true, named });
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1))
    .filter((path) =>
      /^(?:elements|components|data)\/|^pages\/start\/(?:page\.|[^/]+-round-1\/(?!.*seite\.))|^parts\.json$/u.test(
        path,
      ),
    );

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(dir, path), 'utf8')])),
  );
};

export const studioOn = (page, shot) => {
  const bar = page.locator('[data-canvas-header]');
  const [undo, redo] = ['Rückgängig', 'Wiederholen'].map((name) => bar.getByRole('button', { name, exact: true }));
  const read = () =>
    page.evaluate(() => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const { clientHeight } = canvas.viewport().nativeElement;
      const [scale, tx, ty] = [canvas.scale(), canvas.tx(), canvas.ty()];
      const shown = canvas
        .layout()
        .frames.filter(({ y, h }) => ty + (y + h) * scale > 0 && ty + y * scale < clientHeight)
        .map(({ id }) => id);
      const isOpen = canvas.layout().frames.some(({ id }) => id.startsWith('section:'));

      return { isOpen, view: [scale, tx, ty].map((value) => Math.round(value * 1000) / 1000), shown };
    });
  /** The view once it stood still for a second. */
  const settled = async (name) => {
    let last = '';
    let since = Date.now();
    const seen = await waitFor(async () => {
      const now = await read();
      if (JSON.stringify(now) !== last) [last, since] = [JSON.stringify(now), Date.now()];

      return Date.now() - since > 1_500 ? now : null;
    }, `the view stands still after ${name}`);
    await shot(page, name);

    return seen;
  };
  /** Clicks `button` and waits until the round is there, or gone. */
  const step = async (button, name) => {
    const { isOpen } = await read();
    await waitFor(() => button.isEnabled(), name);
    await button.click();
    await waitFor(async () => (await read()).isOpen !== isOpen, `${name} changes the round`, 30_000);

    return settled(name);
  };
  const wheel = async ({ x = 0, y = 0 }) => {
    const { x: left, y: top, width } = await page.locator('et-canvas').boundingBox();
    await page.mouse.move(left + width / 2, top + 20);
    await page.mouse.wheel(x, y);
  };

  /** Where the page shows `section` in the viewport: whether a part one can see is there, whether all of it is, and on which device. */
  const readSection = (section) =>
    page.evaluate(async (id) => {
      const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
      const view = canvas.viewport().nativeElement.getBoundingClientRect();
      const offset = canvas.canvasOffset();
      const rects = await new Promise((done) =>
        canvas
          .bridge()
          .sectionRectsOf$(id)
          .subscribe({ next: done, complete: () => done(null) }),
      );
      if (!rects) return null;
      const pages = canvas.layout().frames.filter(({ variant }) => !variant);
      const boxes = rects.flatMap((rect) => {
        const frame = pages.find((one) => one.id === rect.frameId);
        if (!frame) return [];
        const top = rect.top + offset.top - view.top;
        const bottom = rect.bottom + offset.top - view.top;
        const [left, right] = [rect.left + offset.left, rect.right + offset.left];
        const isBeside = right <= view.left || left >= view.right;
        const shown = isBeside ? 0 : Math.min(bottom, view.height) - Math.max(top, 0);

        return [{ device: frame.device, top, bottom, shown, height: view.height }];
      });
      const seen = boxes.filter(({ top, bottom, shown, height }) => shown >= Math.min(bottom - top, height / 4) - 1);

      return {
        isSeen: seen.length > 0,
        devices: seen.map(({ device }) => device),
        isWhole: seen.some(({ top, bottom, shown, height }) => shown >= Math.min(bottom - top, height * 0.6) - 1),
        boxes,
      };
    }, section);
  /** Asks again when Studio's own question took the place of this one: that ends without an answer. */
  const sectionSeen = (section) => waitFor(() => readSection(section), `the canvas tells where ${section} is`);

  return { undo, redo, read, settled, step, wheel, sectionSeen };
};

export const roundIn = ({ shown }) => shown.some((id) => id.startsWith('section:'));
export const pageIn = ({ shown }) => shown.some((id) => id.startsWith('page:'));

export const BESIDE = {
  lagerleitstand: { id: 'einzelheit', name: 'Einzelheit', words: ['Auftrag {{', 'Bestellung {{'], css: '' },
  tischlerei: {
    id: 'anfrage',
    name: 'Anfrage',
    words: ['Deine Anfrage', 'Schreib uns'],
    css: '@media (min-width: 1000px) { [data-section="anfrage"] { box-sizing: border-box; width: 30%; margin-left: 70%; } }',
  },
};
