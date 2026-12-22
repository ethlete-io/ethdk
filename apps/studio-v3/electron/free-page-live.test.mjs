import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freePageTreeOf } from './page.mjs';

test('freePageTreeOf keeps elements as themselves and drops scripts and handlers', () => {
  const nodes = freePageTreeOf(
    '<header data-section="kopf" onclick="x()"><button et-button class="cta">Los</button><script>alert(1)</script><svg viewBox="0 0 1 1"><path d="M0"/></svg><a href="javascript:x()">y</a></header>',
  );
  const [header] = nodes;

  assert.equal(header.kind, 'raw');
  assert.deepEqual(header.attributes, [['data-section', 'kopf']]);
  assert.deepEqual(
    header.children.map((child) => child.kind + ':' + child.tag),
    ['raw:button', 'raw:svg', 'raw:a'],
  );
  assert.deepEqual(header.children[0].attributes, [
    ['et-button', ''],
    ['class', 'cta'],
  ]);
  assert.equal(header.children[1].namespace, 'svg');
  assert.equal(header.children[1].children[0].namespace, 'svg');
  assert.deepEqual(header.children[2].attributes, []);
});

test('a studio-part keeps the device it declares with data-only, like any element of the page', () => {
  const [part, plain] = freePageTreeOf(
    '<studio-part ref="navi" data-only="phone">Menü</studio-part><nav data-only="desktop">Start</nav>',
  );

  assert.equal(part?.kind, 'part');
  assert.equal(part.only, 'phone');
  assert.deepEqual(plain.attributes, [['data-only', 'desktop']]);
});

test('every Studio element keeps the device it declares with data-only', () => {
  const nodes = freePageTreeOf(
    '<studio-icon name="menu" data-only="phone"></studio-icon><studio-logo data-only="desktop"></studio-logo>' +
      '<studio-media kind="video" label="Clip" data-only="phone"></studio-media>' +
      '<studio-media kind="image" label="Bild" asset="bild-a" purpose="Bild" aspect="2:3" data-only="desktop"></studio-media>' +
      '@for (one of liste(); track one.titel) {<p data-only="phone">{{ one.titel }}</p>}',
  );

  assert.deepEqual(
    nodes.map((node) => [node.kind, node.only]),
    [
      ['icon', 'phone'],
      ['logo', 'desktop'],
      ['media', 'phone'],
      ['media', 'desktop'],
      ['loop', undefined],
    ],
  );
  assert.deepEqual(nodes.at(-1).children[0].attributes, [['data-only', 'phone']]);
});

test('one bad studio element is skipped, its children and the rest of the page stay, and the error is reported', () => {
  const errors = [];
  const nodes = freePageTreeOf(
    '<p>vor</p><studio-icon><span>innen</span></studio-icon><studio-icon name="m" color="red"></studio-icon><p>nach</p>',
    errors,
  );

  assert.deepEqual(
    nodes.map((node) => node.tag),
    ['p', 'span', 'p'],
  );
  assert.equal(errors.length, 2);
  assert.match(errors[0], /<studio-icon> braucht "name"/u);
  assert.match(errors[1], /Attribut "color"/u);
});
