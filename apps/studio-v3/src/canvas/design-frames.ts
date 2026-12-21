/// <reference types="vite/client" />
import { DOCUMENT, ErrorHandler, inject, Provider } from '@angular/core';
import { defineRootProvider, toInjectFn } from '@ethlete/core';
import { fromEvent, merge, tap } from 'rxjs';

/** One mounted design component frame, as the canvas routes errors and design changes to it. */
export type DesignFrame = {
  folder: () => string;
  fail: (error: unknown, inChangeDetection: boolean) => void;
  remount: (at: number) => void;
};

const textOf = (error: unknown) => (error instanceof Error ? `${error.stack ?? ''}\n${error.message}` : String(error));

class DesignFrames {
  private frames = new Set<DesignFrame>();

  public constructor() {
    import.meta.hot?.on('studio:design-changed', ({ file, at }: { file: string; at: number }) => {
      for (const frame of this.frames) if (file.startsWith(frame.folder())) frame.remount(at);
    });
    const document = inject(DOCUMENT);
    const win = document.defaultView;
    if (!win) return;
    merge(
      fromEvent<ErrorEvent>(win, 'error').pipe(
        tap((event) => {
          if (this.route(event.error ?? event.message, false)) event.preventDefault();
        }),
      ),
      fromEvent<PromiseRejectionEvent>(win, 'unhandledrejection').pipe(
        tap((event) => {
          if (this.route(event.reason, false)) event.preventDefault();
        }),
      ),
    ).subscribe();
  }

  public register(frame: DesignFrame) {
    this.frames.add(frame);

    return () => this.frames.delete(frame);
  }

  public route(error: unknown, inChangeDetection: boolean) {
    const text = textOf(error);
    const owners = [...this.frames].filter((frame) => text.includes(frame.folder()));
    for (const owner of owners) owner.fail(error, inChangeDetection);

    return owners.length > 0;
  }
}

const DESIGN_FRAMES_DEF = /* @__PURE__ */ defineRootProvider(() => new DesignFrames());

export const injectDesignFrames = /* @__PURE__ */ toInjectFn(DESIGN_FRAMES_DEF);

/** Routes a canvas error to the design frame whose folder is in its stack; any other error goes to the default handler. */
export const provideCanvasErrorHandler = (): Provider => ({
  provide: ErrorHandler,
  useFactory: () => {
    const frames = injectDesignFrames();
    const fallback = new ErrorHandler();

    return { handleError: (error: unknown) => frames.route(error, true) || fallback.handleError(error) };
  },
});
