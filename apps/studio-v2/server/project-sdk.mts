import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import postcss, { type AtRule, type Root } from 'postcss';
import type { Plugin } from 'vite';
import { resolvesProductSdk } from '../src/app/sdk-scope.mts';
import { productSdkProblemOf, withProductSdkProblem } from './product-sdk-problem.mts';
import { productSdkRoots } from './product-sdk-roots.mts';

export type ProjectSdkOptions = { root: string; workspaceRoot: string; projectRoot: string };

const packageOf = (id: string) => id.split('/').slice(0, 2).join('/');

export const projectOwnsSdk = (workspaceRoot: string, projectRoot: string, name: string) =>
  projectRoot !== resolve(workspaceRoot) && existsSync(resolve(projectRoot, 'node_modules', name, 'package.json'));

const unscopableAtRules = new Set(['property', 'keyframes', 'font-face', 'counter-style', 'font-feature-values']);
const scopeToCells = (container: Root | AtRule) => {
  const scope = postcss.atRule({ name: 'scope', params: '([data-sk-frame][data-sk-sdk="product"])' });

  for (const node of [...(container.nodes ?? [])]) {
    if (node.type === 'atrule' && node.name === 'layer') {
      if (node.nodes) scopeToCells(node);
    } else if (node.type !== 'atrule' || !unscopableAtRules.has(node.name)) {
      scope.append(node);
    }
  }

  if (scope.nodes?.length) container.append(scope);
};
/**
 * Angular derives a component's id from its metadata and prototype members, so the shell's and the product's copy of one
 * SDK component would share it: NG0912, and the renderer cache serves the product's component the shell's styles.
 */
const PRODUCT_SDK_SALT = "Object.defineProperty(this.prototype, 'ɵetProductSdk', { value: true });";

export const productSdkIsolation = ({ workspaceRoot, projectRoot }: ProjectSdkOptions) => {
  const productSdkRootPaths = productSdkRoots(projectRoot);

  return (code: string, id: string) => {
    if (projectRoot === resolve(workspaceRoot) || !productSdkRootPaths.some((path) => id.startsWith(path))) return null;

    let changed = false;
    const scoped = code.replace(/"@layer (?:[^"\\\n]|\\.)*"/gu, (literal) => {
      let css: string;

      try {
        css = JSON.parse(literal) as string;
      } catch {
        return literal;
      }

      const root = postcss.parse(css);

      scopeToCells(root);
      changed = true;

      return JSON.stringify(root.toString());
    });

    const salted = scoped.replace(
      /^([ \t]*)(static ɵcmp = |this\.ɵcmp = )/gmu,
      (_definition, indent: string, member: string) =>
        member.startsWith('static')
          ? `${indent}static { ${PRODUCT_SDK_SALT} }\n${indent}${member}`
          : `${PRODUCT_SDK_SALT}\n${indent}${member}`,
    );

    return changed || salted !== scoped ? { code: salted, map: null } : null;
  };
};

/** The product's own `@ethlete/*` serves only its design files (and `product-sdk.ts`); the shell keeps this repo's. */
export const projectSdk = (options: ProjectSdkOptions): Plugin => {
  const { root, workspaceRoot, projectRoot } = options;
  const basePaths = (
    JSON.parse(readFileSync(resolve(workspaceRoot, 'tsconfig.base.json'), 'utf8')) as {
      compilerOptions: { paths: Record<string, string[]> };
    }
  ).compilerOptions.paths;
  const productSdkModule = resolve(root, 'src/app/product-sdk.ts');
  const productSdkScanModule = resolve(root, 'src/app/product-sdk-scan.ts');
  const sdkScope = { workspaceRoot, projectRoot };
  const productSdkProblem = productSdkProblemOf(workspaceRoot, projectRoot);
  const isolateProductSdk = productSdkIsolation(options);
  const workspaceRequire = createRequire(resolve(workspaceRoot, 'package.json'));
  const importsProductSdk = (importer: string | undefined) => {
    const path = importer?.split('?')[0];

    if (!path) return false;

    return path === productSdkModule || path === productSdkScanModule || resolvesProductSdk(path, sdkScope);
  };

  return {
    name: 'studio-v2-project-sdk',
    enforce: 'pre',
    async resolveId(id, importer, resolveOptions) {
      const name = /^(@ethlete\/[^/]+)(?:\/.*)?$/u.exec(id)?.[1];

      if (!name || !projectOwnsSdk(workspaceRoot, projectRoot, packageOf(name))) return null;
      if (productSdkProblem || !importsProductSdk(importer)) {
        const target = basePaths[id]?.[0];

        // A bare id would be served the product's prebundled copy of the same subpath.
        return resolve(workspaceRoot, target ?? workspaceRequire.resolve(id));
      }

      return this.resolve(id, resolve(projectRoot, 'package.json'), { ...resolveOptions, skipSelf: true });
    },
    transform: {
      filter: { id: [/\/node_modules\/@ethlete\//, /\/src\/app\/product-sdk\.ts$/] },
      handler(code, id) {
        if (id.split('?')[0] === productSdkModule) {
          const problem = withProductSdkProblem(code, productSdkProblem);

          return problem === code ? null : { code: problem, map: null };
        }

        return isolateProductSdk(code, id);
      },
    },
  };
};
