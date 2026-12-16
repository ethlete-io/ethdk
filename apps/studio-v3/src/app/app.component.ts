import { Component, effect, signal, ViewEncapsulation } from '@angular/core';
import { SEGMENTED_BUTTON_IMPORTS } from '@ethlete/components';
import { FrameConversationComponent } from './frame-conversation.component';
import { FrameGuidedComponent } from './frame-guided.component';
import { FramePreviewComponent } from './frame-preview.component';
import { FRAMES, FrameId } from './frames.data';
import { StudioLogoComponent } from './studio-logo.component';

const FRAME_KEY = 'studio-v3.frame';

const storedFrame = (): FrameId => {
  const stored = localStorage.getItem(FRAME_KEY);

  return FRAMES.some((frame) => frame.id === stored) ? (stored as FrameId) : 'guided';
};

@Component({
  selector: 'et-studio-v3-root',
  template: `
    <header class="flex h-14 shrink-0 items-center gap-3 border-b border-et-surface-border px-4">
      <et-studio-logo />
      <span class="text-base font-semibold">Studio</span>
      <span class="text-sm text-et-surface-text-muted">Rahmen-Skizzen</span>
      <et-segmented-button-group [(value)]="frame" class="ml-auto" size="sm" aria-label="Rahmen">
        @for (option of FRAMES; track option.id) {
          <et-segmented-button [value]="option.id">{{ option.label }}</et-segmented-button>
        }
      </et-segmented-button-group>
    </header>
    <main class="min-h-0 flex-1">
      @switch (frame()) {
        @case ('guided') {
          <et-frame-guided />
        }
        @case ('preview') {
          <et-frame-preview />
        }
        @case ('conversation') {
          <et-frame-conversation />
        }
      }
    </main>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    SEGMENTED_BUTTON_IMPORTS,
    StudioLogoComponent,
    FrameGuidedComponent,
    FramePreviewComponent,
    FrameConversationComponent,
  ],
  host: { class: 'flex h-dvh flex-col' },
})
export class AppComponent {
  protected readonly FRAMES = FRAMES;
  protected frame = signal<FrameId>(storedFrame());

  constructor() {
    effect(() => localStorage.setItem(FRAME_KEY, this.frame()));
  }
}
