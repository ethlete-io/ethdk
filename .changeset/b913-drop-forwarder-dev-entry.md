---
'ethlete-studio': patch
'@ethlete/cli': patch
---

A Studio without a shipped design tool starts `dist/libs/design/src/bin.js`, not the `et design` forwarder in `node_modules/@ethlete/cli`. `et design` skips a runtime record or `ETHLETE_STUDIO_DESIGN` that names the forwarder itself, so it cannot start itself in a loop.
