import { enableCompileCache } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const uid = process.getuid?.();

enableCompileCache(uid === undefined ? undefined : join(tmpdir(), `ethlete-compile-cache-${uid}`));
