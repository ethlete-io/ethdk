import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { PICK, PICKS, writeComponentPick, writeFiles } from './fixtures/section-pick.mjs';
import { startStateOf } from './product-state.mjs';
import { hostLookOf } from './split-host-look.mjs';

const CURRENT = 'grid gap-4 p-6';
const DRAWN = 'flex gap-2 p-3';
const members = "{ public readonly text = input(''); }";
const withHost = (host) => `@Component({\n  ${host},\n})\nexport class Neu ${members}\n`;
const plain = (classes) => ({ looks: [{ classes }] });

const FORMS = [
  { form: 'no host class', source: `export class Neu ${members}\n`, look: CURRENT },
  { form: 'a decorator without a host class', source: withHost("host: { role: 'group' }"), look: CURRENT },
  { form: 'double quotes on a line of its own', source: withHost(`host: { class: "${DRAWN}" }`), look: DRAWN },
  { form: 'single quotes', source: withHost(`host: { class: '${DRAWN}' }`), look: DRAWN },
  { form: 'a quoted name', source: withHost(`host: { "class": \`${DRAWN}\` }`), look: DRAWN },
  { form: 'one line per property', source: withHost(`host: {\n    class: '${DRAWN}',\n  }`), look: DRAWN },
  {
    form: 'the decorator on one line',
    source: `@Component({ selector: 'x-neu', host: { class: "${DRAWN}" } })\nexport class Neu ${members}\n`,
    look: DRAWN,
  },
  {
    form: 'the decorator and the class on one line',
    source: `@Component({ host: { class: '${DRAWN}' } }) export class Neu ${members}\n`,
    look: DRAWN,
  },
  {
    form: 'a text in pieces and a constant',
    source: `const FELD = 'flex gap-2';\n\n${withHost("host: { class: FELD + ' p-3' }")}`,
    look: DRAWN,
  },
  {
    form: 'a helper component above it',
    source: `@Component({\n  selector: 'x-hilfe',\n  template: '',\n  host: { class: "hidden" },\n})\nclass Hilfe {}\n\n${withHost(`host: { class: '${DRAWN}' }`)}`,
    look: DRAWN,
  },
  { form: 'an empty class', source: withHost("host: { class: '' }"), look: '' },
];

const opened = async (t, one, { current = `class: "${CURRENT}"`, input = '', source }) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-component-round-look-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  const { piece } = one;
  const { dir } = await writeComponentPick(product, one);
  const read = (path) => readFile(join(product, path), 'utf8');
  const own = `components/${piece}/${piece}.component.ts`;
  const standing = await read(own);
  const [, body] = /export class \w+ \{([\s\S]*)$/u.exec(standing);
  await Promise.all(
    ['silent', 'itself'].flatMap((id) =>
      ['json', 'html', 'css', 'component.ts'].map((ending) => rm(join(product, `${dir}/${id}.${ending}`))),
    ),
  );
  await writeFiles(product, {
    [own]: `@Component({\n  host: { ${current} },\n})\nexport class Teil {${input}${body}`,
  });
  if (source === null) await rm(join(product, `${dir}/nested.component.ts`));
  else await writeFiles(product, { [`${dir}/nested.component.ts`]: source });

  return {
    product,
    preview: async () => {
      const { errors, sectionRounds } = await startStateOf(product);
      assert.deepEqual([errors, sectionRounds[0].alternatives[0].component.error], [[], undefined]);

      return read(`${dir}/nested.component.ts`);
    },
    pick: async () => {
      await adoptOption(product, {
        step: 'startseite',
        section: piece,
        component: true,
        round: 1,
        id: 'nested',
        pageId: 'start',
      });

      return read(own);
    },
  };
};

for (const { form, source, look } of FORMS) {
  test(`a round with ${form} has its look in the preview and after the pick`, async (t) => {
    const { preview, pick } = await opened(t, PICK, { source });
    const shown = await preview();
    assert.deepEqual(hostLookOf(shown), plain(look));
    assert.equal(shown.match(/@Component\(/gu).length, /class Hilfe/u.test(source) ? 2 : 1);
    assert.equal(await preview(), shown);
    assert.deepEqual(hostLookOf(await pick()), plain(look));
  });
}

test('a round without a class file has the look of the component', async (t) => {
  const { product, preview, pick } = await opened(t, PICK, { source: null });
  const path = `components/${PICK.piece}/${PICK.piece}-round-1/nested.html`;
  await writeFiles(product, { [path]: '<p>Fest</p>' });
  for (const [file, bare] of [
    ['pages/start/page.html', / text="[^"]*"/gu],
    [`elements/${PICK.section}/${PICK.section}.html`, /(?<= studio-component-[\w-]+)(?: \[?\w+\]?="[^"]*")+/gu],
  ])
    await writeFiles(product, { [file]: (await readFile(join(product, file), 'utf8')).replace(bare, '') });
  assert.deepEqual(hostLookOf(await preview()), plain(CURRENT));
  assert.deepEqual(hostLookOf(await pick()), plain(CURRENT));
});

test('a class file that is empty while it is written gets no look and no class', async (t) => {
  const { preview } = await opened(t, PICKS[0], { source: '' });
  assert.equal(await preview(), '');
});

test('a round without a host class keeps each look a place can name', async (t) => {
  const look = { input: 'aussehen', looks: [{ classes: CURRENT }, { word: 'aussehen-2', classes: DRAWN }] };
  const { preview, pick } = await opened(t, PICKS[1], {
    current: `'[class]': \`aussehen() === 'aussehen-2' ? '${DRAWN}' : '${CURRENT}'\``,
    input: " public readonly aussehen = input<'aussehen-2'>();",
    source: `export class Neu ${members}\n`,
  });
  const shown = await preview();
  assert.deepEqual(hostLookOf(shown), look);
  assert.equal(shown.match(/aussehen = input<'aussehen-2'>\(\)/gu)?.length, 1);
  assert.equal(await preview(), shown);
  assert.deepEqual(hostLookOf(await pick()), look);
});

test(`a look that reads what the round's class lacks is left out, the rest of it stands`, async (t) => {
  const { preview } = await opened(t, PICK, {
    current: `class: "${CURRENT}", '[class]': "offen() ? 'p-8' : ''"`,
    input: ' protected readonly offen = signal(false);',
    source: `export class Neu ${members}\n`,
  });
  const shown = await preview();
  assert.deepEqual(hostLookOf(shown), plain(CURRENT));
  assert.doesNotMatch(shown, /offen/u);
});

test('a round that binds its class in the class body gets no second look', async (t) => {
  const { preview } = await opened(t, PICK, {
    source: `export class Neu { public readonly text = input(''); @HostBinding('class') protected readonly klasse = '${DRAWN}'; }\n`,
  });
  assert.equal(hostLookOf(await preview()), null);
});
