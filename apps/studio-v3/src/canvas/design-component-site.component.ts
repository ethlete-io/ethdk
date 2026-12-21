import {
  ApplicationRef,
  Component,
  computed,
  ComponentRef,
  createComponent,
  DestroyRef,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  signal,
  Type,
  untracked,
  viewChild,
  ViewEncapsulation,
  ɵINTERNAL_APPLICATION_ERROR_HANDLER as INTERNAL_APPLICATION_ERROR_HANDLER,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { animationFrames, catchError, defer, map, of, skip, Subject, switchMap, take, tap } from 'rxjs';
import { designHostStyleOf } from '../app/direction-theme';
import { Direction, Pairing, PaletteColors, SpacingScale } from '../app/studio-bridge';
import { injectDesignFrames } from './design-frames';

const painted$ = () => animationFrames().pipe(skip(1), take(1));

const componentOf = (module: Record<string, unknown>) => {
  const found = Object.values(module).find((value) => typeof value === 'function' && 'ɵcmp' in value);
  if (!found) throw new Error('Die Datei exportiert keine Angular-Komponente');

  return found as unknown as Type<unknown>;
};

const GUARDED = new WeakSet<object>();

type OnDestroy = DestroyRef['onDestroy'];

const folderOf = (file: string) => file.slice(0, file.lastIndexOf('/') + 1);

const firstLineOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).split('\n')[0] ?? '';

@Component({
  selector: 'et-design-component-site',
  template: `
    @if (error(); as error) {
      <pre [attr.data-design-error]="frameId()" class="m-0 p-4 font-mono text-sm whitespace-pre-wrap text-red-400">{{
        error
      }}</pre>
    }
    <div
      #host
      [attr.data-design-host]="frameId()"
      [attr.data-free-root]="freePage() ? '' : null"
      [style]="hostStyle()"
    ></div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'block', '[attr.data-ready]': 'ready() || null' },
})
export class DesignComponentSiteComponent {
  private appRef = inject(ApplicationRef);
  private environment = inject(EnvironmentInjector);

  private injector = inject(Injector);
  private frames = injectDesignFrames();
  private destroyRef = inject(DestroyRef);
  public file = input.required<string>();
  public frameId = input.required<string>();
  public direction = input.required<Direction>();
  public palette = input<PaletteColors | null>(null);
  public typography = input<Pairing | null>(null);
  public spacing = input<SpacingScale | null>(null);
  private host = viewChild.required<ElementRef<HTMLElement>>('host');
  protected hostStyle = computed(() =>
    designHostStyleOf(this.direction(), {
      palette: this.palette(),
      typography: this.typography(),
      spacing: this.spacing(),
    }),
  );
  private ref: ComponentRef<unknown> | null = null;
  private mounts$ = new Subject<string>();
  protected error = signal<string | null>(null);
  protected ready = signal(false);
  protected freePage = signal(false);

  public constructor() {
    effect(() => {
      const file = this.file();
      untracked(() => this.mounts$.next(this.frames.moduleUrlOf(file)));
    });
    this.mounts$
      .pipe(
        tap(() => this.frames.settle(this.frameId(), false)),
        switchMap((source) =>
          defer(() => import(/* @vite-ignore */ source) as Promise<Record<string, unknown>>).pipe(
            map((module) => this.create(componentOf(module))),
            catchError((error: unknown) => {
              this.unmount();
              this.fail(error, false);

              return of(null);
            }),
            switchMap(() => painted$()),
          ),
        ),
        tap(() => {
          this.ready.set(true);
          this.frames.settle(this.frameId(), true);
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    const unregister = this.frames.register({
      file: () => this.file(),
      folder: () => folderOf(this.file()),
      contains: (node) => this.host().nativeElement.contains(node),
      fail: (error, inChangeDetection) => this.fail(error, inChangeDetection),
      remount: () => this.mounts$.next(this.frames.moduleUrlOf(this.file())),
    });
    this.destroyRef.onDestroy(() => {
      this.frames.settle(this.frameId(), true);
      unregister();
      this.unmount();
    });
  }

  public sectionAt(_point: { x: number; y: number }): string | null {
    return null;
  }

  private fail(error: unknown, inChangeDetection: boolean) {
    if (inChangeDetection && this.ref) this.appRef.detachView(this.ref.hostView);
    this.error.set(firstLineOf(error));
  }

  private unmount() {
    if (!this.ref) return;
    const ref = this.ref;
    this.ref = null;
    this.appRef.detachView(ref.hostView);
    try {
      ref.destroy();
    } catch (error) {
      console.error(error);
    }
    ref.location.nativeElement.remove();
  }

  private withGuardedDestroyCallbacks<T>(create: () => T) {
    const prototype = Object.getPrototypeOf(this.destroyRef) as { onDestroy: OnDestroy };
    const original = prototype.onDestroy;
    const { guarded } = {
      guarded(this: DestroyRef, callback: () => void) {
        return original.call(this, () => {
          try {
            callback();
          } catch (error) {
            console.error(error);
          }
        });
      },
    };
    prototype.onDestroy = guarded;
    try {
      return create();
    } finally {
      prototype.onDestroy = original;
    }
  }

  private guardDestroy(type: Type<unknown>) {
    const prototype = type.prototype as { ngOnDestroy?: () => void };
    const original = prototype.ngOnDestroy;
    if (!original || GUARDED.has(original)) return;
    const { guarded } = {
      guarded(this: unknown) {
        try {
          original.call(this);
        } catch (error) {
          console.error(error);
        }
      },
    };
    GUARDED.add(guarded);
    prototype.ngOnDestroy = guarded;
  }

  private create(type: Type<unknown>) {
    this.unmount();
    this.guardDestroy(type);
    this.error.set(null);
    const elementInjector = Injector.create({
      providers: [
        { provide: INTERNAL_APPLICATION_ERROR_HANDLER, useValue: (error: unknown) => this.fail(error, false) },
      ],
      parent: this.injector,
    });
    const ref = this.withGuardedDestroyCallbacks(() =>
      createComponent(type, { environmentInjector: this.environment, elementInjector }),
    );
    this.ref = ref;
    const element = ref.location.nativeElement as HTMLElement;
    this.freePage.set(element.hasAttribute('data-free-body'));
    this.host().nativeElement.replaceChildren(element);
    ref.changeDetectorRef.detectChanges();
    this.appRef.attachView(ref.hostView);
  }
}
