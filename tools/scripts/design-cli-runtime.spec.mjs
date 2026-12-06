import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { test } from 'node:test';
import { runtimeManifestOf } from './design-cli-runtime.mjs';
import { git, gitEnv, gitExec, tempGitRepo } from './git-test-env.mjs';

test('the runtime carries the Studio version and the dependencies libs/studio declares', () => {
  const manifest = runtimeManifestOf({
    designManifest: { name: '@ethlete/studio', version: '0.0.0', private: true, dependencies: { vite: '8.4.0' } },
    studioManifest: { version: '0.2.0' },
  });

  assert.deepEqual(manifest, {
    name: 'ethlete-studio-design-runtime',
    version: '0.2.0',
    private: true,
    dependencies: { vite: '8.4.0' },
  });
});

test('the runtime records and compiles the HEAD sources with a dirty libs/studio', () => {
  const repo = tempGitRepo('studio-runtime-spec-');
  git(repo, 'config', 'core.autocrlf', 'false');
  const workspace = resolve(import.meta.dirname, '../..');
  const script = 'tools/scripts/design-cli-runtime.mjs';
  const source = 'libs/studio/src/bin.ts';
  const scripts = [
    script,
    'libs/studio/scripts/build.mts',
    'libs/cli-core/scripts/move-into-place.mts',
    'libs/cli-core/scripts/package-layout.mts',
    'libs/cli-core/scripts/write-build-info.mts',
    'libs/cli-core/src/lib/source-hash.ts',
  ];
  const sources = {
    'apps/ethlete-studio/package.json': '{"version":"0.2.0"}',
    'libs/studio/package.json': '{"dependencies":{}}',
    [source]: 'export const marker = "committed";\n',
    'libs/studio/tsconfig.build.json': JSON.stringify({
      compilerOptions: { rootDir: '..', module: 'CommonJS', types: ['node'] },
      include: ['src/bin.ts', '../cli-core/src/lib/source-hash.ts'],
    }),
    'libs/studio/design/template.txt': 'template',
    'libs/studio/migrations.json': '{}',
    'libs/studio/generators/tsconfig.json': '{"compilerOptions":{"types":[]},"include":["stub.ts"]}',
    'libs/studio/generators/stub.ts': 'export {};\n',
    'libs/studio/generators/generators.json': '{}',
    'libs/studio/generators/migrate-part-contrast-field/schema.json': '{}',
  };

  for (const file of scripts) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    copyFileSync(join(workspace, file), join(repo, file));
  }
  for (const [file, contents] of Object.entries(sources)) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), contents);
  }

  git(repo, 'update-index', '--add', '--', ...scripts, ...Object.keys(sources));
  const head = git(repo, 'commit-tree', git(repo, 'write-tree'), '-m', 'Studio runtime fixture');
  git(repo, 'update-ref', 'HEAD', head);

  const hash = createHash('sha256');
  for (const file of ['src/bin.ts', 'design/template.txt', '../cli-core/src/lib/source-hash.ts', 'package.json']) {
    const blob = posix.join('libs/studio', file);
    hash
      .update(file)
      .update('\0')
      .update(gitExec(['show', `HEAD:${blob}`], { cwd: repo }))
      .update('\0');
  }
  const headSourceHash = hash.digest('hex');
  writeFileSync(join(repo, source), 'export const marker = "dirty";\n');

  symlinkSync(join(workspace, 'node_modules'), join(repo, 'node_modules'), 'junction');
  execFileSync(process.execPath, [script], {
    cwd: repo,
    env: gitEnv({
      npm_config_offline: 'true',
      npm_config_update_notifier: 'false',
      npm_config_cache: join(repo, 'npm-cache'),
    }),
  });

  const runtime = join(repo, 'dist/apps/ethlete-studio/cli-runtime');
  const info = JSON.parse(readFileSync(join(runtime, 'build-info.json'), 'utf8'));
  assert.equal(info.sourceHash, headSourceHash);
  assert.equal(info.commit, head);
  assert.match(readFileSync(join(runtime, 'src/bin.js'), 'utf8'), /"committed"/);
});
