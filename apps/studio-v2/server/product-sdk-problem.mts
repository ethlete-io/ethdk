import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const NO_PROBLEM = 'export const productSdkProblem: string | null = null;';

export const productSdkProblemOf = (workspaceRoot: string, projectRoot: string) =>
  projectRoot === resolve(workspaceRoot) || existsSync(resolve(projectRoot, 'package.json'))
    ? null
    : `Im Produktordner ${projectRoot} fehlt die package.json. Lege sie dort an (neben .ethlete) und führe die Installation aus, damit die @ethlete/*-Pakete des Produkts in ${resolve(projectRoot, 'node_modules')} liegen.`;

/** Replaces the `productSdkProblem` constant of `product-sdk.ts` with `problem`. */
export const withProductSdkProblem = (code: string, problem: string | null) =>
  problem === null ? code : code.replace(NO_PROBLEM, `export const productSdkProblem = ${JSON.stringify(problem)};`);
