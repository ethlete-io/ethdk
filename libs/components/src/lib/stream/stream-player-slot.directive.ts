import {
  Binding,
  Directive,
  InjectionToken,
  Signal,
  Type,
  booleanAttribute,
  computed,
  createComponent,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import {
  ProvideSurfaceDirective,
  injectSurfaceType,
  SURFACE_PROVIDER,
  injectStyleManager,
  injectSurfaceThemes,
  resolveSurfaceByElevation,
  setInputSignal,
  RegisteredColorThemeName,
} from '@ethlete/core';
import { STREAM_SLOT_PLAYER_ID_TOKEN, StreamPlayerId } from './stream-manager.types';
import { createStreamPlayerSlot } from './stream-player-slot';
import { StreamPlayerSlotStylesComponent } from './stream-player-slot-styles.component';
import { resolveStreamAspectRatio } from './stream-size';

export type StreamPlayerParams = {
  readonly playerId: Signal<StreamPlayerId>;
  /** Natural aspect ratio (width / height) of the player. Defaults to 16/9 if absent. */
  readonly ASPECT_RATIO?: number;
  createBindings(): Binding[];
};

export const STREAM_PLAYER_PARAMS_TOKEN = new InjectionToken<StreamPlayerParams>('STREAM_PLAYER_PARAMS_TOKEN');
export const STREAM_PLAYER_COMPONENT_TOKEN = new InjectionToken<Type<unknown>>('STREAM_PLAYER_COMPONENT_TOKEN');
export const STREAM_PLAYER_SLOT_TOKEN = new InjectionToken<StreamPlayerSlotDirective>('STREAM_PLAYER_SLOT_TOKEN');

/**
 * Headless slot that hosts a stream player: priority, picture-in-picture hand-off and loading
 * view. Reach the playback controls with `injectStreamPlayerSlot()`.
 */
@Directive({
  providers: [
    { provide: STREAM_PLAYER_SLOT_TOKEN, useExisting: StreamPlayerSlotDirective },
    {
      provide: STREAM_SLOT_PLAYER_ID_TOKEN,
      useFactory: () => {
        const directive = inject(StreamPlayerSlotDirective);
        return directive.slot.currentPlayerId;
      },
    },
  ],
  hostDirectives: [
    {
      directive: ProvideSurfaceDirective,
      inputs: ['etProvideSurface:surface'],
    },
  ],
  host: {
    class: 'et-stream-player-slot',
  },
})
export class StreamPlayerSlotDirective {
  private params = inject(STREAM_PLAYER_PARAMS_TOKEN);
  private playerComponent = inject(STREAM_PLAYER_COMPONENT_TOKEN);
  private provideSurface = inject(ProvideSurfaceDirective);
  private parentSurfaceProvider = inject(SURFACE_PROVIDER, { optional: true, skipSelf: true });
  private surfaceType = injectSurfaceType();
  private surfaceThemes = injectSurfaceThemes({ optional: true });
  private styleManager = injectStyleManager();

  public streamSlotPriority = input(false, { transform: booleanAttribute });
  public streamSlotOnPipBack = input<() => void>();

  /** Color theme of the PiP back and close controls while this slot's player floats. Defaults to `provideStreamPip()`'s `pipChrome.controlsColor`. */
  public streamSlotPipControlsColor = input<RegisteredColorThemeName>();

  /** Loading component for this slot. `undefined` uses `StreamConfig.loadingComponent`, `null` shows none. */
  public streamSlotLoadingComponent = input<Type<unknown> | null | undefined>(undefined);

  /**
   * Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is
   * in view again. Needs `provideStreamPip()` and a player that reports playback (not Kick, SOOP or Dailymotion).
   * Has no effect in a browser without `Node.moveBefore()` (Safari), where a move restarts the video.
   */
  public streamSlotAutoPip = input(false, { transform: booleanAttribute });

  private resolvedSurface = computed(() => {
    const themes = this.surfaceThemes;
    const type = this.surfaceType();
    if (!themes || !type) return null;

    const elevation = (this.parentSurfaceProvider?.elevation() ?? 0) + 1;
    return resolveSurfaceByElevation(themes, type, elevation);
  });

  public slot = createStreamPlayerSlot({
    playerId: this.params.playerId,
    aspectRatio: resolveStreamAspectRatio(this.params.ASPECT_RATIO),
    streamSlotPriority: this.streamSlotPriority,
    streamSlotOnPipBack: this.streamSlotOnPipBack,
    streamSlotPipControlsColor: this.streamSlotPipControlsColor,
    streamSlotLoadingComponent: this.streamSlotLoadingComponent,
    streamSlotAutoPip: this.streamSlotAutoPip,
    createPlayer: (envInjector, elementInjector) =>
      createComponent(this.playerComponent, {
        environmentInjector: envInjector,
        elementInjector,
        bindings: this.params.createBindings(),
      }),
  });

  constructor() {
    this.styleManager.mount(StreamPlayerSlotStylesComponent);

    if (this.surfaceThemes) {
      effect(() => {
        const surface = this.resolvedSurface();

        untracked(() => {
          setInputSignal(this.provideSurface.surface, surface?.name ?? null);
        });
      });
    }
  }
}

/** The handle of the stream player slot in scope: its state, capabilities, playback controls and PiP. */
export const injectStreamPlayerSlot = () => {
  const directive = inject(STREAM_PLAYER_SLOT_TOKEN);

  return directive.slot;
};
