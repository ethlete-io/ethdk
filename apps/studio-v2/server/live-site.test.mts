import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  answerLiveBlock,
  blockInDraft,
  liveSiteFromScan,
  liveSiteOf,
  liveSiteHintLinesOf,
  scanLiveSite,
  type ScannedBlock,
  writeLiveSite,
} from './live-site.mts';

const page = (title: string, body: string) => `<!doctype html><html lang="de"><head><title>${title}</title></head><body>
<header><a href="/">App A</a><nav><a href="/">Start</a><a href="/kontakt">Kontakt</a></nav></header>
<main>${body}</main>
<footer>Impressum</footer>
<script>
  setTimeout(() => {
    const banner = document.createElement('div');
    banner.id = 'consent-banner';
    banner.style.cssText = 'position:fixed;bottom:0;left:0;right:0;padding:16px;background:#eee';
    banner.textContent = 'Diese Seite verwendet Cookies. Akzeptieren';
    document.body.append(banner);
  }, 200);
</script></body></html>`;

const pages: Record<string, string> = {
  '/': page(
    'Start',
    '<section><h2>Willkommen</h2><p>Text</p></section><section><h2>Leistungen</h2><p>Text</p></section>',
  ),
  '/kontakt': page(
    'Kontakt',
    '<section><h2>Schreib uns</h2><form><input name="mail"><button>Senden</button></form></section>',
  ),
};

const serveSite = async (t: TestContext) => {
  const server = createServer((request, response) => {
    const body = pages[new URL(request.url ?? '/', 'http://x').pathname];
    response.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(body ?? 'not found');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
};

const designRootOf = (t: TestContext) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'live-site-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  return designRoot;
};

test('a scan lists the cookie banner a script adds after load, once for every page it is on', async (t) => {
  const url = await serveSite(t);
  const site = liveSiteFromScan(url, await scanLiveSite(url, { settle: 600 }), null);

  assert.deepEqual(site.pages, ['/', '/kontakt']);
  const banner = site.blocks.find((block) => block.label === 'consent-banner');
  assert.deepEqual(banner && { id: banner.id, kind: banner.kind, pages: banner.pages }, {
    id: 'overlay-consent-banner',
    kind: 'overlay',
    pages: ['/', '/kontakt'],
  });
  assert.deepEqual(
    site.blocks.map(({ kind, label }) => `${kind} ${label}`),
    [
      'header App A StartKontakt',
      'section Willkommen',
      'section Leistungen',
      'footer Impressum',
      'overlay consent-banner',
      'section Schreib uns',
    ],
  );
});

const siteWithBanner = () =>
  liveSiteFromScan(
    'http://127.0.0.1/',
    [
      {
        page: '/',
        blocks: [
          { kind: 'header', label: 'header', text: 'App A Start Kontakt' },
          { kind: 'overlay', label: 'consent-banner', text: 'Diese Seite verwendet Cookies.' },
        ],
      },
    ],
    null,
    '2026-12-11T00:00:00.000Z',
  );

test('the hint names each block of the live site no part or open point answers, and never refuses', (t) => {
  const designRoot = designRootOf(t);
  writeLiveSite(
    designRoot,
    'app-a',
    answerLiveBlock(siteWithBanner(), 'header-header', { part: 'components/site-header' }),
  );

  const lines = liveSiteHintLinesOf(designRoot, 'app-a', 'sketch-agent');

  assert.match(lines[0] ?? '', /has 1 block this draft does not answer/u);
  assert.equal(lines[1], '  overlay-consent-banner: overlay "consent-banner" ("Diese Seite verwendet Cookies.") on /');
  assert.equal(lines.length, 3);
});

test('an answered block is not printed', (t) => {
  const designRoot = designRootOf(t);
  let site = answerLiveBlock(siteWithBanner(), 'header-header', { part: 'components/site-header' });
  site = answerLiveBlock(site, 'overlay-consent-banner', { open: 'Cookie-Banner fehlt im Entwurf' });
  writeLiveSite(designRoot, 'app-a', site);

  assert.deepEqual(liveSiteHintLinesOf(designRoot, 'app-a', 'sketch-agent'), []);
});

test('a rescan keeps the answers of blocks it finds again', (t) => {
  const designRoot = designRootOf(t);
  writeLiveSite(designRoot, 'app-a', answerLiveBlock(siteWithBanner(), 'overlay-consent-banner', { open: 'offen' }));

  const rescanned = liveSiteFromScan(
    'http://127.0.0.1/',
    [{ page: '/', blocks: siteWithBanner().blocks }],
    liveSiteOf(designRoot, 'app-a'),
  );

  assert.deepEqual(rescanned.blocks.find(({ id }) => id === 'overlay-consent-banner')?.answer, { open: 'offen' });
  assert.equal(rescanned.blocks.find(({ id }) => id === 'header-header')?.answer, undefined);
});

test('a product without a live site has no hint', (t) => {
  assert.deepEqual(liveSiteHintLinesOf(designRootOf(t), 'app-a', 'sketch-agent'), []);
});

test('an answer needs a known block and a <layer>/<name> part', () => {
  assert.throws(() => answerLiveBlock(siteWithBanner(), 'overlay-chat', { open: 'x' }), /no block overlay-chat/u);
  assert.throws(() => answerLiveBlock(siteWithBanner(), 'header-header', { part: 'site-header' }), /<layer>\/<name>/u);
});

const partSource = (template: string, styles = '') =>
  `@Component({ selector: 'et-x', template: \`${template}\`, styles: \`${styles}\` }) export class X {}`;

const writePart = (designRoot: string, part: string, source: string) => {
  mkdirSync(join(designRoot, 'app-a', part), { recursive: true });
  writeFileSync(join(designRoot, 'app-a', part, 'direction.component.ts'), source);
};

const siteOf = (blocks: ScannedBlock[]) => liveSiteFromScan('https://a.example/', [{ page: '/', blocks }], null);

test('a block whose text or label a merged part or the ready sketch draws is answered by the draft', (t) => {
  const designRoot = designRootOf(t);
  writeLiveSite(
    designRoot,
    'app-a',
    siteOf([
      { kind: 'section', label: 'Anfahrt', text: '' },
      { kind: 'section', label: 'intro', text: 'Wir reparieren Gitarren und Bässe in Kiel.' },
      { kind: 'footer', label: 'footer', text: 'Datenschutzerklärung Impressum' },
      { kind: 'dialog', label: 'cookie-modal', text: 'Diese Website verwendet keine Cookies. Okay' },
      { kind: 'section', label: 'div', text: '' },
    ]),
  );
  writePart(designRoot, 'components/visit', partSource('<h3><i></i> Anfahrt</h3><p>Karte</p>'));
  writePart(
    designRoot,
    'components/site-footer',
    partSource('<footer><a>Impressum</a></footer>', 'div { color: red }'),
  );
  mkdirSync(join(designRoot, 'app-a', 'sketches', 'pages-start'), { recursive: true });
  writeFileSync(join(designRoot, 'app-a', 'sketches', 'pages-start', 'sketch.json'), '{"status":"in progress"}');
  writePart(
    designRoot,
    'sketches/pages-start/a',
    partSource('<section><p>Wir reparieren Gitarren und Bässe in Kiel.</p></section>'),
  );

  const lines = liveSiteHintLinesOf(designRoot, 'app-a', 'sketch-agent', 'pages-start');
  assert.match(lines[0] ?? '', /has 2 blocks/u);
  assert.match(lines.join('\n'), /dialog-cookie-modal/u);
  assert.match(lines.join('\n'), /section-div/u);
  assert.doesNotMatch(lines.join('\n'), /anfahrt|section-intro|footer-footer/u);

  const withoutSketch = liveSiteHintLinesOf(designRoot, 'app-a', 'sketch-agent');
  assert.match(withoutSketch.join('\n'), /section-intro/u);
});

test('a tag name, a style rule or a sentence that only mentions the label does not answer the block', () => {
  const sources = [partSource('<p>Die Preisliste hilft dir weiter.</p><div>x</div>', 'div { color: red }')];
  assert.equal(blockInDraft({ kind: 'section', label: 'div', text: '' }, sources), false);
  assert.equal(blockInDraft({ kind: 'section', label: 'Preisliste', text: '' }, sources), false);
  assert.equal(
    blockInDraft({ kind: 'dialog', label: 'cookie-modal', text: '' }, [partSource('<dialog>Hi</dialog>')]),
    false,
  );
});
