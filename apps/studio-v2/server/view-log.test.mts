import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { appendViewLog, designPlaceOf, entriesOf, formatViewLog, readViewLog, viewLogFileOf } from './view-log.mts';

test('the view log sits beside the design folder, next to the step times', () => {
  assert.equal(viewLogFileOf('/p/.ethlete/design'), '/p/.ethlete/logs/studio-view.jsonl');
});

test('names the part and direction of sketch, merged and SDK files', () => {
  assert.deepEqual(designPlaceOf('/p/.ethlete/design/tomflix/sketches/pages-start/a/direction.component.ts?t=1'), {
    part: 'tomflix/pages/start',
    direction: 'a',
  });
  assert.deepEqual(designPlaceOf('/p/.ethlete/design/tomflix/foundations/logo/direction.component.ts'), {
    part: 'tomflix/foundations/logo',
    direction: 'merged',
  });
  assert.deepEqual(designPlaceOf('/s/.ethlete/design/sdk/merged-v2/components/button/direction.component.ts'), {
    part: 'sdk/components/button',
    direction: 'merged',
  });
  assert.equal(designPlaceOf('/p/src/main.ts'), null);
});

test('reads back only the last minutes and prints a foreign sheet with its origin', () => {
  const dir = mkdtempSync(join(tmpdir(), 'view-log-'));
  const file = join(dir, 'logs', 'studio-view.jsonl');
  const now = Date.parse('2026-12-11T18:00:00Z');

  try {
    appendViewLog(file, [
      { at: now - 10 * 60_000, kind: 'view', key: 'tomflix/pages-start', view: null },
      { at: now - 60_000, kind: 'view', key: 'tomflix:foundations/logo', view: null },
      {
        at: now - 59_000,
        kind: 'styles',
        view: 'tomflix:foundations/logo',
        other: 7,
        sheets: [
          {
            origin: 'tomflix/sketches/pages-start/a/direction.component.ts',
            ids: ['ng-c1'],
            selectors: '.word .o',
            foreign: true,
          },
        ],
      },
    ]);
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 3);

    const lines = formatViewLog(readViewLog(file, 5, now));

    assert.equal(lines.length, 3);
    assert.match(lines[0] ?? '', / view {4}tomflix:foundations\/logo$/u);
    assert.match(lines[1] ?? '', /1 design sheets, 7 other \(in tomflix:foundations\/logo\)/u);
    assert.equal(
      lines[2],
      '           FOREIGN tomflix/sketches/pages-start/a/direction.component.ts [ng-c1]  .word .o',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('keeps a long task with its view and the click before it', () => {
  const at = Date.parse('2026-12-13T18:00:00Z');
  const entries = entriesOf({
    events: [
      {
        at,
        kind: 'longtask',
        view: 'tomflix/components-poster-card',
        duration: 2204,
        lastClick: at - 300,
        clicked: 'button "Mergen"',
      },
    ],
  });

  assert.equal(entries.length, 1);
  assert.match(
    formatViewLog(entries)[0] ?? '',
    / long {4}2204 ms, 300 ms after click on button "Mergen" \(in tomflix\/components-poster-card\)$/u,
  );
});
