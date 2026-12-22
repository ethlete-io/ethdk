import { Component, computed, input, output, signal, viewChild, ViewEncapsulation } from '@angular/core';
import {
  ACCORDION_IMPORTS,
  BUTTON_IMPORTS,
  CHECKBOX_IMPORTS,
  CHOICE_FIELD_IMPORTS,
  FORM_FIELD_IMPORTS,
  RADIO_GROUP_IMPORTS,
  TEXTAREA_IMPORTS,
  TextareaDirective,
} from '@ethlete/components';
import { draftPlaceOf, sendLabelOf } from './comment-drafts';
import { ChangeReplies, NoteChip } from './explorer-tree';
import { Answers, Chat, ChatItem, GuideStep, Question, StudioComment, UNSURE_ID } from './studio-bridge';

const REJECT_REPLY = 'Nichts davon';

export type ChatReplies = ChangeReplies;

const UNSURE_LABEL = 'Weiß ich nicht, empfiehl mir was';

const OWN_ID = '__own';

const checkedOptionsOf = (current: string[], { option, checked }: { option: string; checked: boolean }) => {
  if (!checked) return current.filter((id) => id !== option);
  if (option === UNSURE_ID) return [option];
  if (current.includes(option)) return current;

  return [...current.filter((id) => id !== UNSURE_ID), option];
};

const labelOf = (question: Question, id: string) =>
  id === UNSURE_ID ? UNSURE_LABEL : (question.options.find((option) => option.id === id)?.label ?? id);

const linesOf = (questions: Question[], answers: Answers) =>
  questions.map(
    (question) => question.text + ' ' + (answers[question.id] ?? []).map((id) => labelOf(question, id)).join(', '),
  );

@Component({
  selector: 'et-chat-panel',
  template: `
    <div
      class="flex min-h-0 flex-1 flex-col-reverse overflow-auto [scrollbar-color:var(--et-surface-border)_transparent] [scrollbar-width:thin]"
    >
      <div class="flex flex-col gap-3 p-4">
        @for (item of chat().items; track item.id) {
          @switch (item.kind) {
            @case ('user') {
              <div
                class="ml-8 flex flex-col gap-1 self-end rounded-lg bg-et-tone-brand-fill px-3 py-2 text-sm text-et-tone-brand-on-fill"
              >
                @if (item.about) {
                  <span class="text-xs opacity-70">{{ item.about }}</span>
                }
                @if (item.text) {
                  <span class="whitespace-pre-wrap">{{ item.text }}</span>
                }
                @for (comment of item.comments ?? []; track comment.id) {
                  <span class="text-xs whitespace-pre-wrap">
                    {{ $index + 1 }} · {{ comment.optionName }}{{ comment.section ? ' · ' + comment.section : '' }}:
                    {{ comment.text }}
                  </span>
                }
              </div>
            }
            @case ('event') {
              <div
                class="flex flex-wrap items-center justify-center gap-x-1 self-center px-4 text-center text-xs text-et-surface-text-muted"
              >
                {{ item.text }}
                @if (item.changeId && item.changeId === chat().undoId) {
                  <button
                    [disabled]="chat().busy"
                    (click)="undo.emit(item.changeId)"
                    et-button
                    type="button"
                    variant="transparent"
                    size="xs"
                  >
                    Rückgängig
                  </button>
                }
              </div>
            }
            @case ('agent') {
              <div class="mr-4 text-sm whitespace-pre-wrap">{{ item.text }}</div>
            }
            @case ('thinking') {
              <span class="text-xs text-et-surface-text-muted">{{ item.text }}</span>
            }
            @case ('error') {
              <div class="rounded-lg border border-et-tone-danger-fill px-3 py-2 text-sm text-et-tone-danger-text">
                {{ item.text }}
              </div>
            }
            @case ('questions') {
              @if (item.answered) {
                <div class="flex flex-col gap-1 text-sm">
                  @for (line of answerLines(item); track $index) {
                    <span>{{ line }}</span>
                  }
                </div>
              } @else {
                <div class="flex flex-col gap-4 rounded-lg border border-et-surface-border p-3">
                  @for (question of item.set.questions; track question.id) {
                    <div class="flex flex-col gap-1">
                      <span class="text-sm font-semibold">{{ question.text }}</span>
                      @if (question.choice === 'single') {
                        <et-radio-group
                          [value]="pickOf(item.id, question.id)"
                          [disabled]="chat().busy"
                          [aria-label]="question.text"
                          (valueChange)="pickOne(item.id, { question: question.id, option: $event })"
                          size="sm"
                        >
                          @for (option of optionsOf(question, item.set.step); track option.id) {
                            <et-radio [value]="option.id">
                              {{ option.label }}
                              @if (question.recommended.includes(option.id)) {
                                <span class="text-et-tone-brand-text">Empfehlung</span>
                              }
                            </et-radio>
                          }
                        </et-radio-group>
                      } @else {
                        @for (option of optionsOf(question, item.set.step); track option.id) {
                          <et-choice-field>
                            <et-checkbox
                              [checked]="isPicked(item, { question: question.id, option: option.id })"
                              [disabled]="chat().busy"
                              (checkedChange)="
                                setChecked(item.id, { question: question.id, option: option.id, checked: $event })
                              "
                            />
                            <et-label>
                              {{ option.label }}
                              @if (question.recommended.includes(option.id)) {
                                <span class="text-et-tone-brand-text">Empfehlung</span>
                              }
                            </et-label>
                          </et-choice-field>
                        }
                      }
                      @if (isPicked(item, { question: question.id, option: OWN_ID })) {
                        <et-form-field size="sm">
                          <et-textarea
                            [value]="ownTextOf(item.id, question.id)"
                            [rows]="1"
                            [maxRows]="4"
                            [disabled]="chat().busy"
                            (valueChange)="setOwnText({ itemId: item.id, questionId: question.id, text: $event })"
                            resize="none"
                            aria-label="Eigene Antwort"
                          />
                        </et-form-field>
                      }
                      @if (question.why) {
                        <span class="text-xs text-et-surface-text-muted">{{ question.why }}</span>
                      }
                    </div>
                  }
                  <button
                    [disabled]="!isComplete(item) || chat().busy"
                    (click)="submit(item)"
                    et-button
                    type="button"
                    size="sm"
                  >
                    Antworten
                  </button>
                </div>
              }
            }
          }
        }
        @if (chat().busy) {
          <span class="text-xs whitespace-pre-line text-et-surface-text-muted">{{
            chat().status ?? 'Arbeitet …'
          }}</span>
          @if (chat().round; as round) {
            <div class="-mt-1 flex flex-col [--et-accordion-padding-block:8px] [--et-accordion-padding-inline:8px]">
              @for (variant of round.variants; track variant.id) {
                <et-accordion [headingLevel]="4">
                  <ng-template etAccordionLabel>
                    <span class="flex flex-col gap-0.5">
                      <span class="text-sm font-semibold">{{ variant.name }}</span>
                      <span class="text-xs font-normal text-et-surface-text-muted">{{ variant.why }}</span>
                    </span>
                  </ng-template>
                  <ng-template etAccordionHint
                    ><span class="text-xs">{{ variant.state }}</span></ng-template
                  >
                  <div class="flex flex-col gap-1 pt-1 text-xs text-et-surface-text-muted">
                    <span class="pb-1 text-et-surface-text">{{ variant.usage }}</span>
                    @for (step of variant.steps; track $index) {
                      <span>{{ step }}</span>
                    }
                    @if (variant.error) {
                      <span class="text-et-tone-danger-text">{{ variant.error }}</span>
                    }
                  </div>
                </et-accordion>
              }
            </div>
          }
        }
      </div>
    </div>
    <div class="flex flex-col gap-2 border-t border-et-surface-border p-3">
      @if (shownNotes().length || shownReplies().length) {
        <div class="flex flex-wrap gap-2">
          @for (note of shownNotes(); track note.id) {
            <button
              [disabled]="chat().busy"
              [pressed]="isOpen(note)"
              (click)="openNote(note)"
              et-button
              type="button"
              size="xs"
              variant="outline"
              color="surface"
            >
              {{ note.chip }}
            </button>
          }
          @for (reply of shownReplies(); track reply) {
            <button
              [disabled]="chat().busy"
              (click)="sendText(replies()?.sends?.[reply] ?? reply)"
              et-button
              type="button"
              size="xs"
              variant="outline"
              color="surface"
            >
              {{ reply }}
            </button>
          }
        </div>
      }
      @for (comment of draftsOffCanvas(); track comment.id) {
        <div class="flex items-start gap-2 text-xs text-et-surface-text-muted">
          <span class="min-w-0 flex-1 wrap-break-word whitespace-pre-wrap"
            >Zu {{ DRAFT_PLACE_OF(comment) }}: {{ comment.text }}</span
          >
          <button
            (click)="draftDelete.emit(comment.id)"
            et-button
            type="button"
            size="xs"
            variant="transparent"
            color="danger"
            aria-label="Kommentar löschen"
          >
            Löschen
          </button>
        </div>
      }
      @if (context(); as shown) {
        <span class="truncate text-xs text-et-surface-text-muted">Im Kontext: {{ shown }}</span>
      }
      <div class="flex items-end gap-2">
        <et-form-field class="min-w-0 flex-1" size="sm">
          <et-label [class.sr-only]="!activeNote()">{{ activeNote()?.label ?? 'Nachricht an den Agent' }}</et-label>
          <et-textarea
            #draftField
            [(value)]="draft"
            [rows]="1"
            [maxRows]="8"
            (keydown.enter)="sendOnEnter($event)"
            (keydown.escape)="closeNote()"
            resize="none"
          />
        </et-form-field>
        <button [disabled]="!canSend()" (click)="sendDraft()" et-button type="button" size="sm">
          {{ sendLabel() }}
        </button>
      </div>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [
    ACCORDION_IMPORTS,
    BUTTON_IMPORTS,
    CHECKBOX_IMPORTS,
    CHOICE_FIELD_IMPORTS,
    FORM_FIELD_IMPORTS,
    RADIO_GROUP_IMPORTS,
    TEXTAREA_IMPORTS,
  ],
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class ChatPanelComponent {
  public chat = input.required<Chat>();
  public replies = input<ChatReplies | null>(null);
  public context = input<string | null>(null);
  public drafts = input(0);
  public draftsOffCanvas = input<StudioComment[]>([]);
  public send = output<string>();
  public draftDelete = output<string>();
  public reply = output<string>();
  public noteSend = output<{ chip: NoteChip; note: string }>();
  public undo = output<string>();
  public answer = output<{ itemId: string; answers: Answers; text: string }>();

  private field = viewChild('draftField', { read: TextareaDirective });

  protected draft = signal('');
  private picks = signal<Record<string, Answers>>({});
  private ownTexts = signal<Record<string, Record<string, string>>>({});
  private dismissedReplies = signal<ReadonlySet<string>>(new Set());
  private openedNote = signal<{ key: string; note: NoteChip } | null>(null);

  protected readonly OWN_ID = OWN_ID;
  protected readonly DRAFT_PLACE_OF = draftPlaceOf;

  private visibleReplies = computed(() => {
    const replies = this.replies();

    return replies && !this.chat().busy && !this.dismissedReplies().has(replies.key) ? replies : null;
  });
  protected shownNotes = computed(() => this.visibleReplies()?.notes ?? []);
  protected activeNote = computed(() => {
    const opened = this.openedNote();

    return opened && opened.key === this.visibleReplies()?.key ? opened.note : null;
  });
  protected canSend = computed(() => {
    const note = this.activeNote();
    if (note) return !!this.draft().trim();

    return !!this.draft().trim() || this.drafts() > 0;
  });
  protected sendLabel = computed(() => sendLabelOf(this.drafts()));
  protected shownReplies = computed(() => {
    const replies = this.visibleReplies();
    if (!replies) return [];

    return replies.notes ? replies.texts : [REJECT_REPLY, ...replies.texts];
  });

  protected optionsOf(question: Question, step: GuideStep) {
    const options = question.options.filter(({ id }) => id !== UNSURE_ID && id !== OWN_ID);
    if (step !== 'start' && options.some(({ id }) => question.recommended.includes(id))) {
      options.push({ id: UNSURE_ID, label: UNSURE_LABEL });
    }
    if (question.freeText) options.push({ id: OWN_ID, label: 'Eigene Antwort' });

    return options;
  }

  protected isPicked(item: ChatItem, pick: { question: string; option: string }) {
    const answers = item.kind === 'questions' ? this.picks()[item.id] : null;

    return answers?.[pick.question]?.includes(pick.option) ?? false;
  }

  protected pickOf(itemId: string, questionId: string) {
    return this.picks()[itemId]?.[questionId]?.[0] ?? null;
  }

  protected pickOne(itemId: string, pick: { question: string; option: unknown }) {
    if (typeof pick.option !== 'string') return;
    const option = pick.option;

    this.picks.update((all) => ({ ...all, [itemId]: { ...all[itemId], [pick.question]: [option] } }));
  }

  protected setChecked(itemId: string, pick: { question: string; option: string; checked: boolean }) {
    this.picks.update((all) => {
      const answers = all[itemId] ?? {};

      return {
        ...all,
        [itemId]: { ...answers, [pick.question]: checkedOptionsOf(answers[pick.question] ?? [], pick) },
      };
    });
  }

  protected ownTextOf(itemId: string, questionId: string) {
    return this.ownTexts()[itemId]?.[questionId] ?? '';
  }

  protected setOwnText({ itemId, questionId, text }: { itemId: string; questionId: string; text: string }) {
    this.ownTexts.update((all) => ({ ...all, [itemId]: { ...all[itemId], [questionId]: text } }));
  }

  protected isComplete(item: ChatItem) {
    if (item.kind !== 'questions') return false;
    const answers = this.answersOf(item.id);

    return item.set.questions.every((question) => (answers[question.id]?.length ?? 0) > 0);
  }

  protected answerLines(item: ChatItem) {
    return item.kind === 'questions' && item.answered ? linesOf(item.set.questions, item.answered) : [];
  }

  protected submit(item: ChatItem) {
    if (item.kind !== 'questions' || !this.isComplete(item)) return;

    const answers = this.answersOf(item.id);
    this.answer.emit({ itemId: item.id, answers, text: linesOf(item.set.questions, answers).join('\n') });
    this.dismissReplies();
  }

  protected sendOnEnter(event: Event) {
    if (event instanceof KeyboardEvent && (event.shiftKey || event.isComposing)) return;

    event.preventDefault();
    this.sendDraft();
  }

  protected openNote(note: NoteChip) {
    const key = this.visibleReplies()?.key;
    if (key) this.openedNote.set({ key, note });
  }

  protected isOpen(note: NoteChip) {
    const open = this.activeNote();

    return open?.id === note.id && open.alternative === note.alternative;
  }

  protected closeNote() {
    this.openedNote.set(null);
  }

  protected sendDraft() {
    if (!this.canSend()) return;

    const note = this.activeNote();
    if (note) {
      this.noteSend.emit({ chip: note, note: this.draft().trim() });
      this.clearDraft();
      this.openedNote.set(null);
      this.dismissReplies();

      return;
    }
    this.send.emit(this.draft().trim());
    this.clearDraft();
    this.dismissReplies();
  }

  protected sendText(value: string) {
    const text = value.trim();
    if (!text || this.chat().busy) return false;

    this.reply.emit(text);
    this.dismissReplies();

    return true;
  }

  // A text typed and sent before the next render never reached the binding, so an empty `draft` alone would not clear the field.
  private clearDraft() {
    this.draft.set('');
    this.field()?.value.set('');
  }

  private dismissReplies() {
    const key = this.replies()?.key;
    if (key) this.dismissedReplies.update((keys) => new Set(keys).add(key));
  }

  private answersOf(itemId: string): Answers {
    const picks = this.picks()[itemId] ?? {};

    return Object.fromEntries(
      Object.entries(picks).map(([questionId, ids]) => [
        questionId,
        ids.flatMap((id) => (id === OWN_ID ? [this.ownTextOf(itemId, questionId).trim()].filter(Boolean) : [id])),
      ]),
    );
  }
}
