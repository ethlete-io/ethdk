import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CASES, pageTurnOf } from './fixtures/further-studio.mjs';

const script = fileURLToPath(new URL('../e2e/real-run.mjs', import.meta.url));

const FIRST = 'Merk dir meine Wünsche.';
const SECTION = 'Zeig mir das hier in zwei Fassungen.';
const ALONE = 'Das hier bitte enger.';

for (const one of CASES)
  test(`real-run.mjs names a section again and after another one on ${one.id}`, { timeout: 900_000 }, async (t) => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const dir = await mkdtemp(join(homedir(), '.cache', `studio-real-run-place-${one.id}-`));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const [brief, script_, stepsFile] = ['brief.txt', 'script.json', 'steps.json'].map((name) => join(dir, name));
    const [page] = one.pages;
    const wishes = one.pages.map(({ wish }) => ({ text: wish, met: false }));
    const entries = [
      { when: FIRST, say: 'Gemerkt.', files: { 'start/brief.json': JSON.stringify({ idea: 'x', wishes }) } },
      pageTurnOf(page),
      { when: ALONE, say: 'Gut.', files: {} },
      { when: SECTION, say: 'Gut.', files: {} },
    ];
    const steps = [
      { do: 'message', text: FIRST },
      { do: 'wish', at: 1 },
      { do: 'pick', at: 1 },
      { do: 'message', text: ALONE, section: 2 },
      { do: 'message', text: ALONE, section: 2 },
      { do: 'message', text: SECTION, section: 1 },
      { do: 'message', text: ALONE, section: 2 },
    ];
    await writeFile(brief, 'Eine Seite für uns.');
    await writeFile(script_, JSON.stringify(entries));
    await writeFile(stepsFile, JSON.stringify(steps));
    const out = join(dir, 'out');
    const code = await new Promise((done) => {
      const child = spawn(
        'node',
        [script, '--brief', brief, '--out', out, '--steps', stepsFile, '--record', join(dir, 'records')],
        { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, FAKE_AGENT_SCRIPT: script_ } },
      );
      child.once('exit', done);
    });
    const summary = await readFile(join(out, 'summary.md'), 'utf8');
    assert.equal(code, 0, summary);
    const records = JSON.parse(await readFile(join(out, 'steps.json'), 'utf8'));
    const contexts = records.slice(3, 7).map(({ done }) => done.split('Im Kontext: ')[1]);
    assert.equal(contexts[0], contexts[1], 'the section named again');
    assert.equal(contexts[0], contexts[3], 'the section after another one');
    assert.notEqual(contexts[2], contexts[0]);
  });
