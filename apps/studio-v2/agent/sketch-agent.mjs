import { enableCompileCache } from 'node:module';

// The cache only covers modules compiled after this call; a static import would compile them first.
enableCompileCache();
await import('./sketch-agent-commands.mjs');
