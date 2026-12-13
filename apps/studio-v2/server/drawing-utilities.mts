import { compile } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { createJiti } from 'jiti';
import { existsSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type AtRule, type ChildNode } from 'postcss';
import type { Plugin } from 'vite';
import type * as Force from '../../../libs/studio/src/lib/design/force-interactions.ts';
import { accentTokens, SDK_SCALE_FALLBACKS, SDK_SCALE_VARS, surfaceTokensByRole } from './product-theme.mts';
import { designRootOf } from './sketch-actions.mts';

// Workaround: libs/studio is "type": "commonjs", so Node cannot load its ESM-syntax .ts files directly.
const { forceInteractions } = createJiti(import.meta.url)(
  '../../../libs/studio/src/lib/design/force-interactions.ts',
) as typeof Force;

export const DRAWING_UTILITIES_PATH = '/@studio/drawing-utilities.css';
export const DRAWING_UTILITIES_EVENT = 'studio:drawing-utilities';

const DRAWING_SCOPE = '([data-direction-root])';
const HOISTED = new Set(['property', 'keyframes']);

const colorNameOf = (token: string) => token.replace(/^--et-/u, '').replace(/^theme-color-/u, '');

const withSdkFallback = (token: string) =>
  SDK_SCALE_FALLBACKS[token] === undefined ? `var(${token})` : `var(${token}, ${SDK_SCALE_FALLBACKS[token]})`;

const themeCss = () => {
  const colors = [...surfaceTokensByRole.flatMap(([, tokens]) => tokens), ...accentTokens];
  const radius = SDK_SCALE_VARS.filter((name) => name.startsWith('--et-radius-'));

  return [
    `@import 'tailwindcss/theme' layer(theme) theme(inline);`,
    `@import 'tailwindcss/utilities' layer(utilities);`,
    '@custom-variant hover (&:hover);',
    '@theme inline {',
    '  --color-*: initial;',
    ...colors.map((token) => `  --color-${colorNameOf(token)}: var(${token});`),
    `  --spacing: ${withSdkFallback('--et-spacing')};`,
    '  --radius-*: initial;',
    ...radius.map((token) => `  --${token.slice('--et-'.length)}: ${withSdkFallback(token)};`),
    '  --font-*: initial;',
    '  --font-sans: var(--et-font-family);',
    '  --font-heading: var(--et-font-family-heading);',
    '}',
  ].join('\n');
};

/**
 * Moves every utility rule into `@scope ([data-direction-root])`, so a drawing's rule beats Studio's own rule of the
 * same class by scope proximity and never reaches Studio's UI. `@property`, `@keyframes` and the `properties` layer
 * stay global: they are invalid inside `@scope`.
 */
export const scopedToDrawings = (css: string) => {
  const root = postcss.parse(css);

  root.walkComments((comment) => void comment.remove());
  root.walkAtRules((rule) => {
    if (HOISTED.has(rule.name) && rule.parent !== root) root.append(rule.remove());
  });

  for (const node of [...root.nodes]) {
    if (node.type !== 'atrule' || !node.nodes || (node.name === 'layer' && node.params === 'properties')) continue;
    if (HOISTED.has(node.name)) continue;

    const children: ChildNode[] = [...node.nodes];
    const scope: AtRule = postcss.atRule({ name: 'scope', params: DRAWING_SCOPE });

    for (const child of children) scope.append(child.remove());
    node.append(scope);
  }

  return root.toString();
};

const SOURCE_EXTENSIONS = new Set(['.ts', '.mts', '.html']);

/**
 * The Tailwind utilities the drawings under `designRoot` use, compiled against a theme whose every value is a
 * foundation var (`--et-spacing`, `--et-radius-*`, `--et-font-family*`, the role colours). An interaction variant
 * (`hover:`, `focus-visible:`, `active:`) also applies under `data-et-force`. Each `css()` rescans the changed files;
 * `changed()` resolves true when the stylesheet differs from the one `css()` last returned.
 */
export const drawingUtilities = (designRoot: string) => {
  const base = fileURLToPath(new URL('.', import.meta.url));
  const scanner = new Scanner({ sources: [{ base: designRoot, pattern: '**/*.{ts,mts,html}', negated: false }] });
  const compiler = compile(themeCss(), { base, onDependency: () => undefined });
  let raw: string | null = null;
  let scoped = '';

  const css = async () => {
    const built = (await compiler).build(existsSync(designRoot) ? scanner.scan() : []);

    if (built !== raw) {
      raw = built;
      scoped = forceInteractions(scopedToDrawings(built));
    }

    return scoped;
  };

  const changed = async () => {
    const before = raw;

    await css();

    return before !== raw;
  };

  return { css, changed };
};

const UPDATE_QUIET_MS = 30;

/** Serves the drawing utilities at `DRAWING_UTILITIES_PATH`, links them in the app shell and pushes each change. */
export const drawingUtilitiesRoute = (projectRoot: string): Plugin => {
  const designRoot = designRootOf(projectRoot);
  let utilities: ReturnType<typeof drawingUtilities> | null = null;
  let version = Date.now();
  const utilitiesOf = () => (utilities ??= drawingUtilities(designRoot));
  const hrefOf = () => `${DRAWING_UTILITIES_PATH}?v=${version}`;

  return {
    name: 'studio-v2-drawing-utilities',
    configureServer(server) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const flush = () => {
        void utilitiesOf()
          .changed()
          .then((grew) => {
            if (!grew) return;

            version = Date.now();
            server.ws.send({ type: 'custom', event: DRAWING_UTILITIES_EVENT, data: { href: hrefOf() } });
          })
          .catch((error: unknown) => server.config.logger.error(`drawing utilities: ${String(error)}`));
      };
      const onChange = (file: string) => {
        if (!file.startsWith(designRoot) || !SOURCE_EXTENSIONS.has(extname(file))) return;

        clearTimeout(timer);
        timer = setTimeout(flush, UPDATE_QUIET_MS);
      };

      for (const event of ['add', 'change'] as const) server.watcher.on(event, onChange);

      server.middlewares.use(DRAWING_UTILITIES_PATH, (_req, res, next) => {
        utilitiesOf()
          .css()
          .then((css) => {
            res.setHeader('content-type', 'text/css');
            res.setHeader('cache-control', 'no-cache');
            res.end(css);
          }, next);
      });
    },
    transformIndexHtml() {
      // In the body, after Studio's head styles: a sheet earlier in the document declares its layers first and would
      // put `utilities` below Studio's `theme`, `base` and `components`.
      return [
        {
          tag: 'link',
          attrs: { rel: 'stylesheet', href: hrefOf(), 'data-drawing-utilities': '' },
          injectTo: 'body',
        },
      ];
    },
  };
};
