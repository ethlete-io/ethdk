import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, notesOf, readJson, writeFileMaking } from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-notes-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const logo = 'foundations/logo';

const waitOnce = (project, status = 0) => {
  const result = spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], {
    cwd: project,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, status, `${result.stdout}${result.stderr}`);
  return result.stdout;
};

const projectWithMergedLogo = (t, logoStyles) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-notes-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const productDir = join(designRoot, product);
  const mergedFile = join(productDir, 'merged.json');
  writeFileMaking(
    join(productDir, logo, DIRECTION_ENTRY),
    `
    import { Component } from '@angular/core';
    @Component({ selector: 'et-logo-board', template: '<p>Logo</p>', styles: ':host { ${logoStyles} background: var(--logo-background); }' })
    export default class LogoBoard {}
  `,
  );
  const theme = 'foundations/palette';
  writeFileMaking(
    join(productDir, theme, DIRECTION_ENTRY),
    readFileSync(join(productDir, 'sketches', 'foundations-farben', 'a', DIRECTION_ENTRY), 'utf8'),
  );
  writeFileSync(
    mergedFile,
    JSON.stringify({ ...readJson(mergedFile), [logo]: { variant: 'a' }, [theme]: { variant: 'a' } }),
  );
  return { project, designRoot, edit: join(productDir, 'sketches', 'foundations-logo') };
};

test('a note Studio writes after the colour merge names Studio, never the user', (t) => {
  const { project, designRoot } = projectWithMergedLogo(t, '--logo-background: #10241a; --logo-accent: #6fbf4a;');

  const waited = waitOnce(project);
  const notes = notesOf(designRoot, product).filter(({ note }) => note.part === logo);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].note.by, 'studio');
  const quoted = JSON.stringify(notes[0].note.text);
  assert.ok(waited.includes(`Studio's note`), waited);
  assert.ok(!waited.includes(`user's note on ${logo}`), waited);
  assert.ok(!waited.includes(`user's notes ${quoted}`), waited);
});

test('a merged logo drawn with product tokens opens no colour edit', (t) => {
  const { project, designRoot, edit } = projectWithMergedLogo(
    t,
    '--logo-background: var(--et-surface-background-solid); --logo-accent: var(--et-tone-fill);',
  );

  const waited = waitOnce(project, 2);
  assert.equal(existsSync(edit), false, waited);
  assert.deepEqual(
    notesOf(designRoot, product).filter(({ note }) => note.part === logo),
    [],
  );
  assert.doesNotMatch(waited, /eigenen Logo-Farben/u);
});
