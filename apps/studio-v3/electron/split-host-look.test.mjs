import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designSourceOf } from './design-component.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { hostLookOf } from './split-host-look.mjs';
import { knownFilesOf, knownOf } from './split-known.mjs';

const CSS = {
  flex: 'display: flex',
  'gap-3': 'gap: 12px',
  'gap-4': 'gap: 16px',
  'mt-5': 'margin-top: 20px',
  'shrink-0': 'flex-shrink: 0',
  'w-51': 'width: 204px',
  'w-full': 'width: 100%',
  'min-w-0': 'min-width: 0',
  absolute: 'position: absolute',
  relative: 'position: relative',
  hidden: 'display: none',
};
const utilityCssOf = (name) => (CSS[name] ? `.${name} { ${CSS[name]}; }` : null);
const pageOf = (looks) => ({
  html: `<main><section data-section="a">${looks.map((look, at) => `<a class="${look}"><b>Wort ${at}</b><i>Text ${at}</i><u>Mehr ${at}</u></a>`).join('')}</section></main>`,
  css: '',
  isUtility: (name) => Boolean(CSS[name]),
  utilityCssOf,
});
const partsOf = (split) => {
  const [id] = Object.keys(split.files).flatMap(
    (path) => /^components\/([^/]+)\/\1\.component\.ts$/u.exec(path)?.[1] ?? [],
  );

  return {
    id,
    source: split.files[`components/${id}/${id}.component.ts`],
    page: split.files['elements/a/a.html'],
  };
};

test('what a class does decides: the look stands at the component, the placing at its tag', () => {
  const look = 'flex relative w-51 mt-5 shrink-0 min-w-0 w-full hidden absolute';
  const { source, page } = partsOf(splitComponentFilesOf(pageOf([look, look])));
  assert.deepEqual(hostLookOf(source), {
    looks: [{ classes: 'flex relative w-51' }],
  });
  assert.equal(page.match(/class="mt-5 shrink-0 min-w-0 w-full hidden absolute"/gu)?.length, 2);
});

test('a place with another look names it, the component holds both, also on a later page and after Studio wrote its head', () => {
  const first = splitComponentFilesOf(pageOf(['flex gap-4', 'flex gap-4']));
  const { id, source } = partsOf(first);
  const headed = designSourceOf({
    className: 'DesignX',
    selector: 'a[x]',
    imports: [],
    source,
    files: { template: 'x.html' },
    styled: false,
    isBaustein: true,
  });
  assert.deepEqual(hostLookOf(headed), { looks: [{ classes: 'flex gap-4' }] });
  const known = knownOf({
    ...first.files,
    ...knownFilesOf(first.components),
    [`components/${id}/${id}.component.ts`]: headed,
  });
  assert.equal(known.length, 1);
  const later = splitComponentFilesOf(pageOf(['flex gap-3 mt-5', 'gap-4 flex']), { known });
  const next = partsOf(later);
  assert.equal(next.id, id);
  assert.deepEqual(hostLookOf(next.source), {
    input: 'aussehen',
    looks: [{ classes: 'flex gap-4' }, { word: 'aussehen-2', classes: 'flex gap-3' }],
  });
  assert.match(next.source, /public readonly aussehen = input<'aussehen-2'>\(\);/u);
  assert.equal(next.page.match(/aussehen="aussehen-2"/gu)?.length, 1);
  assert.equal(next.page.match(/class="[^"]*"/gu)?.join(), 'class="mt-5"');
});
