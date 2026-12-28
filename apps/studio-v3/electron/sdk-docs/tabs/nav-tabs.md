# tabs/nav-tabs

## `a[et-nav-tab-link]`

Renders a route link as a tab and marks it active when the route matches.

Takes as content: anything.

- `et-nav-tab-link`: `string | readonly any[] | UrlTree`. Commands to pass to {@link Router#createUrlTree } or a `UrlTree`.
- `queryParams`: `Params`. Passed to {@link Router#createUrlTree } as part of the `UrlCreationOptions`.
- `fragment`: `string`. Passed to {@link Router#createUrlTree } as part of the `UrlCreationOptions`.
- `queryParamsHandling`: `QueryParamsHandling`. Passed to {@link Router#createUrlTree } as part of the `UrlCreationOptions`.
- `preserveFragment`: `boolean`. Passed to {@link Router#createUrlTree } as part of the `UrlCreationOptions`.
- `skipLocationChange`: `boolean`. Passed to {@link Router#navigateByUrl } as part of the `NavigationBehaviorOptions`.
- `replaceUrl`: `boolean`. Passed to {@link Router#navigateByUrl } as part of the `NavigationBehaviorOptions`.
- `state`: `{ [k: string]: any; }`. Passed to {@link Router#navigateByUrl } as part of the `NavigationBehaviorOptions`.
- `relativeTo`: `ActivatedRoute`. Passed to {@link Router#createUrlTree } as part of the `UrlCreationOptions`.
- `routerLinkActive`: `string | string[]`.
- `routerLinkActiveOptions`: `{ exact: boolean; } | Partial<IsActiveMatchOptions>`. Options to configure how to determine if the router link is active.
- `ariaCurrentWhenActive`: `boolean | "step" | "time" | "page" | "location" | "date"`. Aria-current attribute to apply when the router link is active.
- `disabled`: `boolean`; default `false`.

## `[etNavTabLink]`

A tab that is a router link in an `[etNavTabs]` bar and is active when its route is.

## `et-nav-tabs`

Displays projected route links in a scrollable tab bar and tracks the active route.

Takes as content: anything.

- `size`: `sm`, `md`, `lg`; default `md`.
- `surface`: `string`; not set by default.
- `color`: `ColorThemeInput`; not set by default.
- `orientation`: `vertical`, `horizontal`; default `horizontal`.
- `fit`: `fill`, `content`; default `content`.
- `align`: `start`, `end`, `center`; default `start`. Where a horizontal bar places its triggers when they do not fill it.
- `divider`: `boolean`; default `true`.
- `variant`: `primary`, `secondary`; default `secondary`.
- `underlineWidth`: `label`, `tab`; not set by default. Whether the active underline spans the whole tab or only its label.
- `scrollableButtons`: `boolean | ScrollableButtonsConfig`; not set by default. Shows the scroll buttons of the bar's scrollable.
  - `position`: `inline`, `inside`, `footer`, `corner`; default `inside`; per screen size too. `'inside'` floats the two buttons over the track's edges; `'inline'` puts them beside the track at the row's ends; `'footer'` puts them in a row below it, next to the dots when `etScrollableNavigation` is on too; `'corner'` groups both buttons in the block-end/inline-end corner over the track.
  - `sticky`: `boolean`; default `false`. Keep the buttons in view while the page scrolls past a tall track, rather than letting them travel off with it.
  - `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `xs`. Size of the two icon buttons.
  - `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`. Button variant.
  - `enabled`: `ScrollableResponsive<boolean>`; default `true`; per screen size too. Turn the buttons on or off, optionally per breakpoint.
- `renderMasks`: `boolean`; default `true`. Fades the bar's edges while it can scroll there, like a plain `<et-scrollable>`.

## `[etNavTabs]`

Headless router-driven tabs: each tab is a route and the active tab follows the URL.

## `et-nav-tabs-outlet`

Wraps a projected router outlet in a tab panel labelled by the active nav tab.

Takes as content: anything.

## `[etNavTabsOutlet]`

Gives a routed content region `tabpanel` semantics and labels it with the active tab.

## `button[et-overlay-nav-tab-link]`

A nav tab link that drives an overlay router instead of the Angular router, for tabbed navigation inside an overlay.

Takes as content: anything.

- `et-overlay-nav-tab-link`: `string | (string | number)[]`; required.
- `navigationDirection`: `forward`, `backward`; not set by default.
- `disabled`: `boolean`; default `false`.

## Variables

`--et-nav-tab-link-padding-block`, `--et-nav-tab-link-padding-inline`, `--et-nav-tabs-font-size`, `--et-tab-font-weight`, `--et-tab-letter-spacing`, `--et-tab-line-height`, `--et-tab-text-transform`
