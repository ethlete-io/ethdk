import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { deadPageLinkProblemsOf } from './dead-page-links';

const productA = () => {
  const target = mkdtempSync(join(tmpdir(), 'dead-page-links-'));

  cpSync(resolve(__dirname, '..', '__fixtures__', 'product-a-pages'), target, { recursive: true });

  return join(target, '.ethlete', 'design', 'product-a');
};

const edit = (productDir: string, part: string, from: string, to: string) => {
  const file = join(productDir, part, 'direction.component.ts');
  const text = readFileSync(file, 'utf8');

  expect(text).toContain(from);
  writeFileSync(file, text.replace(from, to));
};

const START_MAIN = '<main>';
const HEADER_CTA = '<a class="cta" href="/contact">Book a visit</a>';
const HEADER_BOARD = '<span class="label">Desktop</span>';

describe('deadPageLinkProblemsOf on a product of linked pages', () => {
  it('finds no dead link in the product as drawn', () => {
    expect(deadPageLinkProblemsOf(productA())).toEqual([]);
  });

  it('reports a link on pages/start to a missing page once, with the page that sets it', () => {
    const productDir = productA();

    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}<a href="/workshop">Workshop</a>`);
    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}<a href="/workshop/">Workshop</a>`);

    expect(deadPageLinkProblemsOf(productDir).map(({ rule, at, message }) => ({ rule, at, message }))).toEqual([
      {
        rule: 'DEAD-LINK',
        at: '/workshop',
        message:
          'link /workshop opens no page; set on pages/start. Draw the page it leads to (pages/<name> for /<name>), ' +
          'or point the link at an existing page.',
      },
    ]);
  });

  it('reports nothing for the same link only on the site-header board', () => {
    const productDir = productA();

    edit(productDir, 'components/site-header', HEADER_BOARD, `<a href="/workshop">Workshop</a>${HEADER_BOARD}`);

    expect(deadPageLinkProblemsOf(productDir)).toEqual([]);
  });

  it('reports a dead link in the embedded header once, naming every page that renders it', () => {
    const productDir = productA();

    edit(productDir, 'components/site-header', HEADER_CTA, HEADER_CTA.replace('/contact', '/booking'));

    expect(deadPageLinkProblemsOf(productDir).map(({ at, message }) => ({ at, message }))).toEqual([
      {
        at: '/booking',
        message: expect.stringContaining(
          'set on pages/start, pages/services, pages/contact, pages/imprint, pages/privacy.',
        ),
      },
    ]);
  });

  it('reads a bound href from the data the component renders', () => {
    const productDir = productA();

    edit(productDir, 'components/site-header', "href: '/services' }", "href: '/prices' }");

    expect(deadPageLinkProblemsOf(productDir).map(({ at }) => at)).toEqual(['/prices']);
  });

  it('skips anchors and external links, and counts a page in an open sketch as existing', () => {
    const productDir = productA();
    const links = '<a href="#faq">FAQ</a><a href="https://example.com/x">x</a><a href="mailto:a@b.de">m</a>';

    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}${links}<a href="/workshop">Workshop</a>`);
    mkdirSync(join(productDir, 'sketches', 'pages-workshop'), { recursive: true });
    writeFileSync(
      join(productDir, 'sketches', 'pages-workshop', 'sketch.json'),
      JSON.stringify({ target: 'pages/workshop', status: 'in progress' }),
    );

    expect(deadPageLinkProblemsOf(productDir)).toEqual([]);

    writeFileSync(
      join(productDir, 'sketches', 'pages-workshop', 'sketch.json'),
      JSON.stringify({ target: 'pages/workshop', status: 'withdrawn' }),
    );

    expect(deadPageLinkProblemsOf(productDir).map(({ at }) => at)).toEqual(['/workshop']);
  });
});
