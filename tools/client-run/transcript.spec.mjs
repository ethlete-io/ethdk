import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { designCommandOf, designExitIsOwn, leftRefusalsOf, readTranscript, suspectOf } from './transcript.mjs';

const excerpt = readFileSync(join(import.meta.dirname, 'fixtures/transcript-excerpt.jsonl'), 'utf8');

describe('designCommandOf', () => {
  it('names the design subcommand however the cli is called', () => {
    assert.equal(designCommandOf('$ET design sketch ready components/title-card --product tomflix'), 'sketch ready');
    assert.equal(
      designCommandOf('cd x; node node_modules/@ethlete/cli/src/index.js design check --product t'),
      'check',
    );
    assert.equal(designCommandOf('npx et design shot components/title-card --states'), 'shot');
    assert.equal(designCommandOf('ls design'), null);
  });
});

describe('readTranscript', () => {
  it('reads the design calls and the last message of a real run', () => {
    const transcript = readTranscript(excerpt);

    assert.deepEqual(
      transcript.calls.map((call) => [call.key, call.failed]),
      [
        ['sketch list', false],
        ['sketch ready', false],
      ],
    );
    assert.match(transcript.result.text, /^Der Sketch der Titelkarte ist fertig/);
  });

  it('does not read help text that mentions a refusal as a failed call', () => {
    const [list] = readTranscript(excerpt).calls;

    assert.match(list.output, /refuses/);
    assert.equal(list.failed, false);
  });
});

describe('leftRefusalsOf', () => {
  const failing = (text, id) =>
    text
      .replaceAll('2>&1 | tail -8; $ET design inbox 2>&1 | tail -3; git status --short | head', '')
      .replace(new RegExp(`("tool_use_id":"${id}"[^}]*"is_error":)false`), '$1true');

  it('keeps a failed call that no later call of the same command passed', () => {
    const transcript = readTranscript(excerpt);
    const ready = transcript.calls[1];
    const left = leftRefusalsOf(readTranscript(failing(excerpt, ready.id)));

    assert.deepEqual(
      left.map((call) => call.key),
      ['sketch ready'],
    );
  });

  it('drops nothing from a run whose calls all passed', () => {
    assert.deepEqual(leftRefusalsOf(readTranscript(excerpt)), []);
  });
});

describe('leftRefusalsOf, a call cut off by the run', () => {
  it('does not count a call whose agent was stopped as a refusal (run 1642)', () => {
    const transcript = readTranscript(
      readFileSync(join(import.meta.dirname, 'fixtures/transcript-1642-cut-off-call.jsonl'), 'utf8'),
    );

    assert.equal(transcript.calls.length, 1);
    assert.deepEqual(leftRefusalsOf(transcript), []);
  });
});

describe('a cut-off design call without a pipe', () => {
  it('counts as failed, and the interrupted-call handling keeps it out of the refusals', () => {
    const transcript = readTranscript(
      readFileSync(join(import.meta.dirname, 'fixtures/transcript-1642-interrupted-design.jsonl'), 'utf8'),
    );
    const [call] = transcript.calls;

    assert.equal(call.exitIsOwn, true);
    assert.equal(call.failed, true);
    assert.equal(call.interrupted, true);
    assert.deepEqual(leftRefusalsOf(transcript), []);
  });
});

describe('a design command inside a longer Bash call', () => {
  const read = (name) => readTranscript(readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8'));

  it('does not count the exit code of the python that read its output (run 1454)', () => {
    const transcript = read('transcript-1454-piped-design.jsonl');

    assert.deepEqual(
      transcript.calls.map((call) => [call.key, call.failed]),
      [['system', false]],
    );
    assert.deepEqual(leftRefusalsOf(transcript), []);
  });

  it('keeps a design command that ends the call refused, and suspects its own output (run 1447)', () => {
    const [refused] = leftRefusalsOf(read('transcript-1447-lint-refused.jsonl'));

    assert.equal(refused.key, 'lint');
    assert.doesNotMatch(suspectOf(refused), /^\.\.\..*\|/);
    assert.match(suspectOf(refused), /ACCENT|CLASS|lint|colors/i);
  });
});

describe('designExitIsOwn', () => {
  it('is the design command only when nothing takes its result', () => {
    assert.equal(designExitIsOwn('cd x; $ET design sketch ready a/b'), true);
    assert.equal(designExitIsOwn('node cli/src/index.js design lint f.css && echo OK'), true);
    assert.equal(designExitIsOwn('cat a; node cli/src/index.js design system --json | python3 -c "x"'), false);
    assert.equal(designExitIsOwn('$ET design check 2>&1 | tail -30'), false);
    assert.equal(designExitIsOwn('$ET design check || true'), false);
  });
});
