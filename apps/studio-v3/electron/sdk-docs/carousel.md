# carousel

## `[etCarouselAutoplay]`

Advances the carousel on its own.

- `enabled`: `boolean`; default `true`. Turn autoplay off without removing the directive - the same escape hatch `etScrollableSnap` has.
- `autoplayTime`: `number`; default `5000`. How long each slide stays, in milliseconds.
- `pauseOnHover`: `boolean`; default `true`. Pause while the pointer is over the carousel or an `etCarouselAutoplayHold` element of it.
- `pauseOnFocus`: `boolean`; default `true`. Pause while focus is inside the carousel or an `etCarouselAutoplayHold` element of it - moving the slide out from under a keyboard user is worse than stalling.
- `pauseOnOffScreen`: `boolean`; default `true`. Pause whenever nobody can see the carousel: scrolled out of view, or on a tab that isn't the one in front.
- `playOnInit`: `boolean`; default `true`. Start playing as soon as the carousel is ready.

## `[etCarouselAutoplayHold]`

Extends a carousel's hover and focus pauses to an element outside it, such as your own arrows and dots next to `<et-carousel>`.

- `etCarouselAutoplayHold`: `CarouselAutoplayDirective`; required. The autoplay to hold, from `#autoplay="etCarouselAutoplay"` on the carousel.

## `et-carousel`

The default carousel: a scroll-snapping track of slides with labelled previous/next controls, slide dots, optional autoplay with the pause control that requires, and seamless looping.

- `itemSize`: `auto`, `same`, `half`, `third`, `quarter`, `full`; default `full`. How much of the track one slide takes: `'full'` (the default) is one slide per view; `'half'`, `'third'` and `'quarter'` show several at once, and `'auto'` lets each slide size itself so the next one peeks in.
- `autoplay`: `boolean`; default `false`. Advance the carousel on its own.
- `showControls`: `boolean`; default `true`. Render the previous/next controls.
- `controlIcon`: `string`; default `et-chevron`. Registered icon name for the previous and next controls.
- `showDots`: `boolean`; default `true`. Render the slide dots, which double as the autoplay progress indicator.
- `controlsPosition`: `below`, `overlay`; default `below`. Where the control bar sits: `'below'` the track (the default), or `'overlay'` over its bottom edge, inset by `--et-carousel-controls-inset`.
- `pauseTogglePosition`: `start`, `end`, `controls`, `top-start`, `top-end`; default `controls`. Where the autoplay pause toggle sits: in the bar between the dots and the next arrow (`'controls'`, the default), at the bar's `'start'` or `'end'`, or alone in the track's `'top-start'` or `'top-end'` corner.
- `loop`: `boolean`; default `true`. Cross the seam without showing it: the track carries clones of the slides either side of the real run, and the scroll offset is shifted a whole track's length whenever it drifts into them - on `scrollend`, never mid-animation, and never while a finger is down.
- `labels`: `Partial<CarouselLabels>`; not set by default. Per-instance overrides for the carousel's strings, merged over the injected `CAROUSEL_LABELS`.
- `slideAlign`: `start`, `center`; default `start`. Where the current slide comes to rest.
- `transition`: `none`, `dim`, `wipe`, `custom`; default `none`. The look of the movement: `'none'` is the plain scroll, `'dim'` fades the neighbouring slides, `'wipe'` uncovers each slide from the edge it travels towards, and `'custom'` only fills `--et-carousel-slide-progress` (`-1` entering, `0` centred, `1` left) for your own CSS.
- `transitionDriver`: `auto`, `none`, `scroll-timeline`, `js`; default `auto`. What fills `--et-carousel-slide-progress`.
- `[(activeIndex)]`: `number`; default `0`. The current slide (0-based).
- `autoplayTime`: `number`; default `5000`. How long each slide stays, in milliseconds.
- `pauseOnHover`: `boolean`; default `true`. Pause while the pointer is over the carousel or an `etCarouselAutoplayHold` element of it.
- `pauseOnFocus`: `boolean`; default `true`. Pause while focus is inside the carousel or an `etCarouselAutoplayHold` element of it - moving the slide out from under a keyboard user is worse than stalling.
- `pauseOnOffScreen`: `boolean`; default `true`. Pause whenever nobody can see the carousel: scrolled out of view, or on a tab that isn't the one in front.
- `playOnInit`: `boolean`; default `true`. Start playing as soon as the carousel is ready.

## `[etCarousel]`

Turns a `[etScrollable]` into a carousel: which slide is current, moving between them, seamless looping, and the landmark semantics a carousel needs.

- `loop`: `boolean`; default `true`. Cross the seam without showing it: the track carries clones of the slides either side of the real run, and the scroll offset is shifted a whole track's length whenever it drifts into them - on `scrollend`, never mid-animation, and never while a finger is down.
- `slideAlign`: `start`, `center`; default `start`. Where the current slide comes to rest.
- `transition`: `none`, `dim`, `wipe`, `custom`; default `none`. The look of the movement: `'none'` is the plain scroll, `'dim'` fades the neighbouring slides, `'wipe'` uncovers each slide from the edge it travels towards, and `'custom'` only fills `--et-carousel-slide-progress` (`-1` entering, `0` centred, `1` left) for your own CSS.
- `transitionDriver`: `auto`, `none`, `scroll-timeline`, `js`; default `auto`. What fills `--et-carousel-slide-progress`.
- `labels`: `Partial<CarouselLabels>`; not set by default. Per-instance overrides for the carousel's strings, merged over the injected `CAROUSEL_LABELS`.
- `[(activeIndex)]`: `number`; default `0`. The current slide (0-based).

## `[etCarouselItem]`

One slide.

- `autoplayTime`: `number`; not set by default. How long autoplay rests on this slide, overriding the carousel's `autoplayTime` - for the one slide carrying a paragraph rather than a picture.
- `isClone`: `boolean`; default `false`. Whether this is a loop clone rather than the slide itself - the same slide rendered a second time so the carousel has content on both sides of the seam.

## `[etCarouselNext]`

Moves the carousel one slide on.

## `[etCarouselPlayToggle]`

Stops and restarts autoplay - the control WCAG 2.2.2 requires whenever a carousel moves on its own.

## `[etCarouselPrevious]`

Moves the carousel one slide back.

## `ng-template[etCarouselSlide]`

The template `<et-carousel>` stamps once per slide.

- `etCarouselSlide`: `readonly T[]`; required. The slides to render, one stamp of this template each.
- `autoplayTimeFor`: `(slide: T, index: number) => number`; not set by default. How long autoplay rests on a given slide, overriding the carousel's `autoplayTime` - for the one slide carrying a paragraph rather than a picture.

## Variables

`--et-carousel-control-color`, `--et-carousel-control-icon-size`, `--et-carousel-controls-background`, `--et-carousel-controls-inset`, `--et-carousel-controls-radius`, `--et-carousel-dot-active`, `--et-carousel-dot-color`, `--et-carousel-dot-hover`, `--et-carousel-dot-pressed`, `--et-carousel-dot-ring-size`, `--et-carousel-dot-ring-track-color`, `--et-carousel-dot-ring-width`, `--et-carousel-dot-size`, `--et-carousel-dot-target-size`, `--et-carousel-edge-fade`, `--et-carousel-gap`, `--et-carousel-slide`, `--et-carousel-slide-gap`, `--et-carousel-slide-progress`, `--et-carousel-track-inset`, `--et-carousel-wipe-dim`, `--et-carousel-wipe-dim-color`, `--et-carousel-wipe-shift`
