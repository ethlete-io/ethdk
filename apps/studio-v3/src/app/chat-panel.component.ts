import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  ACCORDION_IMPORTS,
  BUTTON_IMPORTS,
  CHECKBOX_IMPORTS,
  CHOICE_FIELD_IMPORTS,
  CLOCK_ICON,
  FORM_FIELD_IMPORTS,
  ICON_IMPORTS,
  IconDefinition,
  provideIcons,
  RADIO_GROUP_IMPORTS,
  TEXTAREA_IMPORTS,
  TextareaDirective,
  TOOLTIP_IMPORTS,
} from '@ethlete/components';
import { injectCanHover } from '@ethlete/core';
import { isOpenQuestion, linesOf, offReasonOf, UNSURE_ID, UNSURE_LABEL } from './chat-lines';
import { draftPlaceOf, sendLabelOf } from './comment-drafts';
import { ChangeReplies, NoteChip } from './explorer-tree';
import { RoundElsewhere } from './open-variants';
import { lineStandsOf, stoppableIdOf } from './chat-reduce';
import { injectStudioBridge } from './studio-bridge';
import { Answers, Chat, ChatItem, ChatPicture, GuideStep, pastedFileOf, Question, StudioComment } from './studio-state';
import { isVideoFile } from './studio-image';

const WAY_BACK = 'Zurück zu diesem Stand';

const REJECT_REPLY = 'Nichts davon';

export type ChatReplies = ChangeReplies;

const OWN_ID = '__own';

const MAX_THUMBNAILS = 8;

const PASTED_ALT = 'Eingefügtes Bild';

const REMOVE_ICON: IconDefinition = {
  name: 'studio-remove',
  data: `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" d="M6 6l12 12M18 6L6 18" /></svg>`,
};

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

const checkedOptionsOf = (
  current: string[],
  { option, checked, alone }: { option: string; checked: boolean; alone: string[] },
) => {
  if (!checked) return current.filter((id) => id !== option);
  if (alone.includes(option)) return [option];
  if (current.includes(option)) return current;

  return [...current.filter((id) => !alone.includes(id)), option];
};

@Component({
  selector: 'et-chat-panel',
  template: `
    <ng-template #sentPictures let-pictures>
      @if (fileNamesOf(pictures); as names) {
        <span class="block text-xs wrap-break-word" data-given-files>Dateien: {{ names }}</span>
      }
      @if (picturesIn(pictures).length; as count) {
        <ul class="flex flex-wrap gap-1 py-1" aria-label="Bilder">
          @for (picture of thumbnailsOf(pictures); track $index) {
            <li class="size-14 overflow-hidden rounded-md bg-et-surface-background">
              @if (picture.url) {
                <img
                  [src]="picture.url"
                  [alt]="picture.name"
                  [title]="picture.title"
                  class="size-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              }
            </li>
          }
          @if (count > MAX_THUMBNAILS) {
            <li class="flex h-14 items-center px-1 text-xs">und {{ count - MAX_THUMBNAILS }} weitere</li>
          }
        </ul>
      }
    </ng-template>
    <ng-template #wayBack let-state let-isBefore="isBefore">
      @if (state) {
        @if (canHover()) {
          <button
            [class]="isBefore ? 'inset-e-full me-1.5' : 'inset-s-full ms-1.5'"
            [class.pointer-events-auto]="offReason(state)"
            [disabled]="chat().stepping || !!offReason(state)"
            [etTooltip]="offReason(state) ?? WAY_BACK"
            [attr.aria-label]="WAY_BACK"
            (click)="goToState.emit(state)"
            class="absolute inset-y-0 my-auto opacity-0 group-focus-within/line:opacity-100 group-hover/line:opacity-100"
            et-icon-button
            type="button"
            variant="transparent"
            color="surface"
            size="xs"
          >
            <i [etIcon]="WAY_BACK_ICON"></i>
          </button>
        } @else {
          <button
            [disabled]="chat().stepping || !!offReason(state)"
            (click)="goToState.emit(state)"
            et-button
            type="button"
            variant="transparent"
            color="surface"
            size="xs"
          >
            {{ WAY_BACK }}
          </button>
        }
      }
    </ng-template>
    @if (isDropTarget()) {
      <div class="pointer-events-none absolute inset-0 z-10 flex bg-et-surface-background p-2" data-drop-target>
        <span
          class="flex flex-1 items-center justify-center rounded-lg border border-dashed border-et-tone-brand-fill text-sm"
        >
          Bilder und Dateien hier ablegen
        </span>
      </div>
    }
    <div
      class="flex min-h-0 flex-1 flex-col-reverse overflow-auto [scrollbar-color:var(--et-surface-border)_transparent] [scrollbar-width:thin]"
    >
      <div class="flex flex-col gap-3 p-4 wrap-anywhere">
        @for (item of chat().items; track item.id) {
          @let stand = stands().get(item.id);
          @switch (item.kind) {
            @case ('user') {
              <div class="group/line relative ml-8 flex flex-col items-end gap-1 self-end">
                <div
                  [class]="
                    stand?.undone
                      ? 'outline -outline-offset-1 outline-et-surface-border text-et-surface-text-muted **:opacity-100'
                      : 'bg-et-tone-brand-fill text-et-tone-brand-on-fill'
                  "
                  [attr.data-undone]="stand?.undone || null"
                  class="flex flex-col gap-1 rounded-lg px-3 py-2 text-sm"
                >
                  @if (item.about) {
                    <span class="text-xs opacity-70">{{ item.about }}</span>
                  }
                  @if (item.text) {
                    <span class="whitespace-pre-wrap">{{ item.text }}</span>
                  }
                  <ng-container *ngTemplateOutlet="sentPictures; context: { $implicit: item.pictures }" />
                  @for (comment of item.comments ?? []; track comment.id) {
                    <span class="text-xs whitespace-pre-wrap"
                      >{{ $index + 1 }} · {{ comment.optionName }}{{ comment.section ? ' · ' + comment.section : '' }}:
                      {{ comment.text }}</span
                    >
                  }
                  @if (item.held) {
                    <span class="text-xs opacity-70">Geht raus, sobald die Dateien da sind</span>
                  }
                  @if (item.waits) {
                    <span class="text-xs opacity-70">Nicht beim Agenten angekommen</span>
                  }
                </div>
                @if (chat().waiting[item.id]; as waiting) {
                  <button
                    [class.invisible]="waiting === 'sent'"
                    [disabled]="waiting !== 'waits'"
                    (click)="bridge.takeBack(chat(), item.id)"
                    et-button
                    type="button"
                    size="xs"
                    variant="transparent"
                    color="surface"
                  >
                    Zurücknehmen
                  </button>
                }
                <ng-container *ngTemplateOutlet="wayBack; context: { $implicit: stand?.state, isBefore: true }" />
              </div>
            }
            @case ('event') {
              <div
                class="group/line relative mx-4 flex flex-col items-center gap-1 self-center text-center text-xs text-et-surface-text-muted"
              >
                @let isUndone = !!item.changeId && chat().stands[item.changeId]?.undone;
                <span [class.line-through]="isUndone" [attr.data-undone]="isUndone || null">{{ item.text }}</span>
                @if (item.changeId) {
                  <ng-container *ngTemplateOutlet="wayBack; context: { $implicit: stand?.state }" />
                }
              </div>
            }
            @case ('agent') {
              <div [class.text-et-surface-text-muted]="stand?.undone" class="mr-4 text-sm">
                <span class="whitespace-pre-wrap">{{ item.text }}</span>
              </div>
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
                <div
                  [class.text-et-surface-text-muted]="stand?.undone"
                  class="group/line relative mr-4 flex flex-col items-start gap-1 self-start text-sm"
                >
                  @for (line of answerLines(item); track $index) {
                    <span>{{ line }}</span>
                  }
                  <ng-container *ngTemplateOutlet="sentPictures; context: { $implicit: item.pictures }" />
                  <ng-container *ngTemplateOutlet="wayBack; context: { $implicit: stand?.state }" />
                </div>
              } @else if (item.set.picturesFor) {
                <div class="flex flex-col gap-2 rounded-lg border border-et-surface-border p-3">
                  <span class="text-sm font-semibold">{{ item.set.questions[0]?.text }}</span>
                  <div class="flex flex-wrap gap-2" role="group" aria-label="Bilder für den Entwurf">
                    <button
                      [disabled]="chat().busy"
                      (click)="picturesPick.emit()"
                      et-button
                      type="button"
                      size="sm"
                      variant="outline"
                      color="surface"
                    >
                      Dateien
                    </button>
                    @if (hasPickedPictures()) {
                      <button
                        [disabled]="chat().busy"
                        (click)="answerPictures(item, 'add')"
                        et-button
                        type="button"
                        size="sm"
                      >
                        Mit Bildern weiter
                      </button>
                    }
                    <button
                      [disabled]="chat().busy"
                      (click)="answerPictures(item, 'skip')"
                      et-button
                      type="button"
                      size="sm"
                      variant="outline"
                      color="surface"
                    >
                      Ohne Bilder weiter
                    </button>
                  </div>
                </div>
              } @else {
                <div class="flex flex-col gap-4 rounded-lg border border-et-surface-border p-3">
                  @if (item.set.whileDrawing) {
                    <span class="text-xs text-et-surface-text-muted">Für den nächsten Schritt, freiwillig</span>
                  }
                  @for (question of item.set.questions; track question.id) {
                    <div class="flex flex-col gap-1">
                      <span class="text-sm font-semibold">{{ question.text }}</span>
                      @if (IS_OPEN_QUESTION(question)) {
                        <et-form-field size="sm">
                          <et-textarea
                            [value]="ownTextOf(item.id, question.id)"
                            [rows]="3"
                            [maxRows]="8"
                            [disabled]="isLocked(item)"
                            [aria-label]="question.text"
                            (valueChange)="setOwnText({ itemId: item.id, questionId: question.id, text: $event })"
                            resize="none"
                          />
                        </et-form-field>
                        <span class="text-xs text-et-surface-text-muted">In deinen Worten, freiwillig</span>
                      } @else if (question.choice === 'single') {
                        <et-radio-group
                          [value]="pickOf(item.id, question.id)"
                          [disabled]="isLocked(item)"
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
                              [disabled]="isLocked(item)"
                              (checkedChange)="setChecked(item.id, { question, option: option.id, checked: $event })"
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
                            [disabled]="isLocked(item)"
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
                    [disabled]="!isComplete(item) || isLocked(item)"
                    (click)="submit(item)"
                    et-button
                    type="button"
                    size="sm"
                  >
                    {{ isSkipped(item) ? 'Überspringen' : 'Antworten' }}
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
        @for (entry of roundsElsewhere(); track entry.pageId + entry.round.kind + entry.round.targetId) {
          <button
            (click)="roundOpen.emit(entry)"
            class="self-start"
            data-round-elsewhere
            et-button
            type="button"
            size="xs"
            variant="outline"
            color="surface"
          >
            {{ entry.text }}
          </button>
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
              (click)="sendText(reply)"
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
      @if (pastedPictures().length) {
        <ul class="flex flex-wrap gap-2" aria-label="Eingefügte Bilder">
          @for (picture of pastedPictures(); track picture.path) {
            <li class="relative size-16">
              <img
                [src]="picture.url"
                [alt]="picture.alt"
                class="size-full rounded-md border border-et-surface-border object-cover"
              />
              <button
                [attr.aria-label]="picture.alt + ' entfernen'"
                (click)="bridge.dropPasted(chat(), picture)"
                class="absolute top-0.5 right-0.5"
                et-icon-button
                type="button"
                size="xs"
                variant="filled"
                color="surface"
              >
                <i etIcon="studio-remove"></i>
              </button>
            </li>
          }
        </ul>
      }
      @if (chat().arriving.length || filePictures().length) {
        <div class="flex items-start gap-2 text-xs text-et-surface-text-muted">
          <span class="line-clamp-2 min-w-0 flex-1 wrap-break-word" role="status">{{
            chat().arriving.length ? 'Dateien kommen an …' : pickedLine()
          }}</span>
          <button
            (click)="picturesClear.emit()"
            et-button
            type="button"
            size="xs"
            variant="transparent"
            color="danger"
            aria-label="Bilder und Dateien entfernen"
          >
            Entfernen
          </button>
        </div>
      }
      @if (chat().picked.refused; as refused) {
        <span class="text-xs wrap-break-word text-et-tone-danger-text" role="status">{{ refused }}</span>
      }
      @if (context(); as shown) {
        <span class="text-xs wrap-break-word text-et-surface-text-muted">Im Kontext: {{ shown }}</span>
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
            resize="none"
          />
        </et-form-field>
        <button (click)="picturesPick.emit()" et-button type="button" size="sm" variant="outline" color="surface">
          Dateien
        </button>
        <button
          [disabled]="isStopButton() ? isStopHeld() : !canSend()"
          (click)="pressMain($event)"
          class="min-w-24"
          et-button
          type="button"
          size="sm"
        >
          {{ isStopButton() ? 'Stoppen' : sendLabel() }}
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
    ICON_IMPORTS,
    NgTemplateOutlet,
    RADIO_GROUP_IMPORTS,
    TEXTAREA_IMPORTS,
    TOOLTIP_IMPORTS,
  ],
  providers: [provideIcons(REMOVE_ICON, CLOCK_ICON)],
  host: {
    class: 'relative flex min-h-0 flex-1 flex-col',
    '(dragenter)': 'dragOver($event)',
    '(dragover)': 'dragOver($event)',
    '(dragleave)': 'dragLeave($event)',
    '(drop)': 'dropFiles($event)',
    '(paste)': 'pasteFiles($event)',
    '(keydown.escape)': 'escape($event)',
  },
})
export class ChatPanelComponent {
  protected bridge = injectStudioBridge();
  protected canHover = injectCanHover();

  public chat = input.required<Chat>();
  public replies = input<ChatReplies | null>(null);
  public context = input<string | null>(null);
  public roundsElsewhere = input<RoundElsewhere[]>([]);
  public drafts = input(0);
  public draftsOffCanvas = input<StudioComment[]>([]);
  public send = output<string>();
  public draftDelete = output<string>();
  public reply = output<string>();
  public noteSend = output<{ chip: NoteChip; note: string }>();
  public goToState = output<string>();
  public roundOpen = output<RoundElsewhere>();
  public answer = output<{ itemId: string; answers: Answers; text: string }>();

  public picturesPick = output<void>();
  public picturesDrop = output<File[]>();
  public picturesClear = output<void>();

  private field = viewChild('draftField', { read: TextareaDirective });

  protected stands = computed(() => lineStandsOf(this.chat()));
  protected draft = signal('');
  protected isDropTarget = signal(false);
  private picks = signal<Record<string, Answers>>({});
  private ownTexts = signal<Record<string, Record<string, string>>>({});
  private isBusy = computed(() => this.chat().busy);
  private dismissedReplies = linkedSignal<boolean, ReadonlySet<string>>({
    source: this.isBusy,
    computation: (busy, previous) => (busy && previous ? previous.value : new Set()),
  });
  private openedNote = signal<{ key: string; note: NoteChip } | null>(null);

  protected readonly MAX_THUMBNAILS = MAX_THUMBNAILS;
  protected readonly WAY_BACK = WAY_BACK;
  protected readonly WAY_BACK_ICON = CLOCK_ICON.name;
  protected readonly OWN_ID = OWN_ID;
  protected readonly IS_OPEN_QUESTION = isOpenQuestion;
  protected readonly DRAFT_PLACE_OF = draftPlaceOf;

  private visibleReplies = computed(() => {
    const replies = this.replies();
    // Read during the work too: a linked signal nobody reads misses that the work began and ended.
    const dismissed = this.dismissedReplies();

    return replies && !this.chat().busy && !dismissed.has(replies.key) ? replies : null;
  });
  protected shownNotes = computed(() => this.visibleReplies()?.notes ?? []);
  protected activeNote = computed(() => {
    const opened = this.openedNote();

    return opened && opened.key === this.visibleReplies()?.key ? opened.note : null;
  });
  protected filePictures = computed(() => this.chat().picked.pictures.filter(({ pasted }) => !pasted));
  protected hasPickedPictures = computed(() => this.filePictures().some(({ isText }) => !isText));
  protected pastedPictures = computed(() => {
    const { picked, pastedUrls } = this.chat();

    return picked.pictures
      .filter(({ pasted }) => pasted)
      .map(({ path, name }, index) => ({
        path,
        name,
        url: pastedUrls[pastedFileOf(name)],
        alt: `${PASTED_ALT} ${index + 1}`,
      }));
  });
  protected pickedLine = computed(() => {
    const files = this.filePictures().filter(({ isText }) => isText);
    const media = this.filePictures().filter(({ isText }) => !isText);
    const videos = media.filter(({ name }) => isVideoFile(name));
    const pictures = media.filter(({ name }) => !isVideoFile(name));
    const names = [...files, ...media].map(({ name }) => name).join(', ');
    const count = [
      ...(files.length ? [files.length === 1 ? '1 Datei' : `${files.length} Dateien`] : []),
      ...(pictures.length ? [pictures.length === 1 ? '1 Bild' : `${pictures.length} Bilder`] : []),
      ...(videos.length ? [videos.length === 1 ? '1 Video' : `${videos.length} Videos`] : []),
    ]
      .join(', ')
      .replace(/, ([^,]*)$/u, ' und $1');

    return `${count}: ${names}`;
  });
  protected canSend = computed(() => {
    const note = this.activeNote();
    if (note) return !!this.draft().trim();

    return (
      !!this.draft().trim() ||
      this.drafts() > 0 ||
      this.chat().picked.pictures.length > 0 ||
      this.chat().arriving.length > 0
    );
  });
  protected sendLabel = computed(() => sendLabelOf(this.drafts()));
  private stoppable = computed(() => stoppableIdOf(this.chat()));
  protected isStopButton = computed(() => !!this.stoppable() && !this.canSend());
  protected isStopHeld = computed(() => this.chat().stop?.id === this.stoppable());
  protected shownReplies = computed(() => {
    const replies = this.visibleReplies();
    if (!replies) return [];

    return replies.notes ? replies.texts : [REJECT_REPLY, ...replies.texts];
  });

  constructor() {
    effect(() => {
      const chat = this.chat();
      const { givenBack } = chat;
      if (givenBack === null) return;

      untracked(() => {
        const text = [givenBack, this.field()?.value() ?? this.draft()].filter(Boolean).join('\n\n');
        this.draft.set(text);
        this.field()?.value.set(text);
        this.bridge.givenBackTaken(chat);
      });
    });
  }

  protected offReason(state: string) {
    return offReasonOf(this.chat(), state);
  }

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

  protected setChecked(itemId: string, pick: { question: Question; option: string; checked: boolean }) {
    const { id, options } = pick.question;
    const alone = [UNSURE_ID, ...options.filter((option) => option.alone).map((option) => option.id)];

    this.picks.update((all) => {
      const answers = all[itemId] ?? {};

      return {
        ...all,
        [itemId]: { ...answers, [id]: checkedOptionsOf(answers[id] ?? [], { ...pick, alone }) },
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
    const answers = this.answersOf(item);

    const isAnswered = ({ id }: Question) => (answers[id]?.length ?? 0) > 0;

    return item.set.whileDrawing
      ? item.set.questions.some(isAnswered)
      : item.set.questions.every((question) => isOpenQuestion(question) || isAnswered(question));
  }

  protected isSkipped(item: Extract<ChatItem, { kind: 'questions' }>) {
    const answers = this.answersOf(item);

    return item.set.questions.every((question) => isOpenQuestion(question) && !answers[question.id]?.length);
  }

  protected isLocked(item: Extract<ChatItem, { kind: 'questions' }>) {
    return this.chat().busy && !item.set.whileDrawing;
  }

  protected answerLines(item: ChatItem) {
    return item.kind === 'questions' && item.answered ? linesOf(item.set.questions, item.answered) : [];
  }

  protected answerPictures(item: Extract<ChatItem, { kind: 'questions' }>, value: 'add' | 'skip') {
    const [question] = item.set.questions;
    if (!question || item.answered || this.chat().busy || (value === 'add' && !this.hasPickedPictures())) return;

    this.answer.emit({
      itemId: item.id,
      answers: { [question.id]: [value] },
      text: value === 'add' ? 'Mit Bildern weiter' : 'Ohne Bilder weiter',
    });
    this.dismissReplies();
  }

  protected submit(item: ChatItem) {
    if (item.kind !== 'questions' || !this.isComplete(item)) return;

    const answers = this.answersOf(item);
    this.answer.emit({ itemId: item.id, answers, text: linesOf(item.set.questions, answers).join('\n') });
    this.dismissReplies();
  }

  protected picturesIn(given: ChatPicture[] | undefined) {
    return (given ?? []).filter(({ isText }) => !isText);
  }

  protected fileNamesOf(given: ChatPicture[] | undefined) {
    return (given ?? [])
      .filter(({ isText }) => isText)
      .map(({ name }) => name)
      .join(', ');
  }

  protected thumbnailsOf(pictures: ChatPicture[]) {
    const { designImageUrls, pastedUrls } = this.chat();

    return this.picturesIn(pictures)
      .slice(0, MAX_THUMBNAILS)
      .map(({ name, file: stored, url, stills, pasted }) => ({ name, file: stills?.[0] ?? stored, url, pasted }))
      .map(({ name, file, url, pasted }) => ({
        name: pasted ? PASTED_ALT : name,
        title: pasted ? null : name,
        url: file ? ((pasted ? pastedUrls : designImageUrls)[file] ?? null) : (url ?? null),
      }));
  }

  protected dragOver(event: DragEvent) {
    if (!hasFiles(event)) return;

    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.isDropTarget.set(true);
  }

  protected dragLeave(event: DragEvent) {
    const { currentTarget, relatedTarget } = event;
    if (currentTarget instanceof Node && relatedTarget instanceof Node && currentTarget.contains(relatedTarget)) return;

    this.isDropTarget.set(false);
  }

  protected dropFiles(event: DragEvent) {
    if (!hasFiles(event)) return;

    event.preventDefault();
    this.isDropTarget.set(false);
    this.picturesDrop.emit([...(event.dataTransfer?.files ?? [])]);
  }

  protected pasteFiles(event: ClipboardEvent) {
    const files = [...(event.clipboardData?.files ?? [])];
    if (!files.length || event.clipboardData?.getData('text/plain').trim()) return;

    event.preventDefault();
    this.bridge.pastePictures(this.chat(), files);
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

  protected escape(event: Event) {
    if (event.defaultPrevented || (event instanceof KeyboardEvent && event.isComposing)) return;
    if (this.activeNote()) {
      this.openedNote.set(null);

      return;
    }
    if (!this.stoppable()) return;

    event.stopPropagation();
    this.bridge.stop(this.chat());
  }

  protected pressMain(event: MouseEvent) {
    // A stop can end between the two clicks of a double click: the second one would send the message again.
    if (event.detail > 1) return;
    if (this.isStopButton()) this.bridge.stop(this.chat());
    else this.sendDraft();
  }

  public sendDraft() {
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

  private answersOf({ id: itemId, set }: Extract<ChatItem, { kind: 'questions' }>): Answers {
    const open = set.questions.filter(isOpenQuestion).map(({ id }) => [id, [OWN_ID]]);
    const picks: Answers = { ...this.picks()[itemId], ...Object.fromEntries(open) };

    return Object.fromEntries(
      Object.entries(picks).map(([questionId, ids]) => [
        questionId,
        ids.flatMap((id) => (id === OWN_ID ? [this.ownTextOf(itemId, questionId).trim()].filter(Boolean) : [id])),
      ]),
    );
  }
}
