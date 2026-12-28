# command-palette

## `et-command-palette`

The command palette: a search field over every registered command, ranked as the reader types.

- `closeOnRun`: `boolean`; default `true`. Whether choosing a command closes the palette.
- `[(query)]`: `string`; default `''`. What the reader typed.

## `[etCommandPalette]`

The palette's behavior: the query, the ranked results, which row is active, and running a command.

- `[(query)]`: `string`; default `''`. What the reader typed.
- `closeOnRun`: `boolean`; default `true`. Whether choosing a command closes the palette.

## `et-command-palette-item`

One row of the command palette.

- `result`: `CommandPaletteResult`; required.

## `input[etCommandPaletteSearch]`

The palette's search field.

## `[etCommandPaletteShortcut]`

Opens the command palette on a key chord, for as long as the host element lives, and closes it again on the same chord.

- `etCommandPaletteShortcut`: `string`; default `mod+k`. The chord, in `et-kbd` syntax.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createCommandPaletteOpener(): OverlayOpener<CommandPaletteComponent, unknown>` Opens the command palette. Call it in an injection context, then `open()` from a handler - or add `[etCommandPaletteShortcut]` to an element and let a key chord open it. Only in a field or the constructor.
- `injectCommandPaletteRegistry(): { commands: Signal<readonly CommandPaletteCommand[]>; register: (source: CommandPaletteSource) => CommandPaletteRegistration; clear: () => void; }` Only in a field or the constructor.
- `registerCommands(source: CommandPaletteSource): CommandPaletteRegistration` Registers commands for as long as the injecting component or service lives. Call it in an injection context; it removes the commands again on destroy, so a lazily loaded feature's commands leave the palette with it. Only in a field or the constructor.

## Types

- `Breakpoint`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`.
- `CommandPaletteCommand`: One action the palette can find and run.
  - `id`: `string`. Identifies the command for the lifetime of its registration.
  - `label`: `string`. What the row reads, and the text the query is matched against.
  - `group?`: `string`. Heading the command is listed under.
  - `description?`: `string`. A second line on the row.
  - `keywords?`: `string[]`. Extra words the query matches, for names a reader might search by but the label does not use.
  - `icon?`: `RegisteredIconName`. Rendered before the label.
  - `shortcut?`: `string`. The shortcut this command also answers to, in `et-kbd` syntax - `mod+s`, `shift+alt+up`.
  - `disabled?`: `boolean`. A disabled command is listed, but cannot be run and is skipped by the arrow keys.
  - `priority?`: `number`. Orders commands that match the query equally well, highest first.
  - `run`: `() => void`. Run when the row is chosen.
- `CommandPaletteRegistration`: Made by `registerCommands`.
  - `destroy`: `() => void`. Removes these commands from the palette.
- `CommandPaletteSource`: `readonly CommandPaletteCommand[] | Signal<readonly CommandPaletteCommand[]>`. Commands to register: a plain array for a fixed set, or a signal for one that changes - a command whose `disabled` or `label` depends on state needs no re-registration when read from a signal.
- `EthleteIconNameRegistry`: `object`. Augmentable registry for the literal set of icon names an app uses.
- `OverlayAutoFocusTarget`: `container`, `first-heading`, `first-tabbable`.
- `OverlayBreakpointConfig`: Made by `mergeOverlayBreakpointConfigs` (`overlay/strategies`).
  - `minWidth?`: `number | string`. Min-width of the overlay.
  - `maxWidth?`: `number | string`. Max-width of the overlay.
  - `minHeight?`: `number | string`. Min-height of the overlay.
  - `maxHeight?`: `number | string`. Max-height of the overlay.
  - `width?`: `number | string`. Width of the overlay.
  - `height?`: `number | string`. Height of the overlay.
  - `positionStrategy?`: `(origin?: Element) => OverlayRuntimePositionStrategy`. Position strategy to be used for the overlay.
  - `containerClass?`: `string | string[]`. Custom class for the overlay container (the runtime pane element hosting the overlay content).
  - `stylesComponent?`: `Type<unknown>`. Styles-only component carrying the CSS that the strategy's `containerClass` selects.
  - `hostClass?`: `string | string[]`. Custom class for the runtime host element wrapping backdrop and pane.
  - `backdropClass?`: `string | string[]`. Custom class for the backdrop.
  - `documentClass?`: `string | string[]`. Custom class for the document (`<html>` element).
  - `bodyClass?`: `string | string[]`. Custom class for the `<body>` element.
  - `dragToDismiss?`: `OverlayDragToDismissConfig`. Determine if and in what direction the overlay should be able to be dragged to dismiss it.
  - `hasBackdrop?`: `boolean`; default `undefined // falls back to the overlay config / modal behavior`. Whether a backdrop element is rendered behind the overlay, re-applied on every breakpoint switch.
  - `applyTransformOrigin?`: `boolean`; default `false`. Whether the transform origin should be set using the config's `origin` property value.
  - `arrow?`: `boolean`; default `false`. Renders a floating-ui-positioned arrow on the overlay container that points at the origin.
- `OverlayCloseGuard`: `OverlayRuntimeCloseGuard<TResult | undefined>`. A synchronous veto for a pending overlay close - see `OverlayRuntimeCloseGuard`.
- `OverlayConfig`: Made by `mergeOverlayConfigs` (`overlay`).
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `id?`: `string`.
  - `origin?`: `Element | Event | null`. The element or event the overlay was opened from.
  - `role?`: `alertdialog`, `dialog`.
  - `hasBackdrop?`: `boolean`.
  - `disableClose?`: `boolean`.
  - `zIndex?`: `number`. The stacking level the overlay mounts at.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `bindings?`: `Binding[]`. Bindings applied to the overlay component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `directives?`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`. Directives applied to the overlay component, using Angular's `createComponent` directive API.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `autoFocus?`: `OverlayAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `providers?`: `StaticProvider[]`.
  - `hostClass?`: `string | string[]`.
  - `backdropClass?`: `string | string[]`.
  - `panelClass?`: `string | string[]`.
  - `mode?`: `modal`, `non-modal`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnNavigation?`: `boolean`; default `true, or false when disableClose is set`. Closes the overlay with the source `'navigation'` when an Angular Router navigation to another path starts.
  - `passive?`: `boolean`; default `false`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `strategies?`: `() => OverlayStrategyBreakpoint[]`. Breakpoint-driven overlay strategies (dialog, sheets, full-screen, …).
  - `customAnimated?`: `boolean`; default `false`. Disables the default overlay animations so custom ones can be applied.
- `OverlayDragToDismissConfig`:
  - `direction`: `to-bottom`, `to-inline-end`, `to-inline-start`, `to-left`, `to-right`, `to-top`. Direction in which the overlay can be dragged.
  - `minDistanceToDismiss?`: `number`; default `150 // 150px`. The minimum distance in pixels that the user must swipe to dismiss the overlay.
  - `minVelocityToDismiss?`: `number`; default `150 // 150px/s`. The minimum velocity in pixels per second that the user must swipe to dismiss the overlay.
  - `snapPoints?`: `number[]`; default `undefined // no intermediate resting positions`. Resting positions the overlay can be dragged between, as fractions of its own size along the dismiss axis - `0` is fully open, `0.5` is dragged halfway out.
- `OverlayDragToDismissDirection`: `to-bottom`, `to-inline-end`, `to-inline-start`, `to-left`, `to-right`, `to-top`. A drag direction.
- `OverlayInputKeys`: `{ [K in keyof TComponent]-?: [OverlayInputWriteType<TComponent[K]>] extends [never] ? never : K; }[keyof TComponent]`.
- `OverlayInputs`: `{ [K in OverlayInputKeys<TComponent>]?: () => OverlayInputWriteType<TComponent[K]>; }`. The component's signal inputs, keyed by property name, each set through a getter that is re-read like an `inputBinding`.
- `OverlayInputsConfig`:
  - `inputs?`: `NoInfer<OverlayInputs<TComponent>>`. Values for the component's signal inputs, e.g. `{ productId: () => id }`.
- `OverlayInputWriteType`: `TMember extends InputSignalWithTransform<any, infer TWrite> ? TWrite : never`.
- `OverlayLayout`: `'dialog' | 'bottom-sheet' | 'top-sheet' | 'left-sheet' | 'right-sheet' | 'full-screen-dialog' | 'anchored-dialog' | (string & {})`. The layout an overlay currently shows as - the `et-overlay--<name>` class of its active strategy.
- `OverlayLifecycleConfig`:
  - `afterClosed?`: `(result: TResult | undefined) => void`. A callback function to be executed once the overlay has been closed.
  - `beforeClosed?`: `(result: TResult | undefined) => void`. A callback function to be executed before the overlay is closed.
  - `afterOpened?`: `() => void`. A callback function to be executed once the overlay has been opened.
- `OverlayMode`: `modal`, `non-modal`.
- `OverlayOpenConfig`: Per-open config overrides.
  - `mode?`: `modal`, `non-modal`.
  - `hostClass?`: `string | string[]`.
  - `backdropClass?`: `string | string[]`.
  - `hasBackdrop?`: `boolean`.
  - `id?`: `string`.
  - `directives?`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`. Directives applied to the overlay component, using Angular's `createComponent` directive API.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `zIndex?`: `number`. The stacking level the overlay mounts at.
  - `passive?`: `boolean`; default `false`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `origin?`: `Element | Event | null`. The element or event the overlay was opened from.
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `providers?`: `StaticProvider[]`.
  - `role?`: `alertdialog`, `dialog`.
  - `autoFocus?`: `OverlayAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `bindings?`: `Binding[]`. Bindings applied to the overlay component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `panelClass?`: `string | string[]`.
  - `disableClose?`: `boolean`.
  - `closeOnNavigation?`: `boolean`; default `true, or false when disableClose is set`. Closes the overlay with the source `'navigation'` when an Angular Router navigation to another path starts.
  - `customAnimated?`: `boolean`; default `false`. Disables the default overlay animations so custom ones can be applied.
- `OverlayOpener`: Made by `createCommandPaletteOpener`, `createOverlayOpener` (`overlay`).
  - `open`: `(config?: OverlayOpenerOpenConfig<TResult, TComponent>) => OverlayRef<TComponent, TResult>`. Open the overlay.
- `OverlayOpenerOpenConfig`: All of `OverlayOpenConfig`, `OverlayLifecycleConfig`, `OverlayInputsConfig`. Per-open config for a standard opener: config overrides plus lifecycle callbacks that apply to this open only, in addition to the opener's own callbacks.
- `OverlayRef`: The handle to an open overlay, returned by an opener and injectable inside the overlay via `OVERLAY_REF`. Made by `getClosestOverlay` (`overlay`), `resolveClosestOverlay` (`overlay`).
  - `id`: `string`.
  - `elements`: `OverlayRuntimeElements | null`.
  - `config`: `OverlayConfig`.
  - `headerTemplate`: `Signal<TemplateRef<unknown> | null>`. The header template registered by `etOverlayHeaderTemplate`, if any.
  - `layout`: `Signal<OverlayLayout | null>`. The layout the active strategy shows the overlay as, e.g. `'bottom-sheet'`.
  - `componentInstance`: `() => TComponent | null`.
  - `close`: `(result?: TResult) => void`.
  - `busy`: `WritableSignal<boolean>`. While `true`, every close source except `api` (`close()` / `forceClose()` from code) is blocked, the pane reports `aria-busy="true"` and every `etOverlayClose` inside renders disabled.
  - `registerCloseGuard`: `(guard: OverlayCloseGuard<TResult>) => () => void`. Register a synchronous veto for pending closes.
  - `forceClose`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`. Close the overlay bypassing every registered close guard, e.g. after an async confirm resolved.
  - `updatePositionStrategy`: `(strategy: OverlayRuntimePositionStrategy) => void`. Re-applies positioning with a new strategy in place, without remounting the overlay.
  - `updateSize`: `(size: OverlaySizeUpdate) => void`. Resizes the open overlay, e.g. `overlayRef.updateSize({ maxWidth: 1220 })`.
  - `afterOpened`: `() => Observable<void>`.
  - `beforeClosed`: `() => Observable<TResult | undefined>`.
  - `beforeClosedEvent`: `() => Observable<OverlayRuntimeCloseEvent<TResult | undefined>>`. Like `beforeClosed`, but also reports how the close was initiated.
  - `afterClosed`: `() => Observable<TResult | undefined>`.
  - `afterClosedEvent`: `() => Observable<OverlayRuntimeCloseEvent<TResult | undefined>>`. Like `afterClosed`, but also reports how the close was initiated (`escape`, `outside-pointer`, `api`, …) - e.g. to restore focus on an explicit dismiss without stealing it from whatever an outside-pointer close was aimed at.
  - `backdropClick`: `() => Observable<MouseEvent>`. Emits for every click on the backdrop, whether or not it closes the overlay.
- `OverlayRole`: `alertdialog`, `dialog`.
- `OverlayRuntimeAnchoredPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `anchored`.
  - `referenceElement`: `Element | VirtualElement`.
  - `placement?`: `bottom`, `bottom-end`, `bottom-start`, `left`, `left-end`, `left-start`, `right`, `right-end`, `right-start`, `top`, `top-end`, `top-start`.
  - `fallbackPlacements?`: `Placement[]`.
  - `offset?`: `OffsetOptions | null`.
  - `arrowPadding?`: `Padding | null`.
  - `arrowAnchor?`: `Element | null`. The element the arrow points at.
  - `viewportPadding?`: `Padding | null`.
  - `autoResize?`: `boolean`.
  - `minAvailableSpace?`: `number`. Keeps the pane on its placement's own side while that side offers at least this much space (px along the placement's main axis), instead of flipping as soon as the pane's content would overflow.
  - `shift?`: `boolean | OverlayRuntimeShiftOptions`.
  - `autoHide?`: `boolean`.
  - `autoCloseIfReferenceHidden?`: `boolean`.
  - `mirrorWidth?`: `boolean`.
  - `boundary?`: `Element | Element[]`. Clipping element(s) the pane must stay within when flipping/shifting, instead of the default viewport (`clippingAncestors`).
- `OverlayRuntimeAnimationDelegate`: Overrides the runtime's default enter/leave animation handling.
  - `enter?`: `(context: OverlayRuntimeAnimationDelegateEnterContext) => void`.
  - `leave?`: `(context: OverlayRuntimeAnimationDelegateLeaveContext) => void`.
- `OverlayRuntimeAnimationDelegateEnterContext`:
  - `lifecycle`: `AnimatedLifecycleDirective`.
  - `elements`: `OverlayRuntimeElements`.
- `OverlayRuntimeAnimationDelegateLeaveContext`: All of `OverlayRuntimeAnimationDelegateEnterContext` and:
  - `closeEvent`: `OverlayRuntimeCloseEvent`.
- `OverlayRuntimeAutoFocusTarget`: `container`, `first-heading`, `first-tabbable`.
- `OverlayRuntimeCenteredPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `center`.
- `OverlayRuntimeCloseEvent`:
  - `result`: `TResult | undefined`.
  - `source`: `api`, `drag`, `escape`, `navigation`, `outside-pointer`, `reference-detached`, `replace`.
- `OverlayRuntimeCloseGuard`: `(event: OverlayRuntimeCloseEvent<TResult>) => boolean`. A synchronous veto for a pending close.
- `OverlayRuntimeCloseSource`: `api`, `drag`, `escape`, `navigation`, `outside-pointer`, `reference-detached`, `replace`.
- `OverlayRuntimeElements`:
  - `rootElement`: `HTMLElement`.
  - `hostElement`: `HTMLElement`.
  - `backdropElement`: `Signal<HTMLElement | null>`. Present only while the overlay has a backdrop - a strategy switch can add or remove it.
  - `paneElement`: `HTMLElement`.
- `OverlayRuntimeGlobalPosition`: Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
  - `kind`: `global`.
  - `horizontal?`: `center`, `end`, `start`, `stretch`. Horizontal placement of the pane inside the viewport.
  - `vertical?`: `center`, `end`, `start`, `stretch`. Vertical placement of the pane inside the viewport.
  - `padding?`: `string`. Padding applied to the host element.
- `OverlayRuntimeGlobalPositionAlignment`: `center`, `end`, `start`, `stretch`.
- `OverlayRuntimeMountConfig`:
  - `id`: `string`.
  - `component`: `Type<TComponent>`.
  - `viewContainerRef?`: `ViewContainerRef`.
  - `injector?`: `Injector`.
  - `providers?`: `Array<Provider | EnvironmentProviders>`.
  - `role?`: `alertdialog`, `dialog`.
  - `positionStrategy?`: `OverlayRuntimePositionStrategy`.
  - `hasBackdrop?`: `boolean`.
  - `modal?`: `boolean`.
  - `autoFocus?`: `OverlayRuntimeAutoFocusTarget | string | false`.
  - `restoreFocus?`: `boolean`.
  - `closeOnEscape?`: `boolean`.
  - `closeOnOutsidePointer?`: `boolean | 'except-origin'`. Closes the overlay on a pointer press outside its pane.
  - `passive?`: `boolean`. Marks an overlay that never owns the interaction - a tooltip, a hover card, a drag preview.
  - `ariaDescribedBy?`: `string | null`.
  - `ariaLabelledBy?`: `string | null`.
  - `ariaLabel?`: `string | null`.
  - `hostClass?`: `string[]`.
  - `backdropClass?`: `string[]`.
  - `paneClass?`: `string[]`.
  - `bindings?`: `Binding[]`. Bindings applied to the mounted component, using Angular's native binding API (`inputBinding`, `outputBinding`, `twoWayBinding`).
  - `animationDelegate?`: `OverlayRuntimeAnimationDelegate`.
  - `document?`: `Document`. The document the overlay mounts into, when it is not the application's own - e.g. an overlay opened from an element that was adopted by a same-origin pop-up window.
  - `container?`: `HTMLElement`. The element the overlay mounts into instead of the document body, e.g. a scaled preview frame.
  - `zIndex?`: `number`. The stacking level of the runtime root this overlay mounts into.
- `OverlayRuntimePositionStrategy`: `OverlayRuntimeCenteredPosition | OverlayRuntimeAnchoredPosition | OverlayRuntimeGlobalPosition`. Made by `buildAnchoredRuntimePositionStrategy` (`overlay/strategies`).
- `OverlayRuntimeRef`: The handle `OverlayRuntime.mount()` returns.
  - `id`: `string`.
  - `config`: `Omit<OverlayRuntimeMountConfig<TComponent>, 'component'>`.
  - `elements`: `OverlayRuntimeElements`.
  - `state`: `Signal<OverlayRuntimeState>`.
  - `componentInstance`: `Signal<TComponent | null>`.
  - `close`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`.
  - `forceClose`: `(result?: TResult, source?: OverlayRuntimeCloseSource) => void`. Closes while bypassing every registered close guard, e.g. to commit a close a guard vetoed earlier.
  - `registerCloseGuard`: `(guard: OverlayRuntimeCloseGuard<TResult>) => () => void`. Registers a synchronous veto for pending closes.
  - `beforeOpened`: `() => Observable<void>`.
  - `afterOpened`: `() => Observable<void>`.
  - `beforeClosed`: `() => Observable<OverlayRuntimeCloseEvent<TResult>>`.
  - `afterClosed`: `() => Observable<OverlayRuntimeCloseEvent<TResult>>`.
  - `backdropClick`: `() => Observable<MouseEvent>`. Emits for every click on the backdrop, whether or not it closes the overlay.
  - `updatePositionStrategy`: `(strategy: OverlayRuntimePositionStrategy) => void`.
  - `updateBackdrop`: `(hasBackdrop: boolean) => void`. Adds or removes the backdrop of an open overlay.
- `OverlayRuntimeRole`: `alertdialog`, `dialog`.
- `OverlayRuntimeShiftOptions`:
  - `crossAxis?`: `boolean`. Also shift along the placement's cross axis (e.g. horizontally for a `right-*` placement) when no placement fits the viewport.
- `OverlayRuntimeState`: `closed`, `closing`, `mounted`, `mounting`.
- `OverlaySizeUpdate`: `{ [K in 'width' | 'height' | 'minWidth' | 'maxWidth' | 'minHeight' | 'maxHeight']?: number | string | null; }`. A size change for `OverlayRef.updateSize`.
- `OverlayStrategy`:
  - `id`: `string`. Unique identifier for the strategy.
  - `config`: `OverlayBreakpointConfig`. Configuration for the overlay when this strategy is applied.
  - `onSwitchedTo?`: `(context: OverlayStrategyContext) => void`. Called when the overlay transitions FROM another strategy TO this strategy.
  - `onSwitchedAwayFrom?`: `(context: OverlayStrategyContext) => void`. Called when the overlay transitions FROM this strategy TO another strategy.
  - `onBeforeEnter?`: `(context: OverlayStrategyContext) => void`. Called when the overlay is first opened with this strategy.
  - `onAfterEnter?`: `(context: OverlayStrategyContext) => void`. Called after the overlay has completed its enter animation.
  - `onBeforeLeave?`: `(context: OverlayStrategyContext) => void`. Called when the overlay is about to close (beforeClosed).
  - `onAfterLeave?`: `(context: OverlayStrategyContext) => void`. Called after the overlay has been closed (afterClosed).
- `OverlayStrategyBreakpoint`: Made by `anchoredDialogOverlayStrategy` (`overlay/strategies`), `anchoredOverlayStrategy` (`overlay/strategies`), `bottomSheetOverlayStrategy` (`overlay/strategies`), `centeredOverlayStrategy` (`overlay/strategies`), `dialogOverlayStrategy` (`overlay/strategies`), `fullScreenDialogOverlayStrategy` (`overlay/strategies`), `leftSheetOverlayStrategy` (`overlay/strategies`), `rightSheetOverlayStrategy` (`overlay/strategies`), `topSheetOverlayStrategy` (`overlay/strategies`), `transformingBottomSheetToDialogOverlayStrategy` (`overlay/strategies`), `transformingFullScreenDialogToDialogOverlayStrategy` (`overlay/strategies`), `transformingFullScreenDialogToRightSheetOverlayStrategy` (`overlay/strategies`).
  - `breakpoint?`: `Breakpoint | number`; default `'xs' // 0px`. Breakpoint to apply the strategy for.
  - `strategy`: `OverlayStrategy`. Overlay strategy to be applied when the breakpoint is active.
- `OverlayStrategyContext`:
  - `overlayRef`: `OverlayRef<object, unknown>`.
  - `runtimeRef`: `OverlayRuntimeRef<object, unknown>`.
  - `containerEl`: `HTMLElement`. The mounted container component's host element (the runtime pane element).
  - `hostEl`: `HTMLElement`. The runtime host element wrapping backdrop and pane.
  - `backdropEl`: `HTMLElement | null`.
  - `lifecycle`: `AnimatedLifecycleDirective`. The container's animated lifecycle, driving enter/leave transitions.
  - `config`: `OverlayBreakpointConfig`.
  - `previousConfig?`: `OverlayBreakpointConfig`.
  - `origin?`: `Element | Event`.
- `RegisteredIconName`: `EthleteIconNameRegistry extends { name: infer N extends string } ? N : string`.

## Variables

`--et-command-palette-item-border-radius`, `--et-command-palette-item-font-size`, `--et-command-palette-item-gap`, `--et-command-palette-item-height`, `--et-command-palette-item-icon-size`, `--et-command-palette-item-padding-inline`, `--et-command-palette-max-height`, `--et-command-palette-padding`, `--et-command-palette-search-font-size`, `--et-command-palette-search-height`
