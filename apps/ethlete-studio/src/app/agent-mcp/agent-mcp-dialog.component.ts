import { Component, computed, DestroyRef, inject, input, output, signal, ViewEncapsulation } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  BUTTON_IMPORTS,
  ICON_IMPORTS,
  OVERLAY_CONTENT_IMPORTS,
  OverlayMainDirective,
  provideIcons,
  TIMES_ICON,
} from '@ethlete/components';
import { catchError, from, map, of, tap } from 'rxjs';
import { AGENT_MCP_DIALOG_LABELS } from '../i18n/shell-labels';
import { designMcpLines } from './design-mcp-lines';

@Component({
  selector: 'ethlete-agent-mcp-dialog',
  template: `
    <div class="flex items-center justify-between gap-space-3" etOverlayHeader>
      <h2 class="m-0 text-[1.8rem] leading-normal font-semibold" et-overlay-title>{{ LABELS.title }}</h2>
      <button
        [attr.aria-label]="LABELS.close"
        (click)="close.emit()"
        et-icon-button
        type="button"
        variant="transparent"
        size="sm"
      >
        <i etIcon="et-times"></i>
      </button>
    </div>
    <div class="flex flex-col gap-space-3" et-overlay-body>
      @if (lines().length) {
        <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ LABELS.intro(projectName()) }}</p>
        @for (line of lines(); track line.client) {
          <div [attr.data-agent-mcp-line]="line.client" class="flex flex-col gap-space-1">
            <div class="flex items-center justify-between gap-space-2">
              <span class="text-ui-sm font-ui-strong text-et-surface-text">{{ line.client }}</span>
              <button
                (click)="copy(line.client, line.command)"
                et-button
                type="button"
                variant="outline"
                color="surface"
                size="sm"
              >
                {{ copied() === line.client ? LABELS.copied : LABELS.copy }}
              </button>
            </div>
            @if (line.client === 'Cursor') {
              <span class="text-ui-sm text-et-surface-text-muted">{{ LABELS.cursor }}</span>
            }
            <pre
              class="m-0 box-border max-h-60 w-full overflow-auto rounded-control-md bg-et-surface-tint/6 p-space-3 font-code text-ui-xs break-all whitespace-pre-wrap"
              >{{ line.command }}</pre>
          </div>
        }
      } @else {
        <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ LABELS.missing }}</p>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, ICON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
  providers: [provideIcons(TIMES_ICON)],
  hostDirectives: [OverlayMainDirective],
})
export class AgentMcpDialogComponent {
  private destroyRef = inject(DestroyRef);

  public entry = input<string | null>(null);
  public checkout = input('');
  public plugin = input<string | null>(null);

  // eslint-disable-next-line @angular-eslint/no-output-native -- matches the other Studio dialogs' close output
  public close = output();

  protected readonly LABELS = AGENT_MCP_DIALOG_LABELS;
  protected copied = signal<string | null>(null);

  protected lines = computed(() => {
    const entry = this.entry();
    const checkout = this.checkout();

    return entry && checkout ? designMcpLines({ entry, checkout, plugin: this.plugin() }) : [];
  });

  protected projectName = computed(() => this.checkout().split(/[\\/]/).filter(Boolean).pop() ?? this.checkout());

  protected copy(client: string, command: string) {
    from(navigator.clipboard.writeText(command))
      .pipe(
        map(() => client),
        // eslint-disable-next-line ethlete/no-silent-catch-error -- a refused clipboard leaves the button unconfirmed; the line stays selectable
        catchError(() => of(null)),
        tap((done) => this.copied.set(done)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }
}
