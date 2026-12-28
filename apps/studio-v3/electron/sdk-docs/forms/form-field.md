# forms/form-field

## AccessibleNameControlDirective

The author-supplied accessible name every form-field control accepts: `aria-label` / `aria-labelledby` written on the control itself, for a control named by something outside its field - a shared caption over a filter row, a dense table cell, a page-size select.

- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `et-counter`

The `x / N` character counter in a form field's support region.

- `max`: `number`. The limit to count towards.
- `lengthOf`: `(value: unknown) => number`. Measures the control's value.

## `et-form-error`

Shows the validation error of a control inside `et-form-field` with a translated message.

- `error`: `ValidationError.WithOptionalFieldTree`; required.

## `et-form-field`

The wrapper of a form control: label, hint, description, prefix and suffix, and the error and warning messages.

Takes as content: `et-label`, `[etInputPrefix]`, anything, `[etInputSuffix]`, `et-description`, `et-hint`, `et-counter`.

- `appearance`: `box`, `underline`.
- `fill`: `filled`, `transparent`, `sunken`.
- `labelMode`: `inline`, `static`, `floating-inside`, `floating-outside`.
- `size`: `sm`, `md`, `lg`.
- `variant`: `default`, `ghost`; default `default`. `'ghost'` draws no resting border and mutes the value, for toolbars and table cells.
- `labelPosition`: `start`, `top`; default `top`. `'start'` puts the label outside the control frame, before it and vertically centred, and the control takes the remaining width.
- `busy`: `boolean`; default `false`. Shows the busy spinner for work the form doesn't know about (saving, a lookup of your own).
- `color`: `ColorThemeInput`; not set by default.
- `surface`: `string`; not set by default.

## `[etFormField]`

Headless form field: connects a control with its label, hint, description and errors for assistive tech.

## `et-form-warning`

Shows a non-blocking warning of a control inside `et-form-field`.

- `warning`: `FieldWarning`; required.

## `et-hint`

Supplies help text that a form field can reference in its control's accessible description.

Takes as content: anything.

## `et-label`

Labels the associated form control and adds a marker when it is required.

Takes as content: anything.

## TextFieldControlDirective

Shared wiring for the native-input-backed controls that render inside the text-field shell (`et-input`, `et-number-input`, `et-password-input`, `et-color-input`, `et-textarea`).

- `maxLength`: `number`; not set by default. The bound field's `maxLength()` limit, bound automatically by signal forms because this input exists - so `<et-counter />` needs no `[max]` for a schema-validated field.
- `enforceMaxLength`: `boolean`; default `false`. Stops typing and pasting at `maxLength` through the native `maxlength` attribute.
- `pending`: `boolean`; default `false`. True while an async validator is in flight for the bound field - bound automatically by signal forms because this input exists.
- `[(touched)]`: `boolean`; default `false`.
- `[(mixed)]`: `boolean`; default `false`. View state for a bulk-edit field whose source values disagree.
- `mixedLabel`: `string`; not set by default. Placeholder text shown while `mixed` is set - overrides the consumer placeholder.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## Functions

Called in the class, imported from `@ethlete/components`.

- `clearLeavingSupportStateOnExit(options: { state: SupportSwappingState; animatable: Signal<AnimatableDirective | undefined>; presentation: WritableSignal<SupportPresentationState>; semanticSupportState: Signal<SupportContentState>; }): void` Drops `state` out of the presentation once its exit animation finished, so the region stops rendering it and releases the messages it was holding. Call from an injection context, once per swapping state. Only in a field or the constructor.
- `createAnchoredPanelController(options: CreateAnchoredPanelControllerOptions): { close: () => void; closeByFocusLeave: () => void; }` The anchored/bottom-sheet panel machinery shared by the field controls that open a templated overlay from a trigger (`select`, `cascader`, and the date and colour pickers through their overlay helpers). Everything control-specific - the overlay config and the mount/close side effects - is supplied via the hooks. Call in an injection context. Only in a field or the constructor.
- `formErrorContext<const TKind extends string>(error: ValidationError.WithOptionalFieldTree, kind: TKind): FormErrorContext<TKind> | undefined` Reads the validator value of an error, typed by its `kind`; `unknown` for a kind outside `FormErrorContextMap`.
- `isInteractiveElement(element: HTMLElement): boolean` Whether `element` is (or behaves as) a natively-interactive control.
- `supportPresentationIncludesState(options: { presentation: SupportPresentationState; state: SupportContentState; }): boolean`
- `warn<TValue, TPathKind extends PathKind = PathKind.Root>(path: SchemaPath<TValue, SchemaPathRules.Supported, TPathKind>, logic: NoInfer<LogicFn<TValue, FieldWarningResult, TPathKind>>): void` Schema rule attaching non-blocking warnings to a field. The bound `et-form-field` (or control that renders its own support region) shows them in the place an error would take, in the app's `type: 'warning'` color - but the field stays valid: nothing here reaches validity, `aria-invalid` or submit. An error on the same field takes the slot back until it is fixed. Multiple `warn()` rules on one field are concatenated. Return `null` for no warning.

## Types

- `AnchoredPanelCloseInfo`:
  - `byOutsidePointer`: `boolean`. A deliberate pointerdown outside the panel and anchor closed it.
  - `byFocusLeave`: `boolean`. Focus left the panel and anchor - moved outside, or tabbed past the pane's edge - which closed it.
  - `fromBottomSheet`: `boolean`. The pane was presented as a bottom sheet (small viewport) when it closed.
- `AnchoredPanelOverlayRef`:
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
- `AnchoredPanelSurfaceLike`:
  - `templateRef`: `unknown`.
- `Breakpoint`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`.
- `CreateAnchoredPanelControllerOptions`:
  - `canOpen`: `Signal<boolean>`. Reconcile gate - while `false`, any mounted panel closes and `open` is forced `false`.
  - `open`: `WritableSignal<boolean>`. The open model the panel mirrors; the controller drives it to `false` on every close.
  - `overlayRef`: `WritableSignal<AnchoredPanelOverlayRef | null>`. The caller-owned overlay-ref signal the controller writes on mount/close.
  - `surface`: `Signal<AnchoredPanelSurfaceLike | null>`. The registered surface template to project into the pane.
  - `anchor`: `() => HTMLElement | null | undefined`. The element the pane anchors to (and whose pointerdowns must not count as "outside").
  - `config`: `(input: { origin: HTMLElement | undefined; templateRef: unknown }) => OverlayConfig`. Builds the per-control overlay config (strategies, panel class, escape/focus flags).
  - `context?`: `() => Record<string, unknown>`. Extra template context for the surface, next to the `close` function the controller always provides.
  - `onBeforeMount?`: `() => void`. Runs after the surface is resolved but before the pane mounts (e.g. reset browse state).
  - `onMounted?`: `(overlayRef: AnchoredPanelOverlayRef) => void`. Runs right after the pane mounts (e.g. seed focus, emit `opened`).
  - `onBeforeClosed?`: `() => void`. Runs when a close begins, before the leave animation (e.g. clear a search query).
  - `onAfterClosed?`: `(info: AnchoredPanelCloseInfo) => void`. Runs once the pane is gone (e.g. restore focus to the field).
  - `onDocumentKeydown?`: `(event: KeyboardEvent) => void`. An extra document `keydown` listener installed while the panel is open (e.g. select's Escape).
  - `onMissingSurface?`: `() => void`. Dev-mode handler for a mount attempted without a registered surface.
- `FieldWarning`: A non-blocking advisory about a field's value: the value is accepted and the form still submits, but the user should look at it anyway (a password that meets the rules yet is weak, a date far enough out to be a likely typo, a quantity above what is normally in stock).
  - `kind`: `string`. Machine-readable discriminator.
  - `message?`: `string`. The text shown under the field.
- `FieldWarningResult`: `string | FieldWarning | readonly (string | FieldWarning)[] | null | undefined`. What a `warn` rule may return.
- `FormErrorContext`: `TKind extends keyof FormErrorContextMap ? FormErrorContextMap[TKind] : unknown`. Made by `formErrorContext`.
- `FormErrorContextMap`: The validator value of each known error `kind`, as `formErrorContext()` and `provideFormErrorMessages()` hand it out.
  - `required`: `true | undefined`.
  - `email`: `true | undefined`.
  - `min`: `{ min: number; actual: number | undefined }`.
  - `max`: `{ max: number; actual: number | undefined }`.
  - `minLength`: `{ minLength: number }`.
  - `maxLength`: `{ maxLength: number }`.
  - `minlength`: `{ requiredLength: number; actualLength: number }`.
  - `maxlength`: `{ requiredLength: number; actualLength: number }`.
  - `pattern`: `{ requiredPattern: string | RegExp; actualValue: string | undefined }`.
  - `etServerViolation`: `ServerViolationValidationError['violation']`.
  - `etServerError`: `undefined`.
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
- `OverlayLayout`: `'dialog' | 'bottom-sheet' | 'top-sheet' | 'left-sheet' | 'right-sheet' | 'full-screen-dialog' | 'anchored-dialog' | (string & {})`. The layout an overlay currently shows as - the `et-overlay--<name>` class of its active strategy.
- `OverlayMode`: `modal`, `non-modal`.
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
- `SupportContentState`: `error`, `hint`, `none`, `warning`.
- `SupportPresentationState`:
  - `renderedState`: `error`, `hint`, `none`, `warning`.
  - `leavingState`: `error`, `hint`, `none`, `warning`.
  - `renderedErrors`: `readonly ValidationError.WithOptionalFieldTree[]`.
  - `renderedWarnings`: `readonly FieldWarning[]`.
  - `directions`: `Record<SupportSwappingState, SupportTransitionDirection>`.
- `SupportSwappingState`: `error`, `hint`, `warning`.
- `SupportTransitionDirection`: `from-above`, `from-below`, `to-above`, `to-below`.

## Variables

`--et-form-field-affix-icon-size`, `--et-form-field-control-affix-gap`, `--et-form-field-control-border-color`, `--et-form-field-control-border-color-readonly`, `--et-form-field-control-border-radius`, `--et-form-field-control-border-width`, `--et-form-field-control-column`, `--et-form-field-control-disabled-opacity`, `--et-form-field-control-focus-border-color`, `--et-form-field-control-focus-ring-width`, `--et-form-field-control-font-size`, `--et-form-field-control-hover-border-color`, `--et-form-field-control-line-height`, `--et-form-field-control-min-height`, `--et-form-field-control-min-height-lg`, `--et-form-field-control-min-height-md`, `--et-form-field-control-min-height-sm`, `--et-form-field-control-padding-block`, `--et-form-field-control-padding-inline`, `--et-form-field-counter-over-limit-font-weight`, `--et-form-field-error-font-size`, `--et-form-field-floating-inside-control-font-scale`, `--et-form-field-gap`, `--et-form-field-hint-font-size`, `--et-form-field-label-active-color`, `--et-form-field-label-color`, `--et-form-field-label-column`, `--et-form-field-label-font-size`, `--et-form-field-label-font-weight`, `--et-form-field-label-gap`, `--et-form-field-label-letter-spacing`, `--et-form-field-letter-spacing`, `--et-form-field-support-duration`, `--et-form-field-support-gap`, `--et-form-field-supporting-inset`, `--et-form-field-value-active-color`, `--et-form-field-value-color`, `--et-form-field-warning-font-size`, `--et-radius-md`, `--et-textarea-max-block-size`, `--et-textarea-min-rows`
