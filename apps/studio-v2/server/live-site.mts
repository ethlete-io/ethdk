import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { writeFileMaking } from './sketch-actions.mts';

export type LiveBlockKind =
  'header' | 'navigation' | 'section' | 'aside' | 'form' | 'embed' | 'dialog' | 'overlay' | 'footer';

export type LiveBlockAnswer = { part: string } | { open: string };

export type LiveBlock = {
  id: string;
  kind: LiveBlockKind;
  label: string;
  text: string;
  pages: string[];
  answer?: LiveBlockAnswer;
};

export type LiveSite = { url: string; scannedAt: string; pages: string[]; blocks: LiveBlock[] };

export type ScannedBlock = { kind: LiveBlockKind; label: string; text: string };

const LAYERS = ['foundations', 'components', 'elements', 'pages'];

export const liveSiteFileOf = (designRoot: string, product: string) => join(designRoot, product, 'live-site.json');

export const liveSiteOf = (designRoot: string, product: string): LiveSite | null => {
  const file = liveSiteFileOf(designRoot, product);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as LiveSite) : null;
};

const slugOf = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .split('-')
    .slice(0, 4)
    .join('-');

/**
 * Merges the blocks scanned on each page of a live site into one list: a block that appears on several pages (a header,
 * a cookie banner) is listed once with every page it is on. An answer given to a block of `previous` stays on the block
 * with the same id.
 */
export const liveSiteFromScan = (
  url: string,
  scanned: readonly { page: string; blocks: readonly ScannedBlock[] }[],
  previous: LiveSite | null,
  scannedAt = new Date().toISOString(),
): LiveSite => {
  const byKey = new Map<string, LiveBlock>();
  const usedIds = new Set<string>();
  for (const { page, blocks } of scanned)
    for (const { kind, label, text } of blocks) {
      const key = `${kind}\n${label}`;
      const known = byKey.get(key);
      if (known) {
        if (!known.pages.includes(page)) known.pages.push(page);
        continue;
      }
      const base = [kind, slugOf(label)].filter(Boolean).join('-');
      let id = base;
      for (let index = 2; usedIds.has(id); index++) id = `${base}-${index}`;
      usedIds.add(id);
      byKey.set(key, { id, kind, label, text, pages: [page] });
    }
  const answers = new Map((previous?.blocks ?? []).flatMap(({ id, answer }) => (answer ? [[id, answer]] : [])));
  const blocks = [...byKey.values()].map((block) => {
    const answer = answers.get(block.id);
    return answer ? { ...block, answer } : block;
  });
  return { url, scannedAt, pages: scanned.map(({ page }) => page), blocks };
};

export const writeLiveSite = (designRoot: string, product: string, site: LiveSite) =>
  writeFileMaking(liveSiteFileOf(designRoot, product), `${JSON.stringify(site, null, 2)}\n`);

/**
 * Records how the draft answers one block of the live site: the part that draws it (`<layer>/<name>`, merged or still
 * planned) or an open point for the user. Throws for an unknown block id or a malformed part.
 */
export const answerLiveBlock = (site: LiveSite, id: string, answer: LiveBlockAnswer): LiveSite => {
  if (!site.blocks.some((block) => block.id === id))
    throw new Error(`The live site has no block ${id}. Blocks: ${site.blocks.map((block) => block.id).join(', ')}.`);
  if ('part' in answer) {
    const [layer = '', name = '', ...rest] = answer.part.split('/');
    if (!LAYERS.includes(layer) || !/^[\w.-]+$/u.test(name) || rest.length)
      throw new Error(`--part needs <layer>/<name> with a layer of ${LAYERS.join(', ')}: got ${answer.part}.`);
  } else if (!answer.open.trim()) throw new Error('--open needs the open point in words.');
  return { ...site, blocks: site.blocks.map((block) => (block.id === id ? { ...block, answer } : block)) };
};

export const unansweredBlocksOf = (site: LiveSite | null) => site?.blocks.filter((block) => !block.answer) ?? [];

export const openPointsOf = (site: LiveSite | null) =>
  site?.blocks.flatMap((block) =>
    block.answer && 'open' in block.answer ? [{ block, open: block.answer.open }] : [],
  ) ?? [];

export const liveBlockLineOf = ({ id, kind, label, text, pages }: LiveBlock) =>
  `${id}: ${kind} "${label}"${text && text !== label ? ` (${JSON.stringify(text)})` : ''} on ${pages.join(', ')}`;

/**
 * The refusal of a pages sketch's ready while a block of the product's live site has neither a part nor an open point;
 * null when the product has no live site or every block is answered.
 */
export const liveSiteRefusalOf = (designRoot: string, product: string, agentCommand: string): string | null => {
  const site = liveSiteOf(designRoot, product);
  const unanswered = unansweredBlocksOf(site);
  if (!site || !unanswered.length) return null;
  return [
    `The live site ${site.url} has ${unanswered.length} block${unanswered.length === 1 ? '' : 's'} the draft does not answer yet:`,
    ...unanswered.map((block) => `  ${liveBlockLineOf(block)}`),
    'Name each one before the pages are ready: the part that draws it, or an open point for the user when the draft leaves it out:',
    `  ${agentCommand} live-site --product ${product} --block <id>[,<id>...] --part <layer>/<name>`,
    `  ${agentCommand} live-site --product ${product} --block <id> --open "<what is open, in the user's language>"`,
  ].join('\n');
};

/** The open points of the live site, for the agent to tell the user. */
export const liveSiteOpenPointLinesOf = (designRoot: string, product: string): string[] => {
  const site = liveSiteOf(designRoot, product);
  const points = openPointsOf(site);
  if (!site || !points.length) return [];
  return [
    `Open points from the live site ${site.url} (tell the user each one):`,
    ...points.map(({ block, open }) => `  ${block.id} (${block.kind} "${block.label}"): ${open}`),
  ];
};

const scanPageInBrowser = () => {
  const visible = (element: Element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && Number(style.opacity) > 0;
  };
  const clean = (text: string | null | undefined, length: number) =>
    (text ?? '').replace(/\s+/g, ' ').trim().slice(0, length);
  const labelOf = (element: Element) => {
    const labelledBy = element.getAttribute('aria-labelledby');
    const heading = element.querySelector('h1, h2, h3, h4, legend, [role="heading"]');
    const classes = [...element.classList].filter((name) => /^[a-z][\w-]{2,}$/i.test(name)).slice(0, 2);
    return (
      clean(element.getAttribute('aria-label'), 60) ||
      clean(labelledBy && document.getElementById(labelledBy)?.textContent, 60) ||
      clean(heading?.textContent, 60) ||
      clean(element.getAttribute('title'), 60) ||
      clean(element.id, 60) ||
      clean(classes.join(' '), 60) ||
      clean((element as HTMLElement).innerText, 40) ||
      element.tagName.toLowerCase()
    );
  };
  const found: { element: Element; kind: string }[] = [];
  const taken = (element: Element) => found.some((entry) => entry.element.contains(element));
  const add = (element: Element, kind: string) => {
    if (!visible(element) || taken(element)) return;
    found.push({ element, kind });
  };
  for (const element of document.querySelectorAll('body *')) {
    const position = getComputedStyle(element).position;
    if (position !== 'fixed') continue;
    if (element.closest('header, [role="banner"]')) continue;
    const role = element.getAttribute('role');
    add(element, role === 'dialog' || role === 'alertdialog' || element.tagName === 'DIALOG' ? 'dialog' : 'overlay');
  }
  for (const element of document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]'))
    add(element, 'dialog');
  for (const element of document.querySelectorAll('header, [role="banner"]'))
    if (!element.closest('main, article, section')) add(element, 'header');
  for (const element of document.querySelectorAll('nav, [role="navigation"]')) add(element, 'navigation');
  for (const element of document.querySelectorAll('footer, [role="contentinfo"]'))
    if (!element.closest('main, article, section')) add(element, 'footer');
  let main: Element = document.querySelector('main, [role="main"]') ?? document.body;
  while (
    main.children.length === 1 &&
    main.firstElementChild?.tagName === 'DIV' &&
    !main.querySelector(':scope > h1, :scope > h2')
  )
    main = main.firstElementChild;
  for (const child of main.children) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK'].includes(child.tagName)) continue;
    if (child.getBoundingClientRect().height < 24) continue;
    const tag = child.tagName;
    add(child, tag === 'ASIDE' ? 'aside' : tag === 'FORM' ? 'form' : tag === 'IFRAME' ? 'embed' : 'section');
  }
  for (const element of document.querySelectorAll('form')) add(element, 'form');
  for (const element of document.querySelectorAll('iframe, video, object, embed')) add(element, 'embed');
  const order = (element: Element) => {
    const box = element.getBoundingClientRect();
    return box.top + window.scrollY;
  };
  const links = [...document.querySelectorAll('header a[href], nav a[href], [role="navigation"] a[href]')]
    .map((anchor) => (anchor as HTMLAnchorElement).href)
    .filter((href) => href.startsWith(location.origin));
  return {
    blocks: found
      .sort((a, b) => order(a.element) - order(b.element))
      .map(({ element, kind }) => ({
        kind,
        label: labelOf(element),
        text: clean((element as HTMLElement).innerText, 80),
      })),
    links,
  };
};

const pathOf = (href: string) => {
  const url = new URL(href);
  return `${url.pathname.replace(/\/index\.(?:html?|php)$/u, '/')}${url.search}` || '/';
};

/**
 * Renders `url` and the same-site pages its header and navigation link to (up to `maxPages` in all) in a headless
 * browser and lists each page's visible building blocks: header, navigation, the sections of its main content, forms,
 * embeds, dialogs, footer and fixed overlays such as a cookie banner a script adds after load.
 */
export const scanLiveSite = async (
  url: string,
  { maxPages = 8, settle = 1500 }: { maxPages?: number; settle?: number } = {},
): Promise<{ page: string; blocks: ScannedBlock[] }[]> => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page: Page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' });
    const start = new URL(url);
    const queue = [start.href];
    const seen = new Set<string>([pathOf(start.href)]);
    const scanned: { page: string; blocks: ScannedBlock[] }[] = [];
    while (queue.length && scanned.length < maxPages) {
      const href = queue.shift() ?? '';
      await page.goto(href, { waitUntil: 'load', timeout: 30_000 });
      await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(settle);
      const { blocks, links } = (await page.evaluate(scanPageInBrowser)) as {
        blocks: ScannedBlock[];
        links: string[];
      };
      scanned.push({ page: pathOf(href), blocks });
      for (const link of links) {
        const target = new URL(link);
        target.hash = '';
        const path = pathOf(target.href);
        if (seen.has(path) || /\.(pdf|jpe?g|png|webp|svg|zip)$/iu.test(target.pathname)) continue;
        seen.add(path);
        queue.push(target.href);
      }
    }
    return scanned;
  } finally {
    await browser.close();
  }
};
