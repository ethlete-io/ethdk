import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { DESIGN_DIR, readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { sampleTextsOf } from './sample-text';

const part = (before: string, states: string) =>
  `import { definePart, drawing, html } from '@design-system';\n${before}\nexport default definePart({ note: 'Not sample text', states: ${states}, describe: { default: 'Not sample text' }, render: () => drawing({ body: html\`<p>Render text</p>\` }) });\n`;

const textsOf = (files: Record<string, string>, products: Record<string, object> = { 'app-a': {} }) => {
  const target = mkdtempSync(join(tmpdir(), 'cli-sample-text-'));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(target, DESIGN_DIR, path)), { recursive: true });
    writeFileSync(join(target, DESIGN_DIR, path), text);
  };

  write('config.json', JSON.stringify({ products }));
  Object.entries(files).forEach(([path, text]) => write(path.startsWith('base/') ? path : `app-a/${path}`, text));

  const product = resolveProduct({ target, name: 'app-a', config: readConfig(target)?.products?.['app-a'] ?? {} });

  try {
    return sampleTextsOf(product).map(
      ({ file, message }) => `${file.split('/app-a/')[1]} ${message.split(/ is (?:sample text|an image)/u)[0]}`,
    );
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
};

describe('sampleTextsOf', () => {
  it('flags text in the states that the sample data does not hold', () => {
    expect(
      textsOf({
        'fixtures.ts': "export const ORDER = { title: 'Order 1042' };\n",
        'components/card/card.ts': part(
          'import { ORDER } from \'@system/fixtures\';\nconst reason = html`<span class="text-sm font-medium">Waiting on ADR 0331</span>`;',
          "{ default: { title: ORDER.title }, held: { title: 'Order 1042', reason }, other: { title: 'Made up order' } }",
        ),
      }),
    ).toEqual(['components/card/card.ts "Waiting on ADR 0331"', 'components/card/card.ts "Made up order"']);
  });

  it('skips class lists, lower-case keys, camelCase names and foundations', () => {
    expect(
      textsOf({
        'components/plain/plain.ts': part(
          '',
          "{ default: { tone: 'muted', action: 'zoomIn', classes: 'flex gap-2 text-sm' } }",
        ),
        'foundations/type/type.ts': part('', "{ default: { sample: 'The quick brown fox' } }"),
      }),
    ).toEqual([]);
  });

  it('flags every text when the product has no sample data', () => {
    expect(textsOf({ 'pages/home/home.ts': part('', "{ default: { heading: 'Welcome back' } }") })).toEqual([
      'pages/home/home.ts "Welcome back"',
    ]);
  });

  it('follows state imports through shared folders in order and checks only the values the states use', () => {
    expect(
      textsOf(
        {
          'fixtures.ts': "export const known = 'Actual order';",
          'base/shared/base-orders/index.ts': "export const title = 'Placeholder from base';",
          'shared/orders.ts': "export const title = 'Product order';",
          'components/card/shared/orders.ts': "export { draft as title } from './draft';",
          'components/card/shared/draft.ts': `
            import { title } from '@shared/base-orders';
            export const draft = { label: 'Actual order', title };
            export const unused = 'Unused draft order';
          `,
          'components/card/card.ts': part("import { title as order } from '@shared/orders';", '{ default: { order } }'),
        },
        { 'app-a': { base: `${DESIGN_DIR}/base` }, base: {} },
      ),
    ).toEqual(['components/card/card.ts "Placeholder from base"']);
  });

  it('checks image attributes, state image values and CSS URLs against assets and fixtures', () => {
    expect(
      textsOf({
        'fixtures.ts': "export const photo = 'https://store.example/real.jpg';",
        'sample-data/items.ts': "import poster from './media/p.png';\nexport default { one: { poster: poster } };\n",
        'assets/actual.png': '',
        'shared/images.ts': "export const poster = 'https://other.example/poster.jpg';",
        'components/card/card.ts': part(
          "import image from '@assets/actual.png'; import { photo } from '@system/fixtures'; import { poster } from '@shared/images';",
          `{ default: { poster, body: html\`<img src="https://other.example/placeholder.jpg">
            <img src="\${photo}"><img src="\${image}"><img src="../../assets/actual.png">
            <video poster="https://other.example/still.jpg"></video>\` } }`,
        ),
        'components/card/card.css': `.card {
          background-image: url("https://other.example/backdrop.webp"), url('@assets/actual.png');
        }`,
      }),
    ).toEqual([
      'components/card/card.ts "https://other.example/poster.jpg"',
      'components/card/card.ts "https://other.example/placeholder.jpg"',
      'components/card/card.ts "https://other.example/still.jpg"',
      'components/card/card.css "https://other.example/backdrop.webp"',
    ]);
  });

  it('checks shared sample data used when rendering a state and leaves local render copy alone', () => {
    expect(
      textsOf({
        'fixtures.ts': "export const known = 'Actual order';",
        'shared/orders.ts': "export const names = ['Actual order', 'Invented order'];",
        'shared/unused.ts': "export const draft = 'Unused draft';",
        'components/card/card.ts': `
          import { definePart, drawing, html } from '@design-system';
          import * as orders from '@shared/orders';
          import { draft } from '@shared/unused';
          const label = () => orders.names.join(', ');
          export default definePart({
            states: { default: {} },
            render: () => drawing({ body: html\`<h2>Order details</h2>\${label()}\` }),
          });
        `,
      }),
    ).toEqual(['components/card/card.ts "Invented order"']);
  });

  it('checks a state value bound to an image src even when its prop has no image-related name', () => {
    expect(
      textsOf({
        'components/card/card.ts': `
          import { definePart, drawing, html } from '@design-system';
          export default definePart({
            states: { default: { avatar: 'https://other.example/u7' } },
            render: (props) => drawing({ body: html\`<img src="\${props.avatar}">\` }),
          });
        `,
      }),
    ).toEqual(['components/card/card.ts "https://other.example/u7"']);
  });

  it('takes the image fields from the product sample data, not from the field name', () => {
    expect(
      textsOf({
        'sample-data/items.ts': "import hero from './media/hero.png';\nexport default { one: { hero: hero } };\n",
        'components/card/card.ts': part('', "{ default: { hero: 'https://other.example/h1', cover: 'Dark night' } }"),
      }),
    ).toEqual(['components/card/card.ts "https://other.example/h1"', 'components/card/card.ts "Dark night"']);
  });

  it('judges no library, a product another product extends as its base', () => {
    const files = { 'components/button/button.ts': part('', "{ default: { label: 'Export as PDF' } }") };

    expect(textsOf(files, { 'app-a': {}, 'app-b': { base: `${DESIGN_DIR}/app-a` } })).toEqual([]);
    expect(textsOf(files)).toEqual(['components/button/button.ts "Export as PDF"']);
  });
});
