import { Page } from 'playwright';

const FAMILY_PROBES = [
  ['standard', ''],
  ['fixed', 'monospace'],
  ['serif', 'serif'],
  ['sansSerif', 'sans-serif'],
  ['cursive', 'cursive'],
  ['fantasy', 'fantasy'],
  ['math', 'math'],
] as const;

const PROBE_ATTRIBUTE = 'data-et-font-probe';

const probeScriptOf = () => `(() => {
  for (const [key, family] of ${JSON.stringify(FAMILY_PROBES)}) {
    const element = document.createElement('span');

    element.setAttribute('${PROBE_ATTRIBUTE}', key);
    element.textContent = 'Hamburgefonstiv';
    element.style.cssText = 'all: initial !important; font-family: ' + (family || 'initial') + ' !important; font-size: 16px !important; position: fixed !important; top: 0 !important;';
    document.documentElement.append(element);
    element.getBoundingClientRect();
  }
})()`;

const PROBE_REMOVE_SCRIPT = `document.querySelectorAll('[${PROBE_ATTRIBUTE}]').forEach((element) => element.remove())`;

const genericFamiliesOf = async (page: Page) => {
  await page.evaluate(probeScriptOf());

  const session = await page.context().newCDPSession(page);
  const families: Record<string, string> = {};

  try {
    await session.send('DOM.enable');
    await session.send('CSS.enable');

    const { root } = await session.send('DOM.getDocument');

    for (const [key] of FAMILY_PROBES) {
      const { nodeId } = await session.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: `[${PROBE_ATTRIBUTE}="${key}"]`,
      });
      const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
      const name = fonts?.[0]?.familyName;

      if (name) families[key] = name;
    }
  } finally {
    await session.detach().catch(() => undefined);
    await page.evaluate(PROBE_REMOVE_SCRIPT);
  }

  return families;
};

const familiesByPage = new WeakMap<Page, Promise<Record<string, string>>>();

const restoreFamilies = async (page: Page, families: Record<string, string>) => {
  if (!Object.keys(families).length) return;

  const session = await page.context().newCDPSession(page);

  try {
    await session.send('Page.setFontFamilies', { fontFamilies: families });
  } finally {
    await session.detach().catch(() => undefined);
  }
};

/**
 * Takes a full-page screenshot and restores the page's generic font families afterwards.
 * Workaround: `captureBeyondViewport` makes Chromium re-send the page's web preferences, which drops the renderer's
 * generic families, so `monospace` draws in another font for the rest of the page and a warm page that switches states
 * draws by its history. The re-send wipes `Page.setFontFamilies` too, so it runs after every shot.
 */
export const fullPageShot = async (page: Page, options: Parameters<Page['screenshot']>[0] & { fullPage: true }) => {
  let pending = familiesByPage.get(page);

  if (!pending) {
    pending = genericFamiliesOf(page).catch(() => ({}));
    familiesByPage.set(page, pending);
  }

  const families = await pending;

  try {
    return await page.screenshot(options);
  } finally {
    await restoreFamilies(page, families).catch(() => undefined);
  }
};
