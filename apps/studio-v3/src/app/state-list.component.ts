import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from '@angular/core';
import {
  BUTTON_IMPORTS,
  CLOCK_ICON,
  ICON_IMPORTS,
  MENU_IMPORTS,
  MenuDirective,
  MenuSelectionGroupDirective,
  provideIcons,
  TOOLTIP_IMPORTS,
} from '@ethlete/components';
import { StateLine, stateLinesOf } from './chat-lines';
import { Chat } from './studio-state';

@Component({
  selector: 'et-state-list',
  template: `
    <div autoFocus="false" loop="false" etMenu>
      <button
        [etTooltip]="NAME"
        [attr.aria-label]="NAME"
        [disabled]="!lines().length"
        et-icon-button
        etMenuTrigger
        type="button"
        size="sm"
        variant="transparent"
        color="surface"
        placement="bottom"
      >
        <i [etIcon]="ICON"></i>
      </button>
      <ng-template etMenuSurface>
        <et-menu [attr.aria-label]="NAME">
          <et-menu-radio-group #group [value]="marked()" [disabled]="chat().busy">
            @for (line of lines(); track line.id) {
              <et-menu-radio-item
                #row
                [value]="line.id"
                [etTooltip]="cut() === line.id ? line.text : null"
                [attr.data-undone]="line.undone || null"
                (activate)="go(line.id)"
                (pointerenter)="measure(line.id)"
                (focus)="measure(line.id)"
                placement="right"
              >
                <span #words [class.text-et-surface-text-muted]="line.undone" class="block truncate">{{
                  line.text
                }}</span>
              </et-menu-radio-item>
            }
          </et-menu-radio-group>
        </et-menu>
      </ng-template>
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, ICON_IMPORTS, MENU_IMPORTS, TOOLTIP_IMPORTS],
  providers: [provideIcons(CLOCK_ICON)],
})
export class StateListComponent {
  public chat = input.required<Chat>();
  public goToState = output<string>();

  private menu = viewChild(MenuDirective);
  private group = viewChild('group', { read: MenuSelectionGroupDirective });
  private rows = viewChildren<unknown, ElementRef<HTMLElement>>('row', { read: ElementRef });
  private words = viewChildren<unknown, ElementRef<HTMLElement>>('words', { read: ElementRef });

  protected readonly NAME = 'Verlauf';
  protected readonly ICON = CLOCK_ICON.name;

  private present = computed(() => stateLinesOf(this.chat()));
  private isOpen = computed(() => !!this.menu()?.open());
  private hasRows = computed(() => !!this.rows().length);
  private chatKey = computed(() => this.chat().key);
  /** The lines as they were when the list opened, until it has left the screen. */
  private opened = linkedSignal<{ isOpen: boolean; hasRows: boolean; key: string }, StateLine[] | null>({
    source: () => ({ isOpen: this.isOpen(), hasRows: this.hasRows(), key: this.chatKey() }),
    computation: ({ isOpen, hasRows, key }, previous) => {
      const isSameChat = previous?.source.key === key;
      if (isOpen && !(isSameChat && previous.source.isOpen)) return untracked(this.present);

      return isSameChat && (isOpen || hasRows) ? previous.value : null;
    },
  });
  protected lines = computed(() => {
    const present = this.present();
    const byId = new Map(present.map((line) => [line.id, line]));

    return this.opened()?.map((line) => byId.get(line.id) ?? { ...line, isCurrent: false }) ?? present;
  });
  private current = computed(() => this.lines().find(({ isCurrent }) => isCurrent)?.id ?? null);
  private isStepping = computed(() => this.chat().stepping);
  /** The state a click leads to, until the step has ended: a refused step puts the mark back. */
  private goal = linkedSignal<boolean, string | null>({
    source: this.isStepping,
    computation: (stepping, previous) => (stepping ? (previous?.value ?? null) : null),
  });
  protected marked = computed(() => this.goal() ?? this.current());
  private currentAt = computed(() => this.lines().findIndex(({ isCurrent }) => isCurrent));
  protected cut = signal<string | null>(null);
  private isShown = false;

  constructor() {
    afterRenderEffect(() => {
      const rows = this.rows();
      const row = rows[this.currentAt()]?.nativeElement;
      const isOpening = !!rows.length && !this.isShown;
      this.isShown = !!rows.length;
      row?.scrollIntoView({ block: isOpening ? 'center' : 'nearest' });
      if (isOpening) row?.focus({ preventScroll: true });
    });
  }

  protected go(state: string) {
    if (this.isStepping()) {
      this.group()?.value.set(this.marked());

      return;
    }
    this.goal.set(state);
    this.goToState.emit(state);
  }

  protected measure(id: string) {
    const at = this.lines().findIndex((line) => line.id === id);
    const box = this.words()[at]?.nativeElement;
    this.cut.set(box && box.scrollWidth > box.clientWidth ? id : null);
  }
}
