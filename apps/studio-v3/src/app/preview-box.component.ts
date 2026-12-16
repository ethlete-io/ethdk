import { Component, input, ViewEncapsulation } from '@angular/core';

@Component({
  selector: 'et-preview-box',
  template: `
    <div
      [class.p-3]="device() === 'desktop'"
      [class.p-2]="device() === 'phone'"
      class="flex h-full flex-col gap-2 rounded-lg border border-et-surface-border bg-et-surface-background"
    >
      <div class="flex items-center gap-2">
        <span class="size-3 shrink-0 rounded-full bg-et-tone-brand-fill"></span>
        <span class="h-2 w-1/3 rounded-sm bg-et-surface-next-background"></span>
        @if (device() === 'desktop') {
          <span class="ml-auto h-2 w-1/5 rounded-sm bg-et-surface-next-background"></span>
        }
      </div>
      <div
        class="flex min-h-0 flex-1 items-center justify-center rounded-md bg-et-surface-next-background px-2 text-center text-xs text-et-surface-text-muted"
      >
        {{ label() }}
      </div>
      <div [class.grid-cols-3]="device() === 'desktop'" class="grid gap-2">
        <span class="h-6 rounded-sm bg-et-surface-next-background"></span>
        @if (device() === 'desktop') {
          <span class="h-6 rounded-sm bg-et-surface-next-background"></span>
          <span class="h-6 rounded-sm bg-et-surface-next-background"></span>
        }
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'block min-h-0' },
})
export class PreviewBoxComponent {
  public device = input<'desktop' | 'phone'>('desktop');
  public label = input('');
}
