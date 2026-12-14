import { sep } from 'node:path';
import type { Plugin } from 'vite';
import { MODULE_PREFIX } from './sdk-components.mts';

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;
const COMPONENT_DEFINITION = /^([ \t]*)static ɵcmp = /gmu;
const EVALUATION_COUNT = '__etStudioDesignEvaluations';
const EVALUATION = 'ɵetStudioDesignEvaluation';
/** Studio's view log reads this list to name the design module a component's stylesheet came from. */
export const DESIGN_CLASSES = 'ɵetStudioDesignClasses';

/**
 * Workaround: Angular hashes a component's id from its metadata without its styles, warns NG0912 on a repeat, and keys
 * its renderer cache by that id, so a piece with the selector, host and inputs of another got the styles of whichever
 * rendered first (an edit copy beside its merged part, an SDK sketch beside its merged-v2 copy). Each evaluation of a
 * design file puts its own prototype member into the hash before the definition runs.
 */
export const withOwnComponentIds = (code: string, id = '') => {
  if (!code.match(COMPONENT_DEFINITION)) return null;

  const counted = `const ${EVALUATION} = (globalThis.${EVALUATION_COUNT} = (globalThis.${EVALUATION_COUNT} ?? 0) + 1);\n`;
  const marked = code.replace(
    COMPONENT_DEFINITION,
    (definition, indent: string) =>
      `${indent}static { Object.defineProperty(this.prototype, \`ɵetDesign\${${EVALUATION}}\`, { value: true }); ` +
      `globalThis.${DESIGN_CLASSES}?.push({ type: new WeakRef(this), url: ${JSON.stringify(id)} }); }\n` +
      definition,
  );

  return counted + marked;
};

export const ownComponentIds = (): Plugin => ({
  name: 'studio-v2-own-component-ids',
  enforce: 'post',
  transform(code, id) {
    if (!id.split('?')[0]?.includes(DESIGN_DIR) && !id.startsWith(MODULE_PREFIX)) return null;

    const own = withOwnComponentIds(code, id);

    return own ? { code: own, map: null } : null;
  },
});
