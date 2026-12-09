import { enableCompileCache } from 'node:module';

// The cache only covers modules compiled after this call; a static import would compile them first.
enableCompileCache();
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (/** @type {NodeJS.ErrnoException} */ error) => {
    if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') throw error;
  });
}
await import('./sketch-agent-commands.mjs');
