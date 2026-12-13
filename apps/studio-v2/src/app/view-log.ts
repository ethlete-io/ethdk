/// <reference types="vite/client" />
import { DOCUMENT } from '@angular/common';
import { DestroyRef, ErrorHandler, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, exhaustMap, fromEvent, merge, Subject, switchMap, tap, timer } from 'rxjs';

type ViewLogEvent = { at: number; kind: string; view: string | null } & Record<string, unknown>;
type DesignClass = { type: WeakRef<{ ɵcmp?: { id?: string } }>; url: string };
type Sheet = { origin: string; ids: string[]; selectors: string; foreign?: true; shared?: true };
type SheetContext = { urls: Map<string, Set<string>>; shownIds: () => ReadonlySet<string> | null };

const DESIGN_CLASSES = 'ɵetStudioDesignClasses';
const DIRECTION_CHANGED_EVENT = 'studio:direction-changed';
const FLUSH_MS = 1000;
const SETTLE_MS = 400;
const LATE_SNAPSHOT_MS = 3000;
const COMPONENT_ATTRIBUTE = /_ng(?:content|host)-([\w-]+?-c\d+)/gu;
const COMPONENT_ATTRIBUTE_PREFIXES = ['_nghost-', '_ngcontent-'] as const;

const shortUrlOf = (url: string) => {
  const at = url.indexOf('/.ethlete/design/');

  return at < 0 ? url : url.slice(at + '/.ethlete/design/'.length);
};

const selectorsOf = (style: HTMLStyleElement) => {
  try {
    const rules = [...(style.sheet?.cssRules ?? [])].flatMap((rule) =>
      rule instanceof CSSStyleRule
        ? [rule.selectorText.replace(/\[_nghost-[^\]]*\]/gu, ':host').replace(/\[_ngcontent-[^\]]*\]/gu, '')]
        : [],
    );

    return rules.slice(0, 12).join(', ') + (rules.length > 12 ? `, +${rules.length - 12}` : '');
  } catch {
    return '';
  }
};

const queryAll = <T extends Element = Element>(root: ParentNode, selector: string) =>
  // eslint-disable-next-line ethlete/no-dom-query -- the view log inspects design cells and stylesheets Angular has no handle on.
  [...root.querySelectorAll<T>(selector)];

const shownComponentIdsOf = (root: ParentNode) => {
  const ids = new Set<string>();

  for (const element of queryAll(root, '*'))
    for (const { name } of element.attributes) {
      const prefix = COMPONENT_ATTRIBUTE_PREFIXES.find((start) => name.startsWith(start));
      if (prefix) ids.add(name.slice(prefix.length));
    }

  return ids;
};

const once = <T>(read: () => T) => {
  let value: { read: T } | null = null;

  return () => (value ??= { read: read() }).read;
};

const clickTargetOf = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return '?';

  const text = target.textContent?.trim().replace(/\s+/gu, ' ').slice(0, 40);

  return `${target.tagName.toLowerCase()}${text ? ` "${text}"` : ''}`;
};

const closestCell = (element: Element) =>
  // eslint-disable-next-line ethlete/no-dom-query -- the view log inspects design cells and stylesheets Angular has no handle on.
  element.closest('et-direction-cell');

/** Records view and round switches, design stylesheets, HMR and errors of Studio into the project's view log. */
@Injectable({ providedIn: 'root' })
export class ViewLog {
  private document = inject(DOCUMENT);
  private destroyRef = inject(DestroyRef);
  private window = this.document.defaultView as Window & typeof globalThis;

  private queue: ViewLogEvent[] = [];
  private view: string | null = null;
  private round: string | null = null;
  private lastSheets = '';
  private shownErrors = new Set<string>();
  private lastClick: { at: number; target: string } | null = null;

  private queued$ = new Subject<void>();
  private settle$ = new Subject<void>();
  private settleRound$ = new Subject<void>();
  private viewChanged$ = new Subject<void>();

  /** Queues one event; the queue goes to the server at most once a second. */
  log(kind: string, fields: Record<string, unknown> = {}) {
    this.queue.push({ at: Date.now(), kind, view: this.view, ...fields });
    this.queued$.next();
  }

  /** Notes a loaded direction module: its entry, the URL it was imported under and its component ids. */
  logCellLoad(fields: { entry: string; url: string; host: string | null; types: unknown[] }) {
    const ids = fields.types.flatMap((type) => {
      const id = (type as { ɵcmp?: { id?: string } } | null)?.ɵcmp?.id;

      return id ? [id] : [];
    });

    this.log('cell', { entry: fields.entry, url: shortUrlOf(fields.url), host: fields.host, ids });
    this.settle$.next();
  }

  /** Starts the log. Call it before the first design module loads. */
  start() {
    const until = takeUntilDestroyed(this.destroyRef);

    this.designClasses();
    this.queued$
      .pipe(
        exhaustMap(() => timer(FLUSH_MS)),
        tap(() => this.flush()),
        until,
      )
      .subscribe();
    this.settle$
      .pipe(
        debounceTime(SETTLE_MS),
        tap(() => this.snapshot('settled')),
        until,
      )
      .subscribe();
    this.settleRound$
      .pipe(
        debounceTime(SETTLE_MS),
        tap(() => this.checkRound()),
        until,
      )
      .subscribe();
    this.viewChanged$
      .pipe(
        switchMap(() => timer(LATE_SNAPSHOT_MS)),
        tap(() => {
          this.snapshot('late', true);
          this.checkRound();
        }),
        until,
      )
      .subscribe();

    this.watchStyles();
    this.watchLongTasks();
    this.watchHistory();
    this.watchHmr();

    // eslint-disable-next-line ethlete/prefer-scroll-state -- capture-phase listener for scrolls in any scroller of the page
    fromEvent(this.window, 'scroll', { capture: true, passive: true })
      .pipe(
        tap(() => this.settleRound$.next()),
        until,
      )
      .subscribe();
    fromEvent<ErrorEvent>(this.window, 'error')
      .pipe(
        tap((event) => this.log('error', { message: String(event.message), where: 'window' })),
        until,
      )
      .subscribe();
    fromEvent<PromiseRejectionEvent>(this.window, 'unhandledrejection')
      .pipe(
        tap((event) => this.log('error', { message: String(event.reason), where: 'promise' })),
        until,
      )
      .subscribe();
    fromEvent(this.window, 'pagehide')
      .pipe(
        tap(() => this.flush()),
        until,
      )
      .subscribe();

    this.checkView();
  }

  private designClasses() {
    const global = this.window as unknown as Record<string, DesignClass[] | undefined>;

    return (global[DESIGN_CLASSES] ??= []);
  }

  private flush() {
    if (!this.queue.length) return;

    const body = JSON.stringify({ events: this.queue.splice(0) });

    fetch('/api/view-log', { method: 'POST', body, keepalive: body.length < 60_000 }).catch(() => undefined);
  }

  private urlsById() {
    const urls = new Map<string, Set<string>>();
    const classes = this.designClasses();

    for (let index = classes.length - 1; index >= 0; index--) {
      const known = classes[index];
      const type = known?.type.deref();
      if (!known || !type) {
        classes.splice(index, 1);
        continue;
      }
      const id = type.ɵcmp?.id;
      if (!id) continue;

      const own = urls.get(id) ?? new Set<string>();
      own.add(shortUrlOf(known.url));
      urls.set(id, own);
    }

    return urls;
  }

  /** The design module `style` came from, or null for a stylesheet of Studio itself. */
  private sheetOf(style: HTMLStyleElement, { urls, shownIds }: SheetContext): Sheet | null {
    const ids = [
      ...new Set([...(style.textContent ?? '').matchAll(COMPONENT_ATTRIBUTE)].map((match) => match[1] ?? '')),
    ];
    const owners = ids.flatMap((id) => [...(urls.get(id.replace(/^[\w-]+?-(?=c\d+$)/u, '')) ?? [])]);
    const cell = closestCell(style);

    if (!owners.length && !cell) return null;

    const sheet: Sheet = {
      origin: owners.length ? [...new Set(owners)].join(' + ') : `cell ${cell?.getAttribute('data-direction') ?? '?'}`,
      ids,
      selectors: selectorsOf(style),
    };

    if (new Set(owners).size > 1) sheet.shared = true;

    const shown = ids.length ? shownIds() : null;

    if (shown && !ids.some((id) => shown.has(id))) sheet.foreign = true;

    return sheet;
  }

  private cellsOf() {
    return queryAll(this.document, 'et-direction-cell').map((cell) => {
      const root = queryAll(cell, '[data-direction-root]')[0]?.firstElementChild;

      return `${cell.getAttribute('data-direction') ?? '?'}:${root?.tagName.toLowerCase() ?? '-'}`;
    });
  }

  private snapshot(reason: string, always = false) {
    const urls = this.urlsById();
    const styles = queryAll<HTMLStyleElement>(this.document, 'style');
    const shownIds = once(() => shownComponentIdsOf(this.document));
    const sheets = styles.flatMap((style) => this.sheetOf(style, { urls, shownIds }) ?? []);
    const signature = JSON.stringify(sheets);

    if (always || signature !== this.lastSheets)
      this.log('styles', { reason, sheets, other: styles.length - sheets.length, cells: this.cellsOf() });
    this.lastSheets = signature;

    for (const alert of queryAll(this.document, 'et-direction-cell [data-direction-failed][role="alert"]')) {
      const cell = closestCell(alert)?.getAttribute('data-direction') ?? '?';
      const message = `cell ${cell}: ${alert.textContent?.trim() ?? ''}`;

      if (this.shownErrors.has(message)) continue;
      this.shownErrors.add(message);
      this.log('error', { message, where: 'cell' });
    }
  }

  private roundInView() {
    const sections = queryAll<HTMLElement>(this.document, 'section[data-round]');
    const middle = this.document.documentElement.clientHeight / 2;

    return sections.filter((section) => section.getBoundingClientRect().top <= middle).at(-1) ?? sections[0] ?? null;
  }

  private checkRound() {
    const shown = this.roundInView()?.getAttribute('data-round') ?? null;
    if (shown === this.round) return;

    this.round = shown;
    if (shown) this.log('round', { round: shown });
  }

  private checkView() {
    const key = decodeURIComponent(this.document.location.hash.slice(1)) || null;
    if (key === this.view) return;

    this.view = key;
    this.round = null;
    this.shownErrors.clear();
    this.log('view', { key });
    this.window.requestAnimationFrame(() => this.snapshot('switch', true));
    this.viewChanged$.next();
  }

  private watchStyles() {
    // eslint-disable-next-line ethlete/no-native-observers -- no Angular signal utility reports stylesheets added to or removed from document.head
    new MutationObserver((records) => {
      const urls = this.urlsById();
      const shownIds = once(() => shownComponentIdsOf(this.document));
      const removed = () => null;

      for (const record of records) {
        for (const [nodes, kind] of [
          [record.addedNodes, 'style+'],
          [record.removedNodes, 'style-'],
        ] as const)
          for (const node of nodes) {
            if (!(node instanceof HTMLStyleElement)) continue;
            const sheet = this.sheetOf(node, { urls, shownIds: kind === 'style+' ? shownIds : removed });
            if (sheet) this.log(kind, sheet);
          }
      }
    }).observe(this.document.head, { childList: true });
  }

  private watchLongTasks() {
    fromEvent<MouseEvent>(this.window, 'click', { capture: true, passive: true })
      .pipe(
        tap((event) => (this.lastClick = { at: Date.now(), target: clickTargetOf(event.target) })),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    if (!this.window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) return;

    // eslint-disable-next-line ethlete/no-native-observers -- no Angular signal utility reports main-thread long tasks
    const observer = new PerformanceObserver((list) => {
      for (const task of list.getEntries())
        this.log('longtask', {
          at: Math.round(performance.timeOrigin + task.startTime),
          duration: Math.round(task.duration),
          ...(this.lastClick ? { lastClick: this.lastClick.at, clicked: this.lastClick.target } : {}),
        });
    });

    observer.observe({ type: 'longtask', buffered: true });
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  private watchHistory() {
    const history = this.window.history;

    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method].bind(history);

      history[method] = (...args: Parameters<History['pushState']>) => {
        original(...args);
        this.checkView();
      };
    }

    merge(fromEvent(this.window, 'hashchange'), fromEvent(this.window, 'popstate'))
      .pipe(
        tap(() => this.checkView()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }

  private watchHmr() {
    const hot = import.meta.hot;
    if (!hot) return;

    hot.on('vite:beforeUpdate', ({ updates }) => {
      for (const update of updates) this.log('hmr', { file: update.path, from: 'client' });
      this.settle$.next();
    });
    hot.on('vite:beforeFullReload', ({ path }) => {
      this.log('hmr', { file: path ?? '(page)', from: 'full reload' });
      this.flush();
    });
    hot.on(DIRECTION_CHANGED_EVENT, ({ folder }: { folder: string }) => {
      this.log('hmr', { file: shortUrlOf(folder), from: 'direction changed' });
      this.settle$.next();
    });
  }
}

@Injectable()
export class ViewLogErrorHandler extends ErrorHandler {
  private viewLog = inject(ViewLog);

  override handleError(error: unknown) {
    this.viewLog.log('error', { message: error instanceof Error ? error.message : String(error), where: 'angular' });
    super.handleError(error);
  }
}
