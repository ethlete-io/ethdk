import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export type LayoutBox = { display: string; top: number; height: number; children: LayoutBox[] };

export type LayoutTicks = { from: number; to: number; ticks: number[] };

export type LayoutTicksTarget = { part: string } | { sketch: string; direction: string };

export type LayoutTicksMode = 'page' | 'container';

type RunningStudio = { url: string; pid: number };

export const SWEEP_FROM = 320;
export const SWEEP_TO = 1920;
const COARSE_STEP = 32;
const CONTAINER_VIEWPORT = { width: 2400, height: 1600 };
const PAGE_VIEWPORT_HEIGHT = 900;
const RENDER_TIMEOUT = 60000;
const UNSCALED_FRAMES = ':has([data-sk-frame]) { scale: none !important; }';

const rowCountsOf = (children: LayoutBox[]) => {
  const rows: number[] = [];
  let rowBottom = Number.NEGATIVE_INFINITY;

  for (const child of children) {
    if (child.display === 'none' || child.height <= 0) continue;
    if (!rows.length || child.top >= rowBottom - 0.5) {
      rows.push(1);
      rowBottom = child.top + child.height;
    } else {
      rows.push((rows.pop() ?? 0) + 1);
      rowBottom = Math.max(rowBottom, child.top + child.height);
    }
  }

  return rows;
};

/**
 * The layout of a rendered tree without its sizes: each box's display and how its children fall into rows. It stays
 * the same while a layout only grows, and changes when columns, wrapping or display change.
 */
export const layoutSignatureOf = (boxes: LayoutBox[]): string =>
  boxes
    .map((box) =>
      box.display === 'none'
        ? 'none'
        : `${box.display}[${rowCountsOf(box.children).join(',')}](${layoutSignatureOf(box.children)})`,
    )
    .join(';');

/**
 * The widths in `from..to` where `signatureAt` changes: the smallest width that shows the new signature. Samples every
 * `step` px, then bisects each change to 1 px.
 */
export const ticksOf = async (
  signatureAt: (width: number) => Promise<string>,
  from = SWEEP_FROM,
  to = SWEEP_TO,
  step = COARSE_STEP,
): Promise<number[]> => {
  const ticks: number[] = [];
  let low = from;
  let lowSignature = await signatureAt(from);

  while (low < to) {
    const high = Math.min(low + step, to);
    const highSignature = await signatureAt(high);

    if (highSignature === lowSignature) {
      low = high;
      continue;
    }

    let same = low;
    let changed = high;
    while (changed - same > 1) {
      const middle = Math.floor((same + changed) / 2);
      if ((await signatureAt(middle)) === lowSignature) same = middle;
      else changed = middle;
    }

    ticks.push(changed);
    low = changed;
    lowSignature = changed === high ? highSignature : await signatureAt(changed);
  }

  return ticks;
};

const runningStudioOf = (designRoot: string): RunningStudio | null => {
  const hash = createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16);

  try {
    const running = JSON.parse(
      readFileSync(join(tmpdir(), 'studio-v2-servers', `${hash}.json`), 'utf8'),
    ) as RunningStudio;
    process.kill(running.pid, 0);
    return running;
  } catch {
    return null;
  }
};

const addressOf = (product: string, target: LayoutTicksTarget) =>
  'part' in target
    ? {
        hash: `${product}:${target.part}`,
        frame: [target.part, target.part.replaceAll('/', ':')]
          .map((key) => `[data-sk-frame][data-sk-sketch="${product}:${key}"]`)
          .join(', '),
        pick: 'first' as const,
      }
    : {
        hash: `${product}/${target.sketch}`,
        frame: `:is(section[data-round], section[data-page-review]) et-direction-cell[data-direction="${target.direction}"]:not([data-change-before]) [data-sk-frame]`,
        pick: 'last' as const,
      };

/**
 * Measures where the layout of a merged part (its first case when it has cases) or a sketch direction changes between 320 and 1920 px, in the running
 * Studio for `designRoot`. `page` sweeps the window and the frame together, `container` sweeps only the frame the part
 * sits in at a fixed window width. Null when Studio does not run or cannot render the target.
 */
export const layoutTicksOf = async (
  designRoot: string,
  product: string,
  target: LayoutTicksTarget,
  mode: LayoutTicksMode,
): Promise<LayoutTicks | null> => {
  const running = runningStudioOf(designRoot);
  if (!running) return null;

  const address = addressOf(product, target);
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({ viewport: CONTAINER_VIEWPORT, locale: 'de-DE' });
    await page.goto(`${running.url}/#${encodeURIComponent(address.hash)}`);
    const frame = page.locator(address.frame)[address.pick]();
    await frame.locator('[data-direction-root] > :not(style)').first().waitFor({ timeout: RENDER_TIMEOUT });
    await page.evaluate('document.fonts.ready');
    await page.addStyleTag({ content: UNSCALED_FRAMES });

    const signatureAt = async (width: number) => {
      if (mode === 'page') await page.setViewportSize({ width, height: PAGE_VIEWPORT_HEIGHT });
      const boxes = await frame.evaluate((element, slotWidth) => {
        element.setAttribute('style', `width: ${slotWidth}px; container-type: inline-size`);
        const view = element.ownerDocument.defaultView;
        const root = element.querySelector('[data-direction-root]');
        if (!view || !root) return [];

        const skipped = new Set(['STYLE', 'SCRIPT', 'TEMPLATE', 'LINK']);
        type DomBox = Element & {
          tagName: string;
          children: ArrayLike<DomBox>;
          getBoundingClientRect: () => { top: number; height: number };
        };
        const boxesOf = (parent: DomBox): LayoutBox[] =>
          Array.from(parent.children)
            .filter((child) => !skipped.has(child.tagName))
            .flatMap((child) => {
              const { display } = view.getComputedStyle(child);
              if (display === 'contents' || display === 'inline') return boxesOf(child);
              const rect = child.getBoundingClientRect();

              return [{ display, top: rect.top, height: rect.height, children: boxesOf(child) }];
            });

        return boxesOf(root as DomBox);
      }, width);

      return layoutSignatureOf(boxes);
    };

    await signatureAt(SWEEP_FROM);
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');

    return { from: SWEEP_FROM, to: SWEEP_TO, ticks: await ticksOf(signatureAt) };
  } catch {
    return null;
  } finally {
    await browser.close();
  }
};
