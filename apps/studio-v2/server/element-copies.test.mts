import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elementCopiesOf, sharedControlStylesOf, unusedRestylesOf } from './element-copies.mts';

const componentOf = (template: string, styles: string) =>
  `@Component({ selector: 'et-x', template: \`${template}\`, styles: \`${styles}\` })\nexport class X {}\n`;

const LABEL = componentOf(
  '<span class="label"><ng-content /></span>',
  ".label { display: inline-flex; align-items: center; gap: 1.2rem; font-family: 'Inter', sans-serif; " +
    'font-size: 1.15rem; line-height: 1.6rem; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase; ' +
    'color: var(--et-theme-color-ink-solid); }',
);
const CAPS =
  '.caps { font-size: 1.15rem; line-height: 1.6rem; font-weight: 500; letter-spacing: 0.24em; text-transform: uppercase; }';
const FINE = '[et-button].fine { border-radius: 0; font-size: 1.15rem; text-transform: uppercase; }';

test('a used class with every look declaration of an element, without its layout and inherited ones, is a copy', () => {
  assert.deepEqual(
    elementCopiesOf([
      { part: 'elements/label', source: LABEL },
      { part: 'components/card', source: componentOf('<p class="caps sub">Kicker</p>', `${CAPS} .sub { margin: 0; }`) },
      { part: 'components/hero', source: componentOf('<p class="caps">Kicker</p>', CAPS) },
    ]),
    [
      { element: 'elements/label', part: 'components/card', selector: '.caps' },
      { element: 'elements/label', part: 'components/hero', selector: '.caps' },
    ],
  );
});

test('a class on a container or a link is no copy of a text element (saitenatelier site-header and site-footer)', () => {
  const header = componentOf(
    `<header class="top">
      <nav class="caps" aria-label="Hauptnavigation">
        @for (item of items; track item.key) {
          <a href="#" [class.current]="current() === item.key">{{ item.label }}</a>
        }
      </nav>
      <a class="caps phone" href="#" [attr.data-et-force]="interaction()">0177 1727220</a>
    </header>`,
    `${CAPS} .top { display: flex; }`,
  );
  const footer = componentOf(
    `<footer class="footer caps">
      <a href="#" [attr.data-et-force]="interaction()">Instagram</a><a href="#" [attr.data-et-force]="interaction()">Impressum</a>
    </footer>`,
    CAPS,
  );

  assert.deepEqual(
    elementCopiesOf([
      { part: 'elements/label', source: LABEL },
      { part: 'components/site-header', source: header },
      { part: 'components/site-footer', source: footer },
      { part: 'components/faq', source: componentOf('<p class="caps label">Gut zu wissen</p>', CAPS) },
    ]),
    [{ element: 'elements/label', part: 'components/faq', selector: '.caps' }],
  );
});

test('sharing only margin and font-size, a differing value, or an unused class is no copy', () => {
  assert.deepEqual(
    elementCopiesOf([
      { part: 'elements/label', source: LABEL },
      {
        part: 'components/card',
        source: componentOf('<p class="lead">Text</p>', '.lead { margin: 0; font-size: 1.15rem; }'),
      },
      {
        part: 'components/faq',
        source: componentOf(
          '<p class="caps">Q</p>',
          CAPS.replace('}', ' color: var(--et-theme-color-accent-solid); }'),
        ),
      },
      { part: 'components/gallery', source: componentOf('<p class="title">T</p>', CAPS) },
    ]),
    [],
  );
});

test('a control restyle whose class no template of the part uses is unused', () => {
  assert.deepEqual(
    unusedRestylesOf([
      { part: 'components/hero', source: componentOf('<a et-button class="fine" href="#">Book</a>', FINE) },
      { part: 'components/gallery', source: componentOf('<a et-button href="#">More</a>', FINE) },
      { part: 'components/faq', source: componentOf('<a et-button [class]="kind()">More</a>', FINE) },
    ]),
    [{ part: 'components/gallery', selector: '[et-button].fine' }],
  );
});

test('a part with a single- or double-quoted template still shows its copies', () => {
  const quoted = (template: string) =>
    `@Component({ selector: 'et-x', template: ${template}, styles: \`${CAPS}\` })\nexport class X {}\n`;

  assert.deepEqual(
    elementCopiesOf([
      { part: 'elements/label', source: LABEL },
      { part: 'components/card', source: quoted(`'<p class="caps">Kicker</p>'`) },
      { part: 'components/hero', source: quoted(`"<p class='caps'>Kicker</p>"`) },
    ]),
    [
      { element: 'elements/label', part: 'components/card', selector: '.caps' },
      { element: 'elements/label', part: 'components/hero', selector: '.caps' },
    ],
  );
});

test('a control restyle two parts use with the same declarations is one shared style; an unused or differing one is not', () => {
  const fineLink = '<a et-button class="fine" href="#">Book</a>';
  assert.deepEqual(
    sharedControlStylesOf([
      { part: 'components/hero', source: componentOf(fineLink, FINE) },
      {
        part: 'components/card',
        source: componentOf(fineLink, FINE.replace('border-radius: 0;', 'border-radius:0 ;')),
      },
      { part: 'components/gallery', source: componentOf('<a et-button href="#">More</a>', FINE) },
      { part: 'components/faq', source: componentOf(fineLink, FINE.replace('0;', '1rem;')) },
    ]),
    [{ selector: '[et-button].fine', parts: ['components/hero', 'components/card'] }],
  );
});

test('a part sharing only the eyebrow of a card element is no copy of the card (saitenatelier kontakt-karte)', () => {
  const EYEBROW =
    '.eyebrow { color: var(--et-theme-color-ink-solid); font-size: 13px; font-weight: 600; letter-spacing: 0.18em; ' +
    'text-transform: uppercase; }';
  const BIG_PHONE =
    '.big-phone { color: var(--et-theme-color-ink-solid); font-family: var(--et-font-family-heading); ' +
    'font-size: 104px; font-weight: 600; letter-spacing: -0.02em; line-height: 1; text-decoration: none; ' +
    'white-space: nowrap; }';
  const card = componentOf(
    `<header class="intro wrap">
      <span class="eyebrow">Kontakt</span>
      <h1>Ein Anruf genügt.</h1>
      <a class="big-phone" href="tel:+491771727220">0177 1727220</a>
      <p class="lead">Lieber schreiben?</p>
    </header>`,
    `.wrap { width: 100%; max-width: 1200px; margin-inline: auto; } ${EYEBROW} ` +
      '.intro { display: flex; flex-direction: column; text-align: center; } ' +
      `.lead { max-width: 60ch; color: var(--et-surface-color-muted-solid); font-size: 20px; } ${BIG_PHONE}`,
  );

  assert.deepEqual(
    elementCopiesOf([
      { part: 'elements/kontakt-karte', source: card },
      {
        part: 'components/hero',
        source: componentOf('<div class="wrap"><span class="eyebrow">Instrumentenwerkstatt</span></div>', EYEBROW),
      },
      {
        part: 'pages/kontakt',
        source: componentOf(
          '<span class="eyebrow">Kontakt</span><a class="big-phone" href="tel:1">0177</a>',
          `${EYEBROW} ${BIG_PHONE}`,
        ),
      },
    ]),
    [
      { element: 'elements/kontakt-karte', part: 'pages/kontakt', selector: '.eyebrow' },
      { element: 'elements/kontakt-karte', part: 'pages/kontakt', selector: '.big-phone' },
    ],
  );
});
