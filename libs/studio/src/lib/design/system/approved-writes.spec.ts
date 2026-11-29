import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { APPROVED_WRITES_FILE, approveWritesSync, isGuardedDesignPath } from './approved-writes';
import { git, initGitRepo } from './git-repo.fixtures';

const GUARD = resolve(__dirname, '../../../../../../tools/scripts/design-part-guard.mjs');
const PRODUCT = '.ethlete/design/studio';
const HEAD_FILE = `${PRODUCT}/components/sketch-head/sketch-head.ts`;
const REMOVED = `${PRODUCT}/components/hold-trigger`;

const dirs: string[] = [];

const write = (target: string, path: string, text: string) => {
  mkdirSync(dirname(join(target, path)), { recursive: true });
  writeFileSync(join(target, path), text);
};

const repo = () => {
  const target = mkdtempSync(join(tmpdir(), 'approved-writes-'));

  dirs.push(target);
  write(target, HEAD_FILE, 'old\n');
  write(target, `${REMOVED}/hold-trigger.ts`, 'old\n');
  write(target, `${REMOVED}/hold-trigger.css`, 'old\n');
  write(target, `${PRODUCT}/merged.json`, '{}\n');
  initGitRepo(target, 'init');

  return target;
};

const guard = (target: string) => {
  git(target, 'add', '-A');

  return spawnSync(process.execPath, [GUARD], { cwd: target, encoding: 'utf8' });
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('approveWritesSync', () => {
  it('records a merged write and a part removal so the pre-commit guard lets exactly them pass', () => {
    const target = repo();

    write(target, HEAD_FILE, 'merged\n');
    rmSync(join(target, REMOVED), { recursive: true });
    approveWritesSync(target, [join(target, HEAD_FILE), join(target, REMOVED)]);

    const log = readFileSync(join(target, '.git', APPROVED_WRITES_FILE), 'utf8');

    expect(
      log
        .split('\n')
        .filter(Boolean)
        .map((line) => line.replace(/ [0-9a-f]{40} /u, ' ')),
    ).toEqual([`M ${HEAD_FILE}`, `D ${REMOVED}/hold-trigger.css`, `D ${REMOVED}/hold-trigger.ts`]);
    expect(guard(target).status).toBe(0);

    write(target, HEAD_FILE, 'edited by hand\n');

    expect(guard(target).stderr).toContain(`M ${HEAD_FILE}`);
  });

  it('records nothing for files outside a part folder', () => {
    const target = repo();

    write(target, `${PRODUCT}/merged.json`, '{"a":1}\n');
    approveWritesSync(target, [join(target, PRODUCT, 'merged.json')]);

    expect(() => readFileSync(join(target, '.git', APPROVED_WRITES_FILE), 'utf8')).toThrow();
    expect(isGuardedDesignPath(`${PRODUCT}/sketches/x/a/components/x/x.ts`)).toBe(false);
    expect(isGuardedDesignPath(`${PRODUCT}/fixtures.ts`)).toBe(true);
  });
});
