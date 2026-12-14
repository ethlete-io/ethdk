import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import {
  ButtonComponent,
  IconButtonComponent,
  IconDirective,
  OVERLAY_CONTENT_IMPORTS,
  OVERLAY_REF,
  provideIcons,
  TIMES_ICON,
  type OverlayRef,
} from '@ethlete/components';
import { dialogStyles } from '@ethlete/components/design/dialog';
import edge from '../../components/dialog/dialog.css?inline';

type Interaction = 'hover' | 'active' | 'focus-visible';

const PARAGRAPHS = Array.from(
  { length: 8 },
  (_, index) =>
    `Round ${index + 1}: every match of this round moves by one week. Teams that already confirmed get asked again, and open predictions stay open until the new kick-off.`,
);

// The overlay partials resolve their overlay on init and throw without one; the cell has no overlay runtime.
const CELL_OVERLAY = {
  id: 'live-dialog',
  busy: signal(false),
  close: () => undefined,
  config: {},
  elements: null,
} as unknown as OverlayRef;

@Component({
  selector: 'et-live-dialog',
  template: `
    <div class="dialog-frame">
      <div class="et-dialog-mock-scene">
        <div class="et-overlay-runtime-backdrop et-overlay-backdrop--visible"></div>
        <div
          [attr.role]="kind() === 'alert' ? 'alertdialog' : 'dialog'"
          class="et-overlay et-overlay-runtime-pane et-overlay--dialog et-color--inherited et-with-default-animation et-animation-enter-done"
          data-et-auto-surface
          data-et-surface-fill
          aria-modal="true"
          tabindex="-1"
          aria-labelledby="et-live-dialog-title"
        >
          @if (kind() === 'alert') {
            <et-overlay-main class="et-alert-dialog" data-kind="confirm">
              <div etOverlayHeader>
                <h2 id="et-live-dialog-title" class="et-alert-dialog-title" etOverlayTitle>Delete this match?</h2>
              </div>
              <et-overlay-body>
                <p class="et-alert-dialog-message">
                  The match, its result and every prediction on it are removed. This cannot be undone.
                </p>
              </et-overlay-body>
              <div class="et-alert-dialog-actions" etOverlayFooter>
                <button data-et-control="cancel" data-can-animate et-button variant="outline" type="button">
                  Cancel
                </button>
                <button data-et-control="confirm" data-can-animate et-button type="button">Delete</button>
              </div>
            </et-overlay-main>
          } @else {
            <et-overlay-main>
              <div class="et-dialog-mock-header" etOverlayHeader>
                <h2 id="et-live-dialog-title" class="et-dialog-mock-title" etOverlayTitle>
                  {{ long() ? 'Move the season' : 'Move kick-off' }}
                </h2>
                <button
                  data-et-control="close"
                  data-can-animate
                  et-icon-button
                  etOverlayClose
                  size="sm"
                  aria-label="Close"
                >
                  <i etIcon="et-times"></i>
                </button>
              </div>
              <et-overlay-body [dividers]="long() ? 'dynamic' : false">
                @if (long()) {
                  @for (paragraph of paragraphs; track $index) {
                    <p>{{ paragraph }}</p>
                  }
                } @else {
                  <p>Kick-off moves to 18:30. Both teams and the referee get an email with the new time.</p>
                }
              </et-overlay-body>
              <div class="et-dialog-mock-actions" etOverlayFooter>
                <button data-et-control="cancel" data-can-animate et-button variant="outline" type="button">
                  Cancel
                </button>
                <button data-et-control="confirm" data-can-animate et-button type="button">Save</button>
              </div>
            </et-overlay-main>
          }
        </div>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [OVERLAY_CONTENT_IMPORTS, ButtonComponent, IconButtonComponent, IconDirective],
  providers: [{ provide: OVERLAY_REF, useValue: CELL_OVERLAY }, provideIcons(TIMES_ICON)],
})
export default class LiveDialog {
  public kind = input<'dialog' | 'alert'>('dialog');
  public long = input(false, { transform: booleanAttribute });
  public confirm = input<Interaction | null>(null);
  public cancel = input<Interaction | null>(null);

  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected paragraphs = PARAGRAPHS;

  constructor() {
    // OXC compiles one file at a time, so @Component.styles cannot take the imported sheets.
    const sheet = document.createElement('style');
    sheet.textContent = [dialogStyles, edge].join('\n');
    this.host.prepend(sheet);

    afterRenderEffect(() => {
      const forced: [string, Interaction | null][] = [
        ['[data-et-control="confirm"]', this.confirm()],
        ['[data-et-control="cancel"]', this.cancel()],
      ];
      for (const [selector, interaction] of forced) {
        const button = this.host.querySelector(selector);
        if (interaction) button?.setAttribute('data-et-force', interaction);
        else button?.removeAttribute('data-et-force');
      }
    });
  }
}
