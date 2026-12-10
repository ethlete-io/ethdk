import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colourBoardOf, contrastOf, scaleBoardOf } from '../src/app/foundation-board.mts';

test('contrast of black on white is 21, of a hsl grey on itself 1', () => {
  assert.equal(contrastOf('0 0 0', '255 255 255'), 21);
  assert.equal(contrastOf('0 0% 50%', '128 128 128'), 1);
  assert.equal(contrastOf('red', '0 0 0'), null);
});

test('a colour board pairs each surface with its text roles and each accent as fill and as text', () => {
  const board = colourBoardOf({
    surfaceThemes: [
      {
        name: 'paper',
        background: '255 255 255',
        color: '0 0 0',
        colorMuted: '118 118 118',
        colorSubtle: '200 200 200',
      },
    ],
    colorThemes: [
      {
        name: 'accent',
        primary: { color: { default: '82 217 193' }, onColor: { default: '16 17 18' } },
      },
    ],
  });

  assert.deepEqual(
    board.surfaces[0]?.pairs.map(({ label, ratio }) => [label, ratio]),
    [
      ['Text', 21],
      ['Text gedämpft', 4.5],
      ['Text dezent', 1.7],
    ],
  );
  assert.equal(board.accents[0]?.fill.background, 'rgb(82 217 193)');
  assert.deepEqual(
    board.accents[0]?.asText.map(({ label, text }) => [label, text]),
    [['paper', 'rgb(82 217 193)']],
  );
});

test('a scale board measures spacing bars and radius steps against the root font size', () => {
  const board = scaleBoardOf({ '--et-spacing': '0.4rem', '--et-radius-sm': '4px', '--et-radius-full': '9999px' }, 10);

  assert.deepEqual(
    board.spacing?.bars.slice(0, 2).map(({ factor, length, px }) => [factor, length, px]),
    [
      [1, 'calc(0.4rem * 1)', '4px'],
      [2, 'calc(0.4rem * 2)', '8px'],
    ],
  );
  assert.deepEqual(
    board.radius.map(({ step, px }) => [step, px]),
    [
      ['sm', '4px'],
      ['full', '9999px'],
    ],
  );
  assert.equal(scaleBoardOf({}, 10).spacing, null);
});
