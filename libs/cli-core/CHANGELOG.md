# @ethlete/cli-core

## 0.0.1-next.0

### Patch Changes

- Move the helpers cli and design share into the private `libs/cli-core` lib; the published `@ethlete/cli` keeps the same file layout.
- `et design` now needs an installed Ethlete Studio (or `ETHLETE_STUDIO_DESIGN`) and stops with a clear error without one; the cli no longer bundles the design tool.
- The stale-build guard and Studio's outdated-cli check now also see an edit to `libs/cli/package.json`, which the build copies into the dist.
