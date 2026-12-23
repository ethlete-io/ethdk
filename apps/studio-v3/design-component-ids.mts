import type { Plugin } from 'vite';
import { isDesignModule } from './design-source-fence.mts';

const COMPONENT_TYPE =
  /(\.ɵɵdefineComponent\(\s*\{\s*type:\s*)([$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*)(?=\s*,)/gu;

export function designComponentIds(): Plugin {
  return {
    name: 'studio-design-component-ids',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      const file = id.split('?')[0] ?? id;
      if (!isDesignModule(file)) return;

      // NG0912: Angular's ID hash leaves styles out and includes the prototype's own property names.
      const marked = code.replace(COMPONENT_TYPE, (_match, prefix: string, type: string) => {
        const version = '(globalThis.__studioDesignVersion = (globalThis.__studioDesignVersion ?? 0) + 1)';
        const mark = `Object.defineProperty(${type}.prototype, '__studioDesignVersion' + ${version}, { value: undefined })`;

        return `${prefix}(${mark}, ${type})`;
      });

      return marked === code ? undefined : marked;
    },
  };
}
