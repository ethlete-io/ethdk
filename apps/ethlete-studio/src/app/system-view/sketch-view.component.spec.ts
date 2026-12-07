import { WritableSignal, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideColorThemesWithTailwind4 } from '@ethlete/core';
import { ListedComment, ListedPart, ListedProduct, ListedSketch } from '../../host/design';
import { SKETCHES_LABELS, MERGE_LABELS } from '../i18n/sketches-labels';
import { SYSTEM_LABELS } from '../i18n/system-labels';
import { THEMES } from '../../themes';
import { injectCommentStore, provideCommentStore } from './comment-store';
import { SketchViewComponent, frameFitsCell, liveShotsOf, nearShotsOf } from './sketch-view.component';
import { undecidedShotsOf } from './undecided-shots';
import { SketchPickRequest } from './sketch-pick';
import { SketchesComponent } from '../design-parts/sketches/sketches.component';

const PRODUCT: ListedProduct = { name: 'web', base: null, presets: {}, parts: [], problems: [] };

const SKETCH: ListedSketch = {
  target: 'components/card',
  status: 'ready',
  createdAt: '2026-10-27T10:00:00Z',
  product: 'web',
  layer: 'components',
  name: 'card',
  dir: 'card',
  variants: ['a', 'b'],
  problems: [],
};

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

class SilentResizeObserver {
  public observe() {
    return undefined;
  }

  public unobserve() {
    return undefined;
  }

  public disconnect() {
    return undefined;
  }
}

class SilentEventSource {
  public addEventListener() {
    return undefined;
  }

  public removeEventListener() {
    return undefined;
  }

  public close() {
    return undefined;
  }
}

const settle = async (fixture: ComponentFixture<SketchViewComponent>) => {
  for (let round = 0; round < 5; round++) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
};

const SHELL = {
  tree: { layers: [] },
  product: 'web',
  products: ['web'],
  project: 'ethlete-sdk',
  projects: ['ethlete-sdk'],
  panel: 'open' as const,
};

const ROUNDED = {
  ...SKETCH,
  rounds: [
    { key: 'r1', title: 'First', note: '' },
    { key: 'r2', title: 'Second', note: '' },
  ],
  variantInfo: { a: { round: 'r1' }, b: { round: 'r2', note: 'Calmer' } },
  targets: ['a', 'b'].map((variant) => ({ variant, states: ['default'], interactions: [], unchanged: [] })),
} satisfies ListedSketch;

const CARD: ListedPart = {
  layer: 'components',
  name: 'card',
  origin: 'product',
  note: null,
  states: ['default'],
  problems: [],
};

const render = async (
  sketch: ListedSketch,
  fetch: (url: string, init?: RequestInit) => Promise<Response>,
  part: ListedPart | null = CARD,
  product: ListedProduct = PRODUCT,
) => {
  vi.stubGlobal('fetch', fetch);
  TestBed.runInInjectionContext(() => injectCommentStore()).connect(
    signal({ address: { port: 4402, product: 'web' }, revision: 0 }),
  );

  const fixture = TestBed.createComponent(SketchViewComponent);

  fixture.componentRef.setInput('port', 4402);
  fixture.componentRef.setInput('product', product);
  fixture.componentRef.setInput('sketch', sketch);
  fixture.componentRef.setInput('part', part);
  fixture.componentRef.setInput('cameraKey', 'web sketch:components/card');
  fixture.componentRef.setInput('shell', SHELL);
  fixture.autoDetectChanges();
  await settle(fixture);

  return { fixture, root: fixture.nativeElement as HTMLElement };
};

const noComments = (url: string) =>
  url.includes('/__design/comments') ? json({ comments: [], unreadable: [] }) : new Promise<Response>(() => undefined);

const buttonNamed = (root: HTMLElement, name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name,
  );

const confirmed = async (button: HTMLButtonElement | undefined, fixture: ComponentFixture<unknown>) => {
  button?.click();
  await fixture.whenStable();
  [...document.querySelectorAll<HTMLElement>('[data-sk-confirm]')].at(-1)?.click();
};

const typeReason = async (fixture: ComponentFixture<unknown>, reason: string) => {
  const field = [...document.querySelectorAll<HTMLTextAreaElement>('[role="alertdialog"] textarea')].at(-1);

  if (!field) return;

  field.value = reason;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await fixture.whenStable();
};

const discardConfirmed = async (root: HTMLElement, fixture: ComponentFixture<unknown>, reason = 'zu ähnlich') => {
  buttonNamed(root, 'Verwerfen')?.click();
  await fixture.whenStable();
  await typeReason(fixture, reason);
  [...document.querySelectorAll<HTMLElement>('[data-sk-confirm]')].at(-1)?.click();
};

const buttonsLabelled = (root: HTMLElement, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].filter((button) => button.textContent?.trim() === label);

const mergeButtons = (root: HTMLElement) => buttonsLabelled(root, SKETCHES_LABELS.merge);

const LIST_WIDTH = 10000;

const configure = () =>
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), provideCommentStore(), ...provideColorThemesWithTailwind4(THEMES)],
  });

describe('SketchViewComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('EventSource', SilentEventSource);
    vi.stubGlobal('ResizeObserver', SilentResizeObserver);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 1000));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-sk-rows') ? LIST_WIDTH : 0;
    });
    configure();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  // The sketch view shows one round at a time and opens the newest.
  it('draws the current page and the variants of the newest round, each as a live frame', async () => {
    const { root } = await render(ROUNDED, noComments);

    expect([...root.querySelectorAll('[data-sk-row]')].map((row) => row.getAttribute('data-sk-row'))).toEqual([
      'current',
      'b',
    ]);
    expect([
      ...new Set([...root.querySelectorAll('iframe')].map((frame) => new URL(frame.src).searchParams.get('variant'))),
    ]).toEqual([null, 'b']);
    expect(root.textContent).toContain('Calmer');
  });

  // The sketch view has no reject control, so a human comments or picks.
  it('draws no reject button on a variant', async () => {
    const { root } = await render(ROUNDED, noComments);
    const names = [...root.querySelectorAll('button')].map(
      (button) => `${button.getAttribute('aria-label') ?? ''} ${button.textContent ?? ''}`,
    );

    expect(names.filter((name) => /ablehn|reject/i.test(name))).toEqual([]);
  });

  it('keeps at most twelve near cells live and the stored picture in every cell', async () => {
    const states = ['default', 'hover', 'focus', 'active', 'disabled'];
    const wide = {
      ...SKETCH,
      targets: SKETCH.variants.map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
    } satisfies ListedSketch;

    const { root } = await render(wide, noComments, { ...CARD, states });

    expect(root.querySelectorAll('[data-shot]').length).toBe(15);
    expect(root.querySelectorAll('iframe[data-state]').length).toBe(12);
    expect(root.querySelectorAll('iframe[data-state] + ethlete-frame-shield.pointer-events-auto').length).toBe(12);
    expect(root.querySelectorAll('img[data-shot-picture]').length).toBe(15);
  });

  it('sizes a picture-only cell from its picture ratio at the first width, the one the use strip shows', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(168);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(287);

    const drawn = {
      ...SKETCH,
      targets: SKETCH.variants.map((variant) => ({ variant, states: ['default'], interactions: [], unchanged: [] })),
    } satisfies ListedSketch;
    const { fixture, root } = await render(drawn, noComments, { ...CARD, widths: [112, 168] });

    root.querySelectorAll('img[data-shot-picture]').forEach((picture) => picture.dispatchEvent(new Event('load')));
    await settle(fixture);

    const shots = (fixture.componentInstance['rows']() as { shots: { width?: number; height: number }[] }[]).flatMap(
      (row) => row.shots,
    );

    expect(shots.filter((shot) => shot.width === undefined).map((shot) => shot.height)).toEqual([191, 191, 191]);
  });

  it('shows no picture of the sketch opened before while the pictures of the next sketch load', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(390);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(844);

    const sketchOf = (name: string, states: string[]) =>
      ({
        ...SKETCH,
        target: `elements/${name}`,
        layer: 'elements',
        name,
        dir: `elements-${name}`,
        variants: ['a', 'b', 'c'],
        decision: undefined,
        rounds: [{ key: 'r1', title: 'Rahmen der App', note: '' }],
        variantInfo: { a: { round: 'r1' }, b: { round: 'r1' }, c: { round: 'r1' } },
        targets: ['a', 'b', 'c'].map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
      }) satisfies ListedSketch;
    const { fixture, root } = await render(sketchOf('hero', ['default', 'phone']), noComments, null);

    root.querySelectorAll('img[data-shot-picture]').forEach((picture) => picture.dispatchEvent(new Event('load')));
    await settle(fixture);

    fixture.componentRef.setInput('sketch', sketchOf('shell-app', ['desktop', 'phone']));
    await settle(fixture);

    const phone = root.querySelector('[data-shot="a phone"]')!;

    expect([...phone.querySelectorAll('img')].map((picture) => picture.getAttribute('src'))).not.toContainEqual(
      expect.stringContaining('hero'),
    );
    expect(fixture.componentInstance['loadingShots']().has('a phone')).toBe(true);
  });

  it('draws a picture narrower than its cell at its own size, so every cell shows the part at one scale', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(71);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(71);

    const drawn = {
      ...SKETCH,
      targets: SKETCH.variants.map((variant) => ({
        variant,
        states: ['icon-filled'],
        interactions: [],
        unchanged: [],
      })),
    } satisfies ListedSketch;
    const { fixture, root } = await render(drawn, noComments, { ...CARD, widths: [111] });

    root.querySelectorAll('img[data-shot-picture]').forEach((picture) => picture.dispatchEvent(new Event('load')));
    await settle(fixture);

    const rows = (
      fixture.componentInstance['rows']() as { key: string; width: number; shots: { height: number }[] }[]
    ).filter((row) => row.key !== 'current');

    expect(rows.map((row) => [row.width, ...row.shots.map((shot) => shot.height)])).toEqual(rows.map(() => [111, 71]));
    expect(
      [...root.querySelectorAll('img[data-shot-picture]')].every((picture) => !picture.classList.contains('w-full')),
    ).toBe(true);
  });

  it('narrows a row with a declared width to the width its part paints', async () => {
    const frames = [null, 'a', 'b'].map((variant) => ({
      part: 'components/card',
      variant,
      state: 'default',
      preset: null,
      width: 480,
      frame: { width: 312, height: 180 },
    }));
    const { fixture } = await render({ ...ROUNDED, shotFrames: frames }, noComments, { ...CARD, widths: [480] });
    const rows = fixture.componentInstance['rows']() as { key: string; width: number }[];

    expect(rows.map((row) => [row.key, row.width])).toEqual([
      ['current', 312],
      ['b', 312],
    ]);
  });

  it('keeps each shot of a declared width at the width it paints when another state fills the width', async () => {
    const states = ['default', 'phone'];
    const sketch = {
      ...ROUNDED,
      targets: ['a', 'b'].map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
      shotFrames: [null, 'a', 'b'].flatMap((variant) =>
        states.map((state) => ({
          part: 'components/card',
          variant,
          state,
          preset: null,
          width: 480,
          frame: { width: state === 'phone' ? 480 : 312, height: 180 },
        })),
      ),
    } satisfies ListedSketch;
    const { fixture } = await render(sketch, noComments, { ...CARD, states, widths: [480] });
    const rows = fixture.componentInstance['rows']() as {
      key: string;
      width: number;
      shots: { state: string; width?: number }[];
    }[];

    expect(rows.map((row) => [row.key, row.shots.map((shot) => [shot.state, shot.width ?? row.width])])).toEqual([
      [
        'current',
        [
          ['default', 312],
          ['phone', 480],
        ],
      ],
      [
        'b',
        [
          ['default', 312],
          ['phone', 480],
        ],
      ],
    ]);
  });

  it('sizes each measured cell of a fitted part at its own width, so its picture is as tall as its cell', async () => {
    const states = ['mark', 'clear-space', 'misuse'];
    const logo = {
      ...SKETCH,
      targets: SKETCH.variants.map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
    } satisfies ListedSketch;
    const { fixture, root } = await render(logo, noComments, { ...CARD, states });
    const sizes: Record<string, [number, number]> = { mark: [320, 320], 'clear-space': [265, 304], misuse: [342, 304] };

    for (const [state, [width, height]] of Object.entries(sizes)) {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: root.querySelector<HTMLIFrameElement>(`iframe[data-variant="a"][data-state="${state}"]`)!
            .contentWindow,
          data: { type: 'design-explore:height', height, width, viewport: { width: 342, height } },
        }),
      );
      await settle(fixture);
    }

    const row = fixture.componentInstance['rows']().find(({ key }) => key === 'a')!;

    expect(row.shots.map((shot) => [shot.state, shot.width ?? row.width, shot.height])).toEqual([
      ['mark', 320, 320],
      ['clear-space', 265, 304],
      ['misuse', 342, 304],
    ]);
  });

  it('keeps the live frames while a zoom gesture runs and updates them once it rests', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(100);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(50);

    const states = ['default', 'hover', 'focus', 'active', 'disabled'];
    const wide = {
      ...SKETCH,
      targets: SKETCH.variants.map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
    } satisfies ListedSketch;
    const { fixture, root } = await render(wide, noComments, { ...CARD, states });
    const live = () =>
      [...root.querySelectorAll<HTMLIFrameElement>('iframe[data-state]')].map((frame) => frame.src).sort();
    const before = live();

    root
      .querySelector('[data-sk-rows]')!
      .dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, bubbles: true, cancelable: true }));
    root
      .querySelectorAll('iframe[data-state]')
      .forEach((frame) => frame.parentElement!.querySelector('img')!.dispatchEvent(new Event('load')));
    await settle(fixture);

    expect(before.length).toBe(12);
    expect(live()).toEqual(before);

    await new Promise((resolve) => setTimeout(resolve, 600));
    await settle(fixture);

    expect(live()).not.toEqual(before);
  });

  it('shows a live frame over its picture only once its page painted', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => window.setTimeout(callback, 0));
    const { fixture, root } = await render(ROUNDED, noComments);
    const iframe = root.querySelector<HTMLIFrameElement>('iframe[data-state]')!;
    const picture = () => iframe.parentElement!.querySelector('img[data-shot-picture]')!;

    expect(iframe.classList).toContain('opacity-0');
    expect(iframe.hasAttribute('data-painted')).toBe(false);
    expect(picture().classList).not.toContain('opacity-0');

    window.dispatchEvent(
      new MessageEvent('message', { source: iframe.contentWindow, data: { type: 'design-explore:painted' } }),
    );
    await settle(fixture);

    expect(iframe.classList).not.toContain('opacity-0');
    expect(iframe.hasAttribute('data-painted')).toBe(true);
    expect(picture().classList).toContain('opacity-0');
  });

  it('draws every variant of a page sketch once per preset at its width, as tall as its content and at least its preset', async () => {
    const page: ListedSketch = {
      ...ROUNDED,
      target: 'pages/overview',
      layer: 'pages',
      name: 'overview',
      dir: 'pages-overview',
      rounds: [{ key: 'r1', title: 'First', note: '' }],
      variantInfo: { a: { round: 'r1' }, b: { round: 'r1' } },
      targets: ['a', 'b'].map((variant) => ({ variant, states: ['default'], interactions: [], unchanged: [] })),
    };
    const { fixture, root } = await render(page, noComments, null, {
      ...PRODUCT,
      presets: { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } },
    });

    const report = async (variant: string, height: number, width: number) => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: root.querySelector<HTMLIFrameElement>(`iframe[data-variant="${variant}"]`)!.contentWindow,
          data: { type: 'design-explore:height', height, width, viewport: { width: 390, height: 844 } },
        }),
      );
      await settle(fixture);
    };

    await report('a', 1550, 310);
    await report('b', 0, 740);

    const rows = fixture.componentInstance['rows']();

    expect(rows.map((row) => row.width)).toEqual([390, 390]);
    expect(rows.flatMap((row) => row.shots.map((shot) => [shot.state, shot.height, shot.width]))).toEqual([
      ['default · phone', 1550, undefined],
      ['default · desktop', 900, 1440],
      ['default · phone', 844, undefined],
      ['default · desktop', 900, 1440],
    ]);
    expect(root.querySelectorAll('iframe[data-variant="a"]').length).toBe(2);

    fixture.componentInstance['startComment']({ variant: 'a', shot: 'default · desktop', point: null });

    expect(fixture.componentInstance.commentStore.draft()?.place).toMatchObject({ state: 'default', size: 'desktop' });
    expect(fixture.componentInstance['sketchDraft']()?.shot).toBe('default · desktop');
  });

  it('starts a comment on a named sketch with the bare part key and the sketch target', async () => {
    const { fixture } = await render({ ...ROUNDED, target: 'components/card@busy-morph' }, noComments);

    fixture.componentInstance['startComment']({ variant: 'b', shot: 'default', point: null });

    expect(fixture.componentInstance.commentStore.draft()?.place).toMatchObject({
      part: 'components/card',
      sketch: { target: 'components/card@busy-morph', variant: 'b' },
    });
  });

  // A comment on a part without widths is fitted, never the measured frame width the server rejects.
  it('starts a comment on a part without widths as fitted, and on a part with widths at its width', async () => {
    const { fixture, root } = await render(ROUNDED, noComments);

    window.dispatchEvent(
      new MessageEvent('message', {
        source: root.querySelector<HTMLIFrameElement>('iframe[data-variant="b"]')!.contentWindow,
        data: { type: 'design-explore:height', height: 300, width: 992, viewport: { width: 992, height: 800 } },
      }),
    );
    await settle(fixture);
    fixture.componentInstance['startComment']({ variant: 'b', shot: 'default', point: null });

    expect(fixture.componentInstance.commentStore.draft()?.place).toMatchObject({ state: 'default', size: 'fitted' });

    const sized = await render(ROUNDED, noComments, { ...CARD, widths: [390] });

    sized.fixture.componentInstance['startComment']({ variant: 'b', shot: 'default', point: null });

    expect(sized.fixture.componentInstance.commentStore.draft()?.place).toMatchObject({ state: 'default', size: 390 });
  });

  it('shows the picture, not a painted frame, while the frame page is narrower than its cell or scrolled', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => window.setTimeout(callback, 0));
    const { fixture, root } = await render(ROUNDED, noComments);
    const iframe = root.querySelector<HTMLIFrameElement>('iframe[data-state]')!;
    const picture = () => iframe.parentElement!.querySelector('img[data-shot-picture]')!;
    const post = async (data: object) => {
      window.dispatchEvent(new MessageEvent('message', { source: iframe.contentWindow, data }));
      await settle(fixture);
    };

    await post({ type: 'design-explore:height', height: 96, viewport: { width: 70, height: 600 } });
    await post({ type: 'design-explore:painted' });

    expect(iframe.classList).toContain('opacity-0');
    expect(picture().classList).not.toContain('opacity-0');

    await post({ type: 'design-explore:height', height: 96, viewport: { width: 0, height: 600 } });
    await post({ type: 'design-explore:scroll', y: 40 });

    expect(iframe.classList).toContain('opacity-0');

    await post({ type: 'design-explore:scroll', y: 0, x: 250 });

    expect(iframe.classList).toContain('opacity-0');

    await post({ type: 'design-explore:scroll', y: 0, x: 0 });

    expect(iframe.classList).not.toContain('opacity-0');
    expect(picture().classList).toContain('opacity-0');
  });

  it('keeps a painted frame shown until the frame of a new revision paints, so a cell without a picture never goes empty', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => window.setTimeout(callback, 0));
    const { fixture, root } = await render(ROUNDED, noComments);
    const cell = root.querySelector<HTMLIFrameElement>('iframe[data-variant="b"]')!.parentElement!;
    const frames = () => [...cell.querySelectorAll<HTMLIFrameElement>('iframe')];
    const paint = async (frame: HTMLIFrameElement) => {
      window.dispatchEvent(
        new MessageEvent('message', { source: frame.contentWindow, data: { type: 'design-explore:painted' } }),
      );
      await settle(fixture);
    };
    const [old] = frames();

    await paint(old!);
    fixture.componentRef.setInput('revision', 1);
    await settle(fixture);

    const [kept, next] = frames();

    expect(kept).toBe(old);
    expect(kept!.classList).not.toContain('opacity-0');
    expect(next!.classList).toContain('opacity-0');
    expect(new URL(next!.src).searchParams.get('revision')).toBe('1');

    await paint(next!);

    expect(frames()).toEqual([next]);
    expect(next!.classList).not.toContain('opacity-0');
  });

  it('makes no frame live while the listing names the sketch without its targets', async () => {
    const { fixture, root } = await render({ ...ROUNDED, targets: undefined }, noComments);

    expect(root.querySelectorAll('iframe[data-state]').length).toBe(0);

    fixture.componentRef.setInput('sketch', ROUNDED);
    await settle(fixture);

    expect(root.querySelectorAll('iframe[data-state]').length).toBeGreaterThan(0);
  });

  it('asks no frame and no picture of a state before the full listing says it is shown, then only of the changed states', async () => {
    const states = ['default', 'hover'];
    const quick = {
      ...SKETCH,
      problems: undefined,
      targets: SKETCH.variants.map((variant) => ({ variant, states, interactions: [] })),
    } satisfies ListedSketch;
    const { fixture, root } = await render(quick, noComments, { ...CARD, states });
    const asked = () =>
      [...root.querySelectorAll<HTMLIFrameElement | HTMLImageElement>('iframe[data-state], img[data-shot-picture]')]
        .map((element) => element.closest('[data-shot]')?.getAttribute('data-shot'))
        .sort();

    expect(asked()).toEqual([]);

    fixture.componentRef.setInput('sketch', {
      ...quick,
      problems: [],
      targets: quick.targets.map((target) => ({ ...target, unchanged: ['hover'] })),
    });
    await settle(fixture);

    expect([...new Set(asked())]).toEqual(['a default', 'b default', 'current default']);
  });

  it('holds back a pending shot and every shot of a state that no row changes yet', () => {
    const row = (key: string, shots: [string, boolean | null][]) => ({
      key,
      width: null,
      shots: shots.map(([state, changed]) => ({ state, changed, src: '', picture: '', place: { state } })),
    });

    expect([
      ...undecidedShotsOf([
        row('current', [
          ['x', false],
          ['y', false],
          ['z', false],
        ]),
        row('a', [
          ['x', true],
          ['y', false],
          ['z', false],
        ]),
        row('b', [
          ['x', null],
          ['y', null],
          ['z', false],
        ]),
      ]),
    ]).toEqual(['current y', 'a y', 'b x', 'b y']);
  });

  it('takes the cells that meet the viewport, even when a clipping ancestor hides their pixels, by distance from its centre', () => {
    const box = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 100 });
    const near = nearShotsOf({
      cells: [
        { key: 'in', rect: box(450, 450) },
        { key: 'edge', rect: box(950, 0) },
        { key: 'beside', rect: box(1000, 0) },
        { key: 'far', rect: box(0, 5000) },
      ],
      viewport: { left: 0, top: 0, right: 1000, bottom: 1000 },
    });

    expect([...near.keys()]).toEqual(['in', 'edge']);
    expect(near.get('in')).toBe(0);
    expect(near.get('edge')).toBeGreaterThan(0);
  });

  it('keeps the live count at the cap when the viewport meets more cells', () => {
    const order = Array.from({ length: 40 }, (_, index) => `v s${index}`);
    const near = new Map(order.map((key, index) => [key, index] as const));

    expect(liveShotsOf({ order, near, cap: 20 })).toEqual(order.slice(0, 20));
  });

  it('fills the cap with whole states nearest to the view, listing order breaking ties', () => {
    const live = (distances: [string, number][]) =>
      liveShotsOf({ order: ['a 1', 'a 2', 'b 1', 'b 2'], near: new Map(distances), cap: 2 });

    expect(
      live([
        ['a 1', 900],
        ['a 2', 700],
        ['b 1', 100],
        ['b 2', 300],
      ]),
    ).toEqual(['a 1', 'b 1']);
    expect(
      live([
        ['a 1', 0],
        ['a 2', 0],
        ['b 1', 0],
      ]),
    ).toEqual(['a 1', 'b 1']);
  });

  it('never splits the cells of one state between live frames and pictures at the cap', () => {
    const order = ['current 1', 'current 2', 'a 1', 'a 2', 'b 1', 'b 2'];

    expect(liveShotsOf({ order, near: new Map(order.map((key) => [key, 0] as const)), cap: 4 })).toEqual([
      'current 1',
      'a 1',
      'b 1',
    ]);
    expect(liveShotsOf({ order, near: new Map([['b 2', 0]]), cap: 2 })).toEqual(['current 2', 'a 2', 'b 2']);
  });

  it('keeps the frames of a state with a painted cell ahead of a state whose cells all hold a picture', () => {
    expect(
      liveShotsOf({
        order: ['a 1', 'a 2', 'b 1', 'b 2'],
        near: new Map(['a 1', 'a 2', 'b 1', 'b 2'].map((key) => [key, 0] as const)),
        cap: 2,
        pictured: new Set(['a 1', 'b 1']),
        painted: new Set(['b 2']),
      }),
    ).toEqual(['a 2', 'b 2']);
  });

  it('keeps the state of a painted cell without a picture live after it leaves the near cells, until its picture loads', () => {
    const live = (pictured: string[]) =>
      liveShotsOf({
        order: ['a 1', 'a 2', 'b 1', 'b 2'],
        near: new Map([['b 2', 0]]),
        cap: 2,
        pictured: new Set(pictured),
        painted: new Set(['a 1']),
      });

    expect(live([])).toEqual(['a 1', 'a 2', 'b 1', 'b 2']);
    expect(live(['a 1'])).toEqual(['a 2', 'b 2']);
  });

  it('counts a painted frame only while it is as wide as its cell and its page is scrolled to the top', () => {
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320, viewportWidth: 320, scrollY: 0 })).toBe(true);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320 })).toBe(true);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320, viewportWidth: 70 })).toBe(false);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 240 })).toBe(false);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320, scrollY: 40 })).toBe(false);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320, scrollX: 250 })).toBe(false);
    expect(frameFitsCell({ cellWidth: 320, frameWidth: 320, scrollX: 0 })).toBe(true);
  });

  it('switches the round from the select, remembers it, and follows a new round', async () => {
    const sketch = {
      ...ROUNDED,
      rounds: ROUNDED.rounds.map((round) => ({
        ...round,
        session: round.key === 'r1' ? 'client-session' : 'maintainer-session',
      })),
      variantInfo: { ...ROUNDED.variantInfo, b: { ...ROUNDED.variantInfo.b, session: 'foreign-variant-session' } },
    };
    const { fixture, root } = await render(sketch, noComments);
    const component = fixture.componentInstance as unknown as {
      rounds: () => { value: string; label: string }[];
      pickRound: (key: string) => void;
    };

    expect(component.rounds().map((round) => round.label)).toEqual(['Runde 1 · First', 'Runde 2 · Second']);
    component.pickRound('r1');
    await settle(fixture);

    expect(root.querySelector('[data-sk-row="a"]')).not.toBeNull();
    expect(root.querySelector('[data-sk-row="b"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem('ethlete-studio.call-view') ?? '{}').sketchViews).toEqual({
      'web sketch:components/card': { rounds: { r1: true, r2: false }, roundsFor: SKETCH.createdAt },
    });

    fixture.componentRef.setInput('sketch', {
      ...sketch,
      variants: ['a', 'b', 'c'],
      rounds: [...sketch.rounds, { key: 'r3', title: 'Third', note: '', session: 'newest-session' }],
      variantInfo: { ...sketch.variantInfo, c: { round: 'r3', session: 'newest-session' } },
    });
    await settle(fixture);

    expect(root.querySelector('[data-sk-row="c"]')).not.toBeNull();
    expect(root.querySelector('[data-sk-row="a"]')).toBeNull();
  });

  // Flow spec lifecycle rule 3: a note on a round, a direction or a cell plus "Neue Runde" asks the agent for one new round.
  it('requests a new round with the note from a round, direction or cell and keeps the previous round selectable', async () => {
    const open = { ...ROUNDED, status: 'in progress' as const, decision: undefined };
    const note = (place: { round?: string; whole?: true; point?: { x: number; y: number } }): ListedComment => ({
      id: 'note',
      part: 'components/card',
      state: 'default',
      size: 'fit',
      text: 'Calmer, please.',
      createdAt: '2026-10-27T11:00:00Z',
      replies: [],
      threadState: 'agent',
      stale: null,
      ...(place.point ? { point: place.point } : {}),
      sketch: {
        target: 'components/card',
        variant: 'b',
        createdAt: SKETCH.createdAt,
        ...(place.whole ? { whole: true as const } : {}),
        ...(place.round ? { round: place.round } : {}),
      },
    });
    const notes = [note({ round: 'r2', whole: true }), note({ whole: true }), note({ point: { x: 4, y: 4 } })];

    for (const [index, comment] of notes.entries()) {
      const posted: string[] = [];
      const { fixture, root } = await render(open, (url, init) => {
        if (init?.method === 'POST' && url.includes('/__design/sketch-')) posted.push(url);

        return url.includes('/__design/comments') ? json({ comments: [comment], unreadable: [] }) : noComments(url);
      });

      expect(root.querySelectorAll('[data-sk-round-comment] ethlete-comment-pin').length).toBe(index === 0 ? 1 : 0);
      buttonNamed(root, SKETCHES_LABELS.newRound)?.click();
      await settle(fixture);

      expect(posted).toEqual([
        'http://localhost:4402/__design/sketch-round-request?product=web&sketch=components%2Fcard',
      ]);

      fixture.componentRef.setInput('sketch', { ...open, roundRequest: { requestedAt: '2026-10-27T12:00:00Z' } });
      await settle(fixture);

      expect(buttonNamed(root, SKETCHES_LABELS.newRound)).toBeUndefined();
      expect(buttonNamed(root, SKETCHES_LABELS.roundRequested)?.disabled).toBe(true);
      fixture.destroy();
    }

    const { fixture, root } = await render(open, noComments);

    fixture.componentInstance.commentStore.toggle();
    await settle(fixture);
    buttonNamed(root, SKETCHES_LABELS.commentRound)?.click();

    expect(fixture.componentInstance.commentStore.draft()?.place.sketch).toEqual({
      target: 'components/card',
      variant: 'b',
      whole: true,
      round: 'r2',
    });

    fixture.componentRef.setInput('sketch', {
      ...open,
      variants: ['a', 'b', 'c'],
      rounds: [...open.rounds, { key: 'r3', title: 'Third', note: '' }],
      variantInfo: { ...open.variantInfo, c: { round: 'r3' } },
    });
    await settle(fixture);

    const component = fixture.componentInstance as unknown as { pickRound: (key: string) => void };

    expect(root.querySelector('[data-sk-row="c"]')).not.toBeNull();
    component.pickRound('r2');
    await settle(fixture);
    expect(root.querySelector('[data-sk-row="b"]')).not.toBeNull();
  });

  // Tom's decision (06.12., Q25): the sketch UI shows no session id; sketch.json keeps it for agents.
  it('renders no session id of a round or a variant', async () => {
    const sketch = {
      ...ROUNDED,
      rounds: ROUNDED.rounds.map((round) => ({ ...round, session: `${round.key}-session-1269e087` })),
      variantInfo: {
        ...ROUNDED.variantInfo,
        b: { ...ROUNDED.variantInfo.b, session: 'foreign-variant-session' },
      },
    };
    const { fixture, root } = await render(sketch, noComments);
    const rounds = (fixture.componentInstance as unknown as { rounds: () => object[] }).rounds();
    const shown = root.textContent ?? '';
    const titles = [...root.querySelectorAll('[title]')].map((element) => element.getAttribute('title'));

    for (const id of ['r1-session', 'r2-session', '1269e087', 'foreign-', 'unknown']) {
      expect(shown).not.toContain(id);
      expect(titles.join(' ')).not.toContain(id);
    }
    expect(JSON.stringify(rounds)).not.toContain('session');
  });

  // Decision: a live update keeps the round the user chose (B1068).
  it('keeps the chosen older round when a live update changes the rows of the sketch', async () => {
    const { fixture, root } = await render(ROUNDED, noComments);
    const component = fixture.componentInstance as unknown as { pickRound: (key: string) => void };

    component.pickRound('r1');
    await settle(fixture);

    fixture.componentRef.setInput('sketch', {
      ...ROUNDED,
      variantInfo: { ...ROUNDED.variantInfo, b: { round: 'r2', note: 'Calmer still' } },
    });
    await settle(fixture);

    expect(root.querySelector('[data-sk-row="a"]')).not.toBeNull();
    expect(root.querySelector('[data-sk-row="b"]')).toBeNull();
  });

  it('ignores the round flags remembered for an earlier sketch of the same part', async () => {
    localStorage.setItem(
      'ethlete-studio.call-view',
      JSON.stringify({
        sketchViews: { 'web sketch:components/card': { rounds: { r1: true }, roundsFor: '2026-10-20T10:00:00Z' } },
      }),
    );

    const { root } = await render(ROUNDED, noComments);

    expect(root.querySelector('[data-sk-row="b"]')).not.toBeNull();
  });

  // Rule: one click is one merge, and choosing a direction merges nothing.
  it('fires one merge request from one Übernehmen activation, and a direction choice fires no merge', async () => {
    const decisions: unknown[] = [];
    const explored: ListedSketch = { ...SKETCH, decision: undefined, direction: undefined, variants: ['a', 'b', 'c'] };
    const { fixture, root } = await render(explored, (url, init) => {
      if (url.includes('/__design/sketch-decision')) {
        decisions.push(JSON.parse(String(init?.body)));

        return json({ ...explored, status: 'in progress', direction: { variant: 'b', decidedAt: '' } });
      }

      return noComments(url);
    });
    const picks: SketchPickRequest[] = [];

    fixture.componentInstance.pick.subscribe((request) => picks.push(request));

    expect(mergeButtons(root)).toEqual([]);
    expect(buttonsLabelled(root, SKETCHES_LABELS.chooseDirection)).toHaveLength(3);

    buttonsLabelled(root, SKETCHES_LABELS.chooseDirection)[1]?.click();
    await settle(fixture);

    expect(decisions).toEqual([{ kind: 'direction', variant: 'b' }]);
    expect(picks).toEqual([]);

    fixture.componentRef.setInput('sketch', {
      ...explored,
      direction: { variant: 'b', decidedAt: '2026-10-27T10:00:00Z' },
    });
    await settle(fixture);

    expect(mergeButtons(root)).toHaveLength(1);
    expect(buttonsLabelled(root, SKETCHES_LABELS.chooseDirection)).toEqual([]);

    mergeButtons(root)[0]?.click();
    await settle(fixture);

    const dialog = [...document.querySelectorAll('[role="alertdialog"]')].at(-1);

    expect(dialog?.textContent).toContain(SKETCHES_LABELS.mergeConfirm.question('Variante b', 'components/card'));

    dialog?.querySelector<HTMLElement>('[data-sk-confirm-cancel]')?.click();
    await settle(fixture);

    expect(picks).toEqual([]);

    await confirmed(mergeButtons(root)[0], fixture);
    await settle(fixture);

    expect(picks).toEqual([{ address: { port: 4402, product: 'web', sketch: 'components/card' }, variant: 'b' }]);
    expect(decisions).toHaveLength(1);
  });

  it('asks for no pick or discard while the host runs a pick, and shows it as merging', async () => {
    const requests: string[] = [];
    const { fixture } = await render(SKETCH, (url) => {
      if (url.includes('/__design/sketch-discard')) requests.push('discard');

      return noComments(url);
    });
    const picks: SketchPickRequest[] = [];

    fixture.componentInstance.pick.subscribe((request) => picks.push(request));
    fixture.componentRef.setInput('picking', true);
    await settle(fixture);

    fixture.componentInstance['merge']('b');
    fixture.componentInstance['discard']('zu ähnlich');
    await settle(fixture);

    expect(picks).toEqual([]);
    expect(requests).toEqual([]);
    expect(fixture.debugElement.query(By.directive(SketchesComponent)).componentInstance.merging()).toBe(true);
  });

  it('shows the host refusal of a pick in the head', async () => {
    const { fixture, root } = await render(SKETCH, noComments);
    const errorText = () => root.querySelector('ethlete-sketches [role="alert"]')?.textContent?.trim();

    expect(errorText()).toBeUndefined();

    fixture.componentRef.setInput('pickError', MERGE_LABELS.needsRebase(['components/card']));
    await settle(fixture);

    expect(errorText()).toBe(MERGE_LABELS.needsRebase(['components/card']));
  });

  it('shows In Arbeit but no refusal for a not-ready sketch, offers no merge and does not wait for a pick', async () => {
    const refused = {
      ...SKETCH,
      status: 'in progress' as const,
      decision: undefined,
      report: null,
      readyRefusal: {
        lines: ['pages/system b: SHOT-NOT-VIEWED listing-error', 'pages/system draws a pixel diff - view its shot'],
        round: 'r1',
        at: new Date().toISOString(),
      },
    };
    const { root } = await render(refused, noComments);

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('inProgress');
    expect(root.querySelector('[data-sk-toolbar]')?.textContent).not.toContain('SHOT-NOT-VIEWED');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)).toBeUndefined();
  });

  it('shows the auto-merge badge in the head only while the forecast says merges, also on a held merge', async () => {
    const badge = (root: HTMLElement) =>
      root.querySelector('[data-sk-toolbar] [data-sk-status="autoMerge"]') ? 'autoMerge' : null;
    const forecast = (merges: boolean) => ({ merges, at: '2026-10-27T10:00:00Z' });
    const held = { reason: 'uncommitted edits', at: '2026-10-27T10:00:00Z', dirty: ['components/card.ts'] };
    const drawing = { ...SKETCH, status: 'in progress' as const, decision: undefined };

    expect(
      badge((await render({ ...drawing, autoMergeForecast: forecast(true), mergeHold: held }, noComments)).root),
    ).toBe('autoMerge');
    expect(badge((await render({ ...drawing, autoMergeForecast: forecast(false) }, noComments)).root)).toBeNull();
    expect(badge((await render({ ...drawing, autoMergeForecast: null }, noComments)).root)).toBeNull();
  });

  // The human decided Studio does not show why a merge is held or which files hold it.
  it('shows no merge-hold line on a held sketch', async () => {
    const held = { reason: 'uncommitted edits', at: '2026-10-27T10:00:00Z', dirty: ['shared/held-file.ts'] };
    const { root } = await render({ ...SKETCH, decision: undefined, mergeHold: held }, noComments);

    expect(root.querySelector('[data-sk-merge-hold]')).toBeNull();
    expect(root.textContent).not.toContain('shared/held-file.ts');
    expect(root.textContent).not.toContain('Automatischer Merge wartet');
    expect(root.textContent).not.toContain('Nicht automatisch gemerged');
  });

  it('offers no merge on a ready, picked sketch whose files changed after ready', async () => {
    const changed = {
      ...SKETCH,
      status: 'ready' as const,
      decision: { kind: 'pick' as const, variant: 'a', decidedAt: new Date().toISOString() },
      report: null,
      readyRefusal: {
        lines: ['pages/sketches is picked (variant a) and a changed since sketch ready judged it'],
        round: 'r1',
        at: new Date().toISOString(),
      },
    };
    const { root } = await render(changed, noComments);

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('inProgress');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)).toBeUndefined();
  });

  it('derives the head badge from the drawing report and readiness, never from the sketch status alone', async () => {
    const badgeOf = (root: HTMLElement) =>
      root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status');
    const fresh = new Date(Date.now() - 2 * 60_000).toISOString();
    const stale = new Date(Date.now() - 6 * 60_000).toISOString();
    const open = { ...SKETCH, status: 'in progress' as const, decision: undefined, direction: undefined };

    const drawing = await render(
      { ...open, report: { message: 'zeichnet', updatedAt: fresh, variant: 'b', author: 'claude-opus-5-5' } },
      noComments,
    );

    expect(badgeOf(drawing.root)).toBe('drawing');
    expect(buttonNamed(drawing.root, SKETCHES_LABELS.merge)?.disabled).toBe(true);
    drawing.fixture.destroy();

    const stalled = await render(
      { ...open, report: { message: 'zeichnet', updatedAt: stale, variant: 'b', author: 'claude-opus-5-5' } },
      noComments,
    );

    expect(badgeOf(stalled.root)).toBe('inProgress');
    expect(stalled.root.querySelector('[data-sk-toolbar]')?.textContent).not.toContain('Letzte Änderung');
    stalled.fixture.destroy();

    const silent = await render(
      {
        ...open,
        report: null,
        variantInfo: { a: { authors: ['claude-sonnet-5-5'] }, b: { authors: ['claude-opus-5-5'] } },
      },
      noComments,
    );

    expect(badgeOf(silent.root)).toBe('inProgress');
    expect(buttonNamed(silent.root, SKETCHES_LABELS.merge)).toBeUndefined();
    silent.fixture.destroy();

    const ready = await render(
      { ...SKETCH, decision: undefined, direction: { variant: 'b', decidedAt: '2026-10-27T10:00:00Z' } },
      noComments,
    );

    expect(badgeOf(ready.root)).toBe('waiting');
    expect(buttonNamed(ready.root, SKETCHES_LABELS.merge)).toBeDefined();
  });

  // Lifecycle rule 7: a parent waits on its sub-sketches, each merged alone, and the user may drop a discarded one.
  // Lifecycle rule 8: a sub-sketch starts with the parent's look, and the user picks "So ausarbeiten" or "Erst 3 Richtungen".
  it('offers both choices on the seeded child and dispatches only the clicked choice', async () => {
    const pending = { parent: 'pages/home', variant: 'a', choice: 'pending' as const };
    const seeded = { ...SKETCH, decision: undefined, seedState: pending };

    for (const [label, choice] of [
      [SKETCHES_LABELS.seedWork, 'work'],
      [SKETCHES_LABELS.seedExplore, 'explore'],
    ] as const) {
      const requests: string[] = [];
      const { root, fixture } = await render(seeded, (url, init) => {
        if (init?.method === 'POST') requests.push(String(init.body));

        return noComments(url);
      });

      expect(root.querySelector('[data-sk-seed]')?.textContent).toContain('So wie in pages/home · Richtung a');
      expect(buttonNamed(root, 'So ausarbeiten')).toBeDefined();
      expect(buttonNamed(root, 'Erst 3 Richtungen')).toBeDefined();
      buttonNamed(root, label)?.click();
      await settle(fixture);

      expect(requests.map((body) => JSON.parse(body))).toEqual([{ kind: 'seed', choice }]);
      fixture.destroy();
    }

    const chosen = await render({ ...seeded, seedState: { ...pending, choice: 'work' as const } }, noComments);

    expect(chosen.root.querySelector('[data-sk-seed]')).toBeNull();
    chosen.fixture.destroy();
  });

  it('shows which seed choice was taken', async () => {
    const seeded = { ...SKETCH, decision: undefined };

    for (const [choice, text] of [
      ['work', SKETCHES_LABELS.seedWorkTaken],
      ['explore', SKETCHES_LABELS.seedExploreTaken],
    ] as const) {
      const { root, fixture } = await render(
        { ...seeded, seedState: { parent: 'pages/home', variant: 'a', choice } },
        noComments,
      );

      expect(root.querySelector('[data-sk-seed-taken]')?.textContent?.trim()).toBe(text);
      fixture.destroy();
    }

    const pending = await render(
      { ...seeded, seedState: { parent: 'pages/home', variant: 'a', choice: 'pending' as const } },
      noComments,
    );

    expect(pending.root.querySelector('[data-sk-seed-taken]')).toBeNull();
    pending.fixture.destroy();
  });

  it('shows the counts line and where each drawing went for a migrated page', async () => {
    const migrationCounts = [
      {
        page: 'pages/catalog',
        today: 4,
        switches: 1,
        subParts: 1,
        checker: 1,
        unsorted: 1,
        went: [
          { drawing: 'grid', to: null },
          { drawing: 'search', to: { kind: 'switch' as const, name: 'state', value: 'search' } },
          { drawing: 'az-open', to: { kind: 'sub-part' as const, part: 'components/alphabet-panel' } },
          { drawing: 'filtered', to: { kind: 'checker' as const } },
        ],
      },
    ];
    const { root, fixture } = await render({ ...SKETCH, migrationCounts }, noComments);
    const block = root.querySelector('[data-sk-migration] [data-mc-page]');
    const lines = [...(block?.querySelectorAll('p, dt, dd') ?? [])].map((line) =>
      line.textContent?.replace(/\s+/g, ' ').trim(),
    );

    expect(lines).toEqual([
      'pages/catalogHeute 4 Zeichnungen, danach 1 Zeichnung',
      'noch nicht sortiert',
      'grid',
      'Schalter state auf search',
      '',
      'Unterteil components/alphabet-panel',
      'az-open',
      'an den Checker',
      'filtered',
    ]);
    fixture.destroy();

    const plain = await render(SKETCH, noComments);

    expect(plain.root.querySelector('[data-sk-migration]')).toBeNull();
    plain.fixture.destroy();
  });

  it('keeps Übernehmen disabled and names the open sub-sketch while the parent waits on it', async () => {
    const direction = { variant: 'b', decidedAt: '2026-10-27T10:00:00Z' };
    const base = { ...SKETCH, decision: undefined, direction };
    const waits = {
      ...base,
      waitsOnSubSketches: 'elements/hero waits on its open sub-sketch components/button',
      subSketchStates: [{ name: 'components/button', state: 'open' as const }],
    };
    const waiting = await render(waits, noComments);

    expect(buttonNamed(waiting.root, SKETCHES_LABELS.merge)?.disabled).toBe(true);
    expect(waiting.root.querySelector('[data-sk-waits]')?.textContent).toContain('Wartet auf components/button');
    waiting.fixture.destroy();

    const free = await render({ ...base, waitsOnSubSketches: null, subSketchStates: [] }, noComments);

    expect(buttonNamed(free.root, SKETCHES_LABELS.merge)?.disabled).toBe(false);
    expect(free.root.querySelector('[data-sk-waits]')).toBeNull();
    free.fixture.destroy();

    const requests: string[] = [];
    const discarded = await render(
      { ...waits, subSketchStates: [{ name: 'components/button', state: 'discarded' as const }] },
      (url, init) => {
        if (init?.method === 'POST') requests.push(String(init.body));

        return noComments(url);
      },
    );
    const drop = buttonNamed(discarded.root, SKETCHES_LABELS.dropSubSketch('components/button'));

    expect(discarded.root.querySelector('[data-sk-waits]')?.textContent).toContain('components/button verworfen');
    drop?.click();
    await settle(discarded.fixture);

    expect(requests.map((body) => JSON.parse(body))).toContainEqual({
      kind: 'drop-sub-sketch',
      subSketch: 'components/button',
    });
  });

  it('shows only zeichnet in the toolbar while the drawing report runs: no model, task or time', async () => {
    const updatedAt = new Date(Date.now() - 3 * 60_000).toISOString();
    const { root } = await render(
      {
        ...SKETCH,
        status: 'in progress',
        decision: undefined,
        report: { message: 'baut Runde 3', updatedAt, variant: 'b', author: 'claude-sonnet-5-5' },
      },
      noComments,
    );
    const toolbar = root.querySelector('[data-sk-toolbar]')?.textContent ?? '';

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('drawing');
    expect(root.querySelector('[data-sk-toolbar] svg[ethlete-agent-logo]')).toBeNull();
    expect(toolbar).not.toContain('Sonnet 5.5');
    expect(toolbar).not.toContain(SKETCHES_LABELS.since(3));
    expect(toolbar).not.toContain('baut Runde 3');
  });

  // flow-spec Lifecycle 10: agent progress = work state + the agent's current status line, until work ends.
  it('keeps the work state and the latest agent report after the first frame and clears both when work ends', async () => {
    const updatedAt = new Date().toISOString();
    const running = (message: string) => ({
      ...SKETCH,
      status: 'in progress' as const,
      decision: undefined,
      report: { message, updatedAt, variant: 'b', author: 'claude-sonnet-5-5' },
    });
    const { fixture } = await render(running('baut Runde 3'), noComments);
    const progress = () => fixture.componentInstance['agentProgress']();

    expect(progress()).toEqual({ message: 'baut Runde 3' });

    fixture.componentRef.setInput('sketch', running('Zustand hover fertig'));
    await settle(fixture);

    expect(progress()).toEqual({ message: 'Zustand hover fertig' });

    fixture.componentRef.setInput('sketch', { ...SKETCH, status: 'ready', decision: undefined, report: null });
    await settle(fixture);

    expect(progress()).toBeNull();
  });

  // Tom 06.12. (B1259 Q23): sub-part code paths are nothing a viewer sees, so the variant head lists none.
  it("lists no marked sub-part or stated difference at a variant's head", async () => {
    const { root } = await render(
      {
        ...SKETCH,
        variantInfo: {
          b: {
            subParts: ['components/hero-poster', 'components/hero-slider'],
            notRebuilds: [{ part: 'components/hero', of: 'sdk:badge', difference: 'rating pill, no icon' }],
          },
        },
      },
      noComments,
    );
    const head = root.querySelector('[data-sk-row="b"] [data-sk-head-row]')?.textContent ?? '';

    expect(head).not.toContain('components/hero');
    expect(head).not.toContain('Unterteile');
    expect(head).not.toContain('rating pill');
  });

  // B695: the agent's report text is not something the human acts on, so no drawing row repeats it.
  it('draws every in-progress variant live with the drawing mark and no report text, never as a placeholder', async () => {
    const updatedAt = new Date(Date.now() - 2 * 60_000).toISOString();
    const { root } = await render(
      {
        ...SKETCH,
        status: 'in progress',
        decision: undefined,
        variants: ['a', 'b', 'c'],
        targets: ['a', 'b', 'c'].map((variant) => ({ variant, states: ['default'], interactions: [], unchanged: [] })),
        rounds: [
          { key: 'r1', title: '', note: '' },
          { key: 'r2', title: '', note: '' },
        ],
        report: { message: 'baut Runde 3', updatedAt, variant: 'b', author: 'claude-sonnet-5-5' },
        activity: { c: { changedAt: updatedAt, untouched: false } },
        variantInfo: {
          a: { authors: ['claude-sonnet-5-5'], round: 'r1' },
          b: { authors: ['claude-sonnet-5-5'], round: 'r2' },
          c: { round: 'r2' },
        },
      },
      noComments,
    );
    const row = (variant: string) => root.querySelector(`[data-sk-row="${variant}"]`);
    const textOf = (variant: string) => row(variant)?.textContent ?? '';

    expect(root.querySelector('[data-sk-placeholder-row]')).toBeNull();
    expect(root.querySelector('[data-sk-drawing-line]')).toBeNull();
    expect(row('b')?.querySelector('[data-shot]')).not.toBeNull();
    expect(row('c')?.querySelector('[data-shot]')).not.toBeNull();
    expect(textOf('b')).toContain(SKETCHES_LABELS.drawingMark);
    expect(textOf('c')).toContain(SKETCHES_LABELS.drawingMark);
    expect(textOf('a')).not.toContain(SKETCHES_LABELS.drawingMark);
    expect(textOf('b') + textOf('c')).not.toContain('baut Runde 3');
    expect(row('c')?.querySelector('[data-sk-merge]')).toBeNull();
  });

  it('shows the agent line while the report is fresh, and none once the report stalls', async () => {
    const open = { ...SKETCH, status: 'in progress' as const, decision: undefined };
    const drawing = await render(
      {
        ...open,
        report: {
          message: 'Zustand reset-hover',
          updatedAt: new Date().toISOString(),
          variant: 'a',
          author: 'claude-opus-5-5',
        },
      },
      noComments,
    );

    expect(drawing.root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe(
      'drawing',
    );
    expect(drawing.root.querySelector('[data-sk-toolbar]')?.textContent).not.toContain('Zustand reset-hover');
    drawing.fixture.destroy();

    const stalled = await render(
      {
        ...open,
        report: {
          message: 'Zustand reset-hover',
          updatedAt: new Date(Date.now() - 60 * 60_000).toISOString(),
          variant: 'a',
          author: 'claude-opus-5-5',
        },
      },
      noComments,
    );

    expect(stalled.root.querySelector('[data-sk-toolbar]')?.textContent).not.toContain('Opus 5.5');
  });

  // B728: the human's paused sketch bar read "Pausiert, Opus 5.5, Runde 1 fehlgeschlagen"; the failure moves to the rows.
  it('keeps a paused bar to its status and names the load error in the head of each failed variant', async () => {
    const updatedAt = new Date(Date.now() - 50 * 60_000).toISOString();
    const { root } = await render(
      {
        ...SKETCH,
        decision: undefined,
        hold: { until: 'B99', by: 'claude-opus-5-5', heldAt: updatedAt },
        targets: [
          { variant: 'a', states: ['default'], interactions: [], error: 'tsc failed' },
          { variant: 'b', states: ['default'], interactions: [], error: 'tsc failed\nsecond line' },
        ],
        report: { message: 'baut', updatedAt, variant: 'b', author: 'claude-opus-5-5' },
      },
      noComments,
    );
    const toolbar = root.querySelector('[data-sk-toolbar]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('paused');
    expect(toolbar).not.toContain('Opus 5.5');
    expect(toolbar).not.toMatch(/Runde (\d+ )?fehlgeschlagen/);
    expect(toolbar).not.toContain('tsc failed');
    expect(root.querySelector('[data-sk-toolbar] svg[ethlete-agent-logo]')).toBeNull();
    for (const variant of ['a', 'b'])
      expect(root.querySelector(`[data-sk-row="${variant}"] [data-sk-row-failed]`)?.textContent?.trim()).toBe(
        SKETCHES_LABELS.rowFailed('tsc failed'),
      );
    expect(buttonNamed(root, SKETCHES_LABELS.merge)).toBeUndefined();
  });

  it('waits for a pick only once every live frame drew, and names the error of a frame that failed', async () => {
    const { fixture, root } = await render(
      { ...ROUNDED, decision: undefined, direction: { variant: 'b', decidedAt: '2026-10-27T10:00:00Z' }, report: null },
      noComments,
    );
    const frames = [...root.querySelectorAll<HTMLIFrameElement>('iframe[data-state]')];
    const failing = frames.at(-1)!;
    const badge = () => root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status');
    const report = async (frame: HTMLIFrameElement, extra: object = {}) => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: frame.contentWindow,
          data: { type: 'design-explore:height', height: 80, ...extra },
        }),
      );
      await settle(fixture);
    };

    expect(frames.length).toBeGreaterThan(0);
    expect(badge()).toBe('drawing');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)?.disabled).toBe(true);

    for (const frame of frames.slice(0, -1)) await report(frame);
    await report(failing, { errored: true, error: 'design-explore: state "default" failed\nboom is not defined' });

    const variant = failing.dataset['variant'];

    expect(badge()).toBe('failed');
    expect(root.querySelector(`[data-sk-row="${variant}"] [data-sk-row-failed]`)?.textContent?.trim()).toBe(
      SKETCHES_LABELS.rowFailed('default: boom is not defined'),
    );
    expect(failing.classList.contains('invisible')).toBe(true);

    await report(failing, {
      errored: true,
      error: 'design-explore: state "default" failed\nboom is not defined',
      errorLocation: `${ROUNDED.dir}/${variant}/snow.ts:42`,
    });

    const alerts = root.querySelectorAll(`[data-sk-row="${variant}"] [data-sk-row-failed]`);

    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.querySelector('[data-sk-error-message]')?.textContent?.trim()).toBe(
      SKETCHES_LABELS.rowFailed('default: boom is not defined'),
    );
    expect(alerts[0]?.querySelector('[data-sk-error-location]')?.textContent?.trim()).toBe(`${variant}/snow.ts:42`);
    expect(root.querySelector('[data-sk-toolbar]')?.textContent).not.toContain('boom is not defined');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)).toBeUndefined();

    await report(failing);

    expect(failing.classList.contains('invisible')).toBe(false);
    expect(badge()).toBe('waiting');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)?.disabled).toBe(false);
  });

  it('keeps the status when a scroll mounts a frame that never drew, after every live frame drew', async () => {
    const states = Array.from({ length: 8 }, (_, index) => `s${index}`);
    const { fixture, root } = await render(
      {
        ...ROUNDED,
        decision: undefined,
        direction: { variant: 'b', decidedAt: '2026-10-27T10:00:00Z' },
        report: null,
        targets: ['a', 'b'].map((variant) => ({ variant, states, interactions: [], unchanged: [] })),
      },
      noComments,
      { ...CARD, states },
    );
    const frames = () => [...root.querySelectorAll<HTMLIFrameElement>('iframe[data-state]')];
    const badge = () => root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status');
    const reportAll = async () => {
      for (const frame of frames())
        window.dispatchEvent(
          new MessageEvent('message', {
            source: frame.contentWindow,
            data: { type: 'design-explore:height', height: 80 },
          }),
        );
      await settle(fixture);
    };

    await reportAll();

    expect(badge()).toBe('waiting');

    const mounted = new Set(frames().map((frame) => `${frame.dataset['variant']} ${frame.dataset['state']}`));
    const scrolledTo = states.map((state) => `b ${state}`).find((key) => !mounted.has(key))!;

    (fixture.componentInstance['activeShot'] as WritableSignal<string | null>).set(scrolledTo);
    await settle(fixture);

    expect(frames().length).toBe(mounted.size + 1);
    expect(badge()).toBe('waiting');
  });

  it('shows the port after a merge as zeichnet, without the merged parts or the time in the toolbar', async () => {
    const at = new Date(Date.now() - 4 * 60_000).toISOString();
    const { root } = await render(
      {
        ...SKETCH,
        decision: undefined,
        report: null,
        portAfterMerge: { merged: ['elements/hero', 'elements/card'], parts: ['elements/hero'], reasons: [], at },
      },
      noComments,
    );
    const toolbar = root.querySelector('[data-sk-toolbar]')?.textContent ?? '';

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('drawing');
    expect(toolbar).not.toContain('elements/hero');
    expect(toolbar).not.toContain(SKETCHES_LABELS.since(4));
  });

  // Decision: a pick in Studio is a merge, so a recorded pick shows no picked state.
  it('shows a ready sketch with a recorded pick as waiting, and the sketch points in the head of the variant whose merge was refused', async () => {
    const asked: string[] = [];
    const sketch: ListedSketch = {
      ...SKETCH,
      target: 'elements/rating',
      variants: ['a', 'b', 'c'],
      decision: { kind: 'pick', variant: 'c', decidedAt: '2026-10-27T10:00:00Z' },
      problems: [{ variant: 'c', problems: [{ file: 'c.ts', rule: 'UTILITY-CSS', message: 'flex' }] }],
    };
    const fetch = (url: string) => {
      if (!url.includes('/__design/open-points')) return noComments(url);
      asked.push(new URL(url).searchParams.get('part') ?? '');

      return json({
        points: [
          { kind: 'sketch-problem', sketch: 'elements/rating', variant: 'c', rule: 'UTILITY-CSS', message: 'flex' },
          { kind: 'unmerged-sketch', sketch: 'elements/rating', primary: true, status: 'ready', decision: null },
          { kind: 'missing-motion', from: 'rest', to: 'hover' },
        ],
        buildReady: { ready: false, blockers: [{ kind: 'pending', text: 'pending' }] },
      });
    };

    const { fixture, root } = await render(sketch, fetch, null as unknown as ListedPart);
    const badges = () =>
      [...root.querySelectorAll('[data-sk-toolbar] [data-sk-status]')].map((badge) =>
        badge.getAttribute('data-sk-status'),
      );

    expect(badges()).toEqual(['waiting']);
    expect(root.querySelector('[data-sk-row][data-selected]')).toBeNull();
    expect(asked).toEqual([]);

    fixture.componentInstance['merge']('c');
    fixture.componentRef.setInput('pickError', 'UTILITY-CSS c.ts: flex');
    await settle(fixture);

    const chip = root.querySelector('[data-sk-row="c"][data-selected] [data-sk-points] [data-open-points-chip]');

    expect(badges()).toEqual(['waiting']);
    expect(asked).toEqual(['elements/rating']);
    // B695: the agent fixes a sketch rule problem, so the chip counts only the unmerged sketch.
    expect(chip?.getAttribute('aria-label')).toBe(SYSTEM_LABELS.openCount(1));
    expect(root.querySelectorAll('[data-sk-points]')).toHaveLength(1);
    expect(root.querySelector('[data-sk-merge-error]')?.textContent?.trim()).toBe('UTILITY-CSS c.ts: flex');
  });

  // The human decided Studio does not show the agent's model in the hold reason.
  it('shows a held sketch as paused with what it waits on and since when, without the model', async () => {
    const heldAt = new Date(Date.now() - 7 * 60_000).toISOString();
    const { fixture, root } = await render(
      {
        ...SKETCH,
        status: 'in progress',
        decision: undefined,
        report: null,
        hold: { until: 'B99 und B100', by: 'claude-sonnet-5-5', heldAt },
      },
      noComments,
    );

    expect(root.querySelector('[data-sk-toolbar] [data-sk-status]')?.getAttribute('data-sk-status')).toBe('paused');
    expect(buttonNamed(root, SKETCHES_LABELS.merge)).toBeUndefined();

    root.querySelector<HTMLButtonElement>('[data-sk-status-button]')?.click();
    await fixture.whenStable();

    const reason = document.querySelector('[data-sk-status-tip]')?.textContent ?? '';

    expect(reason).toContain(SKETCHES_LABELS.holdUntil('B99 und B100'));
    expect(reason).not.toContain('Sonnet 5.5');
    expect(reason).toContain(SKETCHES_LABELS.since(7));

    root.querySelector<HTMLButtonElement>('[data-sk-status-button]')?.click();
    await fixture.whenStable();
  });

  it('discards the sketch from Verwerfen', async () => {
    const asked: string[] = [];
    const { fixture, root } = await render(SKETCH, (url) => {
      asked.push(url);

      return url.includes('/__design/sketch-discard') ? json({}) : noComments(url);
    });

    await discardConfirmed(root, fixture);
    await settle(fixture);

    expect(asked.some((url) => url.includes('/__design/sketch-discard'))).toBe(true);
  });

  // flow-spec "## Discard": Verwerfen needs a reason (required field).
  it('keeps Verwerfen disabled until a reason is typed', async () => {
    const bodies: string[] = [];
    const { fixture, root } = await render(SKETCH, (url, init) => {
      if (url.includes('/__design/sketch-discard')) {
        bodies.push(String(init?.body));

        return json({});
      }

      return noComments(url);
    });

    buttonNamed(root, 'Verwerfen')?.click();
    await fixture.whenStable();

    const confirm = () => [...document.querySelectorAll<HTMLButtonElement>('[data-sk-confirm]')].at(-1);

    expect(confirm()?.disabled).toBe(true);
    expect(
      document
        .querySelector('[data-sk-confirm-reason]')
        ?.closest('et-form-field')
        ?.querySelector('et-label')
        ?.textContent?.trim(),
    ).toBe('Grund');

    await typeReason(fixture, '   ');
    expect(confirm()?.disabled).toBe(true);

    await typeReason(fixture, ' zu ähnlich ');
    expect(confirm()?.disabled).toBe(false);

    confirm()?.click();
    await settle(fixture);

    expect(bodies).toEqual([JSON.stringify({ reason: 'zu ähnlich' })]);
  });

  it('keeps the Verwerfen confirm open when a new listing names the same sketch', async () => {
    const { fixture, root } = await render(SKETCH, noComments);

    buttonNamed(root, 'Verwerfen')?.click();
    await settle(fixture);
    fixture.componentRef.setInput('sketch', { ...SKETCH });
    await settle(fixture);

    expect(document.querySelectorAll('[role="alertdialog"] [data-sk-confirm-cancel]')).toHaveLength(1);
  });

  it('shows the reason of a refused discard next to the decide controls and clears it on the next action', async () => {
    const reason = 'components/card is in progress - a variant is picked once it is ready';
    let refuse = true;
    const { fixture, root } = await render(SKETCH, (url) => {
      if (url.includes('/__design/sketch-decision') || url.includes('/__design/sketch-discard'))
        return Promise.resolve(
          refuse ? new Response(JSON.stringify({ error: reason }), { status: 422 }) : new Response('{}'),
        );

      return noComments(url);
    });
    const errorText = () => root.querySelector('ethlete-sketches [role="alert"]')?.textContent?.trim();

    await discardConfirmed(root, fixture);
    await settle(fixture);

    expect(errorText()).toContain('is in progress - a variant is picked once it is ready');
    expect(fixture.componentInstance['busy']()).toBeNull();

    refuse = false;
    await discardConfirmed(root, fixture);
    await settle(fixture);

    expect(errorText()).toBeUndefined();

    refuse = true;
    await discardConfirmed(root, fixture);
    await settle(fixture);

    expect(errorText()).toContain('is in progress');
    expect(fixture.componentInstance['busy']()).toBeNull();
  });

  it('pins the comments of a variant on its frame with the count of every message', async () => {
    const comment = {
      id: 'c1',
      part: 'components/card',
      state: 'default',
      size: 'fit',
      text: 'Too loud',
      createdAt: '2026-10-27T11:00:00Z',
      replies: [{ by: 'agent', author: 'claude-opus-5-5', text: 'Calmer now', createdAt: '2026-10-27T12:00:00Z' }],
      threadState: 'open',
      stale: null,
      sketch: { target: 'components/card', variant: 'b', createdAt: SKETCH.createdAt },
    };
    const { root } = await render(SKETCH, (url) =>
      url.includes('/__design/comments') ? json({ comments: [comment], unreadable: [] }) : noComments(url),
    );
    const pin = root.querySelector('[data-sk-row="b"] ethlete-comment-pin');

    expect(pin?.textContent).toContain('2');
    expect(root.querySelector('[data-sk-row="a"] ethlete-comment-pin')).toBeNull();
  });

  // flow-spec Discard: "The reason stays as a note on the parent" - on the chosen direction, as the existing comment pin.
  it('the discard note shows as a pin on the direction', async () => {
    const note: ListedComment = {
      id: 'd1',
      part: 'components/card',
      state: 'default',
      size: 'fit',
      text: 'components/capsule wurde verworfen: gehoert in die Shell',
      createdAt: '2026-10-27T11:00:00Z',
      replies: [],
      threadState: 'agent',
      stale: null,
      sketch: { target: 'components/card', variant: 'b', createdAt: SKETCH.createdAt, whole: true },
    };
    const { root } = await render(SKETCH, (url) =>
      url.includes('/__design/comments') ? json({ comments: [note], unreadable: [] }) : noComments(url),
    );

    expect(root.querySelector('[data-sk-row="b"] ethlete-comment-pin')).not.toBeNull();
    expect(root.querySelector('[data-sk-row="a"] ethlete-comment-pin')).toBeNull();
  });

  it('keeps a comment from before whole-variant comments on its frame at 0,0 and marks a new whole one', async () => {
    const listed = (id: string, sketch: Partial<{ whole: true }>): ListedComment => ({
      id,
      part: 'components/card',
      state: 'default',
      size: 'fit',
      text: id,
      createdAt: '2026-10-27T11:00:00Z',
      replies: [],
      threadState: 'agent',
      stale: null,
      sketch: { target: 'components/card', variant: 'b', createdAt: SKETCH.createdAt, ...sketch },
    });
    const { fixture } = await render(SKETCH, (url) =>
      url.includes('/__design/comments')
        ? json({ comments: [listed('old', {}), listed('whole', { whole: true })], unreadable: [] })
        : noComments(url),
    );

    expect(fixture.componentInstance['sketchCommentRows']()?.map(({ id, point }) => [id, point])).toEqual([
      ['old', { x: 0, y: 0 }],
      ['whole', null],
    ]);

    fixture.componentInstance['startComment']({ variant: 'b', shot: 'default', point: null });

    expect(fixture.componentInstance.commentStore.draft()?.place.sketch).toEqual({
      target: 'components/card',
      variant: 'b',
      whole: true,
    });

    fixture.componentInstance['startComment']({ variant: 'b', shot: 'default', point: { x: 0, y: 0 } });

    expect(fixture.componentInstance.commentStore.draft()?.place.sketch).toEqual({
      target: 'components/card',
      variant: 'b',
    });
  });

  it('pins a resolved thread of this sketch on its variant, as resolved', async () => {
    const comment: ListedComment = {
      id: 'c2',
      part: 'components/card',
      state: 'default',
      size: 'fit',
      text: 'Done here',
      createdAt: '2026-10-27T11:00:00Z',
      replies: [],
      threadState: 'answered',
      stale: null,
      resolved: { by: 'user', resolvedAt: '2026-10-28T09:00:00Z' },
      sketch: { target: 'components/card', variant: 'b', createdAt: SKETCH.createdAt },
    };
    const { root } = await render(SKETCH, (url) =>
      url.includes('/__design/comments') ? json({ comments: [comment], unreadable: [] }) : noComments(url),
    );

    expect(root.querySelector('[data-sk-row="b"] ethlete-comment-pin button')?.getAttribute('aria-label')).toBe(
      'Comment by Du, resolved',
    );
  });
});
