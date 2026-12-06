import {
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  Renderer2,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { BUTTON_IMPORTS, MENU_IMPORTS } from '@ethlete/components';
import { AutoSurfaceDirective } from '@ethlete/core';
import { DomSanitizer } from '@angular/platform-browser';
import { BUSY_CYCLE_BUILD_S, BUSY_EXIT_S, studioBusyMark } from '@studio-design/foundations/logo/busy';
import { studioSnowTracksOf } from '@studio-design/foundations/logo/snow';
import { fromEvent, merge, Subscription, take, tap, switchMap, timer } from 'rxjs';
import { STUDIO_MENU_LABELS, DESIGN_SERVER_LABELS } from '../../i18n/shell-labels';
import { injectAgentMcpDialog } from '../../agent-mcp/agent-mcp-dialog';
import { projectEntriesOf } from './project-entries';
import { busyBodyEnterOf, busyBodyExitOf, studioSnowBusyBody } from './studio-menu-busy-mark';
import { injectStudioMenuDialogs } from './studio-menu-dialogs';

export type DesignServerAction = 'start' | 'restart' | 'rebuild' | 'stop';

export type DesignServerStatus = 'running' | 'stale' | 'cli-outdated' | 'stopped';

type ServerRow = DesignServerAction | 'reload';

const SERVER_ROWS: Record<DesignServerStatus, ServerRow[]> = {
  running: ['reload', 'restart', 'stop'],
  stale: ['restart', 'reload', 'stop'],
  'cli-outdated': ['rebuild', 'reload', 'stop'],
  stopped: ['start'],
};

@Component({
  selector: 'ethlete-studio-menu',
  templateUrl: './studio-menu.component.html',
  encapsulation: ViewEncapsulation.None,
  imports: [BUTTON_IMPORTS, MENU_IMPORTS, AutoSurfaceDirective],
  host: {
    '[class]':
      "bare() ? 'block size-10' : 'box-border block h-120 w-3xl p-space-3 font-ui text-ui-md text-et-surface-text'",
  },
})
export class StudioMenuComponent {
  private renderer = inject(Renderer2);
  protected dialogs = injectStudioMenuDialogs();
  protected openAgentMcp = injectAgentMcpDialog();
  private sanitizer = inject(DomSanitizer);
  private destroyRef = inject(DestroyRef);
  public bare = input(false, { transform: booleanAttribute });
  public open = model(false);
  public busy = input(false, { transform: booleanAttribute });

  public winter = input(false, { transform: booleanAttribute });
  public server = input<DesignServerStatus>('running');
  public project = input('');
  public projects = input<readonly string[]>([]);

  public serverAction = output<DesignServerAction>();
  public reload = output();
  public scanProjects = output();
  public removeProject = output();
  public projectChange = output<string>();
  public openProject = output();
  public openHelp = output();
  private busyMarkElement = viewChild<ElementRef<HTMLElement>>('busyMark');
  private winterBusyMarkElement = viewChild<ElementRef<SVGGElement>>('winterBusyMark');
  private trigger = viewChild.required('trigger', { read: ElementRef<HTMLButtonElement> });
  private exitSubscription: Subscription | null = null;
  protected animating = signal(false);
  protected busyMarkHtml = computed(() => this.sanitizer.bypassSecurityTrustHtml(studioBusyMark(40)));
  protected winterBusyMarkHtml = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(studioSnowBusyBody(this.renderer)),
  );
  protected readonly SNOW = studioSnowTracksOf(0.3);

  protected readonly LABELS = STUDIO_MENU_LABELS;

  public entries = computed(() => projectEntriesOf(this.projects()));
  protected ownEntries = computed(() => this.entries().filter((entry) => !entry.run));
  protected runEntries = computed(() => this.entries().filter((entry) => entry.run));
  protected runShown = computed(() => this.runEntries().some((entry) => entry.id === this.project()));

  protected projectName = computed(
    () => this.entries().find((entry) => entry.id === this.project())?.name ?? this.project(),
  );

  protected statusLabel = computed(() => `${this.LABELS.designServer} · ${this.LABELS.serverStatus[this.server()]}`);

  protected items = computed(() =>
    SERVER_ROWS[this.server()].map((row) => ({
      row,
      label: row === 'reload' ? this.LABELS.reload : DESIGN_SERVER_LABELS[row],
    })),
  );

  constructor() {
    // The SDK writes aria-busy during render for its loading state, which blocks menu activation.
    afterRenderEffect({
      write: () => {
        const button = this.trigger().nativeElement;

        if (this.busy()) this.renderer.setAttribute(button, 'aria-busy', 'true');
        else this.renderer.removeAttribute(button, 'aria-busy');
      },
    });

    afterRenderEffect({
      write: () => {
        const mark = this.winterBusyMarkElement()?.nativeElement;
        if (mark) busyBodyEnterOf(mark)?.beginElement?.();
      },
    });

    afterRenderEffect({
      read: () => {
        if (this.busy()) this.startBusy();
        else if (this.animating()) this.endBusy();
      },
    });

    this.destroyRef.onDestroy(() => this.exitSubscription?.unsubscribe());
  }

  protected runRow(row: ServerRow) {
    if (row === 'reload') this.reload.emit();
    else this.serverAction.emit(row);
  }

  protected selectProject(value: unknown) {
    if (typeof value === 'string' && value !== this.project()) this.projectChange.emit(value);
  }

  private startBusy() {
    this.exitSubscription?.unsubscribe();
    this.exitSubscription = null;
    this.animating.set(true);
  }

  private endBusy() {
    if (this.exitSubscription) return;

    const mark = this.winterBusyMarkElement()?.nativeElement ?? this.busyMarkElement()?.nativeElement;
    const { loop, exit } = mark ? busyBodyExitOf(mark) : {};

    if (!loop || !exit || typeof exit.beginElement !== 'function') {
      this.animating.set(false);

      return;
    }

    const exitS = BUSY_EXIT_S + (this.winter() ? BUSY_CYCLE_BUILD_S : 0);

    this.exitSubscription = merge(fromEvent(loop, 'beginEvent'), fromEvent(loop, 'repeatEvent'))
      .pipe(
        take(1),
        tap(() => exit.beginElement()),
        switchMap(() => timer(exitS * 1000)),
        tap(() => {
          this.exitSubscription = null;
          this.animating.set(false);
        }),
      )
      .subscribe();
  }
}
