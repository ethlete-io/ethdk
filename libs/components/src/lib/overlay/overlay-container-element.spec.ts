import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../test-helpers';
import { OverlayManagerOpenConfig, injectOverlayManager } from './overlay-manager';
import { OverlayRef } from './overlay-ref';
import { bottomSheetOverlayStrategy } from './strategies/bottom-sheet.strategy';

@Component({ template: 'overlay content' })
class PlainOverlayComponent {}

const stubBox = (element: HTMLElement, rect: DOMRect, offsetWidth = rect.width, offsetHeight = rect.height) => {
  element.getBoundingClientRect = () => rect;
  Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => offsetWidth });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, get: () => offsetHeight });
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('overlay container element', () => {
  let refs: OverlayRef<object>[] = [];
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    host = document.createElement('div');
    host.style.transform = 'scale(0.5)';
    document.body.appendChild(host);
  });

  afterEach(() => {
    refs.forEach((ref) => ref.forceClose());
    refs = [];
    host.remove();
  });

  const open = (config: OverlayManagerOpenConfig) => {
    const ref = TestBed.runInInjectionContext(() => injectOverlayManager().open(PlainOverlayComponent, config));
    refs.push(ref);
    TestBed.tick();

    return ref;
  };

  it('mounts a strategy overlay inside the given container', () => {
    const ref = open({ container: host, origin: null, strategies: bottomSheetOverlayStrategy() });
    const root = ref.elements?.rootElement;

    expect(host.contains(ref.elements?.hostElement ?? null)).toBe(true);
    expect(root?.parentElement).toBe(host);
    expect(root?.style.position).toBe('absolute');
    expect(root?.style.contain).toBe('layout');
  });

  it('keeps mounting in a fixed root on the document body without a container', () => {
    const ref = open({ origin: null, strategies: bottomSheetOverlayStrategy() });
    const root = ref.elements?.rootElement;

    expect(root?.parentElement).toBe(document.body);
    expect(root?.style.position).toBe('fixed');
    expect(host.contains(ref.elements?.hostElement ?? null)).toBe(false);
  });

  it('removes the container root once its last overlay is gone', () => {
    const ref = open({ container: host, origin: null });

    ref.forceClose();
    TestBed.tick();

    expect(host.querySelector('.et-overlay-runtime-root')).toBeNull();
  });

  it('positions an anchored pane in the local coordinates of a scaled container', async () => {
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1600 });
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 1200 });

    const trigger = document.createElement('button');
    host.appendChild(trigger);

    // the container is 800x600 in its own coordinates, drawn at half size from (200, 100)
    stubBox(host, new DOMRect(200, 100, 400, 300), 800, 600);
    // the trigger sits at (100, 50) inside the container, 80x40 in its own coordinates
    stubBox(trigger, new DOMRect(250, 125, 40, 20), 80, 40);

    const ref = open({ container: host, origin: trigger, mode: 'non-modal', hasBackdrop: false });
    const hostElement = ref.elements?.hostElement as HTMLElement;
    const pane = ref.elements?.paneElement as HTMLElement;

    // the fixed overlay host covers the container inside it, else the window
    if (host.contains(hostElement)) stubBox(hostElement, new DOMRect(200, 100, 400, 300), 800, 600);
    else stubBox(hostElement, new DOMRect(0, 0, 1600, 1200));
    stubBox(pane, new DOMRect(200, 100, 80, 40), 160, 80);
    // jsdom has no layout, so it reports no offsetParent; a browser reports the fixed host
    Object.defineProperty(pane, 'offsetParent', { configurable: true, get: () => hostElement });

    window.dispatchEvent(new Event('resize'));
    await settle();

    expect(pane.style.transform).toBe('translate3d(60px, 98px, 0)');
  });
});
