// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freezeAnimationsScriptOf, frozenAnimationsOf } from './frozen-animations';

const SPINNER_MOCK =
  '<div class="et-button-loader"><et-spinner class="et-spinner et-spinner--indeterminate" data-et-frozen-at style="--et-spinner-size: 14px; --et-spinner-frozen-at: 0.3"><div class="et-spinner-layer"></div></et-spinner></div>';

describe('frozenAnimationsOf', () => {
  it('reads the block and fraction of each frozen loader mock, in document order', () => {
    const markup = `${SPINNER_MOCK}<div class="et-progress-bar" data-et-frozen-at style="--et-progress-bar-frozen-at: 0.62"></div>`;

    expect(frozenAnimationsOf(markup)).toEqual([
      { block: 'et-spinner', at: 0.3 },
      { block: 'et-progress-bar', at: 0.62 },
    ]);
  });

  it('ignores a frozen-at variable on an element without the marker or its block class', () => {
    expect(frozenAnimationsOf('<div class="et-spinner" style="--et-spinner-frozen-at: 0.3"></div>')).toEqual([]);
    expect(
      frozenAnimationsOf('<div class="other" data-et-frozen-at style="--et-spinner-frozen-at: 0.3"></div>'),
    ).toEqual([]);
  });
});

type FakeAnimation = { currentTime: number; playbackRate: number; pause: () => void; effect: unknown };

const animationOf = (timing: { iterations: number; duration: number; delay?: number }): FakeAnimation => ({
  currentTime: 123,
  playbackRate: 1,
  pause: vi.fn(),
  effect: { getComputedTiming: () => ({ delay: 0, ...timing }) },
});

describe('freezeAnimationsScriptOf', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (document as { getAnimations?: unknown }).getAnimations;
    vi.restoreAllMocks();
  });

  it('holds each infinite animation of the block at the fraction of its duration, with a playback rate of 0', () => {
    document.body.innerHTML = '<et-spinner class="et-spinner" style="--et-spinner-duration: 1333ms"></et-spinner>';

    const spin = animationOf({ iterations: Infinity, duration: 1333 * 4, delay: 50 });
    const finite = animationOf({ iterations: 1, duration: 200 });

    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value: () => [spin, finite],
    });

    new Function(freezeAnimationsScriptOf([{ block: 'et-spinner', at: 0.3 }]))();

    expect(spin.pause).toHaveBeenCalled();
    expect(spin.currentTime).toBeCloseTo(0.3 * 1333 + 50);
    expect(spin.playbackRate).toBe(0);
    expect(finite.currentTime).toBe(123);
    expect(finite.playbackRate).toBe(1);
  });

  it('falls back to the private duration variable, then to the animation duration', () => {
    document.body.innerHTML =
      '<div class="et-brand-loader" style="--_et-brand-loader-duration: 3.2s"></div><div class="et-progress-bar"></div>';

    const brand = animationOf({ iterations: Infinity, duration: 9999 });
    const bar = animationOf({ iterations: Infinity, duration: 2000 });

    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value(this: HTMLElement) {
        return this.classList.contains('et-brand-loader') ? [brand] : [bar];
      },
    });

    new Function(
      freezeAnimationsScriptOf([
        { block: 'et-brand-loader', at: 0.5 },
        { block: 'et-progress-bar', at: 0.25 },
      ]),
    )();

    expect(brand.currentTime).toBeCloseTo(1600);
    expect(bar.currentTime).toBeCloseTo(500);
  });
  it('holds the page animations at the mock time of a block the app builds with its own classes', () => {
    document.body.innerHTML =
      '<et-spinner class="et-spinner" style="--et-spinner-duration: 1000ms"></et-spinner><svg aria-busy="true"><g class="animate-bob"></g></svg>';

    const spin = animationOf({ iterations: Infinity, duration: 4000 });
    const blink = animationOf({ iterations: Infinity, duration: 2600 });
    const fade = animationOf({ iterations: 1, duration: 200 });

    Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [spin] });
    Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => [spin, blink, fade] });

    new Function(
      freezeAnimationsScriptOf([
        { block: 'et-spinner', at: 0.3 },
        { block: 'st-studio-busy', at: 0.48 },
      ]),
    )();

    expect(spin.currentTime).toBeCloseTo(300);
    expect(blink.currentTime).toBeCloseTo(0.48 * 2600);
    expect(blink.playbackRate).toBe(0);
    expect(fade.currentTime).toBe(123);
  });
  it('pauses an SVG with SMIL animations at the mock fraction of its first animation duration', () => {
    document.body.innerHTML =
      '<div class="st-busy"><svg><path><animate attributeName="d" dur="4.8s" /></path></svg></div><svg id="still"><path /></svg>';

    const paused: { id: string; at: number }[] = [];

    Object.defineProperty(HTMLElement.prototype, 'getAnimations', { configurable: true, value: () => [] });
    Object.defineProperty(SVGElement.prototype, 'getSimpleDuration', { configurable: true, value: () => 4.8 });
    Object.defineProperty(SVGSVGElement.prototype, 'pauseAnimations', { configurable: true, value: () => undefined });
    Object.defineProperty(SVGSVGElement.prototype, 'setCurrentTime', {
      configurable: true,
      value(this: SVGSVGElement, at: number) {
        paused.push({ id: this.id, at });
      },
    });

    new Function(freezeAnimationsScriptOf([{ block: 'st-busy', at: 0.48 }]))();

    expect(paused).toHaveLength(1);
    expect(paused[0]?.at).toBeCloseTo(0.48 * 4.8);
  });

  it('pauses the page SMIL animations at the mock time of a block the app builds with its own classes', () => {
    document.body.innerHTML = '<svg aria-busy="true"><path><animate attributeName="d" dur="4.8s" /></path></svg>';

    const paused: number[] = [];

    Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => [] });
    Object.defineProperty(SVGElement.prototype, 'getSimpleDuration', { configurable: true, value: () => 4.8 });
    Object.defineProperty(SVGSVGElement.prototype, 'pauseAnimations', { configurable: true, value: () => undefined });
    Object.defineProperty(SVGSVGElement.prototype, 'setCurrentTime', {
      configurable: true,
      value: (at: number) => paused.push(at),
    });

    new Function(freezeAnimationsScriptOf([{ block: 'st-studio-busy', at: 0.48 }]))();

    expect(paused).toHaveLength(1);
    expect(paused[0]).toBeCloseTo(0.48 * 4.8);
  });
});
