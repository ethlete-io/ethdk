import { Injectable, signal } from '@angular/core';

/** The result of the latest save request; a note box that sent a note waits for the next one. */
@Injectable({ providedIn: 'root' })
export class NoteOutcome {
  public latest = signal<{ id: number; reason: string | null } | null>(null);

  public report(reason: string | null) {
    this.latest.update((previous) => ({ id: (previous?.id ?? 0) + 1, reason }));
  }
}
