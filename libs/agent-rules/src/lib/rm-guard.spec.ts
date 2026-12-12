import { describe, expect, it } from 'vitest';
import { refusalOf } from '../../content/mods/plugins/rm-guard/hooks/guard';

describe('rm guard', () => {
  it('refuses the transcript command: failed cd then relative rm -rf .git', () => {
    expect(refusalOf('cd tf71; rm -rf .git') ?? '').toMatch(/absolute path and chain with &&/);
  });

  it('refuses a relative rm -r after a ;, || or newline chained cd', () => {
    expect(refusalOf('cd tf71; rm -rf build')).toBeTruthy();
    expect(refusalOf('cd tf71 || true; rm -r build')).toBeTruthy();
    expect(refusalOf('cd tf71\nrm -rf build')).toBeTruthy();
  });

  it('refuses rm of a .git directory, relative or absolute', () => {
    expect(refusalOf('rm -rf /abs/x/.git')).toBeTruthy();
    expect(refusalOf('rm -rf /abs/x/.git/')).toBeTruthy();
    expect(refusalOf('rm -rf ".git"')).toBeTruthy();
    expect(refusalOf('cd /abs/x && rm -rf .git')).toBeTruthy();
  });

  it('allows an && chained cd with an absolute rm', () => {
    expect(refusalOf('cd /abs/x && rm -rf build')).toBeUndefined();
    expect(refusalOf('cd /abs/x && rm -rf build; echo done')).toBeUndefined();
  });

  it('allows rm without a cd, relative or absolute', () => {
    expect(refusalOf('rm -rf ./dist')).toBeUndefined();
    expect(refusalOf('rm -rf /abs/x/dist')).toBeUndefined();
    expect(refusalOf('rm file.txt')).toBeUndefined();
  });

  it('allows an absolute or dynamic path after a ;-chained cd', () => {
    expect(refusalOf('cd tf71; rm -rf /abs/x/build')).toBeUndefined();
    expect(refusalOf('cd tf71; rm -rf "$DIR/build"')).toBeUndefined();
  });

  it('allows a non-recursive rm and near-misses', () => {
    expect(refusalOf('cd tf71; rm tmp.txt')).toBeUndefined();
    expect(refusalOf('rm -rf .github .gitignore')).toBeUndefined();
    expect(refusalOf('echo "rm -rf .git"')).toBeUndefined();
    expect(refusalOf('git rm -r --cached x')).toBeUndefined();
  });
});
