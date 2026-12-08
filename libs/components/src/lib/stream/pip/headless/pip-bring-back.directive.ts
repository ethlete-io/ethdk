import { Directive, ElementRef, afterRenderEffect, inject, signal } from '@angular/core';
import { signalHostElementIntersection } from '@ethlete/core';
import { injectPipManager } from '../../pip-manager';
import { STREAM_SLOT_PLAYER_ID_TOKEN } from '../../stream-manager.types';
import { animatePulse } from './internals/pip-animation';

/**
 * Makes the host a button that returns a picture-in-picture stream to its slot and pulses the
 * slot.
 */
@Directive({
  selector: '[etPipBringBack]',
  host: {
    '(click)': 'bringBack($event)',
  },
})
export class PipBringBackDirective {
  private slotPlayerId = inject(STREAM_SLOT_PLAYER_ID_TOKEN, { optional: true });
  private el = inject<ElementRef<HTMLElement>>(ElementRef);
  private pipManager = injectPipManager();
  private intersection = signalHostElementIntersection();
  private pendingPulse = signal(false);

  constructor() {
    afterRenderEffect(() => {
      if (!this.pendingPulse()) return;
      if (!this.intersection().some((e) => e.isVisible)) return;
      this.pendingPulse.set(false);
      animatePulse(this.el.nativeElement);
    });
  }

  public pulse() {
    this.el.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    this.pendingPulse.set(true);
  }

  public bringBack(event: Event) {
    event.stopPropagation();
    const playerId = this.slotPlayerId?.();
    if (playerId) this.pipManager.pipDeactivate(playerId);
  }
}
