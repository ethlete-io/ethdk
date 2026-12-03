import { expect, test } from 'claude-code/testing';

const pane = 'codex-runs';
const command = {
  command: pane,
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 100 },
} as const;

test('opens the Codex pane with keyboard focus and Escape dismissal', async ($, on) => {
  const opened: unknown[] = [];
  on('ui.open', { id: pane }, (_$, event) => {
    opened.push(event);
    return { value: { isPlaced: true } };
  });

  await $.command.run(command);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toMatchObject({ focus: true, closeOnEscape: true });
});
