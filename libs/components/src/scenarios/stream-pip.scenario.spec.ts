import { Component, Directive, ElementRef, inject, Injectable, signal, viewChild, viewChildren } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ColorTheme, DEFAULT_OVERLAY_LAYER, provideColorThemesWithTailwind4, ThemeSwatch } from '@ethlete/core';
import {
  createPipChromeAnimations,
  dialogOverlayStrategy,
  injectOverlayManager,
  PIP_WINDOW_OVERLAY_LAYER,
  provideOverlay,
  rightSheetOverlayStrategy,
  createPipChromeState,
  DEFAULT_STREAM_LABELS,
  injectPipManager,
  injectPipSlotPlaceholderConfig,
  KickPlayerSlotComponent,
  PIP_CHROME_REF_TOKEN,
  PIP_ENTRY_TOKEN,
  PIP_WINDOW_ASPECT_RATIO_TOKEN,
  PipBackDirective,
  PipBringBackDirective,
  PipCellDirective,
  PipChromeRef,
  PipCloseDirective,
  PipGridToggleDirective,
  PipPlayerComponent,
  PipSlotPlaceholderComponent,
  PipStageDirective,
  PipTitleBarTemplateDirective,
  PipWindowComponent,
  PipWindowParamsDirective,
  providePipSlotPlaceholderConfig,
  providePipWindowConfig,
  injectPipWindowConfig,
  provideStreamConfig,
  provideStreamPip,
  STREAM_ERROR_CODES,
  STREAM_IMPORTS,
  STREAM_KICK_IMPORTS,
  STREAM_PIP_IMPORTS,
  StreamPipChromeComponent,
  TikTokPlayerSlotComponent,
  STREAM_TIKTOK_IMPORTS,
  STREAM_YOUTUBE_IMPORTS,
  YtPlayerConfig,
} from '../index';
import { Scenario, useScenario } from './harness';

const query = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => {
  const element = root.querySelector<T>(selector);

  if (!element) throw new Error(`no ${selector}`);

  return element;
};

const overlayLayerOf = (element: HTMLElement | undefined) =>
  Number(element?.closest('[data-et-overlay-layer]')?.getAttribute('data-et-overlay-layer'));

@Component({
  selector: 'et-scenario-match-center',
  imports: [STREAM_IMPORTS, STREAM_KICK_IMPORTS, STREAM_TIKTOK_IMPORTS],
  template: `
    <section class="main">
      <et-kick-player-slot [streamSlotOnPipBack]="focusMain" channel="arena" />
    </section>
    <section class="side">
      <et-kick-player-slot channel="studio" />
    </section>
    <section class="short">
      <et-tiktok-player-slot videoId="short-1" />
    </section>
  `,
})
class MatchCenterComponent {
  focused = signal(0);
  focusMain = () => this.focused.update((count) => count + 1);
  slots = viewChildren(KickPlayerSlotComponent);
  short = viewChild.required(TikTokPlayerSlotComponent);

  float(index: number) {
    this.slots()[index]?.controls.pipActivate();
  }
}

@Component({
  selector: 'et-scenario-article',
  imports: [STREAM_IMPORTS, STREAM_YOUTUBE_IMPORTS],
  template: `
    <et-youtube-player-slot videoId="match-recap" streamSlotAutoPip />
    <p>Match report</p>
  `,
})
class ArticleComponent {}

@Component({ selector: 'et-scenario-sheet-content', template: '<p>Match details</p>' })
class SheetContentComponent {}

@Component({
  imports: [PipWindowComponent, PipTitleBarTemplateDirective],
  providers: [{ provide: PIP_WINDOW_ASPECT_RATIO_TOKEN, useValue: () => 16 / 9 }],
  template: `
    <et-pip-window>
      <ng-template etPipTitleBar><button type="button">Back to match</button></ng-template>
    </et-pip-window>
    <et-pip-window>
      <ng-template etPipTitleBar>Second player</ng-template>
    </et-pip-window>
  `,
})
class TwoPipWindowsComponent {}

const floatAndSettle = async (s: Scenario, fixture: { componentInstance: MatchCenterComponent }, index: number) => {
  fixture.componentInstance.float(index);
  await s.settle();
};

class FinishingAnimation {
  onfinish: (() => void) | null = null;
  oncancel: (() => void) | null = null;
  playState: AnimationPlayState = 'running';

  constructor() {
    queueMicrotask(() => this.finish());
  }

  finish() {
    if (this.playState !== 'running') return;
    this.playState = 'finished';
    this.onfinish?.();
  }

  cancel() {
    if (this.playState !== 'running') return;
    this.playState = 'idle';
    this.oncancel?.();
  }
}

const YT_PLAYING = 1;

const installYoutube = () => {
  const configs: YtPlayerConfig[] = [];

  class Player {
    constructor(placeholder: HTMLElement, config: YtPlayerConfig) {
      placeholder.replaceWith(document.createElement('iframe'));
      configs.push(config);
    }

    isMuted = () => true;
    getCurrentTime = () => 42;
    getDuration = () => 212;
    destroy = () => undefined;
  }

  Object.defineProperty(window, 'YT', { configurable: true, value: { Player, PlayerState: { ENDED: 0, PLAYING: 1 } } });

  return {
    play: () => {
      const events = configs[0]?.events as unknown as {
        onReady: () => void;
        onStateChange: (event: { data: number }) => void;
      };

      events.onReady();
      events.onStateChange({ data: YT_PLAYING });
    },
  };
};

const installMoveBefore = () =>
  Object.defineProperty(Element.prototype, 'moveBefore', {
    configurable: true,
    value(this: Element, child: Node, before: Node | null) {
      this.insertBefore(child, before);
    },
  });

// jsdom has no Web Animations API, matchMedia or scrollIntoView; the PiP window needs all three.
const installBrowserStubs = () => {
  const scrolled: Element[] = [];

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({ media, matches: false }),
  });
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value: () => new FinishingAnimation(),
  });
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    value(this: Element) {
      scrolled.push(this);
    },
  });

  return {
    scrolled,
    restore: () => {
      Reflect.deleteProperty(window, 'matchMedia');
      Reflect.deleteProperty(Element.prototype, 'animate');
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    },
  };
};

const swatch = (value: `${number} ${number} ${number}`): ThemeSwatch => ({
  color: { default: value, hover: value, active: value, disabled: value },
  onColor: { default: '255 255 255' },
});

const COLOR_THEMES: ColorTheme[] = [
  { name: 'primary', isDefault: true, primary: swatch('0 90 200') },
  { name: 'neutral', primary: swatch('90 90 90') },
];

let browser: ReturnType<typeof installBrowserStubs>;

beforeEach(() => (browser = installBrowserStubs()));
afterEach(() => browser.restore());

describe('stream picture-in-picture scenarios', () => {
  const scenario = useScenario({
    providers: [
      provideOverlay(),
      provideColorThemesWithTailwind4(COLOR_THEMES),
      ...provideStreamPip({
        pipChromeComponent: StreamPipChromeComponent,
        pipChrome: { controlsColor: 'neutral' },
        pipWindow: { minWidth: 200 },
      }),
      ...provideStreamConfig({ pipSlotPlaceholderComponent: PipSlotPlaceholderComponent }),
      ...providePipSlotPlaceholderConfig({ backButtonColor: 'primary' }),
    ],
  });

  it('floats a stream into the PiP window and brings it back from the slot placeholder', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);
    const host = fixture.nativeElement as HTMLElement;
    const pip = s.run(() => injectPipManager());

    s.flush();

    const mainSlot = query('.main et-kick-player-slot', host);
    const iframe = query('iframe', mainSlot);

    expect(mainSlot.querySelector('.et-pip-slot-placeholder-overlay')).toBeNull();
    expect(document.querySelector('et-stream-pip-chrome')).toBeNull();

    await floatAndSettle(s, fixture, 0);

    expect(pip.pips().map((entry) => entry.playerId)).toEqual(['kick-arena']);
    expect(pip.pips()[0]?.aspectRatio).toBe(16 / 9);
    expect(pip.pipChromeComponent()).toBe(StreamPipChromeComponent);
    expect(pip.pipChromeConfig().controlsColor).toBe('neutral');

    const chrome = query('body > et-stream-pip-chrome');
    const pipPlayer = query('et-pip-player', chrome);

    expect(pipPlayer.dataset['pipPlayerId']).toBe('kick-arena');
    expect(pipPlayer.contains(iframe)).toBe(true);
    expect(pipPlayer.classList).toContain('et-pip-player--ready');

    const placeholder = query('.et-pip-slot-placeholder-overlay', mainSlot);

    expect(placeholder.textContent).toContain(DEFAULT_STREAM_LABELS.pipPlaceholderMessage);
    expect(s.run(() => injectPipSlotPlaceholderConfig()).backButtonColor).toBe('primary');

    const titleBar = query('.et-pip-window__title-bar', chrome);

    expect(titleBar.getAttribute('aria-label')).toBe(DEFAULT_STREAM_LABELS.pipMove);
    expect(query('.et-stream-pip-chrome__close', chrome).getAttribute('aria-label')).toBe(
      DEFAULT_STREAM_LABELS.pipClose,
    );

    query('button', placeholder).click();
    s.flush();

    expect(pip.pips()).toEqual([]);
    expect(mainSlot.contains(iframe)).toBe(true);
    expect(mainSlot.querySelector('.et-pip-slot-placeholder-overlay')).toBeNull();
    expect(document.querySelector('et-stream-pip-chrome')).toBeNull();
  });

  it('jumps back to the page from the PiP window and pulses the placeholder button', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);
    const host = fixture.nativeElement as HTMLElement;

    s.flush();
    await floatAndSettle(s, fixture, 0);

    const back = query('.et-stream-pip-chrome__back');

    expect(back.getAttribute('aria-label')).toBe(DEFAULT_STREAM_LABELS.pipFocus);

    back.click();
    await s.settle();

    const bringBack = query('.main .et-pip-slot-placeholder-overlay button', host);

    expect(fixture.componentInstance.focused()).toBe(1);
    expect(browser.scrolled).toEqual([bringBack]);
  });

  describe('a video in an article with streamSlotAutoPip', () => {
    const openArticle = async () => {
      const youtube = installYoutube();
      const s = scenario();
      const host = TestBed.createComponent(ArticleComponent).nativeElement as HTMLElement;
      s.flush();
      query('script[src*="iframe_api"]').dispatchEvent(new Event('load'));
      await s.settle();
      youtube.play();

      const slot = query('et-youtube-player-slot', host);
      slot.getBoundingClientRect = () => new DOMRect(0, 0, 640, 360);

      const scroll = async (isIntersecting: boolean) => {
        s.intersect(slot, isIntersecting);
        // A playing video polls its time, so the scenario never gets idle.
        for (let round = 0; round < 20; round++) {
          s.frame();
          s.tick(16);
          await Promise.resolve();
        }
      };
      await scroll(true);

      return { slot, iframe: query('iframe', slot), scroll };
    };

    afterEach(() => {
      document.head.querySelector('script[src*="iframe_api"]')?.remove();
      Reflect.deleteProperty(window, 'YT');
      Reflect.deleteProperty(Element.prototype, 'moveBefore');
    });

    it('goes on in the PiP window while the reader scrolls, and returns to the article', async () => {
      installMoveBefore();
      const { slot, iframe, scroll } = await openArticle();

      await scroll(false);
      expect(query('body > et-stream-pip-chrome et-pip-player').contains(iframe)).toBe(true);
      expect(slot.querySelector('.et-pip-slot-placeholder-overlay')).not.toBeNull();

      await scroll(true);
      expect(slot.contains(iframe)).toBe(true);
      expect(document.querySelector('et-stream-pip-chrome')).toBeNull();
    });

    it('stays in the article where a move would reload the video', async () => {
      const { slot, iframe, scroll } = await openArticle();

      await scroll(false);
      expect(document.querySelector('et-stream-pip-chrome')).toBeNull();
      expect(slot.contains(iframe)).toBe(true);
    });
  });

  it('closes every floating stream from the window close button', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);
    const host = fixture.nativeElement as HTMLElement;
    const pip = s.run(() => injectPipManager());

    s.flush();
    await floatAndSettle(s, fixture, 0);
    await floatAndSettle(s, fixture, 1);

    expect(pip.pips()).toHaveLength(2);

    query('.et-stream-pip-chrome__close').click();
    await s.settle();

    expect(pip.pips()).toEqual([]);
    expect(document.querySelector('et-stream-pip-chrome')).toBeNull();
    expect(query('.main', host).querySelector('iframe')).not.toBeNull();
    expect(query('.side', host).querySelector('iframe')).not.toBeNull();
  });

  it('switches between single and grid view when several streams float', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);
    const pip = s.run(() => injectPipManager());

    s.flush();
    await floatAndSettle(s, fixture, 0);

    const chrome = query('et-stream-pip-chrome');

    expect(chrome.querySelector('.et-stream-pip-chrome__view-btn')).toBeNull();

    await floatAndSettle(s, fixture, 1);
    fixture.componentInstance.short().controls.pipActivate();
    await s.settle();

    const toggle = query('.et-stream-pip-chrome__view-btn', chrome);
    const stage = query('.et-stream-pip-chrome__stage', chrome);
    const cells = () => Array.from(chrome.querySelectorAll<HTMLElement>('.et-stream-pip-chrome__cell'));

    expect(toggle.getAttribute('aria-label')).toBe('Grid view');
    expect(stage.style.getPropertyValue('--et-pip-grid-cols')).toBe('2');
    expect(stage.style.getPropertyValue('--et-pip-grid-rows')).toBe('2');
    expect(pip.featuredPipId()).toBe('kick-arena');
    expect(cells().map((cell) => cell.hasAttribute('inert'))).toEqual([false, true, true]);
    expect(pip.pips()[2]?.aspectRatio).toBe(9 / 16);

    toggle.click();
    await s.settle();

    expect(chrome.classList).toContain('et-stream-pip-chrome--grid');
    expect(toggle.getAttribute('aria-label')).toBe('Single view');
    expect(pip.featuredPipId()).toBeNull();
    expect(cells().map((cell) => cell.getAttribute('role'))).toEqual(['button', 'button', 'button']);

    const studio = cells()[1];

    studio?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await s.settle();

    expect(chrome.classList).not.toContain('et-stream-pip-chrome--grid');
    expect(pip.featuredPipId()).toBe('kick-studio');
    expect(studio?.classList).toContain('et-stream-pip-chrome__cell--featured');
    expect(chrome.querySelector('.et-stream-pip-chrome__back')).toBeNull();

    pip.pipDeactivate('kick-studio', { skipAnimation: true });
    pip.pipDeactivate('tiktok-short-1', { skipAnimation: true });
    await s.settle();

    expect(chrome.querySelector('.et-stream-pip-chrome__view-btn')).toBeNull();
    expect(pip.featuredPipId()).toBe('kick-arena');
  });

  it('tears the PiP window down with the app while a stream still floats', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);

    s.flush();
    await floatAndSettle(s, fixture, 0);

    expect(document.querySelector('body > et-stream-pip-chrome')).not.toBeNull();
  });

  it('keeps a sheet below it open while the PiP window is dragged and closed', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);
    const pip = s.run(() => injectPipManager());

    s.flush();
    await floatAndSettle(s, fixture, 0);

    const sheet = s.run(() =>
      injectOverlayManager().open(SheetContentComponent, { strategies: rightSheetOverlayStrategy(), autoFocus: false }),
    );

    const closeSources: string[] = [];

    sheet.beforeClosedEvent().subscribe((event) => closeSources.push(event.source));
    s.flush();
    expect(sheet.componentInstance()).not.toBeNull();

    const pipWindow = query('et-pip-window');

    expect(pipWindow.getAttribute('data-et-overlay-layer')).toBe(`${PIP_WINDOW_OVERLAY_LAYER}`);
    expect(PIP_WINDOW_OVERLAY_LAYER).toBeGreaterThan(DEFAULT_OVERLAY_LAYER);

    const press = async (target: HTMLElement) => {
      const init = { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true };

      target.dispatchEvent(new PointerEvent('pointerdown', init));
      target.dispatchEvent(new PointerEvent('pointerup', init));
      target.click();
      await s.settle();
    };

    await press(query('.et-pip-window__title-bar', pipWindow));
    expect(closeSources).toEqual([]);

    await press(query('.et-stream-pip-chrome__close', pipWindow));
    expect(pip.pips()).toEqual([]);
    expect(closeSources).toEqual([]);
    expect(sheet.componentInstance()).not.toBeNull();

    sheet.close();
    s.flush();
  });

  it('opens a dialog from the focused PiP control below both PiP windows', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(TwoPipWindowsComponent);
    const manager = s.run(() => injectOverlayManager());

    s.flush();
    const host: HTMLElement = fixture.nativeElement;
    const back = query('et-pip-window button', host);
    back.focus();
    expect(document.activeElement).toBe(back);

    const dialog = manager.open(SheetContentComponent, { strategies: dialogOverlayStrategy() });
    await s.settle();

    const windowLayers = Array.from(host.querySelectorAll('et-pip-window'), (window) =>
      Number(window.getAttribute('data-et-overlay-layer')),
    );
    const dialogLayer = overlayLayerOf(dialog.elements?.hostElement);
    expect(windowLayers).toEqual([PIP_WINDOW_OVERLAY_LAYER, PIP_WINDOW_OVERLAY_LAYER]);
    expect(dialogLayer).toBe(DEFAULT_OVERLAY_LAYER);
    expect(windowLayers.every((layer) => layer > dialogLayer)).toBe(true);
  });

  it('inherits the layer of a normal parent dialog', async () => {
    const s = scenario();
    const manager = s.run(() => injectOverlayManager());
    const parentLayer = PIP_WINDOW_OVERLAY_LAYER;
    const parent = manager.open(SheetContentComponent, { strategies: dialogOverlayStrategy(), zIndex: parentLayer });
    await s.settle();

    const nested = manager.open(SheetContentComponent, { origin: query('p', parent.elements?.hostElement) });
    await s.settle();

    expect(overlayLayerOf(parent.elements?.hostElement)).toBe(parentLayer);
    expect(overlayLayerOf(nested.elements?.hostElement)).toBe(parentLayer);
  });

  it('moves and resizes the PiP window from the keyboard', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);

    s.flush();
    await floatAndSettle(s, fixture, 0);

    const pipWindow = query('et-pip-window');
    const titleBar = query('.et-pip-window__title-bar', pipWindow);
    const before = pipWindow.style.translate;

    titleBar.focus();
    s.keydown('ArrowLeft', titleBar);
    s.flush();

    expect(pipWindow.classList).toContain('et-pip-window--positioned');
    expect(pipWindow.style.translate).not.toBe(before);

    const widthBefore = pipWindow.style.width;

    titleBar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }));
    s.flush();

    expect(pipWindow.style.width).not.toBe(widthBefore);
  });
});

@Injectable({ providedIn: 'root' })
class ChromeRegistry {
  chromes: BrandedPipChromeComponent[] = [];
}

@Directive({ selector: '[etScenarioPipCaption]', host: { '[attr.data-caption]': 'entry().playerId' } })
class PipCaptionDirective {
  entry = inject(PIP_ENTRY_TOKEN);
}

@Component({
  selector: 'et-scenario-pip-chrome',
  imports: [STREAM_PIP_IMPORTS, PipCellDirective, PipStageDirective, PipTitleBarTemplateDirective, PipCaptionDirective],
  providers: [
    { provide: PIP_CHROME_REF_TOKEN, useExisting: BrandedPipChromeComponent },
    {
      provide: PIP_WINDOW_ASPECT_RATIO_TOKEN,
      useFactory: () => inject(BrandedPipChromeComponent).state.windowAspectRatio,
    },
  ],
  template: `
    <et-pip-window>
      <ng-template etPipTitleBar>
        <span class="title">{{ state.featuredPip()?.playerId }}</span>
        <button class="grid" etPipGridToggle type="button">grid</button>
        <button class="back" etPipBack type="button">back</button>
        <button class="close-all" etPipClose type="button">close</button>
      </ng-template>

      <div etPipStage>
        @for (cell of state.cells(); track cell.playerId) {
          <div [etPipCell]="cell">
            <et-pip-player etScenarioPipCaption />
            <button [entry]="cell.pip" class="close-one" etPipClose type="button">x</button>
          </div>
        }
      </div>
    </et-pip-window>
  `,
})
class BrandedPipChromeComponent implements PipChromeRef {
  state = createPipChromeState();
  pipWindow = viewChild(PipWindowComponent);
  stage = viewChild(PipStageDirective, { read: ElementRef<HTMLElement> });
  animations = createPipChromeAnimations(this.state, {
    stageRef: this.stage,
    gridBtnRef: viewChild(PipGridToggleDirective, { read: ElementRef<HTMLElement> }),
    pipWindowRef: this.pipWindow,
  });
  params = viewChild(PipWindowParamsDirective);
  captions = viewChildren(PipCaptionDirective);
  players = viewChildren(PipPlayerComponent);
  closeButtons = viewChildren(PipCloseDirective);

  constructor() {
    inject(ChromeRegistry).chromes.push(this);
  }
}

@Component({
  selector: 'et-scenario-broken-pip-chrome',
  template: '',
})
class BrokenPipChromeComponent {}

@Component({
  selector: 'et-scenario-bring-back',
  imports: [KickPlayerSlotComponent, PipBringBackDirective, PipBackDirective],
  template: `
    <et-kick-player-slot channel="arena">
      <button class="inline-back" etPipBringBack type="button">back</button>
    </et-kick-player-slot>
    <et-kick-player-slot [streamSlotOnPipBack]="count" channel="studio" />
  `,
})
class BringBackComponent {
  backs = signal(0);
  count = () => this.backs.update((value) => value + 1);
  slots = viewChildren(KickPlayerSlotComponent);
}

describe('stream picture-in-picture with an app-built chrome', () => {
  const scenario = useScenario({
    providers: [...provideStreamPip({ pipChromeComponent: BrandedPipChromeComponent })],
  });

  it('renders its own PiP window from the headless chrome state and controls', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(BringBackComponent);
    const host = fixture.nativeElement as HTMLElement;
    const pip = s.run(() => injectPipManager());

    s.flush();

    const [arena, studio] = fixture.componentInstance.slots();

    arena?.controls.pipActivate();
    studio?.controls.pipActivate();
    await s.settle();

    const chrome = query('body > et-scenario-pip-chrome');

    expect(pip.pipChromeComponent()).toBe(BrandedPipChromeComponent);
    expect(query('.title', chrome).textContent).toBe('kick-arena');
    expect(document.querySelector('.et-style-manager et-pip-stage-styles')).not.toBeNull();
    expect(Array.from(chrome.querySelectorAll('[data-caption]')).map((el) => el.getAttribute('data-caption'))).toEqual([
      'kick-arena',
      'kick-studio',
    ]);
    expect(query('et-pip-window', chrome).style.getPropertyValue('--et-pip-content-ratio')).toBe(String(16 / 9));

    const [branded] = TestBed.inject(ChromeRegistry).chromes;

    expect(branded?.params()?.minWidth()).toBe(160);
    expect(branded?.players()).toHaveLength(2);
    expect(branded?.closeButtons()).toHaveLength(3);
    expect(branded?.state.hasMultiplePips()).toBe(true);

    query('.grid', chrome).click();
    await s.settle();
    expect(pip.featuredPipId()).toBeNull();
    expect(query('.et-stream-pip-chrome__stage', chrome).classList).toContain('et-stream-pip-chrome__stage--grid');

    query('.close-one', chrome).click();
    await s.settle();

    expect(pip.pips().map((entry) => entry.playerId)).toEqual(['kick-studio']);
    expect(query('et-kick-player-slot', host).querySelector('iframe')).not.toBeNull();

    query('.back', chrome).click();
    expect(fixture.componentInstance.backs()).toBe(1);

    arena?.controls.pipActivate();
    await s.settle();

    query('.inline-back', host).click();
    await s.settle();

    expect(pip.pips().map((entry) => entry.playerId)).toEqual(['kick-studio']);

    studio?.controls.pipDeactivate();
    await s.settle();

    expect(pip.pips()).toEqual([]);
    expect(document.querySelector('et-scenario-pip-chrome')).toBeNull();
  });
});

describe('stream picture-in-picture with a chrome that forgets its ref', () => {
  const scenario = useScenario({
    providers: [...provideStreamPip({ pipChromeComponent: BrokenPipChromeComponent })],
  });

  it('reports a chrome component without PIP_CHROME_REF_TOKEN', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(BringBackComponent);

    s.flush();
    fixture.componentInstance.slots()[0]?.controls.pipActivate();

    expect(() => s.tick()).toThrow(`ET${STREAM_ERROR_CODES.MISSING_PIP_CHROME_TOKEN}`);
  });
});

describe('stream picture-in-picture with an app-set window layer', () => {
  const layer = DEFAULT_OVERLAY_LAYER + 10;

  const scenario = useScenario({
    providers: [
      provideOverlay(),
      provideColorThemesWithTailwind4(COLOR_THEMES),
      ...provideStreamPip({ pipChromeComponent: StreamPipChromeComponent }),
      ...providePipWindowConfig({ overlayLayer: layer }),
    ],
  });

  // jsdom drops the component stylesheet, so the z-index rule is read from the source.
  const pipWindowZIndex = () => {
    const css = readFileSync(
      fileURLToPath(import.meta.url).replace(/[^/]+$/, '../lib/stream/pip/pip-window.component.css'),
      'utf8',
    );

    return /et-pip-window \{[^}]*?z-index:\s*([^;]+);/.exec(css)?.[1]?.trim();
  };

  it('paints at and declares the configured layer, and keeps a sheet below it open on a press', async () => {
    const s = scenario();
    const fixture = TestBed.createComponent(MatchCenterComponent);

    s.flush();
    await floatAndSettle(s, fixture, 0);

    const sheet = s.run(() =>
      injectOverlayManager().open(SheetContentComponent, { strategies: rightSheetOverlayStrategy(), autoFocus: false }),
    );
    const closeSources: string[] = [];

    sheet.beforeClosedEvent().subscribe((event) => closeSources.push(event.source));
    s.flush();

    const pipWindow = query('et-pip-window');

    expect(s.run(() => injectPipWindowConfig()).overlayLayer).toBe(layer);
    expect(pipWindowZIndex()).toBe('var(--_et-pip-window-layer)');
    expect(pipWindow.style.getPropertyValue('--_et-pip-window-layer')).toBe(`${layer}`);
    expect(pipWindow.getAttribute('data-et-overlay-layer')).toBe(`${layer}`);

    const titleBar = query('.et-pip-window__title-bar', pipWindow);
    const init = { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true };

    titleBar.dispatchEvent(new PointerEvent('pointerdown', init));
    titleBar.dispatchEvent(new PointerEvent('pointerup', init));
    titleBar.click();
    await s.settle();

    expect(closeSources).toEqual([]);
    expect(sheet.componentInstance()).not.toBeNull();

    sheet.close();
    s.flush();
  });
});
