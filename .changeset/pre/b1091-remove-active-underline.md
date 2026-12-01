---
'@ethlete/components': minor
---

Remove the `activeUnderline` input of `et-tab-group` and `et-nav-tabs`: a host CSS rule (`--et-tab-bar-underline-size: 0px` with `--et-tab-baseline-size`) replaces it, see the tabs guide. Run the `tab-bar-active-underline-input` migration of `et update`.
