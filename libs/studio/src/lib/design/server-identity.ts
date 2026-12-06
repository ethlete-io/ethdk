import { realpathSync } from 'fs';
import { lastCrashOf } from './crash-log';
import { startedByStudio } from './started-by-studio';
import { BuildStamp, buildInfoOf } from './stamp';

/** Bumped whenever the contract between Studio and the design server changes. */
export const STUDIO_API_LEVEL = 18;

/** What a design server reports about itself and its project. */
export type ServerIdentity = {
  stamp: BuildStamp;
  apiLevel: number;
  builtAt: number;
  projectRoot: string;
  /** Whether `projectRoot` and the asked-for root are one folder, symlinks resolved; absent when no root was asked. */
  rootMatches?: boolean;
  /** The process that serves; a server restarted from a new build answers with a new one. */
  pid: number;
  /** `studio` when Ethlete Studio started the server and owns its lifetime, `terminal` otherwise. */
  owner: 'studio' | 'terminal';
  /** The folder the running cli code was loaded from. */
  cliRoot: string;
  /** The newest entry of the crash log a design server of this project left, or null. */
  lastCrash: { path: string; summary: string } | null;
};

const realPathOf = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const trimmed = (path: string) => path.replace(/[\\/]+$/, '');

/** True when both paths name one folder, also through a symlink such as macOS `/var` -> `/private/var`. */
export const sameProjectRoot = (a: string, b: string) => trimmed(realPathOf(a)) === trimmed(realPathOf(b));

/** Takes the running build once at start; the returned function builds the answer for a request. */
export const serverIdentityOf = (projectRoot: string) => {
  const running = buildInfoOf();

  return (root?: string): ServerIdentity => ({
    stamp: running.stamp,
    apiLevel: STUDIO_API_LEVEL,
    builtAt: running.builtAt,
    projectRoot,
    ...(root ? { rootMatches: sameProjectRoot(projectRoot, root) } : {}),
    pid: process.pid,
    owner: startedByStudio() ? 'studio' : 'terminal',
    cliRoot: __dirname,
    lastCrash: lastCrashOf(projectRoot),
  });
};
