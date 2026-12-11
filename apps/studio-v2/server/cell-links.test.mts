import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellPartOf, linkTargetOf, pageOfPath } from '../src/app/cell-links.mts';

const STUDIO = 'http://localhost:4600';

test('a site path or a same-origin URL is internal, another host, mailto and tel are external', () => {
  assert.deepEqual(linkTargetOf('/kontakt', STUDIO), { kind: 'internal', path: '/kontakt' });
  assert.deepEqual(linkTargetOf('/kontakt/', STUDIO), { kind: 'internal', path: '/kontakt' });
  assert.deepEqual(linkTargetOf('/', STUDIO), { kind: 'internal', path: '/' });
  assert.deepEqual(linkTargetOf('https://wa.me/491771727220', STUDIO), {
    kind: 'external',
    href: 'https://wa.me/491771727220',
  });
  assert.deepEqual(linkTargetOf('tel:+491771727220', STUDIO), { kind: 'external', href: 'tel:+491771727220' });
  assert.deepEqual(linkTargetOf('mailto:a@b.de', STUDIO), { kind: 'external', href: 'mailto:a@b.de' });
  assert.deepEqual(linkTargetOf('#oben', STUDIO), { kind: 'anchor' });
  assert.deepEqual(linkTargetOf('javascript:void(0)', STUDIO), { kind: 'none' });
  assert.deepEqual(linkTargetOf('', STUDIO), { kind: 'none' });
});

test('a path opens the page of its name, / opens pages/start, a declared route wins', () => {
  const pages = [
    { part: 'pages/start' },
    { part: 'pages/kontakt' },
    { part: 'pages/leistungen', route: '/preise' },
    { part: 'components/site-header' },
  ];

  assert.equal(pageOfPath('/', pages)?.part, 'pages/start');
  assert.equal(pageOfPath('/kontakt', pages)?.part, 'pages/kontakt');
  assert.equal(pageOfPath('/preise', pages)?.part, 'pages/leistungen');
  assert.equal(pageOfPath('/leistungen', pages), null);
  assert.equal(pageOfPath('/impressum', pages), null);
  assert.equal(pageOfPath('/site-header', pages), null);
});

test('a cell key names its part in every key form the cells use', () => {
  const parts = ['pages/start', 'components/site-header', 'components/site'];

  assert.equal(cellPartOf('saitenatelier:pages/start', 'saitenatelier', parts), 'pages/start');
  assert.equal(cellPartOf('saitenatelier:pages:start', 'saitenatelier', parts), 'pages/start');
  assert.equal(cellPartOf('saitenatelier:pages/start:nachher', 'saitenatelier', parts), 'pages/start');
  assert.equal(cellPartOf('saitenatelier:components/site-header', 'saitenatelier', parts), 'components/site-header');
  assert.equal(cellPartOf('saitenatelier/pages-start', 'saitenatelier', parts), null);
  assert.equal(cellPartOf('other:pages/start', 'saitenatelier', parts), null);
});
