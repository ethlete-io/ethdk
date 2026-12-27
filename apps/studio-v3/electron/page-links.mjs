import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  layoutRoundNumberOf,
  openWishesOf,
  ownFilesOf,
  pageFilesOf,
  pageIdsOf,
  START_PAGE_ID,
  wishTextsOf,
} from './page.mjs';

const TAG = /<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/giu;
const COMMENT = /<!--[\s\S]*?-->/gu;

const namesIn = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const jsonAt = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const pagesIn = (folder) =>
  pageIdsOf(namesIn(join(folder, 'pages'))).filter((id) => existsSync(join(folder, pageFilesOf(id).page)));

const wishesOn = (folder, id, brief) => {
  const open = openWishesOf(brief);
  const met = wishTextsOf((Array.isArray(brief?.wishes) ? brief.wishes : []).map((wish) => wish?.text));
  const dir = join(folder, pageFilesOf(id).dir);
  const named = namesIn(dir)
    .filter((name) => layoutRoundNumberOf(name) !== null)
    .flatMap((round) =>
      namesIn(join(dir, round))
        .filter((name) => name.endsWith('.json'))
        .map((name) => join(dir, round, name)),
    )
    .flatMap((path) => wishTextsOf(jsonAt(path)?.meets));

  return [...new Set(named)].filter((text) => met.includes(text) && !open.includes(text));
};

/** The pages of the product in `folder` a link can lead to, each with its id, its name and the wishes it meets; null when there is none. */
export const pagesLineOf = (folder) => {
  const brief = jsonAt(join(folder, 'start/brief.json'));
  const pages = pagesIn(folder).map((id) => {
    const name = id === START_PAGE_ID ? 'Startseite' : jsonAt(join(folder, pageFilesOf(id).page))?.name;
    const wishes = wishesOn(folder, id, brief);

    return `${id} („${name ?? id}“${wishes.length ? `: ${wishes.join('; ')}` : ''})`;
  });

  return pages.length ? `Seiten: ${pages.join(', ')}.` : null;
};

const valueOf = (tag, name) => {
  const found = new RegExp(`\\s${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'))?(?=[\\s/>])`, 'iu').exec(tag);

  return found && (found[1] ?? found[2] ?? '').trim();
};

const HEX = /^[\da-f]{3,8}$/iu;
const idsIn = (html) => [...html.matchAll(/\sid=["']([^"']+)["']/gu)].map(([, id]) => id);
const textAt = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const hasOpenLink = ({ html, source }, { pages, ids }) => {
  const leadsNowhere = (href) => href === '' || (href.startsWith('#') && ![...pages, ...ids].includes(href.slice(1)));
  const hasOpenTarget = () =>
    [...source.matchAll(/(["'`])(#[\w-]*)\1/gu)].some(([, , href]) => !HEX.test(href.slice(1)) && leadsNowhere(href));

  return (html.match(TAG) ?? []).some((tag) => {
    if (/\s\[(?:attr\.)?data-page\]/u.test(tag)) return false;
    const page = valueOf(tag, 'data-page');
    if (page !== null) return !pages.includes(page);
    if (!/^<a\s/iu.test(tag)) return false;
    if (/\s\[(?:attr\.)?href\]/u.test(tag)) return hasOpenTarget();

    return leadsNowhere(valueOf(tag, 'href') ?? '');
  });
};

/** The files of sections and components that hold a link to no page yet; null when there is none. */
export const openLinksLineOf = (folder) => {
  const pages = pagesIn(folder);
  const paths = [
    ...['elements', 'components'].flatMap((dir) => namesIn(join(folder, dir)).map((id) => `${dir}/${id}/${id}`)),
    ...pages.map((id) => ownFilesOf(id).html.replace(/\.html$/u, '')),
  ];
  const parts = paths.map((path) => ({
    path,
    html: textAt(join(folder, `${path}.html`)).replace(COMMENT, ''),
    source: textAt(join(folder, `${path}.component.ts`)),
  }));
  const ids = parts.flatMap(({ html }) => idsIn(html));
  const start = ownFilesOf(START_PAGE_ID).html;
  // The start page's own file is Studio's: the agent changes its sections only.
  const files = parts
    .filter(({ path }) => `${path}.html` !== start)
    .filter((part) => hasOpenLink(part, { pages, ids }))
    .map(({ path }) => `${path}.html`);

  return files.length ? `Links ohne Seite: ${files.join(', ')}.` : null;
};
