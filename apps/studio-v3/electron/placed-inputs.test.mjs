import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PICKS, writeComponentPick, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { roundFindingsOf } from './round-check.mjs';

const productOf = async (t, write, one) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-placed-inputs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');

  return { product, ...(await write(product, one)) };
};

const alternativeOf = (dir, html) => ({
  [`${dir}/setzt.json`]: JSON.stringify({ name: 'Setzt', why: 'Weil.' }),
  [`${dir}/setzt.html`]: html,
  [`${dir}/setzt.css`]: '',
});

const textsOf = async (product) =>
  roundFindingsOf({ state: await startStateOf(product) })
    .filter(({ variant }) => variant === 'Setzt')
    .map(({ rule, blocksPick, text }) => [rule, blocksPick, text]);

const refusalOf = (dir, line) => ['design-refusal', true, `${dir}/setzt.html, Variante „Setzt“: setzt.html: ${line}`];

for (const one of PICKS) {
  const writeSection = (product, pick) => writeSectionPick(product, pick, { replaces: true });
  const componentOf = async (product) => {
    const at = join(product, 'components', one.piece, `${one.piece}`);
    const [{ tag }, source, html] = await Promise.all([
      readFile(`${at}.json`, 'utf8').then(JSON.parse),
      readFile(`${at}.component.ts`, 'utf8'),
      readFile(`${at}.html`, 'utf8'),
    ]);

    return { tag, source, html };
  };
  const renamed = async (product, to) => {
    const { source, html } = await componentOf(product);
    await writeFiles(product, {
      [`components/${one.piece}/${one.piece}.component.ts`]: source.replace(/\btext\b(?= = input)/u, to),
      [`components/${one.piece}/${one.piece}.html`]: html.replaceAll(/\btext\b(?=\(\))/gu, to),
    });
  };

  for (const [what, passed] of [
    ['as text', 'text="Neu"'],
    ['bound', `[text]="'Neu'"`],
  ]) {
    test(`${one.name}: a section variant that passes an input ${what} is told once the component has it no longer`, async (t) => {
      const { product, dir } = await productOf(t, writeSection, one);
      const { tag } = await componentOf(product);
      await writeFiles(
        product,
        alternativeOf(dir, `<${tag} studio-component-${one.piece} ${passed} class="a" data-b="c"></${tag}>`),
      );
      assert.deepEqual(await textsOf(product), []);

      await renamed(product, 'inhalt');
      const [[, , text], ...others] = await textsOf(product);
      assert.deepEqual(others, []);
      assert.ok(
        text.startsWith(
          `${dir}/setzt.html, Variante „Setzt“: setzt.html: der Baustein components/${one.piece} hat die Eingabe "text" nicht; es gibt `,
        ),
        text,
      );
      assert.match(text, /\binhalt\b/u);
    });
  }

  test(`${one.name}: a component variant is told of an input the component it places does not have`, async (t) => {
    const { product, dir } = await productOf(t, writeComponentPick, one);
    const place = (attributes) => alternativeOf(dir, `<span studio-component-marke ${attributes}></span>`);
    await writeFiles(product, {
      'components/marke/marke.html': '<b>{{ wert() }}</b>',
      'components/marke/marke.component.ts': `import { input } from '@angular/core';\nexport class Marke { public readonly wert = input(''); }`,
      ...place('wert="Neu" title="Mehr" role="note"'),
    });
    assert.deepEqual(await textsOf(product), []);

    await writeFiles(product, place('zahl="Neu"'));
    assert.deepEqual(await textsOf(product), [
      refusalOf(dir, 'der Baustein components/marke hat die Eingabe "zahl" nicht; es gibt wert'),
    ]);
  });

  test(`${one.name}: a name each tag knows is told when the component misses an input it needs`, async (t) => {
    const { product, dir } = await productOf(t, writeComponentPick, one);
    await writeFiles(product, {
      'components/marke/marke.html': '<b>{{ wert() }}</b>',
      'components/marke/marke.component.ts': `import { input } from '@angular/core';\nexport class Marke { public readonly wert = input.required<string>(); }`,
      ...alternativeOf(dir, '<span studio-component-marke title="Neu"></span>'),
    });
    assert.deepEqual(await textsOf(product), [
      refusalOf(dir, 'der Baustein components/marke braucht die Eingabe "wert"; hier steht title'),
    ]);
  });

  test(`${one.name}: a variant is told of an input the SDK component does not have`, async (t) => {
    const { product, dir } = await productOf(t, writeSection, one);
    const place = (attributes) => alternativeOf(dir, `<button et-button type="button" ${attributes}>Weiter</button>`);
    await writeFiles(product, place('variant="filled" title="Weiter" aria-label="Weiter" formnovalidate'));
    assert.deepEqual(await textsOf(product), []);

    await writeFiles(product, place('gewicht="stark"'));
    const [[, , text], ...others] = await textsOf(product);
    assert.deepEqual(others, []);
    assert.ok(text.includes('setzt.html: et-button hat die Eingabe "gewicht" nicht; es gibt '), text);
  });
}
