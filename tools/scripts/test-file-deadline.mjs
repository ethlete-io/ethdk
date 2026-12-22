import { writeSync } from 'node:fs';
import { relative } from 'node:path';

const DEFAULT_LIMIT_MS = 10 * 60_000;

const limitMs = Number(process.env['TEST_FILE_DEADLINE_MS']) || DEFAULT_LIMIT_MS;

if (process.env['NODE_TEST_CONTEXT']) {
  setTimeout(() => {
    const file = relative(process.cwd(), process.argv[1]);
    writeSync(2, `test-file-deadline: ${file} did not end within ${limitMs / 1000} s\n`);
    process.exit(1);
  }, limitMs).unref();
}
