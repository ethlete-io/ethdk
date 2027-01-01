import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { faultBagOf } from './fault-bag.mjs';
import { startTrace } from './fault-trace.mjs';

test('a part that fails is named, the sentence and the rest are saved; a dropped fault leaves nothing', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-fault-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const product = join(dir, 'laden');
  await mkdir(join(product, 'node_modules'), { recursive: true });
  await writeFile(join(product, 'page.html'), 'Huila');
  const root = join(dir, 'faults');
  const bag = faultBagOf({ root });
  const asked = {
    facts: {
      where: async () => ({ page: 'start' }),
      commit: async () => {
        throw new Error('no git');
      },
    },
    pictures: { window: async () => Buffer.from('png'), prototype: () => Promise.reject(new Error('no picture')) },
    product,
  };

  await bag.keep(await bag.press(asked), 'Der Knopf fehlt');
  await bag.settled();
  const [id] = await readdir(root);
  const { text, where, missing } = JSON.parse(await readFile(join(root, id, 'fault.json'), 'utf8'));
  assert.deepEqual([text, where], ['Der Knopf fehlt', { page: 'start' }]);
  assert.deepEqual(missing, { commit: 'no git', prototype: 'no picture' });
  assert.deepEqual((await readdir(join(root, id))).sort(), ['fault.json', 'laden', 'window.png']);
  assert.deepEqual(await readdir(join(root, id, 'laden')), ['page.html']);

  await bag.drop(await bag.press(asked));
  assert.deepEqual(await readdir(root), [id]);
});

test('a trace that fails is named; the sentence written before the recording and the rest are saved', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-fault-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bag = faultBagOf({ root: dir });
  const id = await bag.begin({ text: 'Es ruckelt', trace: { start: 'then' } });
  const facts = { trace: () => Promise.reject(new Error('the trace ended')), where: async () => ({ page: 'start' }) };

  await bag.press({ facts }, { id });
  await bag.settled();
  const { text, trace, where, missing } = JSON.parse(await readFile(join(dir, id, 'fault.json'), 'utf8'));
  assert.deepEqual([text, trace, where], ['Es ruckelt', { start: 'then' }, { page: 'start' }]);
  assert.deepEqual(missing, { trace: 'the trace ended' });
});

test('a full trace buffer asks once to end the recording, and the trace is written whole', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-trace-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const session = new EventEmitter();
  const chunks = ['one', 'two'];
  const say = (method, params) => session.emit('message', {}, method, params);
  Object.assign(session, {
    attach: () => undefined,
    isAttached: () => false,
    sendCommand: async (method, params) => {
      if (method === 'Tracing.start') assert.equal(params.traceConfig.recordMode, 'recordUntilFull');
      if (method === 'Tracing.end') say('Tracing.tracingComplete', { stream: '1' });
      if (method === 'IO.read') return { data: chunks.shift(), eof: !chunks.length };
    },
  });
  let asked = 0;
  const stop = await startTrace({ debugger: session }, () => asked++);

  for (const percentFull of [0.5, 0.95, 1]) say('Tracing.bufferUsage', { percentFull });
  assert.equal(asked, 1);
  await stop(join(dir, 'trace.json.gz'));
  assert.equal(await readFile(join(dir, 'trace.json.gz'), 'utf8'), 'onetwo');
});
