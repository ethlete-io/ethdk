import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  answerLiveBlock,
  liveSiteFromScan,
  liveSiteOf,
  liveSiteOpenPointLinesOf,
  liveSiteRefusalOf,
  scanLiveSite,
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

test('a pages sketch is refused while a block of the live site has neither a part nor an open point', (t) => {
  const designRoot = designRootOf(t);
  writeLiveSite(designRoot, 'app-a', siteWithBanner());

  const refusal = liveSiteRefusalOf(designRoot, 'app-a', 'sketch-agent');

  assert.match(refusal ?? '', /2 blocks the draft does not answer yet/u);
  assert.match(
    refusal ?? '',
    /overlay-consent-banner: overlay "consent-banner" \("Diese Seite verwendet Cookies\."\) on \//u,
  );
  assert.match(refusal ?? '', /sketch-agent live-site --product app-a --block <id> --open/u);
});

test('an answered live site passes and names its open points for the user', (t) => {
  const designRoot = designRootOf(t);
  let site = answerLiveBlock(siteWithBanner(), 'header-header', { part: 'components/site-header' });
  site = answerLiveBlock(site, 'overlay-consent-banner', { open: 'Cookie-Banner fehlt im Entwurf' });
  writeLiveSite(designRoot, 'app-a', site);

  assert.equal(liveSiteRefusalOf(designRoot, 'app-a', 'sketch-agent'), null);
  assert.deepEqual(liveSiteOpenPointLinesOf(designRoot, 'app-a'), [
    'Open points from the live site http://127.0.0.1/ (tell the user each one):',
    '  overlay-consent-banner (overlay "consent-banner"): Cookie-Banner fehlt im Entwurf',
  ]);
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

test('a product without a live site is never refused', (t) => {
  assert.equal(liveSiteRefusalOf(designRootOf(t), 'app-a', 'sketch-agent'), null);
});

test('an answer needs a known block and a <layer>/<name> part', () => {
  assert.throws(() => answerLiveBlock(siteWithBanner(), 'overlay-chat', { open: 'x' }), /no block overlay-chat/u);
  assert.throws(() => answerLiveBlock(siteWithBanner(), 'header-header', { part: 'site-header' }), /<layer>\/<name>/u);
});
