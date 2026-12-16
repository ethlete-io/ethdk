import { resolve } from 'node:path';

/** Folder the project dialog opens in: the open project, else the STUDIO_V3_PROJECT folder, else the start folder. */
export function dialogStartOf({ project, env, cwd }) {
  if (project) return project;
  if (env.STUDIO_V3_PROJECT) return resolve(env.STUDIO_V3_PROJECT);

  return cwd;
}
