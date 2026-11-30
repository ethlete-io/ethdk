import { describe, expect, it } from 'vitest';
import { ANCHORED_DIALOG_PART, pageAnchoredDialogsOf, proseInDrawingOf, themeClassesOf } from './live-rules';

const file = '/p/part.ts';

describe('themeClassesOf', () => {
  it('flags a surface and a colour class outside foundations, with the line and the fix', () => {
    const source = 'const a = 1;\nconst b = `<div class="p-2 et-surface--raised et-color--brand">`;\n';
    const messages = themeClassesOf({ file, source, layer: 'elements' }).map((problem) => problem.message);

    expect(messages).toEqual([
      expect.stringMatching(/^line 2: `et-surface--raised` names a theme - .*data-et-auto-surface/u),
      expect.stringMatching(/^line 2: `et-color--brand` names a theme - .*etProvideColor.*"brand"/u),
    ]);
  });

  it('allows the classes in foundations and ignores look-alike names', () => {
    expect(themeClassesOf({ file, source: '`et-surface--raised`', layer: 'foundations' })).toEqual([]);
    expect(themeClassesOf({ file, source: '`my-et-surface--x et-surface-raised`', layer: 'pages' })).toEqual([]);
  });
});

describe('pageAnchoredDialogsOf', () => {
  const source = "import { anchoredDialog } from '@ethlete/components/design';\n\nconst pop = anchoredDialog({});\n";

  it('flags a page that calls anchoredDialog() when the product has the part', () => {
    expect(pageAnchoredDialogsOf({ file, source, layer: 'pages', partKeys: [ANCHORED_DIALOG_PART] })).toEqual([
      {
        rule: 'PAGE-ANCHORED-DIALOG',
        file,
        message: expect.stringMatching(
          /^line 3: a page calls anchoredDialog\(\) - embed the components\/anchored-dialog part/u,
        ),
      },
    ]);
  });

  it('leaves other layers, a product without the part and a mere import alone', () => {
    expect(pageAnchoredDialogsOf({ file, source, layer: 'components', partKeys: [ANCHORED_DIALOG_PART] })).toEqual([]);
    expect(pageAnchoredDialogsOf({ file, source, layer: 'pages', partKeys: [] })).toEqual([]);
    expect(
      pageAnchoredDialogsOf({
        file,
        source: "import { anchoredDialogStyles } from 'x';\nfoo.anchoredDialog(1);\n",
        layer: 'pages',
        partKeys: [ANCHORED_DIALOG_PART],
      }),
    ).toEqual([]);
  });
});

// Tom 30.11. (B1071): a drawing holds no sentences that explain it; the explanation lives in the variant note.
describe('proseInDrawingOf', () => {
  it('flags a sentence the html template draws, with its line', () => {
    const source = [
      'const a = html`<div class="lg-row">',
      '  <span class="lg-caption"',
      '    >x is one quarter of the tile width. Keep that space free of text.</span',
      '  >',
      '</div>`;',
    ].join('\n');

    expect(proseInDrawingOf({ file, source, layer: 'foundations' })).toEqual([
      {
        rule: 'PROSE-IN-DRAWING',
        file,
        message: expect.stringMatching(/^line 3: "x is one quarter of the tile width\. Keep…" is a sentence/u),
      },
    ]);
  });

  it('keeps short labels, interpolated values and prose outside an html template', () => {
    const source = [
      "const note = 'A note may explain the variant in as many words as it needs to say.';",
      'const b = html`<span class="lg-caption">Start: ruhig zu busy</span><span>Do not fade</span>${size} px`;',
      'const c = html`<p>${longText}</p><span>${count} of ${total} rows</span>`;',
    ].join('\n');

    expect(proseInDrawingOf({ file, source, layer: 'foundations' })).toEqual([]);
  });

  it('leaves the product copy of other layers alone', () => {
    const source = 'const d = html`<p>Ask for another take, or say what to change in this variant.</p>`;';

    expect(proseInDrawingOf({ file, source, layer: 'components' })).toEqual([]);
  });
});
