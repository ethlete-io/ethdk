import {
  booleanAttribute,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS } from '@ethlete/components';
import { NoteSummary } from '../sketch.types';
import { addressedNoteLabel } from './addressed-note-label.mjs';
import { NoteOutcome } from './note-outcome';
import { settleEffects, settleNote } from './note-settle.mjs';

/** The notes of a round or direction, addressed ones marked, and a field to write one more. */
@Component({
  selector: 'et-note-box',
  template: `
    @for (note of labelledNotes(); track note.id) {
      <p class="m-0 text-ui-sm text-et-surface-text" data-note>
        @if (note.point) {
          <span class="text-et-surface-text-muted">{{ pointLabel() }}: </span>
        }
        {{ note.text }}
        @if (note.addressedLabel) {
          <span class="text-et-surface-text-muted" data-note-addressed>– {{ note.addressedLabel }}</span>
        }
      </p>
    }
    @if (open()) {
      <textarea
        #field
        [attr.aria-label]="label()"
        [value]="draft()"
        (input)="draft.set(field.value)"
        class="box-border min-h-16 w-full resize-y rounded-control-sm border border-et-surface-border bg-et-surface-background p-space-2 font-ui text-ui-sm text-et-surface-text outline-none focus-visible:shadow-[0_0_0_1.5px_var(--focus-ring)]"
        data-note-field
      ></textarea>
      @if (failure()) {
        <p class="m-0 text-ui-xs text-et-surface-text" data-note-failure role="status">{{ failure() }}</p>
      }
      @if (hint()) {
        <p class="m-0 text-ui-xs text-et-surface-text-muted">{{ hint() }}</p>
      }
      <div class="flex gap-space-1">
        <button [disabled]="!emptyAllowed() && !draft().trim()" (click)="submit()" et-button type="button" size="sm">
          Notiz speichern
        </button>
        <button (click)="close()" et-button type="button" size="sm" variant="transparent" color="surface">
          Abbrechen
        </button>
      </div>
    } @else if (!externalTrigger()) {
      <button
        (click)="open.set(true); start.emit()"
        class="self-start"
        et-button
        type="button"
        size="sm"
        variant="outline"
        color="surface"
      >
        {{ label() }}
      </button>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS],
  host: { class: 'flex flex-col gap-space-2' },
})
export class NoteBoxComponent {
  private outcome = inject(NoteOutcome);
  public label = input.required<string>();
  public notes = input<NoteSummary[]>([]);
  public hint = input<string | null>(null);

  public pointLabel = input('Stelle');
  public open = model(false);
  public externalTrigger = input(false, { transform: booleanAttribute });
  public emptyAllowed = input(false);

  public draft = model('');
  public save = output<string>();
  public start = output();

  public dismiss = output();

  protected labelledNotes = computed(() =>
    this.notes().map((note) => ({ ...note, addressedLabel: addressedNoteLabel(note) })),
  );

  protected failure = signal<string | null>(null);
  private sentAfter: number | null = null;

  constructor() {
    effect(() => {
      const settled = settleNote(this.sentAfter, this.outcome.latest());

      if (settled.state === 'waiting') return;

      this.sentAfter = null;

      const effects = settleEffects(settled);

      if (effects.resetField) this.reset();
      if (effects.releaseOwner) this.dismiss.emit();
      if (settled.state === 'refused') this.failure.set(settled.reason);
    });
  }

  protected submit() {
    this.failure.set(null);
    this.sentAfter = this.outcome.latest()?.id ?? 0;
    this.save.emit(this.draft().trim());
  }

  protected close() {
    this.reset();
    this.dismiss.emit();
  }

  private reset() {
    this.failure.set(null);
    this.draft.set('');
    this.open.set(false);
  }
}
