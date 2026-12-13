import { enableCompileCache } from 'node:module';

// The cache only covers modules compiled after this call; a static import would compile them first.
enableCompileCache();
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (/** @type {NodeJS.ErrnoException} */ error) => {
    if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') throw error;
  });
}
// Workaround: the workspace theme module libs/core/design/theme-css.ts sits in a package without "type", so Node warns
// on its import at an unpredictable point of stderr, e.g. ahead of ready's refusal line.
const [printWarning] = process.listeners('warning');
process.removeAllListeners('warning');
process.on('warning', (warning) => {
  if (/** @type {NodeJS.ErrnoException} */ (warning).code !== 'MODULE_TYPELESS_PACKAGE_JSON')
    printWarning?.call(process, warning);
});
await import('./sketch-agent-commands.mjs');
