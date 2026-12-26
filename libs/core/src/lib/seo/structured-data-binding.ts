import { DOCUMENT, isPlatformServer } from '@angular/common';
import { CSP_NONCE, inject, PLATFORM_ID, signal } from '@angular/core';
import { injectRenderer } from '../providers';
import { MaybeSignal } from '../signals';
import { defineRootProvider, defineStaticRootProvider, toInjectFn, toProvideFn } from '../utils';
import { applyHeadBinding } from './head-binding';
import * as JsonLD from './json-ld';

export type StructuredDataConfig = {
  /**
   * Where to place the JSON-LD script tag.
   * - 'head': Traditional placement, loaded before body content
   * - 'body': Google recommended, better for performance
   *
   * Note: You can also use the `StructuredDataComponent` to place structured data
   * directly within your component templates.
   *
   * @default 'body'
   */
  placement: 'head' | 'body';
};

const STRUCTURED_DATA_CONFIG_DEF = /* @__PURE__ */ defineStaticRootProvider<StructuredDataConfig>(
  {
    placement: 'body',
  },
  { name: 'Structured Data Config' },
);

export const provideStructuredDataConfig = /* @__PURE__ */ toProvideFn(STRUCTURED_DATA_CONFIG_DEF);
export const injectStructuredDataConfig = /* @__PURE__ */ toInjectFn(STRUCTURED_DATA_CONFIG_DEF);

const SERVER_SCRIPT_ATTRIBUTE = 'data-et-server-structured-data';

type StructuredData = JsonLD.WithContext<JsonLD.Thing> | JsonLD.Graph;

const structuredDataKind = (data: StructuredData) => ('@type' in data ? String(data['@type']) : '@graph');

const STRUCTURED_DATA_STORE_DEF = /* @__PURE__ */ defineRootProvider(
  () => {
    const document = inject(DOCUMENT);
    const renderer = injectRenderer();
    const config = injectStructuredDataConfig();
    const nonce = inject(CSP_NONCE, { optional: true });
    const isServer = isPlatformServer(inject(PLATFORM_ID));
    const scripts = signal<Map<symbol, HTMLScriptElement>>(new Map());
    const serverScripts = new Set(
      isServer ? [] : document.querySelectorAll<HTMLScriptElement>(`script[${SERVER_SCRIPT_ATTRIBUTE}]`),
    );

    const getTargetElement = (): HTMLElement => {
      return config.placement === 'head' ? document.head : document.body;
    };

    const takeServerScript = (kind: string, json: string) => {
      const sameKind = Array.from(serverScripts).filter(
        (script) => script.getAttribute(SERVER_SCRIPT_ATTRIBUTE) === kind,
      );
      const match = sameKind.find((script) => script.textContent === json) ?? sameKind[0];

      if (match) serverScripts.delete(match);

      return match;
    };

    const addStructuredData = (id: symbol, data: StructuredData) => {
      const json = JSON.stringify(data).replace(/</g, '\\u003C');
      const kind = structuredDataKind(data);

      scripts.update((scriptMap) => {
        const newScripts = new Map(scriptMap);

        const oldScript = newScripts.get(id) ?? takeServerScript(kind, json);
        if (oldScript && oldScript.parentNode) {
          renderer.removeChild(oldScript.parentNode, oldScript);
        }

        const script = renderer.createElement('script');

        renderer.setAttributes(script, { type: 'application/ld+json' });
        if (nonce) renderer.setAttribute(script, 'nonce', nonce);
        if (isServer) renderer.setAttribute(script, SERVER_SCRIPT_ATTRIBUTE, kind);
        renderer.setTextContent(script, json);

        const target = getTargetElement();
        renderer.appendChild(target, script);

        newScripts.set(id, script);
        return newScripts;
      });
    };

    const removeStructuredData = (id: symbol) => {
      scripts.update((scriptMap) => {
        const newScripts = new Map(scriptMap);
        const script = newScripts.get(id);

        if (script && script.parentNode) {
          renderer.removeChild(script.parentNode, script);

          newScripts.delete(id);
        }

        return newScripts;
      });
    };

    return { addStructuredData, removeStructuredData };
  },
  { name: 'Structured Data Store' },
);

export const provideStructuredDataStore = /* @__PURE__ */ toProvideFn(STRUCTURED_DATA_STORE_DEF);
export const injectStructuredDataStore = /* @__PURE__ */ toInjectFn(STRUCTURED_DATA_STORE_DEF);

export const applyStructuredDataBinding = (
  binding: MaybeSignal<JsonLD.WithContext<JsonLD.Thing> | JsonLD.Graph | null | undefined>,
) => {
  const store = injectStructuredDataStore();
  const scriptId = Symbol('structured-data');

  applyHeadBinding(
    binding,
    (data) => store.addStructuredData(scriptId, data),
    () => store.removeStructuredData(scriptId),
  );
};
