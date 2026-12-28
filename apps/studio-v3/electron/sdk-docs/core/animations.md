# core/animations

## `[etAnimatable]`

From `@ethlete/core`.

## `[etAnimatedIf]`

From `@ethlete/core`.

- `etAnimatedIf`: `T`; not set by default.

## `[etAnimatedLifecycle]`

From `@ethlete/core`.

- `[(skipNextEnter)]`: `boolean`; default `false`.

## Functions

Called in the class, imported from `@ethlete/core`.

- `animationDebugLog(scope: string, ...args: unknown[]): void`
- `createFlipAnimation(config: FlipAnimationConfig): { updateInit: () => void; play: () => void; cancel: () => void; onStart$: Observable<void>; onFinish$: Observable<void>; onCancel$: Observable<void>; }`
- `createFlipAnimationGroup(config: FlipAnimationGroupConfig): { updateInit: () => void; play: () => void; cancel: () => void; onStart$: Observable<void>; onFinish$: Observable<void>; onCancel$: Observable<void>; }`
- `forceReflow(element?: HTMLElement): number`
- `fromNextFrame(): Observable<void>`
- `isAnimationDebugEnabled(): boolean` Debug logging for overlay and animation lifecycle internals. Enable via `localStorage.setItem('et-overlay-debug', 'true')` and reload.
- `matchesReducedMotion(element?: Element): boolean` Whether the user asked for reduced motion, read straight from `matchMedia`. Inside a component, prefer the reactive `injectPrefersReducedMotion()`. This is for the animation helpers that run from effects, event handlers and imperative APIs, where there is no injection context. Pass the element being animated so the query resolves against its own window - otherwise an animation inside an iframe would read the top-level document's preference.
- `mountEasingTokens(): ComponentRef<EasingTokensStylesComponent>` Mounts `EasingTokensStylesComponent`. Call from an injection context. Only in a field or the constructor.
- `nextFrame(cb: () => void): () => any` Runs `cb` two frames from now. Returns a function that cancels it if it has not run yet.

## Types

- `FlipAnimationConfig`:
  - `element`: `HTMLElement`. The element to animate.
  - `originElement?`: `HTMLElement`; default `element`. The element to use as the origin for the animation.
  - `duration?`: `number`; default `250`. The duration of the animation in milliseconds.
  - `easing?`: `string`; default `'cubic-bezier(0.4, 0, 0.2, 1)'`. The easing function to use for the animation.
  - `ignoreReducedMotion?`: `boolean`; default `false`. Play the animation even when the user prefers reduced motion.
- `FlipAnimationGroupConfig`:
  - `elements`: `Array<HTMLElement | { element: HTMLElement; originElement?: HTMLElement }>`. The elements to animate.
  - `duration?`: `number`; default `250`. The duration of the animation in milliseconds.
  - `easing?`: `string`; default `'cubic-bezier(0.4, 0, 0.2, 1)'`. The easing function to use for the animation.
  - `ignoreReducedMotion?`: `boolean`; default `false`. Play the animation even when the user prefers reduced motion.
