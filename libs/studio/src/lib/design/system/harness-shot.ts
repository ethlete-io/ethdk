import { DesignPreset } from '../design-config';
import { timedPhase } from '../phase-timing';
import { checkerScriptOf, markSlotsScriptOf, pixelBoxOf, TextAmbient, viewportOf } from '../shot';
import { awaitFonts, Browser, DRAW_TIMEOUT_MS } from '../thumb';
import { forcedSelectorOf } from '../force-interactions';
import { boxedMarkupScriptOf } from './dom-boxes';
import { CompareBoxes, compareBoxesIn, compareBoxesScriptOf } from './compare-boxes';
import {
  ForcedElement,
  forcedElementsOf,
  forcesInFramesOf,
  FrameLook,
  droppedPropsOf,
  HARNESS_HOST_SELECTOR,
  hostBoxScriptOf,
  openedByElementsOf,
  OVERLAY_PANES,
  PointerOpen,
} from './part-compare';
import { HarnessRefusedError, waitForHarnessHost } from './harness-host-wait';
import { watchAppErrorLines, watchSdkErrors } from './sdk-errors';
import { PANE_COUNT_TIMEOUT_MS, settledPanesOf } from './settled-panes';
import { FrozenAnimation, freezeAnimationsScriptOf } from './frozen-animations';
import { heldHoverTimersScript } from './hover-timers';

export class MissingPanesError extends Error {}

/** @internal The problem of a state whose app opened fewer overlay panes than its design draws. */
export const missingPanesProblemOf = (count: { drawn: number; opened: number }) =>
  `the design draws ${count.drawn} overlay pane${count.drawn === 1 ? '' : 's'}, the app opened ${count.opened} before its panes settled or ${PANE_COUNT_TIMEOUT_MS} ms passed`;

/**
 * How compare draws a part: a page at a product preset, the asked one or the first, with the harness host filling
 * its viewport; any other part fitted to its content.
 */
export const compareFrameOf = (options: {
  presets: Record<string, DesignPreset>;
  part: string;
  preset: string | null;
}): { preset: string | null; size: DesignPreset | null; layout: 'page' | null } | string => {
  const { presets, part } = options;

  if (!part.startsWith('pages/'))
    return options.preset === null
      ? { preset: null, size: null, layout: null }
      : `--preset applies to a pages part only, ${part} is fitted to its content`;

  const preset = options.preset ?? Object.keys(presets)[0] ?? '';
  const size = Object.keys(presets).includes(preset) ? presets[preset] : undefined;

  return size
    ? { preset, size, layout: 'page' }
    : `the product has no preset "${preset}" - its presets: ${Object.keys(presets).join(', ')}`;
};

const ROOM_PX = 1024;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class HarnessError extends Error {}

export class UndrivableError extends HarnessError {}

export class AppErrorsError extends Error {}

/** @internal The problem of a state whose harness page threw or logged errors that are not SDK errors. */
export const appErrorsProblemOf = (lines: readonly string[]) =>
  `the app logged an error: ${lines[0] ?? ''}${lines.length > 1 ? ` (and ${lines.length - 1} more)` : ''}`;

export class DroppedPropsError extends Error {}

export class LookMissError extends Error {}

export class AppFontError extends Error {}

const firstFamilyOf = (family: string) =>
  (family.split(',')[0] ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();

const APP_FONTS_SCRIPT = `(() => ({
  'body': getComputedStyle(document.body).fontFamily,
  'harness host': getComputedStyle(document.querySelector(${JSON.stringify(HARNESS_HOST_SELECTOR)})).fontFamily,
}))()`;

/** @internal The problem of a state whose app element renders in another first font family than the design frame root. */
export const appFontProblemOf = (options: { element: string; app: string; design: string }) =>
  `the app's ${options.element} renders in ${firstFamilyOf(options.app)}, but the design's root font is ${firstFamilyOf(options.design)} - compare draws the part in the design's font, so it cannot see this`;

/** @internal The first app element whose first font family differs from the design frame root's, or null. */
export const appFontMissOf = (options: { fonts: Record<string, string>; design: string }) => {
  const design = firstFamilyOf(options.design);
  const missed = Object.entries(options.fonts).find(([, app]) => firstFamilyOf(app) !== design);

  return missed ? { element: missed[0], app: missed[1], design: options.design } : null;
};

const STYLE_RULES_WALK = `const rules = [];
  const walk = (list) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule) rules.push(rule);
      if (rule.cssRules) walk(rule.cssRules);
    }
  };

  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules);
    } catch {}
  }`;

const STYLE_SELECTORS_SCRIPT = `(() => {
  ${STYLE_RULES_WALK}

  return rules.map((rule) => rule.selectorText);
})()`;

const forceStylesScriptOf = (changed: [number, string][]) => `(() => {
  ${STYLE_RULES_WALK}

  for (const [at, selector] of ${JSON.stringify(changed)}) if (rules[at]) rules[at].selectorText = selector;
})()`;

/** Rewrites the interaction pseudos of every style rule on `page`, so an element with `data-et-force` draws forced as in a design frame. */
const forceStylesOf = async (page: Page) => {
  const selectors = (await page.evaluate(STYLE_SELECTORS_SCRIPT)) as string[];
  const changed = selectors.flatMap((selector, at): [number, string][] => {
    const forced = forcedSelectorOf(selector);

    return forced === selector ? [] : [[at, forced]];
  });

  if (changed.length > 0) await page.evaluate(forceStylesScriptOf(changed));
};

const lookMissesScriptOf = (looks: FrameLook[]) => `(() => ${JSON.stringify(looks)}.filter(({ look, selector }) => {
  try {
    return !document.querySelector('.' + CSS.escape(look) + ' ' + selector);
  } catch {
    return false;
  }
}))()`;

/** @internal The problem of a state whose app draws no element a look of the design targets. */
export const lookMissProblemOf = ({ look, selector, part }: FrameLook) =>
  `the look "${look}" targets "${selector}" in ${part}, but no element inside the app's element with that look matches it`;

const MOUNTED_INPUTS_SCRIPT = `(() => {
  const mounted =
    document.querySelector('[data-design-harness-mounted]') ??
    document.querySelector(${JSON.stringify(HARNESS_HOST_SELECTOR)})?.firstElementChild;
  const ng = window.ng;

  if (!mounted || !ng?.getComponent || !ng.getDirectiveMetadata) return null;

  const component = ng.getComponent(mounted);
  const inputs = component ? ng.getDirectiveMetadata(component)?.inputs : null;

  return inputs ? Object.keys(inputs) : null;
})()`;

type Page = Awaited<ReturnType<Awaited<ReturnType<Browser['newContext']>>['newPage']>>;

const clickOpen = async (options: {
  page: Page;
  host: ReturnType<Page['locator']>;
  url: string;
  control: string;
  markup: string;
  timeout: number;
}) => {
  const { page, host, url, control, timeout } = options;
  const scratch = await page.context().newPage();
  let name: { label: string | null; text: string } | null;

  try {
    await scratch.setContent(options.markup);
    const trigger = scratch.locator(`[data-et-control=${JSON.stringify(control)}]`).first();

    name =
      (await trigger.count()) === 0
        ? null
        : {
            label: await trigger.getAttribute('aria-label'),
            text: ((await trigger.textContent()) ?? '').replace(/\s+/g, ' ').trim(),
          };
  } finally {
    await scratch.close();
  }

  if (name === null)
    throw new HarnessError(`the design picture has no [data-et-control="${control}"] trigger to click open`);

  const triggerIn = (scope: ReturnType<Page['locator']>) => {
    const triggers = scope.locator('[aria-expanded]');

    return name.label === null
      ? triggers.filter({ hasText: name.text })
      : triggers.and(scope.locator(`[aria-label=${JSON.stringify(name.label)}]`));
  };
  const trigger = triggerIn(host)
    .or(triggerIn(page.locator(OVERLAY_ROOTS)))
    .first();
  const named = name.label ?? name.text;

  await trigger.waitFor({ state: 'visible', timeout }).catch(() => {
    throw new HarnessError(
      `the harness page ${url} has no [aria-expanded] trigger named "${named}" to click control ${control} open`,
    );
  });
  await trigger.click({ timeout });
  await page.mouse.move(-1, -1);
  await trigger
    .and(page.locator('[aria-expanded="true"]'))
    .waitFor({ timeout })
    .catch(() => {
      throw new HarnessError(`a click on "${named}" in ${url} did not open control ${control}`);
    });
};

const OVERLAY_ROOTS = '.et-overlay-runtime-root, .cdk-overlay-container';

const MOUNTED_PART_SCRIPT = `[...document.querySelectorAll(${JSON.stringify(`${HARNESS_HOST_SELECTOR} *, .et-overlay-runtime-root *, .cdk-overlay-container *`)})].some((element) => [...element.getClientRects()].some(({ width, height }) => width > 0 && height > 0))`;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

/**
 * The number of overlay panes a design picture draws: each `<et-overlay-container>`, `.et-overlay-runtime-pane`,
 * `<et-menu>` and `<et-select-panel>` mock, as the app renders each of them in a pane of its own. A mock inside a
 * `hidden` element draws none, nor does one inside a framed drawing (a part root inside a `slot()` region): it is frame
 * content, which the app draws inside the frame, not in an overlay root.
 */
export const drawnPaneCountOf = (markup: string) => drawnPanesOf(markup).length;

const drawnPanesOf = (markup: string) => {
  const open: { tag: string; hidden: boolean; projected: boolean; inRegion: boolean; framed: boolean }[] = [];
  const panes: string[] = [];

  for (const [whole, closing, tag = '', attributes = ''] of markup.matchAll(/<(\/?)([a-zA-Z][\w-]*)(\s[^>]*)?>/g)) {
    if (closing) {
      const at = open.map((element) => element.tag).lastIndexOf(tag);

      if (at >= 0) open.length = at;

      continue;
    }

    const parent = open[open.length - 1];
    const hidden = !!parent?.hidden || /\shidden(?=[\s=/>]|$)/.test(attributes.replace(/"[^"]*"/g, '""'));
    const inRegion = !!parent?.projected || !!parent?.inRegion;
    const framed = !!parent?.framed || (inRegion && /\sdata-et-part="/.test(attributes));

    if (
      !hidden &&
      !framed &&
      (['et-overlay-container', 'et-menu', 'et-select-panel'].includes(tag) ||
        /\sclass="(?:[^"]*\s)?et-overlay-runtime-pane[\s"]/.test(attributes))
    )
      panes.push(attributes);

    if (!VOID_TAGS.has(tag.toLowerCase()) && !whole.endsWith('/>'))
      open.push({ tag, hidden, projected: /\sdata-et-projected="/.test(attributes), inRegion, framed });
  }

  return panes;
};

/**
 * The viewport the app opens a dialog part in: the size of its design `png`, when the design `markup` draws a dialog
 * pane at rest that neither a trigger click nor a hover opens, as the frame of such a design stands for the viewport.
 */
export const dialogFrameOf = (options: { markup: string; png: Buffer; open: unknown }): DesignPreset | null => {
  const { markup, png } = options;
  const dialog = drawnPanesOf(markup).some((attributes) => /\srole="(?:alert)?dialog"/.test(attributes));

  return dialog && !options.open && openedByElementsOf(markup).length === 0
    ? { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
    : null;
};

/** The app window for a state its design draws in a `viewports` window: the size of that picture, or null for any other state. */
export const windowFrameOf = (options: { viewports: unknown; state: string; png: Buffer }): DesignPreset | null => {
  const height = (options.viewports as Record<string, { height?: unknown } | undefined> | undefined)?.[options.state]
    ?.height;

  return typeof height === 'number' && height > 0
    ? { width: options.png.readUInt32BE(16), height: options.png.readUInt32BE(20) }
    : null;
};

const FORCED_POLL_MS = 50;

const RESIZE_SEEN_SCRIPT = `window.__etResized = false; addEventListener('resize', () => { window.__etResized = true; }, { once: true })`;

type HostBox = { x: number; y: number; width: number; height: number };

/**
 * The viewport a full-page screenshot of `box` would resize the page to while it captures, or null when `viewport`
 * already covers it.
 */
export const viewportCoveringOf = (options: { viewport: { width: number; height: number } | null; box: HostBox }) => {
  const { viewport, box } = options;

  if (!viewport) return null;

  const width = Math.max(viewport.width, Math.ceil(box.x + box.width));
  const height = Math.max(viewport.height, Math.ceil(box.y + box.height));

  return width === viewport.width && height === viewport.height ? null : { width, height };
};

const escapedForRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The one visible app element named as the design's `forced` element: by `aria-label`, else by role or tag and whole
 * text. It looks in the harness host first and in the overlay roots only when the host has none.
 */
const forcedTargetOf = async (options: {
  page: Page;
  host: ReturnType<Page['locator']>;
  forced: ForcedElement;
  url: string;
  timeout: number;
  opens?: boolean;
}) => {
  const { page, host, forced, url, timeout } = options;
  const { interaction, label, role, text } = forced;
  const doing = options.opens ? `open its overlay by ${interaction}` : `force ${interaction} on`;

  if (label === null && text === '')
    throw new UndrivableError(
      `the design ${options.opens ? `opens the overlay of a <${role}> by ${interaction}` : `forces ${interaction} on a <${role}>`} without an aria-label or text - compare cannot find it in the app`,
    );

  const named = label === null ? `the ${role} "${text}"` : `the aria-label "${label}"`;
  const matchesIn = (scope: ReturnType<Page['locator']>) =>
    (label === null
      ? scope
          .locator(`[role=${JSON.stringify(role)}]${/^[a-z][\w-]*$/i.test(role) ? `, ${role}:not([role])` : ''}`)
          .filter({
            hasText: new RegExp(`^\\s*${[...text.replace(/\s+/g, '')].map(escapedForRegExp).join('\\s*')}\\s*$`),
          })
      : scope.locator(`[aria-label=${JSON.stringify(label)}]`)
    ).filter({ visible: true });
  const deadline = Date.now() + timeout;

  for (;;) {
    for (const scope of [host, page.locator(OVERLAY_ROOTS)]) {
      const matches = matchesIn(scope);
      const count = await matches.count();

      if (count === 1) return matches;
      if (count > 1)
        throw new UndrivableError(`the harness page ${url} has ${count} elements with ${named} to ${doing}`);
    }

    if (Date.now() > deadline)
      throw new UndrivableError(`the harness page ${url} has no element with ${named} to ${doing}`);

    await page.waitForTimeout(FORCED_POLL_MS);
  }
};

type HarnessDrive = {
  browser: Browser;
  url: string;
  size?: DesignPreset | null;
  width?: number | null;
  forced?: ForcedElement[];
  /** Triggers whose overlay the design draws open at rest: each gets a mouse `pointerenter` without a real hover. */
  openedBy?: ForcedElement[];
  /** Draws the app's `data-et-force` elements forced, for a design that forces elements of framed drawings. */
  forcesInFrames?: boolean;
  /** Fails with the first look whose selector matches nothing inside the app's elements with that look. */
  looks?: FrameLook[];
  opened?: { control: string; markup: string };
  roomAbove?: boolean;
  panes?: number;
  frozen?: FrozenAnimation[];
  timeout?: number;
  /** The design frame root's text style, set on the host so a part that inherits its type draws in the design's, not the app body's. */
  ambient?: TextAmbient;
  /** Fails with the props the mounted component has no input for, but `designOnly`; skipped in a production build. */
  props?: { sent: unknown; designOnly: ReadonlySet<string> };
  /** Keeps the app's own page background behind the part instead of the compare checkerboard. */
  appBackdrop?: boolean;
  /** Records the steps of the shot as `<phase> load|prepare|drive|settle|screenshot` timing phases. */
  phase?: string;
  /** Draws every `slot()` region of the app as filled by the app, with `markSlotsScriptOf`. */
  markSlots?: boolean;
};

type DrivenHarness = {
  page: Page;
  host: ReturnType<Page['locator']>;
  room: boolean;
  timeout: number;
  step: <T>(name: string, run: () => Promise<T>) => Promise<T>;
  sdkErrors: ReturnType<typeof watchSdkErrors>;
  appErrors: ReturnType<typeof watchAppErrorLines>;
  forcedTargets: { interaction: string; element: ReturnType<Page['locator']> }[];
};

const drivenHarnessOf = async <T>(options: HarnessDrive, use: (driven: DrivenHarness) => Promise<T>) => {
  const { browser, url } = options;
  const step = <T>(name: string, run: () => Promise<T>) =>
    options.phase ? timedPhase(`${options.phase} ${name}`, run) : run();
  const timeout = options.timeout ?? DRAW_TIMEOUT_MS;
  const room = !options.size && !!options.roomAbove;
  const width = options.size ? null : (options.width ?? null);
  const viewport = { ...viewportOf(options.size ?? null), ...(width ? { width } : {}) };
  const context = await step('context', () =>
    browser.newContext({
      viewport: room ? { width: viewport.width + ROOM_PX, height: viewport.height + ROOM_PX } : viewport,
      deviceScaleFactor: 1,
    }),
  );

  try {
    const page = await context.newPage();
    const sdkErrors = watchSdkErrors(page);
    const appErrors = watchAppErrorLines(page);
    const host = page.locator(HARNESS_HOST_SELECTOR).first();

    if ((options.forced?.length ?? 0) > 0 && (options.panes ?? 0) === 0)
      await page.addInitScript(heldHoverTimersScript);

    await step('load', async () => {
      await page.goto(url, { timeout }).catch((error: unknown) => {
        throw new HarnessError(`the harness page ${url} did not load: ${messageOf(error).split('\n')[0] ?? ''}`);
      });

      await waitForHarnessHost(page, timeout).catch((error: unknown) => {
        if (error instanceof HarnessRefusedError) throw new HarnessError(error.message);

        throw new HarnessError(
          `the harness page ${url} showed no ${HARNESS_HOST_SELECTOR} element within ${timeout} ms - does the app serve the design harness route?`,
        );
      });

      await page.waitForFunction(MOUNTED_PART_SCRIPT, undefined, { timeout }).catch(() => {
        throw new HarnessError(
          `the harness page ${url} mounted no part that renders into ${HARNESS_HOST_SELECTOR} within ${timeout} ms`,
        );
      });
    }).catch((error: unknown) => {
      const lines = appErrors();

      throw lines.length > 0 ? new AppErrorsError(appErrorsProblemOf(lines)) : error;
    });

    if (width)
      await page.evaluate(
        `document.querySelector(${JSON.stringify(HARNESS_HOST_SELECTOR)}).style.width = '${width}px'`,
      );

    if (options.ambient) {
      const fonts = (await page.evaluate(APP_FONTS_SCRIPT)) as Record<string, string>;
      const missed = appFontMissOf({ fonts, design: options.ambient.fontFamily });

      if (missed) throw new AppFontError(appFontProblemOf(missed));
    }

    if (options.ambient)
      await page.evaluate(
        `Object.assign(document.querySelector(${JSON.stringify(HARNESS_HOST_SELECTOR)}).style, ${JSON.stringify(options.ambient)})`,
      );

    await step('fonts', () => awaitFonts(page));

    if (options.props) {
      const inputs = (await page.evaluate(MOUNTED_INPUTS_SCRIPT)) as string[] | null;
      const dropped = inputs ? droppedPropsOf({ props: options.props.sent, inputs, ...options.props }) : [];

      if (dropped.length > 0)
        throw new DroppedPropsError(
          `the design prop${dropped.length > 1 ? 's' : ''} ${dropped.join(', ')} ${dropped.length > 1 ? 'have' : 'has'} no input on the app component - the harness drops ${dropped.length > 1 ? 'them' : 'it'}, so compare cannot check this state`,
        );
    }

    if (room) await page.evaluate(`document.documentElement.style.padding = '${ROOM_PX}px 0 0 ${ROOM_PX}px'`);

    await page.mouse.move(-1, -1);

    const { opened } = options;

    if (opened) await step('open', () => clickOpen({ page, host, url, timeout, ...opened }));

    const forcedTargets: DrivenHarness['forcedTargets'] = [];

    for (const forced of options.forced ?? []) {
      const { interaction } = forced;
      const element = await forcedTargetOf({ page, host, forced, url, timeout });

      forcedTargets.push({ interaction, element });

      if (interaction === 'hover') await element.hover({ timeout });
      else if (interaction === 'active') {
        await element.hover({ timeout });
        await page.mouse.down();
      } else if (interaction === 'focus-visible') {
        await page.keyboard.press('Shift');
        await element.focus({ timeout });
      } else
        throw new UndrivableError(`compare cannot force ${interaction} on "${forced.label ?? forced.text}" in the app`);
    }

    for (const opener of options.openedBy ?? []) {
      if (opener.interaction !== 'hover')
        throw new UndrivableError(
          `compare cannot open the overlay of "${opener.label ?? opener.text}" by ${opener.interaction} in the app - data-et-opened-by takes hover`,
        );

      const element = await forcedTargetOf({ page, host, forced: opener, url, timeout, opens: true });

      await element.dispatchEvent('pointerenter', { pointerType: 'mouse' });
    }

    const panes = options.panes ?? 0;
    const { settled, opened: openedPanes } = await step('settle', () =>
      settledPanesOf({
        page,
        count: panes,
        timeout,
        hovered: (options.openedBy?.length ?? 0) + (options.forced?.length ?? 0) > 0,
      }),
    );

    if (!settled)
      throw new HarnessError(`the harness page ${url} did not settle its overlay panes within ${timeout} ms`);

    if (openedPanes !== null) throw new MissingPanesError(missingPanesProblemOf({ drawn: panes, opened: openedPanes }));

    if (options.frozen?.length) await page.evaluate(freezeAnimationsScriptOf(options.frozen));

    if (options.looks?.length) {
      const [missed] = (await page.evaluate(lookMissesScriptOf(options.looks))) as FrameLook[];

      if (missed) throw new LookMissError(lookMissProblemOf(missed));
    }

    if (options.forcesInFrames) await forceStylesOf(page);

    if (options.markSlots) await page.evaluate(markSlotsScriptOf());

    return await use({ page, host, room, timeout, step, sdkErrors, appErrors, forcedTargets });
  } finally {
    await context.close();
  }
};

/**
 * A PNG of the harness host element at `url`, in the viewport of `size` at device scale 1, or without `size` fitted
 * as a design frame fits its root, with its overflowing positioned descendants and rounded to whole pixels, with the
 * pointer off the page, after a pointer click on the app trigger of the design `markup`'s `[data-et-control]` named
 * `opened`, and with each `forced` element hovered, pressed or keyboard-focused as the design picture forces it.
 * For a state without overlay panes, a timer the forced hover starts never fires, so no delayed tooltip opens.
 * With `roomAbove`, for a design picture drawn above its part root, the fitted host gets room above and before it, so
 * an overlay that opens above neither flips below nor shifts off the viewport edge, and the shot grows up as well.
 * Without `size`, a `width` sets the viewport and the host to that width, as a design frame draws a part with `widths`.
 */
export const harnessShotOf = (options: HarnessDrive) => boxedHarnessShotOf(options).then(({ png }) => png);

const APP_BOXES_SCRIPT = compareBoxesScriptOf({
  root: `document.querySelector(${JSON.stringify(HARNESS_HOST_SELECTOR)})`,
  panes: OVERLAY_PANES,
});

/**
 * `harnessShotOf` with the harness host and each open overlay pane in the picture, for a fitted host; a host shot at
 * a `size` without panes has none.
 */
export const boxedHarnessShotOf = (options: HarnessDrive): Promise<{ png: Buffer; boxes: CompareBoxes | null }> =>
  drivenHarnessOf(options, async ({ page, host, room, timeout, step, sdkErrors, appErrors, forcedTargets }) => {
    const { url } = options;

    if (options.size && (await page.locator(OVERLAY_PANES).count()) === 0) {
      const hostBox = await host.evaluate((element) => {
        const { x, y } = element.getBoundingClientRect();

        return { x: Math.round(x + scrollX), y: Math.round(y + scrollY) };
      });

      if (!options.appBackdrop) await page.evaluate(checkerScriptOf(hostBox));

      const png = await step('screenshot', () => host.screenshot({ type: 'png', animations: 'disabled', timeout }));

      const sdkProblem = sdkErrors(`the harness page ${url}`);

      if (sdkProblem) throw new HarnessError(sdkProblem);

      const appLines = appErrors();

      if (appLines.length > 0) throw new AppErrorsError(appErrorsProblemOf(appLines));

      return { png, boxes: null };
    }

    // Waits for a stable host as an element screenshot does; without it an overlay a click opened is not drawn yet.
    await step('stable', () => host.scrollIntoViewIfNeeded({ timeout }));

    const boxNow = async () => pixelBoxOf((await page.evaluate(hostBoxScriptOf({ up: room }))) as HostBox);
    let clip = await boxNow();
    const covering = viewportCoveringOf({ viewport: page.viewportSize(), box: clip });

    if (covering) {
      await step('cover', async () => {
        await page.evaluate(RESIZE_SEEN_SCRIPT);
        await page.setViewportSize(covering);
        await page.evaluate('scrollTo(0, 0)');
        // The page gets the resize only at its next frame: frames counted before that pass before any pane re-places.
        await page.waitForFunction('window.__etResized', undefined, { timeout, polling: 'raf' }).catch(() => undefined);
        await page.evaluate('window.__etSettledFrames = 0');

        // The resize and scroll move the page under a resting pointer, so a hover or press forced before it lands
        // elsewhere and a pane it opened closes; the panes are counted only after the pointer is back.
        for (const { interaction, element } of forcedTargets)
          if (interaction === 'hover' || interaction === 'active') await element.hover({ timeout });

        const { settled, opened } = await settledPanesOf({
          page,
          count: options.panes ?? 0,
          timeout,
          hovered: forcedTargets.length > 0,
        });

        if (!settled)
          throw new HarnessError(`the harness page ${url} did not settle its overlay panes within ${timeout} ms`);

        if (opened !== null) throw new MissingPanesError(missingPanesProblemOf({ drawn: options.panes ?? 0, opened }));
      });
      clip = await boxNow();
    }

    const boxes = options.size ? null : compareBoxesIn(await page.evaluate(APP_BOXES_SCRIPT), clip);

    if (!options.appBackdrop) await page.evaluate(checkerScriptOf(clip));

    const png = await step('screenshot', () =>
      page.screenshot({
        type: 'png',
        fullPage: true,
        animations: 'disabled',
        clip,
        timeout,
      }),
    );

    const sdkProblem = sdkErrors(`the harness page ${url}`);

    if (sdkProblem) throw new HarnessError(sdkProblem);

    const appLines = appErrors();

    if (appLines.length > 0) throw new AppErrorsError(appErrorsProblemOf(appLines));

    return { png, boxes };
  });

/**
 * The boxed markup of the harness host at `url`, driven into a state as `harnessShotOf` drives it for a shot, followed by
 * the open overlay panes; each element `forced` drives carries its interaction in `data-et-forced`.
 */
export const harnessDomOf = (options: HarnessDrive) =>
  drivenHarnessOf(options, async ({ page, forcedTargets }) => {
    for (const { interaction, element } of forcedTargets)
      await element.evaluate((node, value) => {
        (node as HTMLElement).dataset['etForced'] = value;
      }, interaction);

    const markup = (await page.evaluate(
      boxedMarkupScriptOf(HARNESS_HOST_SELECTOR, { which: 'outer', also: OVERLAY_PANES }),
    )) as string | null;

    if (markup === null)
      throw new HarnessError(`the harness page ${options.url} showed no ${HARNESS_HOST_SELECTOR} element`);

    return markup;
  });

/** The forced interactions the harness drives: compare cannot reach a design state that forces another one. */
export const DRIVEN_INTERACTIONS: readonly string[] = ['hover', 'active', 'focus-visible'];

/** The props compare sends the harness for `state`: those of the state a click opens it from, else its own. */
export const harnessPropsOf = (options: {
  states: Record<string, unknown>;
  state: string;
  open: PointerOpen | undefined;
}) => {
  const { states, state, open } = options;

  return open?.props ?? states[open?.from ?? state];
};

/** The forces, hover opens, overlay pane count and trigger click that drive the app harness into the state a design `markup` draws. */
export const harnessDriveOf = (options: { markup: string; open: PointerOpen | undefined }) => {
  const { markup, open } = options;
  const openedBy = openedByElementsOf(markup);

  return {
    forced: forcedElementsOf(markup),
    ...(openedBy.length > 0 ? { openedBy } : {}),
    ...(forcesInFramesOf(markup) ? { forcesInFrames: true } : {}),
    panes: drawnPaneCountOf(markup),
    ...(open ? { opened: { control: open.control, markup } } : {}),
  };
};
