import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { outputTokensOf, stepsOf } from '../e2e/real-run-steps.mjs';

const script = fileURLToPath(new URL('../e2e/real-run.mjs', import.meta.url));

test(
  'real-run.mjs drives the fake agent from the brief through every guided step and the start page pick to fertig and writes summary.md',
  { timeout: 400_000 },
  async (t) => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const dir = await mkdtemp(join(homedir(), '.cache', 'studio-real-run-e2e-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const brief = join(dir, 'brief.txt');
    await writeFile(brief, 'Eine Seite für einen Fußballclub.');
    const out = join(dir, 'out');
    const code = await new Promise((done) => {
      const child = spawn(
        'node',
        [script, '--brief', brief, '--out', out, '--agent', 'fake', '--record', join(dir, 'records')],
        { stdio: 'ignore', env: { ...process.env, FAKE_AGENT_PICTURE_QUESTION: '1' } },
      );
      child.once('exit', done);
    });
    const summary = await readFile(join(out, 'summary.md'), 'utf8');

    assert.equal(code, 0, summary);
    assert.match(summary, /stop reason: fertig/u);
    assert.match(summary, /recorder dir: .*records/u);
    const rows = summary.split('\n').filter((line) => /^\| \d+ \|/u.test(line));
    assert.ok(rows.length >= 2, summary);
    assert.ok(
      rows.some((row) => row.includes('logo Runde 1')),
      summary,
    );
    assert.doesNotMatch(summary, /richtung/iu);
    assert.ok(
      rows.some((row) => row.includes('Fragen (startseite)')),
      summary,
    );
    assert.ok(
      rows.some((row) => /startseite Runde 1/u.test(row)),
      summary,
    );
    assert.ok(
      rows.some((row) => row.includes('Seite Kontakt bauen')),
      summary,
    );
    assert.ok(
      rows.some((row) => row.includes('Seite kontakt Runde 1')),
      summary,
    );
    assert.ok(
      rows.every((row) => /\.png/u.test(row)),
      'every step has a shot',
    );
  },
);

test('a steps file with an unknown step, no position or two selections is refused by its number', () => {
  const refused = (step) => () => stepsOf(JSON.stringify([{ do: 'undo' }, step]));
  assert.throws(refused({ do: 'zoom' }), /step 2 .*"do" is one of/u);
  assert.throws(refused({ do: 'pick', at: 0 }), /step 2 .*"at" is a position/u);
  assert.throws(refused({ do: 'message', text: ' ' }), /step 2 .*"text" is missing/u);
  assert.throws(refused({ do: 'message', text: 'Enger', section: 1, state: 1 }), /step 2 .*exclude/u);
});

test('the output tokens of turns that run side by side add up, also from lines cut in two', () => {
  const chunks = [
    { key: 'a', chunk: '{"type":"result","usage":{"output' },
    { key: 'b', chunk: '{"type":"turn.completed","usage":{"output_tokens":5}}\n' },
    { key: 'a', chunk: '_tokens":40}}\n{"type":"assistant"}\n' },
  ];
  assert.equal(outputTokensOf(chunks), 45);
  assert.equal(outputTokensOf([{ key: 'a', chunk: '{"type":"result"}\n' }]), null);
});
