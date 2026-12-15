import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export type RunningStudio = { url: string; pid: number };

export const isPrivateStudio = () => process.env['STUDIO_V2_PRIVATE'] === '1';

let privateStudio: RunningStudio | null = null;

export const setPrivateStudioUrl = (url: string | null) => {
  privateStudio = url ? { url, pid: process.pid } : null;
};

export const designRootHashOf = (designRoot: string) =>
  createHash('sha1').update(resolve(designRoot)).digest('hex').slice(0, 16);

export const studioStateDir = () => join(homedir(), '.cache', 'ethlete-studio-v2');

export const studioFileOf = (designRoot: string) =>
  join(studioStateDir(), 'servers', `${designRootHashOf(designRoot)}.json`);

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export const runningStudioOf = (designRoot: string): RunningStudio | null => {
  if (isPrivateStudio()) return privateStudio;
  try {
    const running = JSON.parse(readFileSync(studioFileOf(designRoot), 'utf8')) as RunningStudio;
    return isAlive(running.pid) ? running : null;
  } catch {
    return null;
  }
};
