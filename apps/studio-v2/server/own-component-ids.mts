import { sep } from 'node:path';
import type { Plugin } from 'vite';

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;
const COMPONENT_TYPE = /ɵɵ(?:ngDeclare|define)Component\(\{[^{}]*?\btype: ([\w$]+)/gu;
const EVALUATION_COUNT = '__etStudioDesignEvaluations';

/**
 * Workaround: Angular hashes a component's id without its styles, and its renderer cache is keyed by that id, so a
 * piece with the selector, host and inputs of another got the styles of whichever rendered first (an edit copy beside
 * its merged part, one piece per sketch direction). Each evaluation of a design file gets its own ids.
 */
export const withOwnComponentIds = (code: string) => {
  const types = [...code.matchAll(COMPONENT_TYPE)].map(([, type]) => type);

  if (!types.length) return null;

  return (
    `${code}\n{ const evaluation = (globalThis.${EVALUATION_COUNT} = (globalThis.${EVALUATION_COUNT} ?? 0) + 1);\n` +
    `for (const type of [${types.join(', ')}]) type.ɵcmp.id += \`-d\${evaluation}\`; }\n`
  );
};

export const ownComponentIds = (): Plugin => ({
  name: 'studio-v2-own-component-ids',
  enforce: 'post',
  transform(code, id) {
    if (!id.split('?')[0]?.includes(DESIGN_DIR)) return null;

    const own = withOwnComponentIds(code);

    return own ? { code: own, map: null } : null;
  },
});
