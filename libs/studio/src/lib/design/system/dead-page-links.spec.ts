import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { deadPageLinkProblemsOf } from './dead-page-links';

const saitenatelier = () => {
  const target = mkdtempSync(join(tmpdir(), 'dead-page-links-'));

  cpSync(resolve(__dirname, '..', '__fixtures__', 'b1547-saitenatelier'), target, { recursive: true });

  return join(target, '.ethlete', 'design', 'saitenatelier');
};

const edit = (productDir: string, part: string, from: string, to: string) => {
  const file = join(productDir, part, 'direction.component.ts');
  const text = readFileSync(file, 'utf8');

  expect(text).toContain(from);
  writeFileSync(file, text.replace(from, to));
};

const START_MAIN = '<main>';
const HEADER_CTA = '<a class="cta" et-button variant="filled" size="md" href="/kontakt">Termin anfragen</a>';
const HEADER_BOARD = '<span class="label">Desktop</span>';

describe('deadPageLinkProblemsOf on saitenatelier', () => {
  it('finds no dead link in the product as drawn', () => {
    expect(deadPageLinkProblemsOf(saitenatelier())).toEqual([]);
  });

  it('reports a link on pages/start to a missing page once, with the page that sets it', () => {
    const productDir = saitenatelier();

    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}<a href="/werkstatt">Werkstatt</a>`);
    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}<a href="/werkstatt/">Werkstatt</a>`);

    expect(deadPageLinkProblemsOf(productDir).map(({ rule, at, message }) => ({ rule, at, message }))).toEqual([
      {
        rule: 'DEAD-LINK',
        at: '/werkstatt',
        message:
          'link /werkstatt opens no page; set on pages/start. Draw the page it leads to (pages/<name> for /<name>), ' +
          'or point the link at an existing page.',
      },
    ]);
  });

  it('reports nothing for the same link only on the site-header board', () => {
    const productDir = saitenatelier();

    edit(productDir, 'components/site-header', HEADER_BOARD, `<a href="/werkstatt">Werkstatt</a>${HEADER_BOARD}`);

    expect(deadPageLinkProblemsOf(productDir)).toEqual([]);
  });

  it('reports a dead link in the embedded header once, naming every page that renders it', () => {
    const productDir = saitenatelier();

    edit(productDir, 'components/site-header', HEADER_CTA, HEADER_CTA.replace('/kontakt', '/termin'));

    expect(deadPageLinkProblemsOf(productDir).map(({ at, message }) => ({ at, message }))).toEqual([
      {
        at: '/termin',
        message: expect.stringContaining(
          'set on pages/start, pages/leistungen, pages/kontakt, pages/impressum, pages/datenschutz.',
        ),
      },
    ]);
  });

  it('reads a bound href from the data the component renders', () => {
    const productDir = saitenatelier();

    edit(productDir, 'components/site-header', "href: '/leistungen' }", "href: '/preise' }");

    expect(deadPageLinkProblemsOf(productDir).map(({ at }) => at)).toEqual(['/preise']);
  });

  it('skips anchors and external links, and counts a page in an open sketch as existing', () => {
    const productDir = saitenatelier();
    const links = '<a href="#faq">FAQ</a><a href="https://example.com/x">x</a><a href="mailto:a@b.de">m</a>';

    edit(productDir, 'pages/start', START_MAIN, `${START_MAIN}${links}<a href="/werkstatt">Werkstatt</a>`);
    mkdirSync(join(productDir, 'sketches', 'pages-werkstatt'), { recursive: true });
    writeFileSync(
      join(productDir, 'sketches', 'pages-werkstatt', 'sketch.json'),
      JSON.stringify({ target: 'pages/werkstatt', status: 'in progress' }),
    );

    expect(deadPageLinkProblemsOf(productDir)).toEqual([]);

    writeFileSync(
      join(productDir, 'sketches', 'pages-werkstatt', 'sketch.json'),
      JSON.stringify({ target: 'pages/werkstatt', status: 'withdrawn' }),
    );

    expect(deadPageLinkProblemsOf(productDir).map(({ at }) => at)).toEqual(['/werkstatt']);
  });
});
