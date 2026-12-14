import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { clickTargetHintOf, repeatedClickTargetsOf, stateTargetExportOf, stateTargets } from './click-targets.mts';

const partOf = (template: string, body = '', styles = '') =>
  `@Component({ selector: 'et-x', template: \`${template}\`${styles ? `, styles: \`${styles}\`` : ''} })\nexport class X {${body}}\n`;

const fixtureOf = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');

const HEADER = partOf(
  `<header>
    <a class="logo" href="#" aria-label="Startseite"><et-logo-mark /></a>
    <nav>
      @for (item of items; track item.key) {
        <a href="#" [class.current]="current() === item.key">{{ item.label }}</a>
      }
    </nav>
    <a class="phone" href="#">0177 1727220</a>
  </header>`,
  `\n  items = [\n    { key: 'start', label: 'Start' },\n    { key: 'preise', label: 'Preise' },\n` +
    `    { key: 'modding', label: 'Modding' },\n    { key: 'kontakt', label: 'Kontakt' },\n  ] as const;\n`,
);

test('a header with a looped nav names each click target kind as a sub-part candidate', () => {
  assert.equal(clickTargetHintOf(HEADER), 'a.logo "Startseite", a ×4 "Start", "Preise", …, a.phone "0177 1727220"');
  assert.equal(stateTargetExportOf(HEADER), null);
});

test('handwritten sibling links that differ only in text and current state are one kind', () => {
  const nav = partOf(
    `<nav><a href="#" aria-current="page">Start</a><a href="#">Preise</a><a href="#">Modding</a></nav>`,
  );

  assert.equal(clickTargetHintOf(nav), 'a ×3 "Start", "Preise", …');
});

test('one own click target gets a state target; SDK buttons and tabindex -1 do not count', () => {
  const card = partOf(
    `<article><a class="more" href="#">Mehr</a><button et-button>Buchen</button><div tabindex="-1">x</div></article>`,
  );
  assert.equal(clickTargetHintOf(card), null);
  assert.equal(
    stateTargetExportOf(card),
    '\nexport const ɵetStateTarget = {"tag":"a","attributes":[["class","more"],["href","#"]]};\n',
  );
});

test('a part that wires its interaction switch itself keeps its own states', () => {
  const wired =
    partOf(`<a href="#" [attr.data-et-force]="interaction()">Mehr</a>`) +
    "export const switches = { interaction: ['rest', 'hover'] } as const;\n";

  assert.equal(stateTargetExportOf(wired), null);
});

const KONTAKT = partOf(`<et-site-header active="kontakt" />
  <main>
    <header class="intro wrap">
      <a class="big-phone" href="tel:+491771727220">0177 1727220</a>
    </header>
    <et-product-a-contact-channels />
    <et-product-a-visit-details />
    <et-product-a-map-consent />
    <et-product-a-review-cta />
  </main>
  <et-product-a-site-footer />`);

const transformPart = (t: TestContext, { path, source, target }: { path: string; source: string; target?: string }) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-state-targets-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const product = join(root, '.ethlete', 'design', 'product-a');
  const file = join(product, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
  if (target) writeFileSync(join(dirname(file), '..', 'sketch.json'), JSON.stringify({ target }));

  const { transform } = stateTargets();
  assert.ok(typeof transform === 'function');

  return Reflect.apply(transform, undefined, [source, `${file}?import`]);
};

test('merged pages/kontakt gets no automatic interaction switch for its own telephone link', (t) => {
  assert.equal(transformPart(t, { path: 'pages/kontakt/direction.component.ts', source: KONTAKT }), null);
});

test('an open pages/kontakt sketch gets no automatic interaction switch for its own telephone link', (t) => {
  assert.equal(
    transformPart(t, {
      path: 'sketches/kontakt-edit/a/direction.component.ts',
      source: KONTAKT,
      target: 'pages/kontakt',
    }),
    null,
  );
});

test('a component with one telephone link keeps its automatic interaction switch', (t) => {
  const source = partOf(`<a class="big-phone" href="tel:+491771727220">0177 1727220</a>`);

  assert.deepEqual(transformPart(t, { path: 'components/phone/direction.component.ts', source }), {
    code: `${source}\nexport const ɵetStateTarget = {"tag":"a","attributes":[["class","big-phone"],["href","tel:+491771727220"]]};\n`,
    map: null,
  });
});

test('an open element sketch with one telephone link keeps its automatic interaction switch', (t) => {
  const source = partOf(`<a href="tel:+491771727220">0177 1727220</a>`);

  assert.deepEqual(
    transformPart(t, { path: 'sketches/phone/a/direction.component.ts', source, target: 'elements/phone' }),
    {
      code: `${source}\nexport const ɵetStateTarget = {"tag":"a","attributes":[["href","tel:+491771727220"]]};\n`,
      map: null,
    },
  );
});

test('hand links or buttons repeated in a nav, list or row each name the sub-part that draws the item once', () => {
  assert.deepEqual(repeatedClickTargetsOf(HEADER), [
    { block: 'components/nav-item', label: 'a in @for "{{ item.label }}"' },
  ]);
  assert.deepEqual(
    repeatedClickTargetsOf(partOf('<ul><li><a href="#">Eins</a></li><li><a href="#">Zwei</a></li></ul>')),
    [{ block: 'components/list-item', label: 'a ×2 "Eins", "Zwei"' }],
  );
  assert.deepEqual(
    repeatedClickTargetsOf(
      partOf(
        '<div><button class="chip">Neu</button><button class="chip">Alt</button></div>',
        '',
        '.chip { gap: 4px; }',
      ),
    ),
    [{ block: 'components/chip', label: 'button.chip ×2 "Neu", "Alt"' }],
  );
  assert.deepEqual(
    repeatedClickTargetsOf(
      partOf('<a class="more" href="#">Mehr</a><button et-button>A</button><button et-button>B</button>'),
    ),
    [],
  );
});

test('a repeated control never takes its sub-part name from a utility class: radwerk-5 sort headers, hoerbar-7 episode rows', () => {
  assert.deepEqual(
    repeatedClickTargetsOf(fixtureOf('radwerk-orders-table-looped.fixture.txt')).map(({ block }) => block),
    ['components/column-header'],
  );
  assert.deepEqual(
    repeatedClickTargetsOf(fixtureOf('hoerbar-episode-list.fixture.txt')).map(({ block }) => block),
    ['components/episode-item'],
  );
  assert.deepEqual(
    repeatedClickTargetsOf(
      partOf('<div><button class="flex gap-2">Neu</button><button class="flex gap-2">Alt</button></div>'),
    ),
    [{ block: 'components/button-item', label: 'button.flex ×2 "Neu", "Alt"' }],
  );
});
