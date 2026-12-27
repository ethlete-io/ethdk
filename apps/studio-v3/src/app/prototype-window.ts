import {
  ApplicationRef,
  Binding,
  createComponent,
  createEnvironmentInjector,
  DOCUMENT,
  effect,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
} from '@angular/core';
import { injectRenderer, signalElementMutations } from '@ethlete/core';
import { delay, fromEvent, take, tap } from 'rxjs';
import { CanvasComponent } from './canvas.component';
import { ScreenSize } from './prototype-screen';

const attributesOf = (element: Element) => [...element.attributes].map(({ name, value }) => [name, value] as const);

/** Gives `to` the styles and the theme of `from`, and keeps them the same. Call it in an injection context. */
const mirrorLook = (from: Document, to: Document) => {
  const renderer = injectRenderer();
  const title = renderer.createElement('title');
  renderer.setTextContent(title, 'Prototyp');
  const mirrorStyles = () => {
    const styles = [...from.head.children].filter((node) => node.matches('style, link[rel="stylesheet"]'));
    const shown = [...to.head.children].slice(0, -1);
    if (
      title.isConnected &&
      styles.length === shown.length &&
      styles.every((node, i) => node.isEqualNode(shown[i] ?? null))
    )
      return;
    to.head.replaceChildren(...styles.map((node) => to.importNode(node, true)), title);
  };
  const mirrorAttributes = (source: HTMLElement, copy: HTMLElement) => {
    const gone = attributesOf(copy).filter(([name]) => !source.hasAttribute(name));
    renderer.setAttributes(copy, Object.fromEntries([...gone.map(([name]) => [name, null]), ...attributesOf(source)]));
  };
  const headChanges = signalElementMutations(from.head, { childList: true, subtree: true, characterData: true });
  mirrorStyles();
  effect(() => {
    headChanges();
    mirrorStyles();
  });
  for (const [source, copy] of [
    [from.documentElement, to.documentElement],
    [from.body, to.body],
  ] as const) {
    const changes = signalElementMutations(source, { attributes: true });
    mirrorAttributes(source, copy);
    effect(() => {
      changes();
      mirrorAttributes(source, copy);
    });
  }
};

/**
 * The window that holds nothing but a canvas, drawn by this page. Call it in an injection context. `open` returns
 * whether a window came; a reload of that window draws the canvas anew, and `closed` runs once, however it ends.
 */
export const injectPrototypeWindow = () => {
  const app = inject(ApplicationRef);
  const parent = inject(EnvironmentInjector);
  const document = inject(DOCUMENT);
  const renderer = injectRenderer();
  let opened: Window | null = null;

  const open = ({
    name,
    size,
    bindings,
    closed,
  }: {
    name: string;
    size: ScreenSize;
    bindings: Binding[];
    closed: () => void;
  }) => {
    const opener = document.defaultView;
    const { availWidth = size.w, availHeight = size.h } = opener?.screen ?? {};
    const features = `popup,width=${Math.min(size.w, availWidth)},height=${Math.min(size.h, availHeight)}`;
    const win = opener?.open('about:blank', name, features);
    if (!win) return false;

    opened = win;
    const draw = () => {
      const page = win.document;
      const environmentInjector = createEnvironmentInjector([{ provide: DOCUMENT, useValue: page }], parent);
      runInInjectionContext(environmentInjector, () => mirrorLook(document, page));
      const frame = renderer.createElement('div');
      renderer.addClass(frame, 'flex', 'h-dvh');
      const hostElement: HTMLElement = renderer.renderer.createElement('et-canvas');
      renderer.appendChild(frame, hostElement);
      page.body.replaceChildren(frame);

      const canvas = createComponent(CanvasComponent, { environmentInjector, hostElement, bindings });
      app.attachView(canvas.hostView);

      fromEvent(win, 'pagehide')
        .pipe(
          take(1),
          tap(() => {
            canvas.destroy();
            environmentInjector.destroy();
          }),
          // A reload has its new document only after this event; a window that closes never gets one.
          delay(0),
          tap(() => {
            if (!win.closed && win.document !== page) {
              draw();

              return;
            }
            opened = null;
            closed();
          }),
        )
        .subscribe();
    };
    draw();

    return true;
  };

  return { open, focus: () => opened?.focus(), close: () => opened?.close() };
};
