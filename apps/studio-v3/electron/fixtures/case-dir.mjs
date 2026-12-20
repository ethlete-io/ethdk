import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const checkedInCase = fileURLToPath(new URL('./cases/test-3', import.meta.url));

export const caseDir = (envName) => process.env[envName] || checkedInCase;

export const copyOfCase = (envName, prefix) => {
  const copy = mkdtempSync(join(tmpdir(), prefix));
  cpSync(caseDir(envName), copy, { recursive: true });
  return copy;
};
