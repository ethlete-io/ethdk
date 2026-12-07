import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { readConfig } from './design-config';
import { interactionRows } from '../../../design/interaction-rows';
import { addCases, caseLinesOf, casesOf, dismissCase, missingCaseLinesOf, readCases } from './sketch-cases';
import { readSourceFiles, readSourceNotes, sourceLabelsOf, sourceStatesOf } from './source-labels';
import { resolveProduct } from './system/resolve-product';
import { interactionRoundFindingsOf } from './system/sketch/interaction-round';
import { addVariant, createSketch, readSketch, Sketch } from './system/sketch/sketch';
import { SketchPartLoader } from './system/sketch/unchanged-states';

const cardSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-cases-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({ product, sketch: { layer: 'elements', name: 'hero' }, variants: ['a', 'b'] }) as Sketch;

  return { product, sketch };
};

const loadOf =
  (parts: Record<string, Record<string, unknown>>): SketchPartLoader =>
  async ({ sketch }) => ({ default: parts[sketch?.variant ?? ''] ?? {} });

const states = (...names: string[]) => Object.fromEntries(names.map((name) => [name, {}]));

// The card of client run 2026-11-29-0107: seven content states at two widths, no hover, focus, long title or badge.
const runCard = {
  widths: [175, 320],
  states: states('logo', 'wide-logo', 'tall-logo', 'no-logo', 'no-poster', 'series', 'new'),
};

describe('missingCaseLinesOf', () => {
  it('refuses the card of the client run that drew none of hover, focus, long title and the new-episode badge', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = addCases(card.sketch, ['hover', 'focus', 'long-title', 'new-episode']);

    const lines = await missingCaseLinesOf({ product, sketch, load: loadOf({ a: runCard, b: runCard }) });

    expect(lines).toEqual([
      'elements/hero a: no state draws hover, focus, long-title, new-episode, which the source design shows - draw a state named after each case; a case never waits for a later round',
      'elements/hero b: no state draws hover, focus, long-title, new-episode, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('refuses the title card of client run 2026-11-29-1248 whose own cases left out hover and focus of its link', async () => {
    const card = cardSketch();
    const { product } = card;
    const runCases = ['movie', 'series', 'new', 'no-logo', 'no-poster', 'long-title', 'phone'];
    const sketch = addCases(card.sketch, runCases);
    const titleCard = {
      states: states(...runCases),
      controls: { card: { kind: 'button', input: ['pointer', 'keyboard'] } },
    };

    const lines = await missingCaseLinesOf({ product, sketch, load: loadOf({ a: titleCard, b: titleCard }) });

    expect(lines).toEqual([
      'elements/hero a: no state draws hover, focus, which the source design shows - draw a state named after each case; a case never waits for a later round',
      'elements/hero b: no state draws hover, focus, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('names only the cases a variant lacks, and counts a state word, an interaction and a width', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = addCases(card.sketch, ['hover', 'focus', 'long-title', '390']);

    const lines = await missingCaseLinesOf({
      product,
      sketch,
      load: loadOf({
        a: {
          ...runCard,
          states: { ...runCard.states, ...states('logo-hover', 'long-title') },
          interactions: ['focus'],
        },
        b: { widths: [1440, 390], states: states('logo', 'long-title', 'logo-hover', 'focus') },
      }),
    });

    expect(lines).toEqual([
      'elements/hero a: no state draws 390, which the source design shows - draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('keeps every recorded case in sketch.json when more are added', () => {
    const { sketch } = cardSketch();

    addCases(addCases(sketch, ['mobile', 'hover']), ['focus']);

    expect(readCases(readSketch({ product: 'acme', dir: sketch.dir }) as Sketch)).toEqual(['mobile', 'hover', 'focus']);
  });

  it('reads the cases.json of an older sketch and moves it into sketch.json on the next record', () => {
    const { sketch } = cardSketch();

    writeFileSync(join(sketch.dir, 'cases.json'), JSON.stringify({ cases: ['mobile'] }));

    expect(readCases(sketch)).toEqual(['mobile']);

    addCases(sketch, ['hover']);

    expect(existsSync(join(sketch.dir, 'cases.json'))).toBe(false);
    expect(readCases(readSketch({ product: 'acme', dir: sketch.dir }) as Sketch)).toEqual(['mobile', 'hover']);
  });

  it('takes only state names', () => {
    expect(casesOf('mobile, Hover,')).toBe(
      '--cases takes state names in kebab case (or a width in px): Hover is none - name the state after the case, e.g. long-title',
    );
    expect(casesOf('mobile,long-title,mobile')).toEqual(['mobile', 'long-title']);
  });

  it('asks nothing of a sketch without recorded cases', async () => {
    const { product, sketch } = cardSketch();

    expect(await missingCaseLinesOf({ product, sketch, load: loadOf({ a: runCard, b: runCard }) })).toEqual([]);
  });
});

type RunVariant = { rows: string[]; interactions: string[]; controls: Record<string, unknown> };

const run1447 = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__', 'client-run-1447-title-card.json'), 'utf8'),
) as {
  rounds: { title: string; note: string }[];
  cases: string[];
  notCases: { value: string; reason: string; by: string }[];
  variants: Record<string, RunVariant>;
};

const run1447Sketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-cases-1447-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const [round] = run1447.rounds;
  const created = createSketch({
    product,
    sketch: { layer: 'components', name: 'title-card' },
    variants: Object.keys(run1447.variants),
    roundTitle: round?.title,
    roundNote: round?.note,
  }) as Sketch;
  const sketch = run1447.notCases.reduce(
    (edited, dismissal) => dismissCase(edited, dismissal) as Sketch,
    addCases(created, run1447.cases),
  );

  return { product, sketch };
};

const run1447Card = ({ rows, interactions, controls }: RunVariant) => ({
  ...interactionRows(Object.fromEntries(rows.map((row) => [row, { row }])), {
    interactions,
    force: (props, interaction) => ({ ...props, interaction }),
    restOnly: rows.slice(1),
  }),
  controls,
});

const run1447Load = (atRest: boolean): SketchPartLoader =>
  loadOf(
    Object.fromEntries(
      Object.entries(run1447.variants).map(([key, variant]) => [
        key,
        run1447Card(atRest ? { ...variant, interactions: [] } : variant),
      ]),
    ),
  );

// Client run 2026-11-29-1447: the case gate demanded hover and focus of the new title card while INTERACTION-ROUND forbade them in round 1.
describe('the first round of a new part', () => {
  it('lets the rest-only title card of client run 2026-11-29-1447 pass the case and the interaction-round gate', async () => {
    const { product, sketch } = run1447Sketch();
    const load = run1447Load(true);

    expect(await missingCaseLinesOf({ product, sketch, load })).toEqual([]);
    expect(await interactionRoundFindingsOf({ product, sketch, load })).toEqual([]);
  });

  it('names hover and focus of the title card as orders for round 2', async () => {
    const { product, sketch } = run1447Sketch();

    expect((await caseLinesOf({ product, sketch, load: run1447Load(true) })).orders).toEqual([
      'ROUND-2-ORDER components/title-card: hover, focus of the source design wait for round 2 - the first round of ' +
        'a new part draws only rest; once the user picks a base variant, open round 2 from it with `sketch variant ' +
        'components/title-card <key> --from <picked> --round <title> --note <why>` and draw them there',
    ]);
  });

  it('demands the ordered hover and focus in round 2', async () => {
    const { product, sketch } = run1447Sketch();
    const second = addVariant({
      sketch,
      variant: 'd',
      from: 'b',
      round: { title: 'Interaktion', lostNote: 'b is the base' },
    }) as Sketch;
    const rest = run1447Card({ ...(run1447.variants['b'] as RunVariant), interactions: [] });

    expect(
      await caseLinesOf({ product, sketch: second, load: loadOf({ a: rest, b: rest, c: rest, d: rest }) }),
    ).toEqual({
      refusals: [
        'components/title-card d: no state draws hover, focus, which the source design shows - draw a state named after each case; a case never waits for a later round',
      ],
      orders: [],
      warnings: [],
    });
  });
});

// The card template of ~/alter-katalog (extrahiert/module.js), the source design of client run 2026-11-29-1248.
const alterKatalogCard = {
  path: 'module.js',
  text: readFileSync(join(__dirname, '__fixtures__', 'alter-katalog-card.js.txt'), 'utf8'),
};

const drawnBadges = (badges: Record<string, string>) => (props: { item: string }) => ({
  body: `<a class="tomflix-title-card"><span>${badges[props.item] ?? ''}</span></a>`,
});

// The title card of run 1248: its states draw 4K, Neue Staffel and Neu, none draws 3D.
const runTitleCard = {
  states: { movie: { item: 'f1' }, series: { item: 'arcane' }, new: { item: 'ballerina' } },
  render: drawnBadges({ f1: '4K', arcane: 'Neue Staffel', ballerina: 'Neu' }),
};

describe('source labels', () => {
  it('reads the format and novelty badges of the source card for a title-card part', () => {
    expect(sourceLabelsOf({ files: [alterKatalogCard], name: 'title-card' })).toEqual(['4K', '3D', 'Neu', 'Serie']);
  });

  it('refuses the title card of client run 2026-11-29-1248 that drew no state with the 3D badge', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = addCases(card.sketch, ['movie', 'series', 'new']);
    const labels = sourceLabelsOf({ files: [alterKatalogCard], name: 'title-card' });

    const lines = await missingCaseLinesOf({
      product,
      sketch,
      labels,
      load: loadOf({ a: runTitleCard, b: runTitleCard }),
    });

    expect(lines).toEqual(
      ['a', 'b'].map(
        (variant) =>
          `elements/hero ${variant}: no state shows the label 3D, Serie, which the source design shows in this part - ` +
          'draw a state with each, or dismiss one the product does not show: sketch cases elements/hero --not <label> ' +
          '--reason <why the product does not show it> --by <model id>',
      ),
    );
  });

  it('refuses the title card of client run 2026-11-29-1711 that writes 4K only inside its subline', async () => {
    const card = cardSketch();
    const sketch = addCases(card.sketch, ['series']);
    const sublined = {
      states: { series: { item: 'arcane' } },
      render: () => ({
        body: '<a class="tomflix-title-card"><p>2 Staffeln · 4K</p><span>Neue Staffel</span></a>',
      }),
    };

    expect(
      await missingCaseLinesOf({
        product: card.product,
        sketch,
        labels: ['4K', 'Neue Staffel'],
        load: loadOf({ a: sublined, b: sublined }),
      }),
    ).toEqual(
      ['a', 'b'].map(
        (variant) =>
          `elements/hero ${variant}: no state shows the label 4K, which the source design shows in this part - ` +
          'draw a state with each, or dismiss one the product does not show: sketch cases elements/hero --not <label> ' +
          '--reason <why the product does not show it> --by <model id>',
      ),
    );
  });

  it('reads pressed and the scrolled state from the source of client run 2026-11-29-1711', () => {
    const pill = {
      path: 'katalog.html',
      text:
        '<button class="[--et-button-border-radius:999px] aria-pressed:border-et-theme" et-button variant="tonal" ' +
        'type="button" aria-pressed="${t===0}">Alle</button><span data-text-shell="">x</span>' +
        '<div class="group/chrome"><div class="w-[560px] group-data-[catalog-mode=scrolled]/chrome:w-[760px]">' +
        '<div class="group-data-[selected=true]/option:opacity-100">x</div></div></div>',
    };

    expect(sourceStatesOf({ files: [pill], name: 'button' })).toEqual(['pressed']);
    expect(sourceStatesOf({ files: [pill], name: 'app-shell', layoutPart: true })).toEqual(['scrolled']);
    expect(sourceStatesOf({ files: [pill], name: 'app-shell' })).toEqual([]);
  });

  it('gives a part neither the states of a control inside it nor a group state switched outside it (run 1711)', () => {
    const source = {
      path: 'katalog.html',
      text:
        '<div class="group/chrome" data-catalog-mode="rest"><button class="hidden ' +
        'group-data-[catalog-mode=scrolled]/chrome:flex" type="button" aria-label="Zu einem Anfangsbuchstaben ' +
        'springen">A</button><button class="aria-pressed:border-et-theme" et-button aria-pressed="true">Alle</button>' +
        '</div><div class="hero-refinement group" data-ambient="on"><button class="aria-pressed:border-et-theme" ' +
        'et-button aria-pressed="true">Knight</button><button et-button data-ambient-toggle aria-pressed="true">' +
        'Licht ausblenden</button><div class="ambient-light group-data-[ambient=off]:hidden"></div></div>',
    };

    expect(sourceStatesOf({ files: [source], name: 'button' })).toEqual(['pressed']);
    expect(sourceStatesOf({ files: [source], name: 'hero', layoutPart: true })).toEqual(['off']);
  });

  it('asks a layout part only for group states whose group no element in the source opens (run 1711)', () => {
    const source = {
      path: 'katalog.html',
      text:
        '<div class="hero-refinement group" data-ambient="on"><div class="group-data-[ambient=off]:hidden"></div>' +
        '</div><header class="app-shell"><nav class="group-data-[catalog-mode=scrolled]/chrome:invisible"></nav>' +
        '</header>' +
        '<div class="group/chrome">x</div>',
    };

    expect(sourceStatesOf({ files: [source], name: 'app-shell', layoutPart: true })).toEqual(['scrolled']);
    expect(sourceStatesOf({ files: [source], name: 'hero', layoutPart: true })).toEqual(['off']);
  });

  it('refuses a variant of the button that draws no pressed state, which the source styles', async () => {
    const card = cardSketch();
    const idle = { states: { rest: {}, hover: {} } };
    const lines = await caseLinesOf({
      product: card.product,
      sketch: card.sketch,
      states: ['pressed'],
      load: loadOf({ a: idle, b: { states: { rest: {}, pressed: {} } } }),
    });

    expect(lines.refusals).toEqual([
      'elements/hero a: no state draws pressed, which the source design shows - ' +
        'draw a state named after each case; a case never waits for a later round',
    ]);
  });

  it('passes a label dismissed with why the product does not show it, and keeps the reason in sketch.json', async () => {
    const card = cardSketch();
    const { product } = card;
    const sketch = dismissCase(addCases(card.sketch, ['movie']), {
      value: '3D',
      reason: 'tomflix streams no 3D versions',
      by: 'claude-opus-5-5',
    }) as Sketch;

    const lines = await missingCaseLinesOf({
      product,
      sketch,
      labels: ['4K', '3D'],
      load: loadOf({ a: runTitleCard, b: runTitleCard }),
    });

    expect(lines).toEqual([]);
    expect((readSketch({ product: 'acme', dir: sketch.dir }) as Sketch).notCases).toMatchObject([
      { value: '3D', reason: 'tomflix streams no 3D versions', by: 'claude-opus-5-5' },
    ]);
  });

  it('refuses a dismissal without a reason or with one that defers the label', () => {
    const { sketch } = cardSketch();
    const dismiss = (reason: string) => dismissCase(sketch, { value: '3D', reason, by: 'claude-opus-5-5' });

    expect(dismiss(' ')).toBe('--not needs --reason <why the product does not show this label>');
    expect(dismiss('kommt in der nächsten Runde')).toMatch(/defers the label/u);
    expect(dismiss('later round')).toMatch(/defers the label/u);
    expect(dismiss('später')).toMatch(/defers the label/u);
    expect(dismiss('kommt in Runde 2')).toMatch(/defers the label/u);
    expect(dismiss('drawn in r2')).toMatch(/defers the label/u);
    expect(dismiss('Tomflix zeigt keine Folgen-Badges')).toBeInstanceOf(Object);
  });

  it('asks nothing when no state of the part can be rendered', async () => {
    const card = cardSketch();
    const sketch = addCases(card.sketch, ['new']);

    expect(
      await missingCaseLinesOf({
        product: card.product,
        sketch,
        labels: ['3D'],
        load: loadOf({ a: runCard, b: runCard }),
      }),
    ).toEqual([]);
  });
});

// The source of client run 2026-12-05-1454: its notes say the chrome hides on scrolling down, its markup styles only scrolled.
const run1454Source = join(__dirname, '__fixtures__', 'b1199-alter-katalog');
const run1454States = (name: string, layoutPart: boolean) =>
  sourceStatesOf({ files: readSourceFiles(run1454Source), notes: readSourceNotes(run1454Source), name, layoutPart });

const appShellSketch = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-design-sketch-cases-1454-'));

  cpSync(join(__dirname, 'system', '__fixtures__'), target, { recursive: true });

  const product = resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });
  const sketch = createSketch({
    product,
    sketch: { layer: 'elements', name: 'app-shell' },
    variants: ['a', 'b'],
  }) as Sketch;

  return { product, sketch };
};

describe('scroll behaviours of the source notes', () => {
  it('refuses the app shell of client run 2026-12-05-1454 that draws no state for the chrome hidden on scrolling', async () => {
    const shell = appShellSketch();
    const runShell = {
      states: states('desktop-top', 'desktop-scrolled', 'desktop-menu', 'phone-top', 'phone-scrolled'),
    };
    const lines = await caseLinesOf({
      product: shell.product,
      sketch: addCases(shell.sketch, ['desktop', 'phone', 'top', 'scrolled']),
      states: run1454States('app-shell', true),
      load: loadOf({ a: runShell, b: runShell }),
    });

    expect(lines.refusals).toEqual(
      ['a', 'b'].map(
        (variant) =>
          `elements/app-shell ${variant}: no state draws hidden, which the source design shows - ` +
          'draw a state named after each case; a case never waits for a later round',
      ),
    );
  });

  it('gives the scroll behaviours only to a layout part with a scroll state', () => {
    expect(run1454States('app-shell', true)).toEqual(['scrolled', 'hidden']);
    expect(run1454States('app-shell', false)).toEqual([]);
    expect(run1454States('hero', true)).toEqual([]);
  });
});

describe('the base case of a part', () => {
  const badge = (props: { update?: boolean; notice?: boolean }) => ({
    body: `<a>${props.update ? '<button>Update</button>' : ''}${props.notice ? '<p>Restart</p>' : ''}</a>`,
  });

  // Rule 9 of the lifecycle: conditional features are off in the base case.
  it('initialises a part with every conditional prop off, and lets a prop that another state turns off stay on by default', async () => {
    const { product, sketch } = cardSketch();
    const part = (states: Record<string, unknown>) => ({ states, render: badge });
    const load = (a: unknown) => loadOf({ a: a as Record<string, unknown>, b: part({ rest: {} }) });

    expect(
      await missingCaseLinesOf({ product, sketch, load: load(part({ rest: {}, update: { update: true } })) }),
    ).toEqual([]);

    expect(
      await missingCaseLinesOf({
        product,
        sketch,
        load: load(part({ rest: { update: true }, off: {}, notice: { notice: true } })),
      }),
    ).toEqual([
      'elements/hero a: the base case (first state) switches on update - every conditional prop is off in the base case, draw it in a state of its own',
    ]);

    expect(
      await missingCaseLinesOf({
        product,
        sketch,
        load: load(part({ shimmer: { animated: true }, static: { animated: false } })),
      }),
    ).toEqual([]);
  });
});
