import { Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import {
  BUTTON_IMPORTS,
  CHECK_ICON,
  CLIPBOARD_CHECK_ICON,
  COPY_BUTTON_IMPORTS,
  ICON_IMPORTS,
  OVERLAY_CONTENT_IMPORTS,
  OverlayMainDirective,
  provideIcons,
  TIMES_ICON,
} from '@ethlete/components';
import { designMcpLines } from '../../agent-mcp/design-mcp-lines';
import { AGENT_MCP_DIALOG_LABELS } from '../../i18n/shell-labels';

@Component({
  selector: 'ethlete-agent-connect-dialog',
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
    <div et-overlay-body>
      @if (lines().length) {
        <div class="flex flex-col gap-space-3">
          <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ LABELS.intro(projectName()) }}</p>
          @for (line of lines(); track line.client) {
            <section
              [attr.data-agent-mcp-line]="line.client"
              class="flex flex-col rounded-control-md bg-et-surface-tint/6"
            >
              <div class="flex items-center justify-between gap-space-2 py-space-1 pr-space-1 pl-space-3">
                <div class="flex min-w-0 flex-col">
                  <span class="text-ui-sm font-ui-strong text-et-surface-text">{{ line.client }}</span>
                  @if (line.client === 'Cursor') {
                    <span class="text-ui-xs text-et-surface-text-muted">{{ LABELS.cursor }}</span>
                  }
                </div>
                <button
                  #copyButton="etCopyButton"
                  [text]="line.command"
                  [attr.aria-label]="LABELS.copy"
                  (click)="copy.emit(line.command)"
                  et-icon-button
                  etCopyButton
                  type="button"
                  size="sm"
                  variant="tonal"
                >
                  @if (copyButton.copied()) {
                    <i etIcon="et-check"></i>
                  } @else {
                    <i etIcon="et-clipboard-check"></i>
                  }
                </button>
              </div>
              <pre
                class="m-0 box-border w-full overflow-auto border-t border-et-surface-tint/8 p-space-3 font-code text-ui-xs break-all whitespace-pre-wrap text-et-surface-text"
                >{{ line.command }}</pre>
            </section>
          }
        </div>
      } @else {
        <p class="m-0 text-ui-sm text-et-surface-text-muted">{{ LABELS.missing }}</p>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, COPY_BUTTON_IMPORTS, ICON_IMPORTS, OVERLAY_CONTENT_IMPORTS],
  providers: [provideIcons(TIMES_ICON, CHECK_ICON, CLIPBOARD_CHECK_ICON)],
  hostDirectives: [OverlayMainDirective],
})
export class AgentConnectDialogComponent {
  public entry = input<string | null>(null);
  public checkout = input('');
  public plugin = input<string | null>(null);

  // eslint-disable-next-line @angular-eslint/no-output-native -- the design declares emit:close
  public close = output();

  // eslint-disable-next-line @angular-eslint/no-output-native -- the design declares emit:copy
  public copy = output<string>();

  protected readonly LABELS = AGENT_MCP_DIALOG_LABELS;

  protected lines = computed(() => {
    const entry = this.entry();
    const checkout = this.checkout();

    return entry && checkout ? designMcpLines({ entry, checkout, plugin: this.plugin() }) : [];
  });

  protected projectName = computed(() => this.checkout().split(/[\\/]/).filter(Boolean).pop() ?? this.checkout());
}
