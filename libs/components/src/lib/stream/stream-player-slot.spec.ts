import { ApplicationRef, ErrorHandler } from '@angular/core';
import { RegisteredColorThemeName } from '@ethlete/core';
import { ReactiveNode, SIGNAL } from '@angular/core/primitives/signals';
import { TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { Component } from '@angular/core';
import { fakeIntersectionObserver } from '../testing/fake-layout';
import { PipSlotPlaceholderComponent } from './pip/pip-slot-placeholder.component';
import { provideStreamConfig } from './stream-config';
import { provideStreamPip } from './stream-pip.provider';
import { STREAM_PIP_TOKEN } from './stream-pip.token';
import {
  FakeStreamConsentComponent,
  FakeStreamSlotChromeComponent,
  StreamSlotDriverOptions,
  createStreamSlotDriver,
} from './testing/stream-driver';

@Component({ selector: 'et-test-pip-placeholder', template: '' })
class TestPipPlaceholderComponent {}

const placeholders = (tag: string) => document.querySelectorAll(tag).length;

const fakePlayers = () => document.querySelectorAll('et-fake-stream-player').length;

describe('createStreamPlayerSlot', () => {
  it('keeps picture-in-picture inactive without its provider, and says so', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();
    const handleError = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockImplementation(() => undefined);

    expect(driver.slot().pipActivate()).toBe(false);
    expect(driver.slot().pipDeactivate()).toBe(false);
    await driver.settle();

    expect(document.querySelector('et-stream-pip-chrome')).toBeNull();
    expect(String(handleError.mock.calls[0]?.[0])).toContain('ET1612');
  });

  it('reports whether picture-in-picture was entered and left', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, providers: [provideStreamPip()] });
    await driver.settle();

    expect(driver.slot().pipActivate()).toBe(true);
    expect(driver.slot().pipActivate()).toBe(false);
    expect(driver.slot().pipDeactivate()).toBe(true);
    expect(driver.slot().pipDeactivate()).toBe(false);
  });

  it('refuses picture-in-picture while the consent gate is still up', async () => {
    const driver = createStreamSlotDriver({ providers: [provideStreamPip()] });
    await driver.settle();

    expect(driver.slot().pipActivate()).toBe(false);
  });

  it('registers the live player id when consent arrives after an id change', async () => {
    const driver = createStreamSlotDriver();
    await driver.settle();

    driver.setPlayerId('youtube-new');
    await driver.settle();

    driver.grant();
    await driver.settle();

    expect(driver.slot().currentPlayerId()).toBe('youtube-new');
    expect(driver.playerElementFor('youtube-new')).not.toBeNull();
    expect(driver.playerElementFor('youtube-old')).toBeNull();
  });

  it('registers the live player id when the consent component is accepted after an id change', async () => {
    const driver = createStreamSlotDriver({ consentComponent: FakeStreamConsentComponent });
    await driver.settle();

    driver.setPlayerId('youtube-new');
    await driver.settle();

    expect(driver.consentHost()).not.toBeNull();

    driver.grant();
    await driver.settle();

    expect(driver.playerElementFor('youtube-new')).not.toBeNull();
    expect(driver.playerElementFor('youtube-old')).toBeNull();
  });

  it('registers the current player id when consent is already granted', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();

    expect(driver.playerElementFor('youtube-old')).not.toBeNull();
  });

  it('moves the player to a slot whose priority turns on after mount', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    await driver.settle();

    expect(driver.slotElement(1)?.contains(driver.playerElementFor('youtube-old'))).toBe(true);

    driver.setPriority(true, 0);
    await driver.settle();

    expect(driver.slotElement(0)?.contains(driver.playerElementFor('youtube-old'))).toBe(true);
  });

  it('keeps the shared player with the other slot when a slot that adopted it changes its id', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    await driver.settle();

    driver.setPlayerId('youtube-new', 1);
    await driver.settle();

    expect(driver.slotElement(0)?.contains(driver.playerElementFor('youtube-old'))).toBe(true);
    expect(driver.slotElement(1)?.contains(driver.playerElementFor('youtube-new'))).toBe(true);
    expect(fakePlayers()).toBe(2);
  });

  it('gives the other slot a player of its own when the slot that created the shared player changes its id', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    await driver.settle();

    driver.setPlayerId('youtube-new', 0);
    await driver.settle();

    expect(driver.slotElement(0)?.contains(driver.playerElementFor('youtube-new'))).toBe(true);
    expect(driver.slotElement(1)?.contains(driver.playerElementFor('youtube-old'))).toBe(true);
    expect(fakePlayers()).toBe(2);
  });

  it('adopts the existing player and destroys its own when it changes to an id that already has one', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    driver.setPlayerId('youtube-new', 1);
    await driver.settle();

    expect(fakePlayers()).toBe(2);

    driver.setPlayerId('youtube-new', 0);
    await driver.settle();

    expect(driver.playerElementFor('youtube-old')).toBeNull();
    expect(fakePlayers()).toBe(1);
  });

  it('shows the loading and error overlays in the slot that holds the player', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    await driver.settle();

    expect(driver.slotElement(1)?.querySelector('et-fake-stream-chrome')).not.toBeNull();
    expect(driver.slotElement(0)?.querySelector('et-fake-stream-chrome')).toBeNull();

    driver.removeSlot(1);
    await driver.settle();

    expect(driver.slotElement(0)?.querySelector('et-fake-stream-chrome')).not.toBeNull();

    driver.playerFor('youtube-old')?.setState({ error: new Error('blocked') });
    await driver.settle();

    expect(driver.slotElement(0)?.querySelector('et-fake-stream-error')).not.toBeNull();
    expect(driver.slotElement(0)?.querySelector('et-fake-stream-chrome')).toBeNull();
  });

  it('renders the slot loading component instead of the configured one', async () => {
    const driver = createStreamSlotDriver({
      consentGranted: true,
      slotLoadingComponent: FakeStreamSlotChromeComponent,
    });
    await driver.settle();

    expect(driver.slotElement()?.querySelector('et-fake-stream-slot-chrome')).not.toBeNull();
    expect(driver.slotElement()?.querySelector('et-fake-stream-chrome')).toBeNull();
  });

  it('renders no loading component for a slot that sets null while the config has one', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotLoadingComponent: null });
    await driver.settle();

    expect(driver.slotElement()?.querySelector('et-fake-stream-chrome')).toBeNull();
    expect(driver.slotElement()?.querySelector('et-fake-stream-slot-chrome')).toBeNull();
  });

  it('follows the configured loading component when the slot sets none', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();

    expect(driver.slotElement()?.querySelector('et-fake-stream-chrome')).not.toBeNull();
  });

  it('swaps the mounted loading component when the slot input changes while loading', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();

    driver.setLoadingComponent(FakeStreamSlotChromeComponent);
    await driver.settle();

    expect(driver.slotElement()?.querySelector('et-fake-stream-slot-chrome')).not.toBeNull();
    expect(driver.slotElement()?.querySelector('et-fake-stream-chrome')).toBeNull();

    driver.setLoadingComponent(null);
    await driver.settle();

    expect(driver.slotElement()?.querySelector('et-fake-stream-slot-chrome')).toBeNull();
  });

  it('shows the error overlay after the slot that created the player is destroyed', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, slotCount: 2 });
    await driver.settle();

    driver.removeSlot(0);
    await driver.settle();

    driver.playerFor('youtube-old')?.setState({ error: new Error('blocked') });
    await driver.settle();

    expect(driver.slotElement(1)?.querySelector('et-fake-stream-error')).not.toBeNull();
  });

  it('destroys the player and shows the consent gate again when consent is revoked', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, consentComponent: FakeStreamConsentComponent });
    await driver.settle();

    expect(fakePlayers()).toBe(1);

    driver.revoke();
    await driver.settle();

    expect(driver.playerElementFor('youtube-old')).toBeNull();
    expect(fakePlayers()).toBe(0);
    expect(driver.consentHost()).not.toBeNull();

    driver.grant();
    await driver.settle();

    expect(fakePlayers()).toBe(1);
    expect(driver.consentHost()).toBeNull();
  });

  it('destroys the player when consent is revoked without a consent component', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();

    driver.revoke();
    await driver.settle();

    expect(fakePlayers()).toBe(0);
  });

  it('stops watching consent once a pending slot is destroyed', async () => {
    const driver = createStreamSlotDriver();
    await driver.settle();
    await driver.settle();

    driver.fixture.destroy();
    TestBed.inject(ApplicationRef).tick();

    expect((driver.consentHandler.isGranted[SIGNAL] as ReactiveNode).consumers).toBeUndefined();
  });
});

describe('PiP slot placeholder default', () => {
  it('is rendered by provideStreamPip()', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true, providers: [provideStreamPip()] });
    await driver.settle();

    expect(placeholders('et-pip-slot-placeholder')).toBe(1);
  });

  it('is not rendered without provideStreamPip()', async () => {
    const driver = createStreamSlotDriver({ consentGranted: true });
    await driver.settle();

    expect(placeholders('et-pip-slot-placeholder')).toBe(0);
  });

  it.each(['before', 'after'])('is opted out by an explicit null provided %s provideStreamPip()', async (order) => {
    const optOut = provideStreamConfig({ pipSlotPlaceholderComponent: null });
    const pip = provideStreamPip();
    const driver = createStreamSlotDriver({
      consentGranted: true,
      providers: order === 'before' ? [...optOut, ...pip] : [...pip, ...optOut],
    });
    await driver.settle();

    expect(placeholders('et-pip-slot-placeholder')).toBe(0);
  });

  it.each(['before', 'after'])(
    'is overridden by an explicit component provided %s provideStreamPip()',
    async (order) => {
      const override = provideStreamConfig({ pipSlotPlaceholderComponent: TestPipPlaceholderComponent });
      const pip = provideStreamPip();
      const driver = createStreamSlotDriver({
        consentGranted: true,
        providers: order === 'before' ? [...override, ...pip] : [...pip, ...override],
      });
      await driver.settle();

      expect(placeholders('et-test-pip-placeholder')).toBe(1);
      expect(placeholders('et-pip-slot-placeholder')).toBe(0);
    },
  );

  it('still honours an explicit placeholder without provideStreamPip()', async () => {
    const driver = createStreamSlotDriver({
      consentGranted: true,
      providers: [...provideStreamConfig({ pipSlotPlaceholderComponent: PipSlotPlaceholderComponent })],
    });
    await driver.settle();

    expect(placeholders('et-pip-slot-placeholder')).toBe(1);
  });
});

describe('streamSlotPipControlsColor', () => {
  const pipControlsColor = async (
    slotColor: RegisteredColorThemeName | undefined,
    providerColor: RegisteredColorThemeName | undefined,
  ) => {
    const driver = createStreamSlotDriver({
      consentGranted: true,
      providers: [provideStreamPip({ pipChrome: { controlsColor: providerColor } })],
    });
    driver.setPipControlsColor(slotColor);
    await driver.settle();

    driver.slot().pipActivate();
    await driver.settle();

    return TestBed.inject(STREAM_PIP_TOKEN).manager.pipChromeConfig().controlsColor;
  };

  it('beats the provideStreamPip() option', async () => {
    expect(await pipControlsColor('brand', 'neutral')).toBe('brand');
  });

  it('falls back to the provideStreamPip() option without a slot color', async () => {
    expect(await pipControlsColor(undefined, 'neutral')).toBe('neutral');
  });
});

describe('streamSlotAutoPip', () => {
  beforeEach(() => {
    Object.defineProperty(Element.prototype, 'moveBefore', {
      configurable: true,
      value(this: Element, child: Node, before: Node | null) {
        this.insertBefore(child, before);
      },
    });
  });

  afterEach(() => Reflect.deleteProperty(Element.prototype, 'moveBefore'));

  const mount = async (options: StreamSlotDriverOptions = {}) => {
    const observer = fakeIntersectionObserver();
    const driver = createStreamSlotDriver({
      consentGranted: true,
      autoPip: true,
      providers: [provideStreamPip()],
      ...options,
    });
    await driver.settle();
    await driver.settle();

    const scroll = async (isIntersecting: boolean, index = 0, box = { width: 640, height: 360 }) => {
      const element = driver.slotElement(index);
      if (!element) throw new Error(`no slot ${index}`);
      observer.fire(element, {
        isIntersecting,
        intersectionRatio: isIntersecting ? 1 : 0,
        boundingClientRect: box as DOMRectReadOnly,
      });
      await driver.settle();
    };

    const play = async (isPlaying = true, playerId = 'youtube-old') => {
      driver.playerFor(playerId)?.setState({ isReady: true, isLoading: false, isPlaying });
      await driver.settle();
    };

    const pips = () =>
      TestBed.inject(STREAM_PIP_TOKEN)
        .manager.pips()
        .map((pip) => pip.playerId);

    return { driver, scroll, play, pips };
  };

  it('floats a playing video that is scrolled away and returns it when the slot is back in view', async () => {
    const { driver, scroll, play, pips } = await mount();
    await scroll(true);
    await play();
    await scroll(false);
    expect(pips()).toEqual(['youtube-old']);

    await play(false);
    expect(pips()).toEqual(['youtube-old']);

    await scroll(true);
    expect(pips()).toEqual([]);
    expect(driver.slotElement()?.contains(driver.playerElementFor('youtube-old'))).toBe(true);
  });

  it('stays in the slot when off, paused, never seen in view, or hidden instead of scrolled', async () => {
    const off = await mount({ autoPip: false });
    await off.play();
    await off.scroll(true);
    await off.scroll(false);
    expect(off.pips()).toEqual([]);

    const paused = await mount();
    await paused.scroll(true);
    await paused.play();
    await paused.play(false);
    await paused.scroll(false);
    expect(paused.pips()).toEqual([]);

    const unseen = await mount();
    await unseen.scroll(false);
    await unseen.play();
    expect(unseen.pips()).toEqual([]);

    const hidden = await mount();
    await hidden.scroll(true);
    await hidden.play();
    await hidden.scroll(false, 0, { width: 0, height: 0 });
    expect(hidden.pips()).toEqual([]);
  });

  it('does not reopen after a close by hand until the slot was in view again', async () => {
    const { driver, scroll, play, pips } = await mount();
    await scroll(true);
    await play();
    await scroll(false);
    driver.slot().pipDeactivate();
    await driver.settle();
    await play(false);
    await play();
    expect(pips()).toEqual([]);

    await scroll(true);
    await scroll(false);
    expect(pips()).toEqual(['youtube-old']);
  });

  it('leaves a window opened by pipActivate() open in view and after the slot is destroyed', async () => {
    const { driver, scroll, play, pips } = await mount();
    await scroll(true);
    await play();
    driver.slot().pipActivate();
    await driver.settle();
    await scroll(false);
    await scroll(true);
    expect(pips()).toEqual(['youtube-old']);

    driver.removeSlot(0);
    await driver.settle();
    expect(pips()).toEqual(['youtube-old']);
  });

  it('ends its own window when the slot is destroyed and keeps the other ones', async () => {
    const { driver, scroll, play, pips } = await mount({ slotCount: 2 });
    driver.setPlayerId('youtube-new', 1);
    await driver.settle();
    driver.slot(1).pipActivate();
    await scroll(true);
    await play();
    await scroll(false);
    expect(pips()).toEqual(['youtube-new', 'youtube-old']);

    driver.removeSlot(0);
    await driver.settle();
    expect(pips()).toEqual(['youtube-new']);
    expect(driver.playerElementFor('youtube-old')).toBeNull();
  });

  it('keeps floating when the video changes, and still returns', async () => {
    const { driver, scroll, play, pips } = await mount();
    await scroll(true);
    await play();
    await scroll(false);
    driver.setPlayerId('youtube-new');
    await driver.settle();
    expect(pips()).toEqual(['youtube-new']);
    expect(driver.playerElementFor('youtube-new')?.isConnected).toBe(true);

    await scroll(true);
    expect(pips()).toEqual([]);
    expect(driver.slotElement()?.contains(driver.playerElementFor('youtube-new'))).toBe(true);
  });

  it('follows only the slot that holds a shared player', async () => {
    const { scroll, play, pips } = await mount({ slotCount: 2 });
    await scroll(true, 0);
    await scroll(true, 1);
    await play();
    await scroll(false, 0);
    expect(pips()).toEqual([]);
    await scroll(false, 1);
    expect(pips()).toEqual(['youtube-old']);
    await scroll(true, 1);
    expect(pips()).toEqual([]);
  });

  it('reports a missing provideStreamPip() once', async () => {
    const handleError = vi.spyOn(ErrorHandler.prototype, 'handleError').mockImplementation(() => undefined);
    const { scroll, play } = await mount({ providers: [] });
    await play();
    for (const inView of [true, false, true, false]) await scroll(inView);

    expect(handleError.mock.calls.filter(([error]) => String(error).includes('ET1612'))).toHaveLength(1);
    handleError.mockRestore();
  });
});
