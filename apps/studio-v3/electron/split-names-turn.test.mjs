import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { liftSessionOf, namesAgentOf, namesAnswerIn, namesTurnOf } from './split-names-turn.mjs';
import { splitOf } from './split-start-page.mjs';

const card = (name, text) => `<li class="${name}"><h3>${text}</h3><p>${text} it</p></li>`;
const sectionOf = (name, body) => `<section data-section="${name}" data-name="${name}">${body}</section>`;
const listOf = (name) => `<ul>${card(name, `${name} a`)}${card(name, `${name} b`)}</ul>`;
const PAGE = {
  html: sectionOf('one', listOf('tile')) + sectionOf('two', listOf('box')),
  css: '.tile { color: red; } .box { color: blue; }',
};
const ANSWER = { names: { 'components/tile': 'Angebot {neu}', 'elements/one': 'Auswahl' }, same: [] };
const JSON_TEXT = JSON.stringify(ANSWER);

/** A fake agent: `answer(emit, text)` runs on each prompt; `log` holds what it was started with and whether it was stopped. */
const agentWith = (answer) => {
  const log = { stopped: 0 };
  const spawn = ({ cwd, onEvent }) => {
    Object.assign(log, { cwd, files: readdirSync(cwd) });

    return {
      send: (text) => {
        log.prompt = text;
        answer(onEvent);
      },
      stop: () => log.stopped++,
    };
  };

  return { log, spawn };
};
const saying =
  (...texts) =>
  (emit) => {
    for (const [index, text] of texts.entries()) emit({ type: 'text', id: `m${index}`, text });
    emit({ type: 'turn-end', error: null });
  };

test('the names are read out of the text, with words, a code fence or a draft around them', () => {
  for (const text of [
    JSON_TEXT,
    `Here are the names {as asked}:\n\n\`\`\`json\n${JSON.stringify(ANSWER, null, 2)}\n\`\`\`\nDone. }`,
    `First { "names": { "a": "b" } }, better: ${JSON_TEXT}`,
    `{ broken: ${JSON_TEXT}`,
  ])
    assert.deepEqual(namesAnswerIn(text), ANSWER, text);
  for (const text of ['', 'No names.', '{}', '[1]', '{ "names": ', JSON_TEXT.slice(0, -2), '{ "other": 1 }'])
    assert.equal(namesAnswerIn(text), null, text);
});

test('a good answer names the split, asked in an empty folder that is gone after it', async () => {
  const split = splitOf(PAGE);
  const { log, spawn } = agentWith(saying('One moment.', `\`\`\`json\n${JSON_TEXT}\n\`\`\``));
  const { answer, finished, reason } = await namesTurnOf(split, { spawn }).done;
  assert.deepEqual([answer, reason], [ANSWER, null]);
  assert.equal(finished.renamed['elements/one'], 'auswahl');
  assert.equal(log.prompt, split.prompt);
  assert.deepEqual(log.files, []);
  assert.deepEqual([existsSync(log.cwd), log.stopped], [false, 1]);
});

test('no answer: a broken, an empty, a late or a failed one, and a stopped turn', { timeout: 10_000 }, async () => {
  const split = splitOf(PAGE);
  const cases = {
    broken: [saying(JSON_TEXT.slice(0, -5)), /no JSON/u],
    empty: [saying(), /no JSON/u],
    late: [(emit) => void setTimeout(() => saying(JSON_TEXT)(emit), 200), /Zeit/u],
    failed: [(emit) => emit({ type: 'turn-end', error: 'limit reached' }), /limit reached/u],
    gone: [(emit) => emit({ type: 'exit', error: 'exit 1' }), /exit 1/u],
  };
  for (const [name, [answer, expected]] of Object.entries(cases)) {
    const { log, spawn } = agentWith(answer);
    const { finished, reason } = await namesTurnOf(split, { spawn, timeoutMs: 50 }).done;
    assert.equal(finished, null, name);
    assert.match(reason, expected, name);
    assert.deepEqual([existsSync(log.cwd), log.stopped], [false, 1], name);
  }
  const throwing = namesTurnOf(split, {
    spawn: () => {
      throw new Error('no CLI');
    },
  });
  assert.equal((await throwing.done).reason, 'no CLI');

  const early = namesTurnOf(split, agentWith(saying(JSON_TEXT)));
  early.stop();
  assert.equal((await early.done).reason, 'stopped');
  const waiting = agentWith(() => undefined);
  const turn = namesTurnOf(split, waiting);
  while (!waiting.log.prompt) await new Promise((resolve) => setTimeout(resolve, 1));
  turn.stop();
  assert.equal((await turn.done).reason, 'abgebrochen');
});

test('a split with nothing to name asks nobody', async () => {
  const { log, spawn } = agentWith(saying(JSON_TEXT));
  const { finished } = await namesTurnOf(splitOf({ html: '<p>x</p>', css: '' }), { spawn }).done;
  assert.deepEqual([finished, log.cwd], [null, undefined]);
});

test('the CLI is started in the empty folder without tools; one that is not logged in gives no answer', async (t) => {
  const bin = await mkdtemp(join(tmpdir(), 'studio-names-bin-'));
  const path = process.env.PATH;
  t.after(async () => {
    process.env.PATH = path;
    await rm(bin, { recursive: true, force: true });
  });
  const seen = join(bin, 'seen.json');
  await writeFile(
    join(bin, 'claude'),
    `#!${process.execPath}
require('node:fs').writeFileSync(${JSON.stringify(seen)}, JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));
process.stdin.once('data', () => {
  console.log(JSON.stringify({ type: 'assistant', error: 'authentication_failed', message: { id: 'a', content: [{ type: 'text', text: 'Please run /login' }] } }));
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Please run /login' }));
});
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  process.env.PATH = `${bin}${delimiter}${path}`;
  const { finished, reason } = await namesTurnOf(splitOf(PAGE), { spawn: namesAgentOf({ cli: 'claude' }) }).done;
  assert.equal(finished, null);
  assert.match(reason, /nicht angemeldet/u);
  const { cwd, args } = JSON.parse(await readFile(seen, 'utf8'));
  assert.match(cwd, /studio-names-(?!bin)/u);
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(args.includes('--session-id') && !args.includes('--resume') && !args.includes('--add-dir'));
});

test('the lift session resolves a turn at its end and rejects it on a failed turn, an exit or the timeout', async () => {
  let onEvent;
  const sent = [];
  const lift = liftSessionOf(
    (listener) => {
      onEvent = listener;

      return { send: (text) => sent.push(text), stop: () => undefined };
    },
    { timeoutMs: 50 },
  );
  const first = lift.send('eins');
  onEvent({ type: 'turn-end', error: null });
  await first;
  const failed = lift.send('zwei');
  onEvent({ type: 'turn-end', error: 'kaputt' });
  await assert.rejects(failed, /kaputt/u);
  await assert.rejects(lift.send('drei'), /keine Antwort/u);
  onEvent({ type: 'exit', error: 'Der Agent wurde beendet (Code 1).' });
  await assert.rejects(lift.send('vier'), /beendet/u);
  assert.deepEqual(sent, ['eins', 'zwei', 'drei']);
});

test('an answer that leaves out the kind before a key names the same blocks', async () => {
  const split = splitOf({
    html: sectionOf('one', listOf('tile')) + sectionOf('tile', listOf('box')),
    css: PAGE.css,
  });
  const turnOf = (answer) => namesTurnOf(split, { spawn: agentWith(saying(JSON.stringify(answer))).spawn }).done;
  const [input] = split.components.find(({ id }) => id === 'box').inputs;
  const { answer, finished } = await turnOf({
    names: { box: 'Angebot', [`box.${input}`]: 'Ware', one: 'Auswahl', tile: 'Mehrdeutig' },
    same: [],
  });
  assert.deepEqual(answer.names, {
    'components/box': 'Angebot',
    [`components/box.${input}`]: 'Ware',
    'elements/one': 'Auswahl',
    tile: 'Mehrdeutig',
  });
  assert.equal(finished.renamed['components/box'], 'angebot');
  assert.equal(finished.renamed[`components/box.${input}`], 'ware');
  assert.deepEqual((await turnOf({ names: {}, same: [['tile', 'box']] })).answer.same, [['tile', 'components/box']]);
});
