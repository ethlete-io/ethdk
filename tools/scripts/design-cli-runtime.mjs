#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The design entry inside the runtime, as `SHIPPED_CLI` in apps/ethlete-studio/src-tauri/src/design_server.rs names it. */
export const RUNTIME_ENTRY = 'src/bin.js';

/**
 * The runtime's manifest. `playwright` is left out: it wants a browser download of its own, so the browser stage of
 * `et design check` and the server's variant thumbnails take it from the checkout. Every other dependency is the one
 * libs/studio declares.
 */
export const runtimeManifestOf = ({ designManifest, studioManifest }) => ({
  name: 'ethlete-studio-design-runtime',
  version: studioManifest.version,
  private: true,
  dependencies: designManifest.dependencies,
});

const build = async (root, tree) => {
  const [design, { assertCompleteBuild }, { swapIntoPlace }, { writeBuildInfo }] = await Promise.all(
    [
      'libs/studio/scripts/build.mts',
      'libs/cli-core/scripts/move-into-place.mts',
      'libs/cli-core/scripts/package-layout.mts',
      'libs/cli-core/scripts/write-build-info.mts',
    ].map((file) => import(pathToFileURL(join(tree, file)).href)),
  );
  const { compileDesign, DESIGN_ROOT, readJson } = design;
  const designRoot = join(tree, DESIGN_ROOT);
  const runtime = resolve(root, 'dist/apps/ethlete-studio/cli-runtime');
  const run = `${runtime}-run-${process.pid}`;

  rmSync(run, { recursive: true, force: true });

  try {
    compileDesign(tree, run, runtime);

    const manifest = runtimeManifestOf({
      designManifest: readJson(join(designRoot, 'package.json')),
      studioManifest: readJson(join(tree, 'apps/ethlete-studio/package.json')),
    });

    writeFileSync(join(run, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);

    /**
     * `--omit=optional` would drop esbuild's platform binary, which vite cannot run without. The
     * install is therefore per platform, which is what a bundle is anyway.
     *
     * On Windows `npm` is `npm.cmd`, which Node spawns only through a shell.
     */
    execFileSync('npm', ['install', '--omit=dev', '--omit=peer', '--no-audit', '--no-fund', '--no-package-lock'], {
      cwd: run,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

    assertCompleteBuild(run, run, RUNTIME_ENTRY);
    writeBuildInfo(run, designRoot, 'design');
    swapIntoPlace(run, runtime);
  } finally {
    rmSync(run, { recursive: true, force: true });
  }

  if (!existsSync(join(runtime, RUNTIME_ENTRY))) throw new Error(`${runtime} has no ${RUNTIME_ENTRY}`);

  console.log(`design runtime written to ${runtime}`);
};

const buildFromHead = async (root) => {
  const scratch = mkdtempSync(join(tmpdir(), 'studio-cli-runtime-'));
  const tree = join(scratch, 'tree');
  const git = (args) => execFileSync('git', args, { cwd: root, stdio: 'inherit' });

  try {
    git(['worktree', 'add', '--detach', tree, 'HEAD']);

    try {
      symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'), 'junction');
      await build(root, tree);
    } finally {
      git(['worktree', 'remove', '--force', tree]);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
};

if (import.meta.main) await buildFromHead(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));
