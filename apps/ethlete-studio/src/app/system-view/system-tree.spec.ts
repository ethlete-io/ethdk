import { shownSketchRowsOf } from '@ethlete/studio/sketch-frames';
import { ListedCall, ListedPart, ListedProduct, ListedSketch, ListedSketches, SHOT_SESSION } from '../../host/design';
import listing from './__fixtures__/studio-listing.json';
import studioPartUsers from './__fixtures__/studio-part-users.json';
import { CanvasFrame, placeableFramesOf } from '../components/design-canvas/canvas-frame';
import {
  callFramesOf,
  CURRENT,
  canPick,
  holdersOf,
  interactionsOf,
  nestingHostOf,
  partKeyOf,
  isGroupOpen,
  isSectionOpen,
  framesOf,
  isSmallPart,
  pickedPartKeyOf,
  sketchLabelOf,
  multiPartTargetsOf,
  sketchScopedTo,
  sketchHeadTitleOf,
  sketchMatrixOf,
  sketchRoundsOf,
  sketchRowsOf,
  TreeEntry,
  treeOf,
  variantNoteOf,
  variantStatesOf,
} from './system-tree';
import { SYSTEM_TREE_LABELS } from '../i18n/system-labels';
import { FrameRevisions, NO_FRAME_REVISIONS, frameRevisionsWith, revisionOf } from '../studio-view/frame-revisions';

const SESSION = `&session=${SHOT_SESSION}`;

const part = (overrides: Partial<ListedPart> = {}): ListedPart => ({
  layer: 'components',
  name: 'button',
  origin: 'product',
  note: null,
  states: ['default', 'disabled'],
  problems: [],
  ...overrides,
});

const product = (parts: ListedPart[] = []): ListedProduct => ({
  name: 'acme',
  base: null,
  presets: { phone: { width: 390, height: 844 }, desktop: { width: 1280 } },
  parts,
  problems: [],
});

describe('treeOf', () => {
  it('groups parts by layer in design order and hides empty groups', () => {
    const tree = treeOf([
      part({ layer: 'pages', name: 'home' }),
      part({ name: 'button' }),
      part({ layer: 'foundations', name: 'palette' }),
      part({ name: 'card' }),
    ]);

    expect(tree.map((group) => [group.label, group.entries.map((entry) => entry.key)])).toEqual([
      ['Foundations', ['foundations/palette']],
      ['Components', ['components/button', 'components/card']],
      ['Pages', ['pages/home']],
    ]);
  });

  it('badges a part from the base, an overridden one, and one with any problem', () => {
    const [group] = treeOf([
      part({ name: 'a', origin: 'base' }),
      part({ name: 'b', origin: 'overridden', problems: [{ rule: 'LAYER', file: 'x', message: 'm' }] }),
      part({ name: 'c' }),
    ]);

    expect(group?.entries.map((entry) => entry.badges)).toEqual([['from base'], ['overridden', 'error'], []]);
  });

  it('titles an errored part with its problems', () => {
    const [group] = treeOf([
      part({ name: 'a', problems: [{ rule: 'UTILITY-CSS', file: 'x', message: 'utility classes' }] }),
      part({ name: 'b' }),
    ]);

    expect(group?.entries.map((entry) => entry.title)).toEqual([['UTILITY-CSS: utility classes'], undefined]);
  });

  it('badges a part changed outside a sketch', () => {
    const [group] = treeOf([part({ name: 'a', changedOutsideSketch: true }), part({ name: 'b' })]);

    expect(group?.entries.map((entry) => entry.badges)).toEqual([['changed'], []]);
  });

  it('hints where a part product new started comes from, and that nobody picked it', () => {
    const [group] = treeOf([part({ name: 'a', seeded: { colors: 'dark', accent: '#2dd4cc' } }), part({ name: 'b' })]);

    expect(group?.entries.map((entry) => entry.hint)).toEqual([
      'Beim Anlegen des Produkts gesetzt (dunkel, Akzent #2dd4cc), von niemandem gewählt',
      undefined,
    ]);
  });

  it('labels a composition part and gives it no interaction column', () => {
    const composed = part({ name: 'a', composition: true, interactions: ['hover'] });
    const [group] = treeOf([composed, part({ name: 'b', interactions: ['hover'] })]);

    expect(group?.entries.map((entry) => entry.badges)).toEqual([['composition'], []]);
    expect(group?.entries[0]?.title).toEqual(['nur zusammengesteckt, eher eine Seite']);
    expect(interactionsOf(composed)).toEqual(['rest']);
  });
});

const call = (overrides: Partial<Extract<ListedCall, { headline: string }>> = {}): ListedCall => ({
  slug: 'acme/components/button',
  project: 'acme',
  eyebrow: 'Button',
  headline: 'Which button?',
  stage: 'component',
  legacy: true,
  transferred: false,
  closed: null,
  frameWidth: 960,
  variants: [
    { key: 'a', name: 'Solid' },
    { key: 'b', name: 'Ghost' },
  ],
  ...overrides,
});

describe('product problems in the tree', () => {
  const problem = (file: string, message = 'm') => ({ rule: 'UNBOUND-INPUT', file, message });

  it('puts a product problem on the part that implements its file, or whose component folder holds it', () => {
    const parts = [
      part({ layer: 'pages', name: 'inbox', implements: 'app/inbox/inbox.component.ts' }),
      part({ layer: 'pages', name: 'system', implements: 'app/system/system.component.ts' }),
    ];
    const tree = treeOf(parts, {
      product: {
        ...product(parts),
        problems: [problem('app/inbox/inbox.component.ts', 'draft'), problem('app/system/system-store.ts', 'send')],
      },
    });

    expect(tree.map((group) => group.key)).toEqual(['pages']);
    expect(tree[0]?.entries.map((entry) => [entry.name, entry.title, entry.badges])).toEqual([
      ['inbox', ['UNBOUND-INPUT: draft'], ['error']],
      ['system', ['UNBOUND-INPUT: send'], ['error']],
    ]);
  });

  it('keeps the design files no part owns in one product row, apart from the app code', () => {
    const parts = [part({ implements: 'app/button/button.component.ts' })];
    const tree = treeOf(parts, {
      product: {
        ...product(parts),
        problems: [problem('.ethlete/design/acme/styles.css', 'a'), problem('app/shell.ts', 'b')],
      },
    });

    expect(tree.map((group) => [group.key, group.label])).toEqual([
      ['product', 'Produkt'],
      ['app-code', 'App-Code'],
      ['components', 'Components'],
    ]);
    expect(tree[0]?.entries).toEqual([
      { key: 'product:acme', name: 'acme', title: ['UNBOUND-INPUT: a'], badges: ['error'] },
    ]);
  });

  it('lists the problems no part owns as app code, one row per file', () => {
    const parts = [part({ implements: 'app/button/button.component.ts' })];
    const tree = treeOf(parts, {
      product: {
        ...product(parts),
        problems: [problem('app/shell.ts', 'a'), problem('app/other.ts', 'b'), problem('app/shell.ts', 'c')],
      },
    });

    expect(tree.map((group) => [group.key, group.label])).toEqual([
      ['app-code', 'App-Code'],
      ['components', 'Components'],
    ]);
    expect(tree[0]?.entries).toEqual([
      {
        key: 'app-code:app/shell.ts',
        name: 'app/shell.ts',
        title: ['UNBOUND-INPUT: a', 'UNBOUND-INPUT: c'],
        badges: ['error'],
      },
      { key: 'app-code:app/other.ts', name: 'app/other.ts', title: ['UNBOUND-INPUT: b'], badges: ['error'] },
    ]);
    expect(tree[1]?.entries[0]?.badges).toEqual([]);
  });

  it('brings every problem of a captured studio listing to a tree row that shows the error', () => {
    const [studio] = listing.system as unknown as ListedProduct[];
    const { sketches } = listing.sketches as unknown as ListedSketches;

    if (!studio) throw new Error('the captured listing has no product');

    const rows = treeOf(studio.parts, { product: studio, sketches }).flatMap((group) => [
      ...group.entries,
      ...(group.sections ?? []).flatMap((section) => section.entries),
    ]);
    const lines = (entry: TreeEntry) => (entry.badges.includes('error') ? (entry.title ?? []) : []);
    const shown = rows.flatMap(lines);
    const listed = [...studio.problems, ...studio.parts.flatMap((listedPart) => listedPart.problems)];

    expect(listed.length).toBeGreaterThanOrEqual(5);
    expect(listed.filter((found) => !shown.some((line) => line.endsWith(`${found.rule}: ${found.message}`)))).toEqual(
      [],
    );
  });

  it('shows no check finding in the title of a sketch row', () => {
    const [studio] = listing.system as unknown as ListedProduct[];
    const { sketches } = listing.sketches as unknown as ListedSketches;

    if (!studio) throw new Error('the captured listing has no product');

    const findings = sketches.flatMap((listedSketch) =>
      (listedSketch.problems ?? []).flatMap((entry) => entry.problems),
    );
    const rows = treeOf(studio.parts, { product: studio, sketches }).flatMap((group) => [
      ...group.entries,
      ...(group.sections ?? []).flatMap((section) => section.entries),
    ]);
    const lines = rows.flatMap((entry) => entry.title ?? []);

    expect(findings.length).toBeGreaterThan(0);
    expect(lines.filter((line) => findings.some((found) => line.includes(`${found.rule}: ${found.message}`)))).toEqual(
      [],
    );
  });
});

describe('treeOf with calls', () => {
  it('lists the calls in one Legacy group after the parts, one section per project with the calls by slug', () => {
    const tree = treeOf([part()], {
      calls: [
        call(),
        call({ slug: 'acme/pages/home', transferred: true }),
        { slug: 'acme/x', project: 'acme', error: 'boom' },
        call({ slug: 'other/a', project: 'other' }),
      ],
    });

    expect(tree.map((group) => group.label)).toEqual(['Components', 'Legacy']);
    expect(tree[1]?.entries).toEqual([]);
    expect(tree[1]?.sections).toEqual([
      {
        key: 'legacy/acme',
        label: 'acme',
        entries: [
          { key: 'legacy:acme/components/button', name: 'components/button', title: ['Which button?'], badges: [] },
          { key: 'legacy:acme/pages/home', name: 'pages/home', title: ['Which button?'], badges: ['transferred'] },
          { key: 'legacy:acme/x', name: 'x', title: ['boom'], badges: ['error'] },
        ],
      },
      {
        key: 'legacy/other',
        label: 'other',
        entries: [{ key: 'legacy:other/a', name: 'a', title: ['Which button?'], badges: [] }],
      },
    ]);
  });

  // The explorer lists only parts: the Sketches group opens first, Legacy comes last and folded.
  it('puts the open sketches first and Legacy last, and hides Legacy without calls', () => {
    const tree = treeOf([part()], { calls: [call()], sketches: [sketch()] });

    expect(tree.map((group) => group.key)).toEqual(['sketches', 'components', 'legacy']);
    expect(treeOf([part()], { calls: [] })).toHaveLength(1);
  });
});

describe('sketchLabelOf', () => {
  it('names the part and the sketch of a sketch key', () => {
    expect(sketchLabelOf('sketch:elements/part-tree@parts-only')).toEqual({ part: 'part-tree', name: 'parts-only' });
    expect(sketchLabelOf('sketch:components/command-palette')).toEqual({ part: 'command-palette' });
  });
});

describe('isGroupOpen and isSectionOpen', () => {
  const [legacy] = treeOf([], { calls: [call(), call({ slug: 'acme/pages/home' })] });
  const [parts] = treeOf([part()]);
  const context = { remembered: {}, hasProducts: true };
  const acme = legacy!.sections![0]!;

  // Part groups open and Legacy folds by default.
  it('opens part groups and folds Legacy and its sections by default', () => {
    expect(isGroupOpen(parts!, context)).toBe(true);
    expect(isGroupOpen(legacy!, context)).toBe(false);
    expect(isGroupOpen(legacy!, { ...context, hasProducts: false })).toBe(true);
    expect(isSectionOpen(acme, context)).toBe(false);
  });

  // SDK base parts that no product part imports sit in a folded group.
  it('moves the base parts no part of the product imports into a folded group with an open section per layer', () => {
    const tree = treeOf(
      [
        part({ name: 'button', origin: 'base' }),
        part({ name: 'chip', origin: 'base', unusedInProduct: true }),
        part({ layer: 'foundations', name: 'elevation', origin: 'base', unusedInProduct: true }),
        part({ layer: 'pages', name: 'home' }),
      ],
      { product: product() },
    );
    const unused = tree.find((group) => group.key === 'unused')!;

    expect(tree.map((group) => [group.label, group.entries.map((entry) => entry.key)])).toEqual([
      ['Components', ['components/button']],
      ['Pages', ['pages/home']],
      ['Nicht verwendet in Acme', []],
    ]);
    expect(unused.sections!.map((section) => [section.label, section.entries.map((entry) => entry.key)])).toEqual([
      ['Components', ['components/chip']],
      ['Foundations', ['foundations/elevation']],
    ]);
    expect(isGroupOpen(unused, context)).toBe(false);
    expect(isGroupOpen(unused, { ...context, remembered: { unused: true } })).toBe(true);
    expect(unused.sections!.every((section) => isSectionOpen(section, context))).toBe(true);
    expect(holdersOf(tree, 'components/chip')).toEqual(['unused', 'unused/components']);
  });

  it('follows a remembered choice', () => {
    expect(isGroupOpen(parts!, { ...context, remembered: { components: false } })).toBe(false);
    expect(isSectionOpen(acme, { ...context, remembered: { [acme.key]: true } })).toBe(true);
  });

  it('names the group and the section that hold an entry', () => {
    const tree = treeOf([part()], { calls: [call(), call({ slug: 'acme/pages/home' })] });

    expect(holdersOf(tree, acme.entries[0]!.key)).toEqual([legacy!.key, acme.key]);
    expect(holdersOf(tree, parts!.entries[0]!.key)).toEqual([parts!.key]);
    expect(holdersOf(tree, 'missing')).toEqual([]);
    expect(holdersOf(tree, null)).toEqual([]);
  });
});

describe('a part nested under its one user', () => {
  const studio = (studioPartUsers as Partial<ListedPart>[]).map((listed) => part(listed));
  const keysOf = (entries: TreeEntry[]): unknown[] =>
    entries.map((entry) => (entry.nested ? [entry.key, keysOf(entry.nested)] : entry.key));
  const components = (parts: ListedPart[]) => treeOf(parts).find((group) => group.key === 'components')!;

  it('nests each part with one user under that user in any layer, in a captured studio listing', () => {
    const own = studio.filter((listed) => listed.origin !== 'base');
    const single = own.filter((listed) => listed.usedBy?.length === 1);

    expect(own).toHaveLength(38);
    expect(single).toHaveLength(11);
    expect(studio.filter((listed) => nestingHostOf(listed) !== null).map(partKeyOf)).toEqual(single.map(partKeyOf));

    const tree = treeOf(studio);
    const nested = tree.flatMap((group) => group.entries).filter((entry) => entry.nested);

    expect(nested.map((entry) => [entry.key, keysOf(entry.nested!)])).toEqual([
      ['elements/canvas-frames', ['components/canvas-viewport']],
      [
        'elements/shell-main',
        ['components/shell-collapse', 'components/shell-resize-handle', 'components/shell-system-picker'],
      ],
      ['components/title-bar', ['components/title-search']],
      ['pages/inbox', ['components/comment-row']],
      ['pages/merge', ['components/list-row']],
      ['pages/sketches', ['components/hold-trigger', 'components/sketch-status-badge', 'elements/variant-cell']],
      ['pages/system', ['components/comment-target']],
    ]);
    expect(components(studio).entries.map((entry) => entry.key)).not.toContain('components/hold-trigger');
    expect(holdersOf(tree, 'components/hold-trigger')).toEqual(['pages', 'pages/sketches']);
  });

  it('tags a part nested under a host of another layer with its own layer', () => {
    const tree = treeOf([
      part({ name: 'hold-trigger', usedBy: ['pages/sketches'] }),
      part({ layer: 'elements', name: 'variant-cell', usedBy: ['pages/sketches'] }),
      part({ name: 'title-search', usedBy: ['components/title-bar'] }),
      part({ name: 'title-bar', usedBy: [] }),
      part({ layer: 'pages', name: 'sketches', usedBy: [] }),
    ]);
    const entries = tree.flatMap((group) => group.entries);
    const nestedOf = (key: string) => entries.find((entry) => entry.key === key)?.nested;

    expect(tree.map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['components', [['components/title-bar', ['components/title-search']]]],
      ['pages', [['pages/sketches', ['components/hold-trigger', 'elements/variant-cell']]]],
    ]);
    expect(nestedOf('pages/sketches')?.map((entry) => entry.layer)).toEqual(['Components', 'Elements']);
    expect(nestedOf('pages/sketches')?.map((entry) => entry.layerKey)).toEqual(['components', 'elements']);
    expect(nestedOf('components/title-bar')?.[0]?.layer).toBeUndefined();
  });

  // A part with exactly one user nests under that user.
  it('keeps a part whose one user is not in the tree in its own layer, and nests a part under it', () => {
    const tree = treeOf([
      part({ name: 'badge', usedBy: ['elements/card'] }),
      part({ name: 'dot', usedBy: ['components/badge'] }),
    ]);

    expect(tree.map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['components', [['components/badge', ['components/dot']]]],
    ]);
  });

  // A part nests under its declared family whatever number of parts use it.
  it('nests a part under its declared family whatever number of parts use it', () => {
    const tree = treeOf([
      part({ name: 'comment-flow', usedBy: [] }),
      part({
        name: 'comment-pin',
        family: 'components/comment-flow',
        usedBy: ['components/comment-flow', 'pages/inbox'],
      }),
      part({ name: 'comment-row', family: 'components/comment-flow', usedBy: [] }),
      part({ layer: 'pages', name: 'inbox', usedBy: [] }),
    ]);

    expect(tree.map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['components', [['components/comment-flow', ['components/comment-pin', 'components/comment-row']]]],
      ['pages', ['pages/inbox']],
    ]);
  });

  it('falls back to the one user when the declared family is not in the tree', () => {
    const tree = treeOf([
      part({ name: 'title-bar', usedBy: [] }),
      part({ name: 'title-search', family: 'components/missing', usedBy: ['components/title-bar'] }),
      part({ name: 'lonely', family: 'components/missing', usedBy: [] }),
    ]);

    expect(tree.map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['components', [['components/title-bar', ['components/title-search']], 'components/lonely']],
    ]);
  });

  it('moves a part back to its layer once a second part uses it', () => {
    const page = part({ layer: 'pages', name: 'sketches', usedBy: [] });
    const trigger = part({ name: 'hold-trigger', usedBy: ['pages/sketches'] });

    expect(treeOf([page, trigger]).map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['pages', [['pages/sketches', ['components/hold-trigger']]]],
    ]);
    expect(
      keysOf(components([page, { ...trigger, usedBy: ['pages/sketches', 'components/title-bar'] }]).entries),
    ).toEqual(['components/hold-trigger']);

    const host = part({ name: 'title-bar', usedBy: [] });
    const nested = part({ name: 'title-search', usedBy: ['components/title-bar'] });

    expect(keysOf(components([host, nested]).entries)).toEqual([['components/title-bar', ['components/title-search']]]);
    expect(
      keysOf(components([host, { ...nested, usedBy: ['components/title-bar', 'components/command-palette'] }]).entries),
    ).toEqual(['components/title-bar', 'components/title-search']);
  });

  it('keeps a base part and each part of an import cycle in its layer', () => {
    expect(
      keysOf(
        components([
          part({ name: 'comment-draft', usedBy: [] }),
          part({ name: 'textarea', origin: 'base', usedBy: ['components/comment-draft'] }),
          part({ name: 'a', usedBy: ['components/b'] }),
          part({ name: 'b', usedBy: ['components/a'] }),
          part({ name: 'c', usedBy: ['components/a'] }),
        ]).entries,
      ),
    ).toEqual(['components/comment-draft', 'components/textarea', ['components/a', ['components/c']], 'components/b']);
  });

  it('keeps a base part used by one page in its layer', () => {
    const tree = treeOf([
      part({ name: 'textarea', origin: 'base', usedBy: ['pages/inbox'] }),
      part({ layer: 'pages', name: 'inbox', usedBy: [] }),
    ]);

    expect(tree.map((group) => [group.key, keysOf(group.entries)])).toEqual([
      ['components', ['components/textarea']],
      ['pages', ['pages/inbox']],
    ]);
  });
});

describe('callFramesOf', () => {
  it('draws one frame per variant at the call width, pictured at that width', () => {
    const frames = callFramesOf({ port: 4402, call: call(), epoch: 2, revision: 3, surface: 'dark' });

    expect(frames.map((frame) => [frame.id, frame.label, frame.width, frame.height])).toEqual([
      ['a', 'Solid', 960, undefined],
      ['b', 'Ghost', 960, undefined],
    ]);
    expect(frames.every((frame) => frame.schemes === undefined)).toBe(true);
    expect(frames[0]?.src).toBe(
      'http://localhost:4402/frame.html?call=acme%2Fcomponents%2Fbutton&variant=a&surface=dark&epoch=2&revision=3',
    );
    expect(frames[0]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?call=acme%2Fcomponents%2Fbutton&variant=a&surface=dark&epoch=2&revision=3&width=960${SESSION}&priority=low`,
    );
  });

  it('keeps a shot URL across views and renews it once a change redraws the part', () => {
    const home = part({ layer: 'pages', name: 'home' });
    const shotsAt = (revisions: FrameRevisions) =>
      framesOf({
        port: 4402,
        product: product([home]),
        part: home,
        revision: revisionOf(revisions, { product: 'acme', part: 'pages/home', sketch: null }),
      }).map((frame) => frame.screenshot);
    const before = shotsAt(NO_FRAME_REVISIONS);
    const edited = frameRevisionsWith(NO_FRAME_REVISIONS, {
      all: false,
      parts: [{ product: 'acme', part: 'pages/home', sketch: null }],
    });
    const after = shotsAt(edited);

    expect(shotsAt(NO_FRAME_REVISIONS)).toEqual(before);
    expect(before.every((url) => url && !/[?&](view|rank)=/u.test(url))).toBe(true);
    expect(after.every((url, at) => url && url !== before[at] && url.includes('&revision=1&'))).toBe(true);
  });

  it('falls back to 1280 without a width and fails one frame for a call that does not load', () => {
    expect(callFramesOf({ port: 1, call: call({ frameWidth: 0 }) })[0]).toMatchObject({
      width: 1280,
      screenshot: `http://localhost:1/__design/shot?call=acme%2Fcomponents%2Fbutton&variant=a&width=1280${SESSION}&priority=low`,
    });
    expect(
      callFramesOf({ port: 1, call: { slug: 'acme/x', project: 'acme', error: 'boom' } }).map((frame) => [
        frame.width,
        frame.error,
      ]),
    ).toEqual([[1280, 'boom']]);
  });
});

describe('framesOf', () => {
  it('draws a page in one row per state and one frame per preset', () => {
    const page = part({ layer: 'pages', name: 'home' });
    const frames = framesOf({ port: 4402, product: product(), part: page, epoch: 2, surface: 'dark', revision: 3 });

    expect(isSmallPart(page)).toBe(false);
    expect(frames.map((frame) => [frame.row, frame.label, frame.width, frame.height])).toEqual([
      ['default', 'default · phone', 390, 844],
      ['default', 'default · desktop', 1280, undefined],
      ['disabled', 'disabled · phone', 390, 844],
      ['disabled', 'disabled · desktop', 1280, undefined],
    ]);
    expect(frames[0]?.src).toBe(
      'http://localhost:4402/frame.html?product=acme&part=pages%2Fhome&state=default&surface=dark&fill=&epoch=2&revision=3',
    );
    expect(frames[0]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?product=acme&part=pages%2Fhome&state=default&preset=phone&surface=dark&epoch=2&revision=3${SESSION}&priority=low`,
    );
    expect(frames.every((frame) => frame.error === undefined)).toBe(true);
    expect(frames.map((frame) => frame.schemes)).toEqual(Array(4).fill(['light', 'dark']));
  });

  it('puts the sentence of each state under its frames, and on the rows of a fitted table', () => {
    const descriptions = { part: 'The card; check the title.', error: 'The failed card; check the reason.' };
    const card = part({ name: 'card', states: ['part', 'empty', 'error'], widths: [320], descriptions });
    const chip = part({ name: 'chip', states: ['part', 'error'], descriptions });

    expect(framesOf({ port: 4402, product: product(), part: card }).map((frame) => frame.description)).toEqual([
      descriptions.part,
      undefined,
      descriptions.error,
    ]);
    expect(framesOf({ port: 4402, product: product(), part: chip })[0]?.grid?.descriptions).toEqual(descriptions);
  });

  it('draws each state group of a page as one headed row in group order, and a state in no group after them', () => {
    const page = part({
      layer: 'pages',
      name: 'home',
      states: ['error', 'open', 'default', 'loose'],
      groups: [
        { label: 'Normal', states: ['default', 'open'] },
        { label: 'Fehler', states: ['error'] },
      ],
    });
    const frames = framesOf({ port: 4402, product: product(), part: page, folded: new Set(['open']) });

    expect(frames.map((frame) => [frame.label, frame.row, frame.rowHead])).toEqual([
      ['default · phone', 'group:Normal', 'Normal · 1'],
      ['default · desktop', 'group:Normal', 'Normal · 1'],
      ['error · phone', 'group:Fehler', 'Fehler · 1'],
      ['error · desktop', 'group:Fehler', 'Fehler · 1'],
      ['loose · phone', 'loose', undefined],
      ['loose · desktop', 'loose', undefined],
    ]);
  });

  it('leaves the folded states out of the frames and keeps their order', () => {
    const card = part({ name: 'card', states: ['part', 'empty', 'busy', 'error'], widths: [320] });
    const frames = framesOf({ port: 4402, product: product(), part: card, folded: new Set(['empty', 'busy']) });

    expect(frames.map((frame) => frame.row)).toEqual(['part', 'error']);
  });

  it('draws a part at a declared width in the light and the dark scheme', () => {
    const card = part({ name: 'card', widths: [320] });

    expect(framesOf({ port: 4402, product: product(), part: card }).map((frame) => frame.schemes)).toEqual([
      ['light', 'dark'],
      ['light', 'dark'],
    ]);
  });

  it('draws one copy in the dark scheme for a product that declares only the dark scheme', () => {
    const dark = { ...product(), schemes: ['dark' as const] };
    const home = part({ layer: 'pages', name: 'home', states: ['default'] });
    const card = part({
      name: 'card',
      states: ['default', 'long'],
      widths: [320],
      grid: { columns: ['rest'], rows: ['long'], cells: [{ row: 'long', column: 'rest', state: 'long' }] },
    });
    const schemesOfFrames = (frames: CanvasFrame[]) => frames.map((frame) => frame.schemes ?? frame.grid?.schemes);

    expect(schemesOfFrames(framesOf({ port: 4402, product: dark, part: home }))).toEqual([['dark'], ['dark']]);
    expect(schemesOfFrames(framesOf({ port: 4402, product: dark, part: card }))).toEqual([['dark'], ['dark']]);
    expect(schemesOfFrames(framesOf({ port: 4402, product: dark, part: part() }))).toEqual([['dark']]);
  });

  it('draws a small part in one frame: a grid with a row per state and a column per interaction', () => {
    const button = part();
    const frames = framesOf({ port: 4402, product: product(), part: button, epoch: 2, revision: 3 });

    expect(isSmallPart(button)).toBe(true);
    expect(frames.map((frame) => [frame.id, frame.label, frame.row, frame.width, frame.place])).toEqual([
      ['components/button', 'button', undefined, undefined, undefined],
    ]);
    expect(frames[0]?.grid?.sheet).toBe('table');
    expect(frames[0]?.grid?.schemes).toEqual(['light', 'dark']);
    expect(frames[0]?.grid?.columns).toEqual(['rest']);
    expect(frames[0]?.grid?.rows).toEqual(['default', 'disabled']);
    expect(frames[0]?.grid?.cells[0]?.src).toBe(
      'http://localhost:4402/frame.html?product=acme&part=components%2Fbutton&state=default&fill=surface&fit&epoch=2&revision=3',
    );
    expect(frames[0]?.grid?.cells[0]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?product=acme&part=components%2Fbutton&state=default&fill=surface&epoch=2&revision=3${SESSION}&priority=low`,
    );
  });

  it('reads the difference of every fitted cell in an interaction against its own state at rest', () => {
    const button = part({ states: ['solid', 'ghost'], interactions: ['hover'] });
    const [frame] = framesOf({ port: 4402, product: product(), part: button, revision: 3 });
    const cells = frame?.grid?.cells ?? [];

    expect(cells.map((cell) => cell.diff === undefined)).toEqual([true, false, true, false]);
    expect(cells[3]?.diff).toBe(
      `http://localhost:4402/__design/state-diff?product=acme&part=components%2Fbutton&state=ghost&interaction=hover&base=ghost&fill=surface&revision=3${SESSION}`,
    );
  });

  it('reads the difference of every cell of a part grid against the rest cell of its row, and none of a rest cell', () => {
    const grid = {
      columns: ['rest', 'hover'],
      rows: ['closed', 'open'],
      cells: [
        { row: 'closed', column: 'rest', state: 'closed' },
        { row: 'closed', column: 'hover', state: 'closed-hover' },
        { row: 'open', column: 'rest', state: 'open' },
      ],
    };
    const trigger = part({ states: ['closed', 'closed-hover', 'open'], grid });
    const cells = framesOf({ port: 4402, product: product(), part: trigger }).find((frame) => frame.id === 'grid')?.grid
      ?.cells;

    expect(cells?.map((cell) => cell.diff)).toEqual([
      undefined,
      `http://localhost:4402/__design/state-diff?product=acme&part=components%2Fbutton&state=closed-hover&base=closed&fill=surface${SESSION}`,
      undefined,
    ]);
  });

  it('forces each interaction on its grid cell, and each cell takes comments in its state and interaction', () => {
    const button = part({ states: ['solid', 'ghost'], interactions: ['hover', 'disabled'] });
    const [frame, ...rest] = framesOf({ port: 4402, product: product(), part: button });
    const cells = frame?.grid?.cells ?? [];

    expect(rest).toEqual([]);
    expect(frame?.grid?.columns).toEqual(['rest', 'hover', 'disabled']);
    expect(cells.map((cell) => [cell.id, cell.row, cell.column])).toEqual([
      ['solid', 'solid', 'rest'],
      ['solid hover', 'solid', 'hover'],
      ['solid disabled', 'solid', 'disabled'],
      ['ghost', 'ghost', 'rest'],
      ['ghost hover', 'ghost', 'hover'],
      ['ghost disabled', 'ghost', 'disabled'],
    ]);
    expect(placeableFramesOf(frame ? [frame] : []).map((placed) => [placed.id, placed.place])).toEqual([
      ['solid', { part: 'components/button', state: 'solid', size: 'fitted' }],
      ['solid hover', { part: 'components/button', state: 'solid', size: 'fitted', interaction: 'hover' }],
      ['solid disabled', { part: 'components/button', state: 'solid', size: 'fitted', interaction: 'disabled' }],
      ['ghost', { part: 'components/button', state: 'ghost', size: 'fitted' }],
      ['ghost hover', { part: 'components/button', state: 'ghost', size: 'fitted', interaction: 'hover' }],
      ['ghost disabled', { part: 'components/button', state: 'ghost', size: 'fitted', interaction: 'disabled' }],
    ]);
    expect(cells[1]?.src).toBe(
      'http://localhost:4402/frame.html?product=acme&part=components%2Fbutton&state=solid&interaction=hover&fill=surface&fit',
    );
    expect(cells[2]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?product=acme&part=components%2Fbutton&state=solid&interaction=disabled&fill=surface${SESSION}&priority=low`,
    );
  });

  it('draws each interaction of a part with widths at every width in the row of its state', () => {
    const card = part({ layer: 'elements', name: 'card', states: ['default'], widths: [280], interactions: ['hover'] });
    const frames = framesOf({ port: 4402, product: product(), part: card });

    expect(frames.map((frame) => [frame.id, frame.row, frame.label, frame.place?.size])).toEqual([
      ['default 280', 'default', 'default · width', 280],
      ['default 280 hover', 'default', 'default · width · hover', 280],
    ]);
  });

  it('draws a part with widths in one row per state and one frame per width', () => {
    const card = part({ layer: 'elements', name: 'card', widths: [280, 480] });
    const frames = framesOf({ port: 4402, product: product(), part: card, revision: 3 });

    expect(isSmallPart(card)).toBe(false);
    expect(frames.map((frame) => [frame.row, frame.width, frame.height])).toEqual([
      ['default', 280, undefined],
      ['default', 480, undefined],
      ['disabled', 280, undefined],
      ['disabled', 480, undefined],
    ]);
    expect(frames[1]?.src).toBe(
      'http://localhost:4402/frame.html?product=acme&part=elements%2Fcard&state=default&fill=&revision=3',
    );
    expect(frames[1]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?product=acme&part=elements%2Fcard&state=default&width=480&revision=3${SESSION}&priority=low`,
    );
  });

  it('marks frames failed only for a LOAD problem, not for a rule problem', () => {
    const ruled = framesOf({
      port: 1,
      product: product(),
      part: part({ problems: [{ rule: 'LAYER', file: 'x', message: 'uses a page' }] }),
    });

    expect(ruled.every((frame) => frame.error === undefined)).toBe(true);
  });

  it('gives a part that does not load one frame with the error', () => {
    const frames = framesOf({
      port: 1,
      product: product(),
      part: part({ states: [], problems: [{ rule: 'LOAD', file: 'x', message: 'boom' }] }),
    });

    expect(frames.map((frame) => [frame.row, frame.label, frame.error])).toEqual([[undefined, 'button', 'boom']]);
  });
});

describe('a part with a grid', () => {
  const grid = {
    columns: ['rest', 'hover'],
    rows: ['leaf', 'selected'],
    cells: [
      { row: 'leaf', column: 'rest', state: 'leaf' },
      { row: 'leaf', column: 'hover', state: 'leaf-hover' },
      { row: 'selected', column: 'rest', state: 'selected' },
    ],
  };
  const row = part({
    name: 'tree-row',
    states: ['tree', 'leaf', 'leaf-hover', 'selected'],
    widths: [280],
    interactions: ['focus-visible'],
    grid,
  });

  it('draws the states its grid places in one frame of cells in rest at its first width, the others as before', () => {
    const frames = framesOf({ port: 4402, product: product(), part: row, revision: 3 });
    const gridFrame = frames.find((frame) => frame.grid);

    expect(frames.map((frame) => [frame.id, frame.row])).toEqual([
      ['tree 280', 'tree'],
      ['tree 280 focus-visible', 'tree'],
      ['grid', undefined],
    ]);
    expect(gridFrame?.grid?.sheet).toBe('groups');
    expect(gridFrame?.grid?.schemes).toEqual(['light', 'dark']);
    expect(gridFrame?.grid?.columns).toEqual(['rest', 'hover']);
    expect(gridFrame?.grid?.rows).toEqual(['leaf', 'selected']);
    expect(gridFrame?.grid?.cells.map((cell) => [cell.id, cell.row, cell.column, cell.label, cell.width])).toEqual([
      ['leaf 280', 'leaf', 'rest', 'leaf', 280],
      ['leaf-hover 280', 'leaf', 'hover', 'leaf-hover', 280],
      ['selected 280', 'selected', 'rest', 'selected', 280],
    ]);
    expect(gridFrame?.grid?.cells[1]?.src).toBe(
      'http://localhost:4402/frame.html?product=acme&part=components%2Ftree-row&state=leaf-hover&fill=surface&revision=3',
    );
    expect(gridFrame?.grid?.cells[1]?.screenshot).toBe(
      `http://localhost:4402/__design/shot?product=acme&part=components%2Ftree-row&state=leaf-hover&width=280&fill=surface&revision=3${SESSION}&priority=low`,
    );
    expect(placeableFramesOf(gridFrame ? [gridFrame] : []).map((placed) => placed.place)).toEqual([
      { part: 'components/tree-row', state: 'leaf', size: 280 },
      { part: 'components/tree-row', state: 'leaf-hover', size: 280 },
      { part: 'components/tree-row', state: 'selected', size: 280 },
    ]);
  });

  it('fits each grid cell of a part without widths, next to the frame of its other states', () => {
    const small = { ...row, widths: undefined, interactions: [] };
    const frames = framesOf({ port: 4402, product: product(), part: small });

    expect(frames.map((frame) => [frame.id, frame.grid?.rows])).toEqual([
      ['components/tree-row', ['tree']],
      ['grid', ['leaf', 'selected']],
    ]);
    expect(frames[1]?.grid?.cells[0]?.src).toContain('&fit');
    expect(frames[1]?.grid?.cells[0]).not.toHaveProperty('width');
    expect(frames[1]?.grid?.cells[0]?.place?.size).toBe('fitted');
  });

  it('lists the grid as one frame in the tree', () => {
    const [components] = treeOf([row], { product: product([row]) });

    expect(components?.entries[0]?.frames?.map((frame) => [frame.key, frame.name, frame.frame])).toEqual([
      ['frame:components/tree-row tree 280', 'tree · width', 'tree 280'],
      ['frame:components/tree-row tree 280 focus-visible', 'tree · width · focus-visible', 'tree 280 focus-visible'],
      ['frame:components/tree-row grid', 'grid', 'grid'],
    ]);
  });
});

describe('frames in the tree', () => {
  it('lists the frames of a part drawn in several, and leaves a part drawn in one grid frame without children', () => {
    const button = part({ interactions: ['hover'] });
    const home = part({ layer: 'pages', name: 'home', states: ['default'] });
    const [components, pages] = treeOf([button, home], { product: product([button, home]) });

    expect(components?.entries.map((entry) => [entry.key, entry.frames])).toEqual([['components/button', undefined]]);
    expect(pages?.entries[0]?.frames?.map((frame) => [frame.key, frame.name, frame.part, frame.frame])).toEqual([
      ['frame:pages/home default phone', 'default · phone', 'pages/home', 'default phone'],
      ['frame:pages/home default desktop', 'default · desktop', 'pages/home', 'default desktop'],
    ]);
  });
});

const sketch = (overrides: Partial<ListedSketch> = {}): ListedSketch => ({
  target: 'components/button',
  status: 'in progress',
  createdAt: '2026-10-27T10:00:00.000Z',
  product: 'acme',
  layer: 'components',
  name: 'button',
  dir: '.ethlete/design/acme/sketches/components-button',
  variants: ['a', 'b'],
  problems: [],
  ...overrides,
});

describe('sketches in the tree', () => {
  // Decision B726: a sub-sketch a pick opened sits under its parent sketch with its layer, not as a sketch of its own row.
  it('nests a sub-sketch under the sketch whose pick opened it', () => {
    const [sketches] = treeOf([], {
      sketches: [
        sketch({ target: 'elements/hero', layer: 'elements', name: 'hero', subSketches: ['components/hero-slider'] }),
        sketch({ target: 'components/hero-slider', name: 'hero-slider', parent: 'elements/hero' }),
      ],
    });

    expect(sketches?.entries.map(({ key }) => key)).toEqual(['sketch:elements/hero']);
    expect(sketches?.entries[0]?.nested).toMatchObject([
      { key: 'sketch:components/hero-slider', name: 'hero-slider', layer: 'Components' },
    ]);
  });

  it('names a sub-sketch by its sub-part and marks it approved once the designer approved a variant', () => {
    const [sketches] = treeOf([], {
      sketches: [
        sketch({ target: 'elements/hero', layer: 'elements', name: 'hero', subSketches: ['components/hero-slider'] }),
        sketch({
          target: 'components/hero-slider',
          name: 'hero-hero-slider',
          parent: 'elements/hero',
          approved: { variant: 'a', decidedAt: '2026-11-25T10:00:00Z' },
        }),
      ],
    });
    const [nested] = sketches?.entries[0]?.nested ?? [];

    expect(nested).toMatchObject({ name: 'hero-slider', subSketch: true });
    expect(nested?.badges).toContain('approved');
    expect(sketches?.entries[0]?.badges).not.toContain('approved');
  });

  it('lists open sketches after the pages with their status, and badges the target part', () => {
    const tree = treeOf([part({ name: 'button' }), part({ name: 'card' })], {
      sketches: [
        sketch(),
        sketch({
          target: 'elements/header',
          layer: 'elements',
          name: 'header',
          status: 'ready',
          problems: [{ variant: 'a', problems: [{ rule: 'LAYER', file: 'x', message: 'm' }] }],
        }),
      ],
    });

    expect(tree.map((group) => group.key)).toEqual(['sketches', 'components']);
    expect(tree[1]?.entries.map((entry) => entry.badges)).toEqual([['sketch open'], []]);
    expect(tree[0]?.entries.map((entry) => [entry.key, entry.name, entry.title, entry.badges])).toEqual([
      ['sketch:components/button', 'button', ['components/button'], ['in progress']],
      ['sketch:elements/header', 'header', ['elements/header'], ['ready', 'error']],
    ]);
  });

  it('shows a ready sketch as ready only while its base is current and no variant changed since sketch ready', () => {
    const [sketches] = treeOf([part()], {
      sketches: [
        sketch({ status: 'ready', staleBase: null, changedSinceReady: ['a'] }),
        sketch({ target: 'elements/a', layer: 'elements', name: 'a', status: 'ready', staleBase: ['components/chip'] }),
        sketch({ target: 'elements/b', layer: 'elements', name: 'b', staleBase: [] }),
        sketch({
          target: 'elements/c',
          layer: 'elements',
          name: 'c',
          status: 'ready',
          staleBase: null,
          changedSinceReady: [],
        }),
      ],
    });

    expect(sketches?.entries.map((entry) => [entry.title, entry.badges])).toEqual([
      [['Seit Freigabe geändert: a'], ['in progress', 'changed since ready']],
      [['Braucht Rebase: components/chip geändert'], ['in progress', 'needs rebase']],
      [['Braucht Rebase: keine Baseline'], ['in progress', 'needs rebase']],
      [['elements/c'], ['ready']],
    ]);
  });

  it('flags a sketch held on a sketch that was merged or discarded, and not one on an open or free-text hold', () => {
    const hold = (target: string) => ({ until: 'x', by: 'm', heldAt: 't', untilSketch: { target, mergedHash: null } });
    const [sketches] = treeOf([part()], {
      sketches: [
        sketch({ hold: hold('components/chip@calm'), holdTargetEnd: 'merged' }),
        sketch({
          target: 'elements/a',
          layer: 'elements',
          name: 'a',
          hold: hold('pages/x'),
          holdTargetEnd: 'discarded',
        }),
        sketch({ target: 'elements/b', layer: 'elements', name: 'b', hold: hold('pages/y'), holdTargetEnd: null }),
        sketch({ target: 'elements/c', layer: 'elements', name: 'c', hold: { until: 'x', by: 'm', heldAt: 't' } }),
      ],
    });

    expect(sketches?.entries.map((entry) => [entry.title, entry.badges])).toEqual([
      [['Pausiert auf components/chip@calm, das übernommen ist: Pause aufheben'], ['in progress', 'hold target ended']],
      [['Pausiert auf pages/x, das verworfen ist: Pause aufheben'], ['in progress', 'hold target ended']],
      [['elements/b'], ['in progress']],
      [['elements/c'], ['in progress']],
    ]);
  });

  it('flags a sketch whose rebase the post-commit hook could not commit', () => {
    const [sketches] = treeOf([part()], {
      sketches: [
        sketch({ rebaseUncommitted: { commit: 'abc1234' } }),
        sketch({ target: 'elements/a', layer: 'elements', name: 'a', rebaseUncommitted: null }),
      ],
    });

    expect(sketches?.entries.map((entry) => [entry.title, entry.badges])).toEqual([
      [['Rebase nach abc1234 nicht committet'], ['in progress', 'rebase not committed']],
      [['elements/a'], ['in progress']],
    ]);
  });

  it('marks a sketch with a variant that fails to render, and titles it with the reason', () => {
    const [sketches] = treeOf([part()], {
      sketches: [
        sketch({
          problems: [],
          targets: [
            { variant: 'old', states: [], error: 'old fails to render' },
            { variant: 'new', states: ['default'] },
          ],
        }),
      ],
    });

    expect(sketches?.entries[0]?.title).toEqual(['old: old fails to render']);
    expect(sketches?.entries[0]?.badges).toContain('error');
  });

  it('marks a sketch only with the comments made in it, not those of an earlier sketch on its target', () => {
    const onVariant = (createdAt: string) => ({
      part: 'components/button',
      state: 'default',
      size: 'phone',
      sketch: { target: 'components/button', variant: 'a', createdAt },
      threadState: 'agent' as const,
    });
    const badgesWith = (createdAt: string) =>
      treeOf([part({ name: 'button' })], { sketches: [sketch()], comments: [onVariant(createdAt)] })[0]?.entries[0]
        ?.badges;

    expect(badgesWith('2026-10-27T10:00:00.000Z')).toContain('comment open');
    expect(badgesWith('2026-10-26T10:00:00.000Z')).not.toContain('comment open');
  });
});

describe('a sketch with several parts', () => {
  const rounds = [
    { key: 'r1', title: '', note: '' },
    { key: 'r2', title: 'Teileliste außerhalb des Kopfs', note: '' },
  ];
  const several = sketch({
    target: 'pages/sketches@multi-part-head',
    targetParts: ['pages/sketches', 'components/badge', 'elements/variant-cell', 'components/chip'],
    rounds,
  });

  // A sketch of several parts is headed by the title of the shown round, or by the target while that round has none.
  it('heads it with the shown round title, and with the target while that round has none', () => {
    expect(sketchHeadTitleOf(several, 'r2')).toBe('Teileliste außerhalb des Kopfs');
    expect(sketchHeadTitleOf(several, 'r1')).toBeNull();
  });

  // A sketch of one part keeps the part name as its head.
  it('keeps the target as head and lists no targets for a sketch with one part', () => {
    const single = sketch({ targetParts: ['components/button'], rounds });

    expect(sketchHeadTitleOf(single, 'r2')).toBeNull();
    expect(multiPartTargetsOf(single)).toEqual([]);
    expect(multiPartTargetsOf(sketch())).toEqual([]);
  });

  it('lists every target part, the first one first', () => {
    expect(multiPartTargetsOf(several)).toEqual([
      'pages/sketches',
      'components/badge',
      'elements/variant-cell',
      'components/chip',
    ]);
  });
});

describe('sketches of a part that pages use', () => {
  const tree = part({
    layer: 'elements',
    name: 'tree',
    usedIn: [
      { product: 'acme', part: 'pages/system' },
      { product: 'other', part: 'pages/x' },
    ],
  });
  const system = part({ layer: 'pages', name: 'system', states: ['open', 'empty'] });
  const shop = product([tree, system]);

  it('adds the pages that use any target part of a sketch to its in context band, each page once', () => {
    const start = part({ layer: 'pages', name: 'start', states: ['open'] });
    const button = part({ usedIn: [{ product: 'acme', part: 'pages/start' }] });
    const card = part({
      name: 'card',
      usedIn: [
        { product: 'acme', part: 'pages/system' },
        { product: 'acme', part: 'pages/start' },
      ],
    });
    const several = sketch({
      variants: ['a'],
      targetParts: ['components/button', 'components/card'],
      targets: [
        { part: 'components/button', variant: 'a', states: ['default'] },
        { part: 'components/card', variant: 'a', states: ['default'] },
      ],
    });
    const matrix = sketchMatrixOf({
      port: 4400,
      product: product([button, card, system, start]),
      part: button,
      sketch: several,
    });
    const rows = [
      ...new Set(matrix.frames.flatMap((frame) => (frame.row?.startsWith('in context') ? [frame.row] : []))),
    ];

    expect(rows).toEqual(['in context pages/start', 'in context pages/system']);
  });

  it('adds an in context band to an element sketch: each page with each variant swapped in, commentable', () => {
    const matrix = sketchMatrixOf({
      port: 4400,
      product: shop,
      part: tree,
      sketch: sketch({ target: 'elements/tree', layer: 'elements', name: 'tree', status: 'ready' }),
    });
    const context = matrix.frames.filter((frame) => frame.row === 'in context pages/system');

    expect(context.map((frame) => [frame.column, frame.place])).toEqual([
      ['in context current', { part: 'pages/system', state: 'open', size: 'phone' }],
      [
        'in context a',
        { part: 'pages/system', state: 'open', size: 'phone', sketch: { target: 'elements/tree', variant: 'a' } },
      ],
      [
        'in context b',
        { part: 'pages/system', state: 'open', size: 'phone', sketch: { target: 'elements/tree', variant: 'b' } },
      ],
    ]);
    expect(context[1]?.screenshot).toMatch(/part=pages%2Fsystem.*sketch=elements%2Ftree&variant=a/);
    expect(matrix.columns.map((column) => column.key).filter((key) => key.startsWith('in context'))).toEqual([
      'in context current',
      'in context a',
      'in context b',
    ]);
  });
});

describe('sketchMatrixOf', () => {
  const source = { port: 4400, product: product(), revision: 2 };

  it('switches every cell to the picked interaction, with an empty cell where a column lacks it', () => {
    const shown = { ...source, part: part({ states: ['solid'], interactions: ['hover'] }) };
    const withTargets = sketch({
      targets: [
        { variant: 'a', states: ['solid'], interactions: ['hover', 'active'] },
        { variant: 'b', states: ['solid'], interactions: [] },
      ],
    });
    const rest = sketchMatrixOf({ ...shown, sketch: withTargets, interaction: 'rest' });
    const hover = sketchMatrixOf({ ...shown, sketch: withTargets, interaction: 'hover' });

    expect(rest.interactions).toEqual(['rest', 'hover', 'active']);
    expect(rest.interaction).toBe('rest');
    expect(rest.frames.map((frame) => frame.id)).toEqual(['current solid', 'a solid', 'b solid']);
    expect(rest.frames.every((frame) => frame.schemes === undefined)).toBe(true);
    expect(rest.frames.every((frame) => !frame.src.includes('interaction='))).toBe(true);
    expect(sketchMatrixOf({ ...shown, sketch: withTargets, interaction: 'focus-visible' }).interaction).toBe('all');
    expect(hover.frames.map((frame) => [frame.id, frame.place?.interaction, frame.empty])).toEqual([
      ['current solid hover', 'hover', undefined],
      ['a solid hover', 'hover', undefined],
      ['b solid hover', undefined, 'b hat keine Interaktion hover'],
    ]);
    expect(hover.frames[1]?.src).toContain('&interaction=hover');
    expect(hover.frames[1]?.screenshot).toContain('&interaction=hover');
    expect(sketchMatrixOf({ ...shown, part: part({ states: ['solid'] }), sketch: sketch() }).interactions).toEqual([
      'rest',
    ]);
  });

  it('shows every interaction by default, a row per state and interaction in Studio order', () => {
    const shown = { ...source, part: part({ states: ['solid', 'outline'], interactions: ['disabled', 'hover'] }) };
    const withTargets = sketch({
      variants: ['b'],
      targets: [{ variant: 'b', states: ['solid', 'outline'], interactions: ['disabled'] }],
    });
    const all = sketchMatrixOf({ ...shown, sketch: withTargets });

    expect(all.interaction).toBe('all');
    expect(all.interactions).toEqual(['rest', 'hover', 'disabled']);
    expect(
      all.frames
        .filter((frame) => frame.column === 'b')
        .map((frame) => [frame.row, frame.rowGroup, frame.place?.interaction, frame.empty]),
    ).toEqual([
      ['solid · rest', 'solid', undefined, undefined],
      ['solid · hover', 'solid', undefined, 'b hat keine Interaktion hover'],
      ['solid · disabled', 'solid', 'disabled', undefined],
      ['outline · rest', 'outline', undefined, undefined],
      ['outline · hover', 'outline', undefined, 'b hat keine Interaktion hover'],
      ['outline · disabled', 'outline', 'disabled', undefined],
    ]);
    expect(all.frames.find((frame) => frame.id === 'current outline hover')?.src).toContain('&interaction=hover');
    expect(sketchMatrixOf({ ...shown, sketch: withTargets, size: '520' }).interaction).toBe('all');
  });

  it('has a column for the current part and each variant, and a row per state any of them has', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part({ states: ['default'] }),
      sketch: sketch({
        targets: [
          { variant: 'a', states: ['default', 'loading'] },
          { variant: 'b', states: ['default'] },
        ],
      }),
    });

    expect(matrix.columns.map((column) => column.label)).toEqual(['current', 'a', 'b']);
    expect(matrix.sizes).toEqual([]);
    expect(matrix.frames.map((frame) => [frame.column, frame.row, frame.width])).toEqual([
      ['current', 'default', undefined],
      ['current', 'loading', undefined],
      ['a', 'default', undefined],
      ['a', 'loading', undefined],
      ['b', 'default', undefined],
      ['b', 'loading', undefined],
    ]);
    expect(matrix.frames[0]?.src).toContain('&fit');
    expect(matrix.frames[0]?.src).not.toContain('variant=');
    expect(matrix.frames[3]?.src).toContain('&sketch=components%2Fbutton&variant=a');
    expect(matrix.frames[3]?.screenshot).toContain('&sketch=components%2Fbutton&variant=a');
    expect(new Set(matrix.frames.map((frame) => frame.id)).size).toBe(matrix.frames.length);
  });

  it('draws an empty cell without a place where a column lacks the state of the row', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part({ states: ['default'] }),
      sketch: sketch({
        targets: [
          { variant: 'a', states: ['default'] },
          { variant: 'b', states: ['default', 'disabled'] },
        ],
      }),
    });
    const empty = matrix.frames.filter((frame) => frame.empty !== undefined);

    expect(empty.map((frame) => [frame.column, frame.row, frame.empty, frame.place])).toEqual([
      ['current', 'disabled', 'disabled ist neu in diesem Sketch. Aktuell gibt es: default', undefined],
      ['a', 'disabled', 'a hat keinen Zustand disabled', undefined],
    ]);
    expect(empty.every((frame) => frame.src === '' && frame.screenshot === undefined)).toBe(true);
  });

  it('names the states the merged part has in the current cell of a state that is new in the sketch', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part({ states: ['part', 'empty'] }),
      sketch: sketch({
        variants: ['a'],
        targets: [{ variant: 'a', states: ['part', 'empty', 'fit'], unchanged: ['part', 'empty'] }],
      }),
    });
    const current = matrix.frames.filter((frame) => frame.column === 'current');

    expect(current.map((frame) => [frame.row, frame.empty])).toEqual([
      ['fit', 'fit ist neu in diesem Sketch. Aktuell gibt es: part, empty'],
      ['part', undefined],
    ]);
  });

  it('gives every cell of a page the picked preset, or the first one', () => {
    const page = part({ layer: 'pages', name: 'home', states: ['default'] });
    const pageSketch = sketch({ target: 'pages/home', layer: 'pages', name: 'home', variants: ['a'] });

    const first = sketchMatrixOf({ ...source, part: page, sketch: pageSketch });
    const desktop = sketchMatrixOf({ ...source, part: page, sketch: pageSketch, size: 'desktop' });

    expect(first.sizes).toEqual(['phone', 'desktop']);
    expect(first.frames.map((frame) => [frame.width, frame.height, frame.label])).toEqual([
      [390, 844, 'phone'],
      [390, 844, 'phone'],
    ]);
    expect(desktop.frames[1]?.screenshot).toContain('&preset=desktop');
  });

  it('offers the widths of the part and every variant, sorted', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part({ widths: [480, 240] }),
      sketch: sketch({ targets: [{ variant: 'a', states: ['default'], widths: [360, 240] }] }),
      size: '360',
    });

    expect(matrix.sizes).toEqual(['240', '360', '480']);
    expect(matrix.frames.every((frame) => frame.width === 360 && frame.label === '360 px')).toBe(true);
    expect(matrix.frames[0]?.screenshot).toContain('&width=360');
  });

  it('draws no frames for a variant that is still an untouched copy while the sketch is in progress', () => {
    const report = { message: 'variant b, phone', updatedAt: '', variant: 'b' };
    const activity = { b: { changedAt: null, untouched: true } };
    const copy = sketchMatrixOf({ ...source, part: part(), sketch: sketch({ report, activity }) });
    const reported = sketchMatrixOf({ ...source, part: part(), sketch: sketch({ report }) });
    const ready = sketchMatrixOf({ ...source, part: part(), sketch: sketch({ report, activity, status: 'ready' }) });

    expect(copy.columns.find((column) => column.key === 'b')).toEqual({
      key: 'b',
      label: 'b · wird gezeichnet …',
      drawing: true,
    });
    expect(copy.frames.some((frame) => frame.column === 'b')).toBe(false);
    expect(reported.columns.find((column) => column.key === 'b')?.drawing).toBe(false);
    expect(reported.frames.some((frame) => frame.column === 'b')).toBe(true);
    expect(ready.frames.some((frame) => frame.column === 'b')).toBe(true);
  });

  // B1068: a report or a file change keeps a variant drawing for 5 minutes, then the head ends it by itself.
  it('labels a variant drawing for 5 minutes after its report or file change, and draws its frames all along', () => {
    const report = { message: 'variant b, phone', updatedAt: '2026-10-27T12:00:00Z', variant: 'b' };
    const activity = { c: { changedAt: '2026-10-27T12:00:00Z', untouched: false } };
    const at = (time: string) =>
      sketchMatrixOf({
        ...source,
        part: part(),
        sketch: sketch({ report, activity, variants: ['a', 'b', 'c'] }),
        now: Date.parse(time),
      });
    const fresh = at('2026-10-27T12:04:59Z');
    const silent = at('2026-10-27T12:05:00Z');
    const labelOf = (matrix: ReturnType<typeof at>, key: string) =>
      matrix.columns.find((column) => column.key === key)?.label;

    expect([labelOf(fresh, 'b'), labelOf(fresh, 'c')]).toEqual(['b · wird gezeichnet …', 'c · wird gezeichnet …']);
    expect(fresh.frames.some((frame) => frame.column === 'b')).toBe(true);
    // B695: a silent agent is the host's concern, so the head carries no note about the missing report.
    expect([labelOf(silent, 'b'), labelOf(silent, 'c')]).toEqual(['b', 'c']);
    expect(silent.frames.some((frame) => frame.column === 'b')).toBe(true);
  });

  it('names the first author of a variant in its head, counts the rest, and lists all in the title', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part(),
      sketch: sketch({
        status: 'ready',
        variantInfo: { a: { authors: ['gemini-3-argon'] }, b: { authors: ['gpt-5.6-sol', 'claude-opus-5-5'] } },
      }),
    });
    const unauthored = sketchMatrixOf({ ...source, part: part(), sketch: sketch({ status: 'ready' }) });

    expect(matrix.columns.slice(1)).toEqual([
      { key: 'a', label: 'a · gemini-3-argon', title: 'a von gemini-3-argon', drawing: false },
      { key: 'b', label: 'b · gpt-5.6-sol +1', title: 'b von gpt-5.6-sol, claude-opus-5-5', drawing: false },
    ]);
    expect(unauthored.columns.slice(1)).toEqual([
      { key: 'a', label: 'a', drawing: false },
      { key: 'b', label: 'b', drawing: false },
    ]);
  });

  it('shows the note of a variant in its head', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: part(),
      sketch: sketch({ status: 'ready', variantInfo: { a: { note: 'Pill shape' }, b: {} } }),
    });

    expect(matrix.columns.slice(1)).toEqual([
      { key: 'a', label: 'a', note: 'Pill shape', drawing: false },
      { key: 'b', label: 'b', drawing: false },
    ]);
  });

  describe('unchanged states', () => {
    const shell = part({ states: ['system', 'hidden'] });
    const unchanging = sketch({
      variants: ['a', 'b'],
      targets: [
        { variant: 'a', states: ['system', 'hidden'], unchanged: ['system'] },
        { variant: 'b', states: ['system', 'hidden', 'inbox'], unchanged: ['system'] },
      ],
    });
    const rowsOf = (matrix: ReturnType<typeof sketchMatrixOf>) => [...new Set(matrix.frames.map((frame) => frame.row))];

    it('folds a state every variant draws as current does into a head without frames, below the changed rows', () => {
      const matrix = sketchMatrixOf({ ...source, part: shell, sketch: unchanging });

      expect(rowsOf(matrix)).toEqual(['hidden', 'inbox']);
    });

    it('draws an opened state below the changed rows, under its head', () => {
      const matrix = sketchMatrixOf({ ...source, part: shell, sketch: unchanging, openStates: { system: true } });

      expect(rowsOf(matrix)).toEqual(['hidden', 'inbox', 'system']);
    });

    it('opens the first folded state by default when no visible row draws the current part', () => {
      const onlyUnchanged = part({ states: ['system'] });
      const matrix = sketchMatrixOf({ ...source, part: onlyUnchanged, sketch: unchanging });
      const current = matrix.frames.filter((frame) => frame.column === 'current');

      expect(rowsOf(matrix)).toEqual(['hidden', 'inbox', 'system']);
      expect(current.some((frame) => frame.src !== '' && frame.row === 'system')).toBe(true);
    });

    it('keeps a state one variant changes', () => {
      const changedInB = sketch({
        variants: ['a', 'b'],
        targets: [
          { variant: 'a', states: ['system', 'hidden'], unchanged: ['system'] },
          { variant: 'b', states: ['system', 'hidden'], unchanged: [] },
        ],
      });

      expect(rowsOf(sketchMatrixOf({ ...source, part: shell, sketch: changedInB }))).toEqual(['system', 'hidden']);
    });

    it('heads the first interaction row of a folded state when every interaction shows', () => {
      const matrix = sketchMatrixOf({
        ...source,
        part: { ...shell, interactions: ['hover'] },
        sketch: unchanging,
        openStates: { system: true },
      });

      expect(rowsOf(matrix).slice(-2)).toEqual(['system · rest', 'system · hover']);
    });
  });

  describe('several targets', () => {
    const button = part({ states: ['default'] });
    const card = part({ name: 'card', states: ['plain', 'raised'] });
    const twoTargets = sketch({
      variants: ['a'],
      targetParts: ['components/button', 'components/card'],
      targets: [
        { part: 'components/button', variant: 'a', states: ['default'] },
        { part: 'components/card', variant: 'a', states: ['plain', 'raised', 'flat'], unchanged: ['plain'] },
      ],
    });
    const matrixOf = (openStates: Record<string, boolean> = {}) =>
      sketchMatrixOf({ ...source, product: product([button, card]), part: button, sketch: twoTargets, openStates });

    it('shows the states of every target part, each part its own row group named by the part, and a one-target sketch as before', () => {
      const matrix = matrixOf();
      const rows = [...new Map(matrix.frames.map((frame) => [frame.row, frame])).values()];

      expect(rows.map((frame) => [frame.row, frame.rowGroup])).toEqual([
        ['default', 'components/button'],
        ['components/card raised', 'components/card'],
        ['components/card flat', 'components/card'],
      ]);
      expect(
        matrix.frames.filter((frame) => frame.row === 'components/card raised').map((frame) => frame.place?.part),
      ).toEqual(['components/card', 'components/card']);
      expect(
        matrix.frames.find((frame) => frame.row === 'components/card flat' && frame.column === 'current')?.empty,
      ).toBe('flat ist neu in diesem Sketch. Aktuell gibt es: plain, raised');

      const single = sketchMatrixOf({
        ...source,
        part: button,
        sketch: sketch({
          variants: ['a'],
          targetParts: ['components/button'],
          targets: [{ variant: 'a', states: ['default'] }],
        }),
      });

      expect(single.frames.map((frame) => [frame.row, frame.rowGroup])).toEqual([
        ['default', undefined],
        ['default', undefined],
      ]);
    });

    it('opens an unchanged state of a later target by its part and state', () => {
      expect(matrixOf({ 'components/card plain': true }).frames.map((frame) => frame.row)).toContain(
        'components/card plain',
      );
    });
  });

  describe('a sketch named apart from its part', () => {
    const button = part({ states: ['default', 'hover'] });
    const edit = sketch({
      target: 'components/button@edit',
      variants: ['new', 'old'],
      targetParts: ['components/button'],
      targets: [
        { part: 'components/button', variant: 'new', states: ['default', 'hover'] },
        { part: 'components/button', variant: 'old', states: ['default', 'hover'] },
      ],
    });

    it('draws the target part in every column, as the sketch for each variant', () => {
      const matrix = sketchMatrixOf({ ...source, product: product([button]), part: button, sketch: edit });
      const variantFrames = matrix.frames.filter((frame) => frame.column === 'new' || frame.column === 'old');

      expect([...new Set(matrix.frames.map((frame) => frame.row))]).toEqual(['default', 'hover']);
      expect(matrix.frames.every((frame) => frame.rowGroup === undefined && frame.empty === undefined)).toBe(true);
      expect(variantFrames.map((frame) => frame.place?.sketch)).toEqual(
        variantFrames.map((frame) => ({ target: 'components/button@edit', variant: frame.column })),
      );
      expect(variantFrames.every((frame) => frame.place?.part === 'components/button')).toBe(true);
      expect(variantFrames.every((frame) => new URL(frame.src).searchParams.get('part') === 'components/button')).toBe(
        true,
      );
    });
  });

  describe('rounds', () => {
    const rounded = sketch({
      status: 'ready',
      variants: ['a', 'b', 'c'],
      rounds: [
        { key: 'r1', title: 'Pill or square', note: 'Too round' },
        { key: 'r2', title: 'Combined', note: '' },
      ],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1', authors: ['gpt-5.6-sol'] }, c: { round: 'r2' } },
    });

    it('shows the open round as its band, and drops an older round with no head', () => {
      const matrix = sketchMatrixOf({ ...source, part: part(), sketch: rounded });

      expect(matrix.columns).toEqual([
        { key: 'current', label: 'current', drawing: false },
        { key: 'c', label: 'c', drawing: false, group: { key: 'round r2', label: 'r2 · Combined' } },
      ]);
      expect([...new Set(matrix.frames.map((frame) => frame.column))]).toEqual(['current', 'c']);
    });

    it('gives every open band its own rows, labelled by state', () => {
      const matrix = sketchMatrixOf({ ...source, part: part(), sketch: rounded, openRounds: { r1: true, r2: true } });

      expect(matrix.columns.map((column) => [column.key, column.group?.key])).toEqual([
        ['current', undefined],
        ['c', 'round r2'],
        ['a', 'round r1'],
        ['b', 'round r1'],
      ]);
      expect(matrix.frames.map((frame) => [frame.column, frame.row])).toEqual([
        ['current', 'round r2 default'],
        ['current', 'round r2 disabled'],
        ['c', 'round r2 default'],
        ['c', 'round r2 disabled'],
        ['a', 'round r1 default'],
        ['a', 'round r1 disabled'],
        ['b', 'round r1 default'],
        ['b', 'round r1 disabled'],
      ]);
    });

    it('puts the current column in a band of its own while no round is open', () => {
      const matrix = sketchMatrixOf({ ...source, part: part(), sketch: rounded, openRounds: { r1: false, r2: false } });

      expect(matrix.columns).toEqual([{ key: 'current', label: 'current', drawing: false }]);
      expect(matrix.frames.map((frame) => frame.row)).toEqual(['current default', 'current disabled']);
    });

    it('marks no frame of a sketch in progress as pending', () => {
      const drawing = sketchMatrixOf({
        ...source,
        part: part(),
        sketch: { ...rounded, status: 'in progress' },
        openRounds: { r1: true, r2: true },
      });

      // B695: the human only waits while the agent draws, so the frames carry no drawing label.
      expect(drawing.frames.some((frame) => 'pending' in frame)).toBe(false);
    });

    it('offers only the interactions of the part and of open rounds', () => {
      const targets = [
        { variant: 'a', states: ['default'], interactions: ['disabled'] },
        { variant: 'c', states: ['default'] },
      ];

      expect(sketchMatrixOf({ ...source, part: null, sketch: { ...rounded, targets } }).interactions).toEqual(['rest']);
      expect(
        sketchMatrixOf({ ...source, part: null, sketch: { ...rounded, targets }, openRounds: { r1: true, r2: true } })
          .interactions,
      ).toEqual(['rest', 'disabled']);
    });

    it('shows only the round the user chose, and keeps a new round open', () => {
      const matrix = sketchMatrixOf({ ...source, part: part(), sketch: rounded, openRounds: { r1: true, r2: false } });

      expect(matrix.columns.map((column) => [column.key, column.group?.label, column.group?.note])).toEqual([
        ['current', undefined, undefined],
        ['a', 'r1 · Pill or square', 'Too round'],
        ['b', 'r1 · Pill or square', 'Too round'],
      ]);
      expect(matrix.columns[2]?.label).toBe('b · gpt-5.6-sol');
      expect(sketchRoundsOf(rounded, { openRounds: { r1: false } }).map((round) => round.open)).toEqual([false, true]);
    });

    it('folds the older rounds again when a newer round came after the choice', () => {
      const third = { ...rounded, rounds: [...(rounded.rounds ?? []), { key: 'r3', title: 'Smaller', note: '' }] };
      const chosen = { r1: true, r2: true };

      expect(sketchRoundsOf(rounded, { openRounds: chosen }).map((round) => round.open)).toEqual([true, true]);
      expect(sketchRoundsOf(third, { openRounds: chosen }).map((round) => round.open)).toEqual([false, false, true]);
    });

    it('shows one untitled round, and data older than rounds, as plain variant columns', () => {
      const old = sketchMatrixOf({ ...source, part: part(), sketch: sketch({ status: 'ready' }) });
      const one = sketchMatrixOf({
        ...source,
        part: part(),
        sketch: sketch({
          status: 'ready',
          rounds: [{ key: 'r1', title: '', note: '' }],
          variantInfo: { a: { round: 'r1' }, b: { round: 'r1' } },
        }),
      });

      for (const matrix of [old, one]) {
        expect(matrix.columns).toEqual([
          { key: 'current', label: 'current', drawing: false },
          { key: 'a', label: 'a', drawing: false },
          { key: 'b', label: 'b', drawing: false },
        ]);
      }
    });
  });

  it('shows only variants for a new part, and fails a variant that does not load', () => {
    const matrix = sketchMatrixOf({
      ...source,
      part: null,
      sketch: sketch({
        targets: [
          { variant: 'a', states: ['empty'] },
          { variant: 'b', states: [], error: 'boom' },
        ],
      }),
    });

    expect(matrix.columns.map((column) => column.key)).toEqual(['a', 'b']);
    expect(matrix.frames.map((frame) => [frame.column, frame.row, frame.error])).toEqual([
      ['a', 'empty', undefined],
      ['b', 'empty', 'boom'],
    ]);
  });
});

describe('picking a variant', () => {
  it('allows a pick only on a ready sketch and a variant without problems', () => {
    const problems = [{ variant: 'b', problems: [{ rule: 'LAYER', file: 'x', message: 'm' }] }];

    expect(canPick(sketch(), 'a')).toBe(false);
    expect(canPick(sketch({ status: 'ready', problems }), 'a')).toBe(true);
    expect(canPick(sketch({ status: 'ready', problems }), 'b')).toBe(false);
  });

  it('labels a variant its agent withdrew as withdrawn by the agent, and a designer rejection as rejected', () => {
    const decidedAt = '2026-10-30T11:00:00.000Z';
    const button = part();
    const judged = sketch({
      variants: ['a', 'b'],
      rejections: {
        a: [{ by: 'designer', decidedAt, reason: 'zu laut' }],
        b: [{ by: 'agent', decidedAt, reason: 'identisch mit a', status: 'withdrawn', withdrawnBy: 'model-x' }],
      },
    });
    const columns = sketchMatrixOf({ port: 4400, product: product([button]), part: button, sketch: judged }).columns;
    const columnOf = (key: string) => columns.find((column) => column.key === key);

    expect(columnOf('a')?.label).toContain('abgelehnt');
    expect(columnOf('a')?.note).toContain('Abgelehnt: zu laut');
    expect(columnOf('b')?.label).toContain(SYSTEM_TREE_LABELS.withdrawn);
    expect(columnOf('b')?.label).not.toContain('abgelehnt');
    expect(columnOf('b')?.note).toContain(`${SYSTEM_TREE_LABELS.withdrawnWith('identisch mit a')} (von model-x)`);
    // B695: a withdrawn variant reads withdrawn, without naming the agent, in its tag and its tooltip.
    expect(SYSTEM_TREE_LABELS.withdrawn).toBe(SYSTEM_TREE_LABELS.withdrawnLabel);
    expect(SYSTEM_TREE_LABELS.withdrawnWith('x')).toBe(`${SYSTEM_TREE_LABELS.withdrawnLabel}: x`);
    expect(SYSTEM_TREE_LABELS.withdrawnLabel).not.toMatch(/agent/i);
  });

  it('leaves out a variant its agent withdrew when asked to, and shows it again once reopened', () => {
    const decidedAt = '2026-10-30T11:00:00.000Z';
    const button = part();
    const withdrawn = { by: 'agent' as const, decidedAt, status: 'withdrawn' as const, withdrawnBy: 'model-x' };
    const keysOf = (judged: ReturnType<typeof sketch>, hideWithdrawn: boolean) =>
      sketchMatrixOf({
        port: 4400,
        product: product([button]),
        part: button,
        sketch: judged,
        hideWithdrawn,
      }).columns.map((column) => column.key);
    const judged = sketch({
      variants: ['a', 'b', 'c'],
      rejections: { a: [{ by: 'designer', decidedAt }], b: [withdrawn] },
    });
    const reopened = sketch({
      variants: ['a', 'b'],
      rejections: { b: [{ ...withdrawn, reopened: { by: 'designer', decidedAt } }] },
    });

    expect(keysOf(judged, true)).not.toContain('b');
    expect(keysOf(judged, true)).toEqual(expect.arrayContaining(['a', 'c']));
    expect(keysOf(judged, false)).toContain('b');
    expect(keysOf(reopened, true)).toContain('b');
  });

  it('takes a rejected variant out of the pick until it is reopened', () => {
    const decidedAt = '2026-10-30T11:00:00.000Z';
    const rejected = sketch({
      status: 'ready',
      decision: { kind: 'pick', variant: 'a', decidedAt },
      rejections: { a: [{ by: 'designer', decidedAt }] },
    });
    const reopened = sketch({
      status: 'ready',
      decision: { kind: 'pick', variant: 'a', decidedAt },
      rejections: { a: [{ by: 'designer', decidedAt, reopened: { by: 'agent', decidedAt } }] },
    });

    expect(canPick(rejected, 'a')).toBe(false);
    expect(canPick(reopened, 'a')).toBe(true);
  });
});

describe('a sketch that is gone', () => {
  it('shows the part a merged or removed sketch targeted, and a picked part as itself', () => {
    expect(pickedPartKeyOf('sketch:components/tree')).toBe('components/tree');
    expect(pickedPartKeyOf('components/card')).toBe('components/card');
    expect(pickedPartKeyOf(null)).toBeNull();
  });
});

describe('sketchScopedTo', () => {
  const several = sketch({
    target: 'foundations/colors',
    targetParts: ['foundations/colors', 'foundations/type', 'elements/hero'],
    variants: ['a'],
    targets: [
      { variant: 'a', part: 'foundations/colors', states: ['surface-dark'] },
      { variant: 'a', part: 'elements/hero', states: ['knight', 'dune'] },
    ],
  });

  it('draws the frames of a later target part that the product does not list', () => {
    const rows = sketchRowsOf({
      port: 4400,
      product: product(),
      part: null,
      sketch: sketchScopedTo(several, 'elements/hero'),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });

    expect(rows.map((row) => [row.key, row.shots.map((shot) => shot.state)])).toEqual([['a', ['knight', 'dune']]]);
    expect(new URL(rows[0]!.shots[0]!.src).searchParams.get('part')).toBe('elements/hero');
  });

  it('keeps the sketch for its first part, a part it has not, or none', () => {
    expect(sketchScopedTo(several, 'foundations/colors')).toBe(several);
    expect(sketchScopedTo(several, 'elements/other')).toBe(several);
    expect(sketchScopedTo(several, null)).toBe(several);
  });
});

describe('sketchRowsOf', () => {
  it('shows a base state a variant of an inherited part does not draw from the part now, marked inherited', () => {
    const button = part({ name: 'button', states: ['filled', 'disabled'] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([button]),
      part: button,
      sketch: sketch({ targets: [{ variant: 'a', states: ['disabled'], inherited: ['filled'] }] }),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });
    const shots = rows.find((row) => row.key === 'a')?.shots ?? [];

    expect(
      shots.map(({ state, inherited, changed, src }) => ({
        state,
        inherited,
        changed,
        variant: new URL(src).searchParams.get('variant'),
      })),
    ).toEqual([
      { state: 'disabled', inherited: undefined, changed: null, variant: 'a' },
      { state: 'filled', inherited: true, changed: false, variant: null },
    ]);
  });

  // Tom's B1213 decision: the sketch frame edge is the design edge.
  it('fits a sketch frame and its picture to the design without the frame padding (B1213)', () => {
    const card = part({ name: 'title-card', states: ['series-season'] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([card]),
      part: card,
      sketch: sketch(),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });

    for (const shot of rows.flatMap((row) => row.shots)) {
      expect(new URL(shot.src).searchParams.has('bare')).toBe(true);
      expect(new URL(shot.picture).searchParams.has('bare')).toBe(true);
    }
  });

  it('renews the Aktuell row only with its own revision, so a variant edit keeps its frames and pictures', () => {
    const button = part({ name: 'button' });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([button]),
      part: button,
      sketch: sketch(),
      variants: ['a'],
      epoch: 1,
      revision: 7,
      currentRevision: 3,
    });
    const revisionsOf = (key: string) =>
      rows
        .find((row) => row.key === key)
        ?.shots.flatMap((shot) => [shot.src, shot.picture].map((src) => new URL(src).searchParams.get('revision')));

    expect(revisionsOf(CURRENT)).toEqual(['3', '3', '3', '3']);
    expect(revisionsOf('a')).toEqual(['7', '7', '7', '7']);
  });

  it('fits a part without widths to its content, not to the widths of another target part', () => {
    const colors = part({ layer: 'foundations', name: 'colors', states: ['surface-dark', 'accent-dark'] });
    const card = part({ layer: 'elements', name: 'title-card', widths: [168, 112] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([colors, card]),
      part: colors,
      sketch: sketch({
        target: 'foundations/colors',
        layer: 'foundations',
        name: 'colors',
        variants: ['a'],
        targetParts: ['foundations/colors', 'elements/title-card'],
        targets: [
          { part: 'foundations/colors', variant: 'a', states: ['surface-dark', 'accent-dark'] },
          { part: 'elements/title-card', variant: 'a', states: ['default'], widths: [168, 112] },
        ],
      }),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });

    expect(rows.map((row) => row.width)).toEqual([null, null]);
    expect(rows.flatMap((row) => row.shots.map((shot) => new URL(shot.src).searchParams.has('fit')))).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('folds a title card state the variant draws like its rest state at every width, and names it on the rest cell', () => {
    const rest = ['film', 'film-4k'];
    const states = rest.flatMap((row) => [row, `${row}-hover`, `${row}-focus-visible`, `${row}-active`]);
    const card = part({ layer: 'elements', name: 'title-card', states, widths: [168, 112] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([card]),
      part: card,
      sketch: sketchScopedTo(
        sketch({
          target: 'foundations/colors',
          layer: 'foundations',
          name: 'colors',
          variants: ['a'],
          targetParts: ['foundations/colors', 'elements/title-card'],
          targets: [
            {
              part: 'elements/title-card',
              variant: 'a',
              states,
              widths: [168, 112],
              unchanged: [],
              sameAsRest: Object.fromEntries(
                rest.flatMap((row) => [
                  [`${row}-hover`, row],
                  [`${row}-active`, row],
                ]),
              ),
            },
          ],
        }),
        'elements/title-card',
      ),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });
    const variant = shownSketchRowsOf({ listed: rows }).find((row) => row.key === 'a');

    expect(variant?.shots.map((shot) => [shot.state, shot.restOf ?? []])).toEqual([
      ['film · 112', ['film-hover', 'film-active']],
      ['film · 168', ['film-hover', 'film-active']],
      ['film-focus-visible · 112', []],
      ['film-focus-visible · 168', []],
      ['film-4k · 112', ['film-4k-hover', 'film-4k-active']],
      ['film-4k · 168', ['film-4k-hover', 'film-4k-active']],
      ['film-4k-focus-visible · 112', []],
      ['film-4k-focus-visible · 168', []],
    ]);
    expect(shownSketchRowsOf({ listed: rows, open: true }).find((row) => row.key === 'a')?.shots).toHaveLength(16);
  });

  it('folds a state into its rest only at the widths it draws like rest', () => {
    const card = part({ layer: 'elements', name: 'title-card', states: ['film', 'film-hover'], widths: [168, 112] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([card]),
      part: card,
      sketch: sketch({
        target: 'elements/title-card',
        layer: 'elements',
        name: 'title-card',
        variants: ['a'],
        targets: [
          {
            variant: 'a',
            states: ['film', 'film-hover'],
            widths: [168, 112],
            unchanged: [],
            sameAsRestAtSizes: { 'film-hover': { rest: 'film', sizes: ['168'] } },
          },
        ],
      }),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });
    const variant = shownSketchRowsOf({ listed: rows }).find((row) => row.key === 'a');

    expect(variant?.shots.map((shot) => [shot.state, shot.restOf ?? []])).toEqual([
      ['film · 112', []],
      ['film · 168', ['film-hover']],
      ['film-hover · 112', []],
    ]);
  });

  it('draws an element sketch state at every width the element declares, desktop as well as mobile', () => {
    const hero = part({ layer: 'elements', name: 'hero', states: ['knight', 'dune'], widths: [1440, 390] });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([hero]),
      part: hero,
      sketch: sketchScopedTo(
        sketch({
          target: 'foundations/colors',
          layer: 'foundations',
          name: 'colors',
          variants: ['a'],
          targetParts: ['foundations/colors', 'elements/hero'],
          targets: [{ part: 'elements/hero', variant: 'a', states: ['knight', 'dune'], widths: [1440, 390] }],
        }),
        'elements/hero',
      ),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });
    const variant = rows.find((row) => row.key === 'a');

    expect(variant?.width).toBe(390);
    expect(variant?.shots.map((shot) => [shot.state, shot.width ?? variant.width, shot.place])).toEqual([
      ['knight · 390', 390, { state: 'knight', size: '390' }],
      ['knight · 1440', 1440, { state: 'knight', size: '1440' }],
      ['dune · 390', 390, { state: 'dune', size: '390' }],
      ['dune · 1440', 1440, { state: 'dune', size: '1440' }],
    ]);
  });

  it('renews a variant row only with the revision of that variant', () => {
    const button = part({ name: 'button' });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([button]),
      part: button,
      sketch: sketch(),
      variants: ['a', 'b'],
      epoch: 1,
      revision: 7,
      variantRevisions: { a: 5 },
    });
    const revisionOf = (key: string) =>
      new Set(rows.find((row) => row.key === key)?.shots.map((shot) => new URL(shot.src).searchParams.get('revision')));

    expect(revisionOf('a')).toEqual(new Set(['5']));
    expect(revisionOf('b')).toEqual(new Set(['7']));
  });

  it('gives each variant row a state only the variants declare, and leaves it out of the Aktuell row', () => {
    const badge = part({ name: 'button' });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([badge]),
      part: badge,
      sketch: sketch({
        variants: ['a', 'b'],
        targets: ['a', 'b'].map((variant) => ({
          part: 'components/button',
          variant,
          states: ['default', 'disabled', 'failed'],
          unchanged: ['default', 'disabled'],
        })),
      }),
      variants: ['a', 'b'],
      epoch: 1,
      revision: 1,
    });

    expect(rows.map((row) => [row.key, row.shots.map((shot) => `${shot.state}:${shot.changed}`)])).toEqual([
      [CURRENT, ['default:false', 'disabled:false']],
      ['a', ['default:false', 'disabled:false', 'failed:true']],
      ['b', ['default:false', 'disabled:false', 'failed:true']],
    ]);
  });

  it('draws a variant row in the states of the part now while the listing carries no targets yet', () => {
    const badge = part({ name: 'button' });
    const rows = sketchRowsOf({
      port: 4400,
      product: product([badge]),
      part: badge,
      sketch: sketch({ variants: ['a'] }),
      variants: ['a'],
      epoch: 1,
      revision: 1,
    });

    expect(rows[1]?.shots.map((shot) => `${shot.state}:${shot.changed}`)).toEqual(['default:null', 'disabled:null']);
  });
});

describe('variantStatesOf', () => {
  const now = Date.parse('2026-11-30T16:00:00.000Z');
  const sketch = (overrides: Partial<ListedSketch>) =>
    ({ status: 'in progress', variants: ['g', 'h'], ...overrides }) as ListedSketch;

  // Tom 30.11. (B1068 round 3): h kept "zeichnet" after its agent stopped; g, drawn in too, showed none.
  it('derives drawing from recent file changes, so a stopped agent ends it', () => {
    const states = variantStatesOf(
      sketch({
        report: { variant: 'h', updatedAt: '2026-11-30T15:40:00.000Z', message: '', author: null },
        activity: {
          g: { changedAt: '2026-11-30T15:58:00.000Z', untouched: false },
          h: { changedAt: '2026-11-30T15:40:00.000Z', untouched: false },
        },
      }),
      now,
    );

    expect([...states.drawing]).toEqual(['g']);
  });

  it('marks untouched copies and nothing on a ready sketch', () => {
    const activity = { g: { changedAt: null, untouched: true }, h: { changedAt: null, untouched: false } };

    expect([...variantStatesOf(sketch({ activity }), now).untouched]).toEqual(['g']);
    expect(variantStatesOf(sketch({ activity, status: 'ready' }), now).untouched.size).toBe(0);
  });
});

describe('variantNoteOf', () => {
  const rounds = [
    { key: 'r1', title: '', note: 'Note from sketch creation' },
    { key: 'r2', title: 'Second', note: 'Note of round two' },
  ];

  // Tom 30.11. (B1068): d, e and f each showed the one round note instead of a note of their own.
  it('shows a round note only on the one variant of its round', () => {
    const sketch = {
      rounds,
      variantInfo: { a: { round: 'r1' }, b: { round: 'r2', note: 'Own note' }, c: { round: 'r2' }, d: {} },
    };

    expect(variantNoteOf(sketch, 'a')).toBe('');
    expect(variantNoteOf(sketch, 'b')).toBe('Own note');
    expect(variantNoteOf(sketch, 'c')).toBe('');
    expect(variantNoteOf(sketch, 'd')).toBe('');
    expect(variantNoteOf({ rounds, variantInfo: { a: { round: 'r1' }, b: { round: 'r2' } } }, 'b')).toBe(
      'Note of round two',
    );
    expect(variantNoteOf({ variantInfo: {} }, 'a')).toBe('');
  });
});
