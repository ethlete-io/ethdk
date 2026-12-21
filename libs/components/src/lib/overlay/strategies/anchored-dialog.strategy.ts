import {
  defineRootProvider,
  defineStaticRootProvider,
  enableAnchoredOverlayPositionExtras,
  forceReflow,
  injectRenderer,
  nextFrame,
  randomId,
  toInjectFn,
  toProvideFn,
} from '@ethlete/core';
import { AnchoredPositionOptions, buildAnchoredRuntimePositionStrategy } from './anchored.strategy';
import { getOriginCoordinatesAndDimensions } from './overlay-origin';
import { mergeOverlayBreakpointConfigs } from './overlay-strategy-config-merger';
import {
  OverlayBreakpointConfig,
  OverlayStrategy,
  OverlayStrategyBreakpoint,
  OverlayStrategyContext,
} from './overlay-strategy.types';
import { AnchoredDialogStylesComponent } from './anchored-dialog-styles.component';

const DEFAULT_ANCHORED_DIALOG_POSITION: AnchoredPositionOptions = {
  placement: 'bottom-end',
  fallbackPlacements: ['top-end', 'bottom-start', 'top-start'],
  offset: 10,
  arrowPadding: 16,
  shift: true,
  autoResize: true,
};

export type AnchoredDialogOverlayStrategyOptions = Partial<OverlayBreakpointConfig> & AnchoredPositionOptions;

const ANCHORED_DIALOG_STRATEGY_DEFAULTS_DEF = /* @__PURE__ */ defineStaticRootProvider<OverlayBreakpointConfig>(
  {
    maxHeight: '80vh',
    maxWidth: '80vw',
    minWidth: '288px',
    containerClass: 'et-overlay--anchored-dialog',
    stylesComponent: AnchoredDialogStylesComponent,
    positionStrategy: /* @__PURE__ */ buildAnchoredRuntimePositionStrategy(DEFAULT_ANCHORED_DIALOG_POSITION),
    applyTransformOrigin: true,
    arrow: true,
    hasBackdrop: false,
  },
  {
    name: 'Anchored Dialog Overlay Strategy Defaults',
  },
);

export const provideAnchoredDialogStrategyDefaults = /* @__PURE__ */ toProvideFn(ANCHORED_DIALOG_STRATEGY_DEFAULTS_DEF);
export const injectAnchoredDialogStrategyDefaults = /* @__PURE__ */ toInjectFn(ANCHORED_DIALOG_STRATEGY_DEFAULTS_DEF);

const ANCHORED_DIALOG_STRATEGY_DEF = /* @__PURE__ */ defineRootProvider(
  () => {
    const defaults = injectAnchoredDialogStrategyDefaults();
    const renderer = injectRenderer();

    const build = (config: Partial<OverlayBreakpointConfig> = {}): OverlayStrategy => {
      enableAnchoredOverlayPositionExtras();

      const cfg = mergeOverlayBreakpointConfigs(defaults, config);

      // must run while the pane is untransformed - both hooks are called before the enter/leave classes land
      const applyOriginTransformOrigin = (context: OverlayStrategyContext, origin: { x: number; y: number }) => {
        const { containerEl } = context;
        const overlayRect = containerEl.getBoundingClientRect();
        const scaleX = containerEl.offsetWidth ? overlayRect.width / containerEl.offsetWidth : 1;
        const scaleY = containerEl.offsetHeight ? overlayRect.height / containerEl.offsetHeight : 1;

        renderer.setStyle(containerEl, {
          transformOrigin: `${(origin.x - overlayRect.left) / scaleX}px ${(origin.y - overlayRect.top) / scaleY}px`,
        });
      };

      const scaleOriginOf = (origin: Element | Event) => {
        const position = origin instanceof Element ? cfg.positionStrategy?.(origin) : undefined;
        const arrowAnchor = position?.kind === 'anchored' ? position.arrowAnchor : null;

        return getOriginCoordinatesAndDimensions(arrowAnchor ?? origin);
      };

      return {
        id: randomId(),
        config: cfg,

        onBeforeEnter: (context) => {
          if (!context.origin || !cfg.applyTransformOrigin) {
            context.lifecycle.enter();

            return;
          }

          const originData = scaleOriginOf(context.origin);
          if (!originData) {
            context.lifecycle.enter();

            return;
          }

          applyOriginTransformOrigin(context, originData);

          forceReflow(context.containerEl);

          nextFrame(() => {
            context.lifecycle.enter();
          });
        },

        onSwitchedAwayFrom: (context) => {
          renderer.setStyle(context.containerEl, { transformOrigin: null });
        },

        onBeforeLeave: (context) => {
          if (!context.origin || !cfg.applyTransformOrigin) {
            context.lifecycle.leave();

            return;
          }

          const originData = scaleOriginOf(context.origin);
          if (!originData) {
            context.lifecycle.leave();

            return;
          }

          applyOriginTransformOrigin(context, originData);
          context.lifecycle.leave();
        },
      };
    };

    return {
      build,
    };
  },
  {
    name: 'Anchored Dialog Overlay Strategy',
  },
);

export const provideAnchoredDialogStrategy = /* @__PURE__ */ toProvideFn(ANCHORED_DIALOG_STRATEGY_DEF);
export const injectAnchoredDialogStrategy = /* @__PURE__ */ toInjectFn(ANCHORED_DIALOG_STRATEGY_DEF);

export const anchoredDialogOverlayStrategy = (
  options: AnchoredDialogOverlayStrategyOptions = {},
): (() => OverlayStrategyBreakpoint[]) => {
  return () => {
    const strategyProvider = injectAnchoredDialogStrategy();

    const {
      placement,
      fallbackPlacements,
      offset,
      arrowPadding,
      arrowAnchor,
      viewportPadding,
      shift,
      autoResize,
      minAvailableSpace,
      autoHide,
      autoCloseIfReferenceHidden,
      mirrorWidth,
      positionStrategy,
      ...breakpointConfig
    } = options;

    const config: Partial<OverlayBreakpointConfig> = {
      ...breakpointConfig,
      positionStrategy:
        positionStrategy ??
        buildAnchoredRuntimePositionStrategy({
          placement: placement ?? DEFAULT_ANCHORED_DIALOG_POSITION.placement,
          fallbackPlacements: fallbackPlacements ?? DEFAULT_ANCHORED_DIALOG_POSITION.fallbackPlacements,
          offset: offset ?? DEFAULT_ANCHORED_DIALOG_POSITION.offset,
          arrowPadding: arrowPadding ?? DEFAULT_ANCHORED_DIALOG_POSITION.arrowPadding,
          arrowAnchor,
          viewportPadding,
          shift: shift ?? DEFAULT_ANCHORED_DIALOG_POSITION.shift,
          autoResize: autoResize ?? DEFAULT_ANCHORED_DIALOG_POSITION.autoResize,
          minAvailableSpace,
          autoHide,
          autoCloseIfReferenceHidden,
          mirrorWidth,
        }),
    };

    return [
      {
        strategy: strategyProvider.build(config),
      },
    ];
  };
};
