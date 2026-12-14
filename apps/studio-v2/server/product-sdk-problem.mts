import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const NO_PROBLEM = 'export const productSdkProblem: string | null = null;';

const installedSdkOf = (projectRoot: string) => {
  const scope = resolve(projectRoot, 'node_modules', '@ethlete');

  return existsSync(scope) && readdirSync(scope).length > 0;
};

export const productSdkProblemOf = (workspaceRoot: string, projectRoot: string) => {
  if (projectRoot === resolve(workspaceRoot)) return null;

  if (!existsSync(resolve(projectRoot, 'package.json')))
    return `Im Produktordner ${projectRoot} fehlt die package.json. Lege sie dort an (neben .ethlete) und führe die Installation aus, damit die @ethlete/*-Pakete des Produkts in ${resolve(projectRoot, 'node_modules')} liegen.`;

  return installedSdkOf(projectRoot)
    ? null
    : `Im Produktordner ${projectRoot} fehlen die @ethlete/*-Pakete in ${resolve(projectRoot, 'node_modules')}. Führe dort die Installation aus: Ohne sie zeigt Studio die Zellen mit dem Theme des Studio-Checkouts, und Akzente fehlen.`;
};

/** Replaces the `productSdkProblem` constant of `product-sdk.ts` with `problem`. */
export const withProductSdkProblem = (code: string, problem: string | null) =>
  problem === null ? code : code.replace(NO_PROBLEM, `export const productSdkProblem = ${JSON.stringify(problem)};`);
