import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designComponents } from '../design-components.vite.mts';

const environmentOf = (byFile) => {
  const invalidated = [];
  const sent = [];

  return {
    invalidated,
    sent,
    environment: {
      name: 'client',
      moduleGraph: {
        getModulesByFile: (file) => byFile.get(file),
        invalidateModule: (module) => invalidated.push(module),
      },
      hot: { send: (message) => sent.push(message) },
    },
  };
};

test('a changed design helper is invalidated even when the Angular hook emptied the module list', () => {
  const file = '/p/.ethlete/design/produkt/pages/start/layouts-round-1/a/helper.ts';
  const helper = { id: 'helper' };
  const { environment, invalidated, sent } = environmentOf(new Map([[file, new Set([helper])]]));
  const result = designComponents().hotUpdate.handler.call({ environment }, { file, modules: [], timestamp: 5 });
  assert.deepEqual(invalidated, [helper]);
  assert.equal(sent[0].event, 'studio:design-changed');
  assert.deepEqual(result, []);
});

test('the design root of a project switch replaces the old one and is acknowledged', () => {
  const allow = ['/workspace'];
  const config = { server: { fs: { allow } } };
  const messages = [];
  const handlers = [];
  const server = {
    config,
    environments: { client: { config, moduleGraph: { getModulesByFile: () => undefined } } },
    httpServer: { once: () => undefined },
  };
  const onProcess = process.on;
  const send = process.send;
  process.on = (event, handler) => event === 'message' && handlers.push(handler);
  process.send = (message) => messages.push(message);
  try {
    designComponents().configureServer(server);
    handlers[0]({ type: 'studio:design-root', root: '/a' });
    handlers[0]({ type: 'studio:design-root', root: '/b' });
  } finally {
    process.on = onProcess;
    process.send = send;
  }
  assert.deepEqual(allow, ['/workspace', '/b/.ethlete/design']);
  assert.deepEqual(messages, [
    { type: 'studio:design-root-ready', root: '/a' },
    { type: 'studio:design-root-ready', root: '/b' },
  ]);
});
