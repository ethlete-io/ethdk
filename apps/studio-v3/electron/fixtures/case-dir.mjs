import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const checkedInCase = fileURLToPath(new URL('./cases/test-3', import.meta.url));

export const caseDir = (envName, fallback = checkedInCase) => process.env[envName] || fallback;

export const copyOfCase = (envName, prefix, fallback) => {
  const copy = mkdtempSync(join(tmpdir(), prefix));
  cpSync(caseDir(envName, fallback), copy, { recursive: true });
  return copy;
};
