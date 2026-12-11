import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Component, ElementRef, inject, input, output, signal, viewChild, ViewEncapsulation } from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { EMPTY, filter, fromEvent, merge, switchMap, tap, timer } from 'rxjs';
import { pageOfPath } from '@ethlete/studio/page-paths';
import { linkTargetOf } from './cell-links.mjs';

export type LinkPage = { product: string; part: string; key: string; route?: string | null };

const CELL_ROOT = '[data-direction-root]';
const NOTICE_MS = 4000;

const ancestorOf = (element: Element, selector: string) => {
  for (let node: Element | null = element; node; node = node.parentElement) if (node.matches(selector)) return node;

  return null;
};

@Component({
  selector: 'et-cell-links',
  template: `
    <dialog
      #dialog
      (close)="external.set(null)"
      class="m-auto box-border w-120 max-w-[90vw] flex-col gap-space-3 rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-4 text-et-surface-text open:flex"
      aria-labelledby="et-cell-link-title"
      data-external-link-dialog
    >
      <h3 id="et-cell-link-title" class="m-0 font-ui-strong text-ui-md">Externen Link öffnen?</h3>
      <p class="m-0 text-ui-sm break-all text-et-surface-text-muted" data-external-link-href>{{ external() }}</p>
      <div class="flex gap-space-1">
        <button (click)="openExternal()" et-button type="button" size="sm" data-external-link-open>
          Im Browser öffnen
        </button>
        <button (click)="dialog.close()" et-button type="button" size="sm" variant="transparent" color="surface">
          Abbrechen
        </button>
      </div>
    </dialog>
    @if (missingPath(); as path) {
      <p
        class="fixed bottom-space-4 left-1/2 z-10 m-0 -translate-x-1/2 rounded-control-sm border border-et-surface-border bg-et-surface-background px-space-3 py-space-2 text-ui-sm text-et-surface-text"
        role="status"
        data-missing-page
      >
        Keine Page für {{ path }}
      </p>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'contents' },
})
export class CellLinksComponent {
  private document = inject(DOCUMENT);

  public pages = input.required<readonly LinkPage[]>();
  public cellPageOf = input.required<(cellKey: string) => string | null>();

  public open = output<string>();

  private dialogElement = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected external = signal<string | null>(null);
  protected missingPath = signal<string | null>(null);

  public constructor() {
    const insideCell = (event: Event) =>
      event.target instanceof Element && !!ancestorOf(event.target, CELL_ROOT) ? event.target : null;

    merge(
      fromEvent<MouseEvent>(this.document, 'click', { capture: true }),
      fromEvent<MouseEvent>(this.document, 'auxclick', { capture: true }),
    )
      .pipe(
        tap((event) => {
          const target = insideCell(event);
          const link = target && ancestorOf(target, 'a[href], area[href]');
          if (!target || !link) return;

          event.preventDefault();
          if (event.type === 'click') this.follow(link, target);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    fromEvent(this.document, 'submit', { capture: true })
      .pipe(
        filter((event) => !!insideCell(event)),
        tap((event) => event.preventDefault()),
        takeUntilDestroyed(),
      )
      .subscribe();

    toObservable(this.missingPath)
      .pipe(
        switchMap((path) => (path ? timer(NOTICE_MS) : EMPTY)),
        tap(() => this.missingPath.set(null)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected openExternal() {
    const href = this.external();
    if (href) this.document.defaultView?.open(href, '_blank', 'noopener');
    this.dialogElement().nativeElement.close();
  }

  private follow(link: Element, target: Element) {
    const cellKey = ancestorOf(target, '[data-sk-sketch]')?.getAttribute('data-sk-sketch') ?? null;
    const product = cellKey === null ? null : this.cellPageOf()(cellKey);
    if (product === null) return;

    const destination = linkTargetOf(link.getAttribute('href'), this.document.location.origin);
    if (destination.kind === 'external') {
      this.external.set(destination.href);
      this.dialogElement().nativeElement.showModal();
    } else if (destination.kind === 'internal') {
      const page = pageOfPath(
        destination.path,
        this.pages().filter((entry) => entry.product === product),
      );
      if (page) this.open.emit(page.key);
      else this.missingPath.set(destination.path);
    }
  }
}
