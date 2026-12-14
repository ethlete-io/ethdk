import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { systemImportFileOf } from './system-imports.mts';

test('an @system import of a board resolves to the part of its own product without an editor tsconfig', (t) => {
  const designRoot = mkdtempSync(join(tmpdir(), 'studio-system-imports-'));
  t.after(() => rmSync(designRoot, { recursive: true, force: true }));
  const write = (path: string) => {
    mkdirSync(join(designRoot, path, '..'), { recursive: true });
    writeFileSync(join(designRoot, path), 'export default {};');
  };
  write('sdk/components/button/button.ts');
  write('sdk/components/anchored-dialog/anchored-dialog.ts');
  write('sdk/fixtures.ts');
  const importer = `${join(designRoot, 'sdk/components/anchored-dialog/anchored-dialog.ts')}?studio-v=1`;

  assert.equal(
    systemImportFileOf([designRoot], '@system/components/button', importer),
    join(designRoot, 'sdk/components/button/button.ts'),
  );
  assert.equal(systemImportFileOf([designRoot], '@system/fixtures', importer), join(designRoot, 'sdk/fixtures.ts'));
  assert.equal(systemImportFileOf([designRoot], '@system/components/missing', importer), null);
  assert.equal(systemImportFileOf([designRoot], '@system/components/button', '/elsewhere/file.ts'), null);
  assert.equal(systemImportFileOf([designRoot], '@design/components/button', importer), null);
});
