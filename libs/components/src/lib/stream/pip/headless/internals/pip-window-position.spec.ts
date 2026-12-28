import { ElementRef, Injector, OutputEmitterRef, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DragEndEvent,
  DragHandleDirective,
  DragMoveEvent,
  DragStartEvent,
  ResizeEdge,
  ResizeHandlesComponent,
  ResizeMoveEvent,
} from '@ethlete/core';
import '../../../../../test-helpers';
import { PipWindowParamsDirective } from '../pip-window-params.directive';
import { createPipWindowPosition } from './pip-window-position';
import { createPipWindowSize } from './pip-window-size';

const VIEWPORT_W = 1000;
const VIEWPORT_H = 800;
const PAD = 8;
const PEEK = 40;
const TITLE_BAR_H = 32;

const build = ({ left, top }: { left: number; top: number }) => {
  const host = document.createElement('div');
  const box = { left, top, width: 0, height: 0 };

  vi.spyOn(host, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        ...box,
        right: box.left + box.width,
        bottom: box.top + box.height,
      }) as DOMRect,
  );

  Object.defineProperties(host, {
    offsetWidth: { get: () => box.width },
    offsetHeight: { get: () => box.height },
  });

  const params = {
    aspectRatio: signal(16 / 9),
    minWidth: signal(200),
    maxWidth: signal(640),
    desiredSize: signal(320),
    collapsePeek: signal(PEEK),
    viewportPadding: signal(PAD),
  } as unknown as PipWindowParamsDirective;

  const resizeStarted = new OutputEmitterRef<ResizeEdge>();
  const resizeMoved = new OutputEmitterRef<ResizeMoveEvent>();
  const resizeEnded = new OutputEmitterRef<ResizeMoveEvent>();
  const resizeCancelled = new OutputEmitterRef<ResizeMoveEvent>();
  const resizeHandles = signal({
    isResizing: signal(false),
    resizeStarted,
    resizeMoved,
    resizeEnded,
    resizeCancelled,
  } as unknown as ResizeHandlesComponent);
  const dragStarted = new OutputEmitterRef<DragStartEvent>();
  const dragMoved = new OutputEmitterRef<DragMoveEvent>();
  const dragEnded = new OutputEmitterRef<DragEndEvent>();
  const dragHandle = signal({
    isDragging: signal(false),
    dragStarted,
    dragMoved,
    dragEnded,
    dragCancelled: new OutputEmitterRef<ResizeMoveEvent>(),
    dragTapped: new OutputEmitterRef<ResizeMoveEvent>(),
  } as unknown as DragHandleDirective);

  const injector = Injector.create({
    parent: TestBed.inject(Injector),
    providers: [{ provide: ElementRef, useValue: new ElementRef(host) }],
  });

  const { position, size } = runInInjectionContext(injector, () => {
    const titleBarH = signal(TITLE_BAR_H);
    const size = createPipWindowSize({ params, titleBarH });
    const position = createPipWindowPosition({
      params,
      titleBarH,
      size,
      resizeHandles,
      dragHandle,
      holdTitleBar: () => () => undefined,
    });

    return { position, size };
  });

  const place = () => {
    position.initPosition();
    box.width = size.get().w ?? 0;
    box.height = size.get().h ?? 0;
    TestBed.tick();
  };

  const moveTo = (x: number, y: number) => {
    box.left = x;
    box.top = y;
  };

  const resize = (move: ResizeMoveEvent) => {
    resizeStarted.emit('e');
    resizeMoved.emit(move);
  };

  const endResize = () => resizeEnded.emit({ edge: 'e', totalDx: 0, totalDy: 0, clientX: 0, clientY: 0 });

  const dragInOneTask = (dx: number, dy: number) => {
    const release = { clientX: dx, clientY: dy, totalDx: dx, totalDy: dy };

    dragStarted.emit({ clientX: 0, clientY: 0 });
    dragMoved.emit({ ...release, stepX: dx, stepY: dy });
    dragEnded.emit(release);
  };

  const setViewport = (width: number, height: number) => {
    window.innerWidth = width;
    window.innerHeight = height;
    window.dispatchEvent(new Event('resize'));
    TestBed.tick();
  };

  return { host, box, position, size, place, moveTo, resize, endResize, dragInOneTask, setViewport };
};

const setup = (start: { left: number; top: number }) => TestBed.runInInjectionContext(() => build(start));

describe('pip window position', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.innerWidth = VIEWPORT_W;
    window.innerHeight = VIEWPORT_H;
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(VIEWPORT_W);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(VIEWPORT_H);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sizes the window from the desired size and the aspect ratio', () => {
    const { place, size } = setup({ left: 100, top: 100 });

    place();

    expect(size.get()).toEqual({ w: 320, h: TITLE_BAR_H + 180 });
  });

  it('collapses a window dragged mostly off the left edge so only the peek stays visible', () => {
    const { place, moveTo, position } = setup({ left: 100, top: 100 });

    place();
    moveTo(-200, 100);
    position.checkAndCollapse();

    expect(position.isCollapsed()).toBe(true);
    expect(position.position()).toBe(`${100 + (PEEK - 120)}px 100px`);
  });

  it('collapses on the axis it is furthest off when dragged past the bottom edge', () => {
    const { place, moveTo, position } = setup({ left: 100, top: 100 });

    place();
    moveTo(100, 740);
    position.checkAndCollapse();

    expect(position.isCollapsed()).toBe(true);
    expect(position.position()).toBe(`100px ${100 + (VIEWPORT_H - PEEK - 740)}px`);
  });

  it('pulls a window that is only slightly off screen back inside the padding without collapsing', () => {
    const { place, moveTo, position } = setup({ left: 100, top: 100 });

    place();
    moveTo(-40, 100);
    position.checkAndCollapse();

    expect(position.isCollapsed()).toBe(false);
    expect(position.position()).toBe(`${100 + PAD + 40}px 100px`);
  });

  it('pulls a window back inside the padding when the release comes before the last drag step is rendered', () => {
    const { place, dragInOneTask, position } = setup({ left: 100, top: 100 });

    place();
    dragInOneTask(-130, 0);

    expect(position.position()).toBe(`${PAD}px 100px`);
    expect(position.isCollapsed()).toBe(false);
  });

  it('collapses a window when the release comes before the last drag step is rendered', () => {
    const { place, dragInOneTask, position } = setup({ left: 100, top: 100 });

    place();
    dragInOneTask(-350, 0);

    expect(position.isCollapsed()).toBe(true);
    expect(position.position()).toBe(`${PEEK - 320}px 100px`);
  });

  it('grows by the drag delta when resizing from the east edge and keeps the window on the aspect ratio', () => {
    const { place, resize, size } = setup({ left: 100, top: 100 });

    place();
    resize({ edge: 'e', totalDx: 80, totalDy: 0 } as ResizeMoveEvent);

    expect(size.get().w).toBe(400);
    expect(size.get().h).toBeCloseTo(TITLE_BAR_H + 400 / (16 / 9));
  });

  it('keeps the east edge fixed when resizing from the west edge', () => {
    const { place, resize, position } = setup({ left: 300, top: 100 });

    place();
    resize({ edge: 'w', totalDx: -80, totalDy: 0 } as ResizeMoveEvent);

    expect(position.position()).toBe('220px 100px');
  });

  it('keeps the bottom edge fixed when resizing from a north corner', () => {
    const { place, resize, position, size } = setup({ left: 300, top: 300 });

    place();
    resize({ edge: 'nw', totalDx: -80, totalDy: -45 } as ResizeMoveEvent);

    const { h } = size.get();

    expect(h).toBeCloseTo(TITLE_BAR_H + 400 / (16 / 9));
    expect(position.position()).toBe(`220px ${300 + TITLE_BAR_H + 180 - (h ?? 0)}px`);
  });

  it('centres the window when resizing from the south edge alone', () => {
    const { place, resize, position } = setup({ left: 300, top: 100 });

    place();
    resize({ edge: 's', totalDx: 0, totalDy: 90 } as ResizeMoveEvent);

    expect(position.position()).toBe(`${300 + (320 - 480) / 2}px 100px`);
  });

  it('keeps the last resize step when the release comes before it is rendered', () => {
    const { place, resize, endResize, position, size } = setup({ left: 600, top: 100 });

    place();
    resize({ edge: 'w', totalDx: 80, totalDy: 0 } as ResizeMoveEvent);
    endResize();
    TestBed.tick();

    expect(size.get().w).toBe(240);
    expect(position.position()).toBe('680px 100px');
  });

  it('does not animate the end of a resize that stays inside the viewport', () => {
    const { host, place, resize, endResize } = setup({ left: 300, top: 100 });

    place();
    resize({ edge: 'w', totalDx: -80, totalDy: 0 } as ResizeMoveEvent);
    endResize();

    expect(host.style.transition).toBe('');
  });

  it('snaps back inside the padding from the resized box when the release comes before it is rendered', () => {
    const { host, place, resize, endResize, position } = setup({ left: 20, top: 100 });

    place();
    resize({ edge: 'w', totalDx: -80, totalDy: 0 } as ResizeMoveEvent);
    endResize();

    expect(position.position()).toBe(`${PAD}px 100px`);
    expect(host.style.transition).toContain('translate');
  });

  it('starts a resize from where a running snap has the window, without its transition', () => {
    const { host, place, moveTo, resize, position } = setup({ left: 100, top: 100 });

    place();
    moveTo(-40, 100);
    position.snapToViewport();
    moveTo(-10, 100);
    resize({ edge: 'w', totalDx: -80, totalDy: 0 } as ResizeMoveEvent);

    expect(host.style.transition).toBe('');
    expect(position.position()).toBe('-90px 100px');
  });

  it('ignores a resize from an edge that only moves north', () => {
    const { place, resize, size } = setup({ left: 300, top: 100 });

    place();
    resize({ edge: 'n', totalDx: -50, totalDy: -50 } as ResizeMoveEvent);

    expect(size.get().w).toBe(320);
  });

  it('never resizes below the minimum width', () => {
    const { place, resize, size } = setup({ left: 300, top: 100 });

    place();
    resize({ edge: 'e', totalDx: -500, totalDy: 0 } as ResizeMoveEvent);

    expect(size.get().w).toBe(200);
  });

  it('stays glued to the right edge when the viewport grows', () => {
    const { place, setViewport, position } = setup({ left: VIEWPORT_W - PAD - 320, top: 100 });

    place();
    setViewport(1200, VIEWPORT_H);

    expect(position.position()).toBe(`${1200 - PAD - 320}px 100px`);
  });

  it('stays glued to the bottom edge when the viewport grows', () => {
    const { place, setViewport, position } = setup({ left: 100, top: VIEWPORT_H - PAD - 212 });

    place();
    setViewport(VIEWPORT_W, 1000);

    expect(position.position()).toBe(`100px ${1000 - PAD - 212}px`);
  });

  it('clamps a floating window into a shrunken viewport', () => {
    const { place, setViewport, position } = setup({ left: 100, top: 100 });

    place();
    setViewport(350, VIEWPORT_H);

    expect(position.position()).toBe(`${350 - PAD - 320}px 100px`);
  });
});
