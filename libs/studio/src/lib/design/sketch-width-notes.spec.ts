import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { expect, it, vi } from 'vitest';
import { DESIGN_DIR } from './design-config';
import { designSketch } from './sketch-command';
import { sketchesAnswer } from './studio-api';

it('stores notes independently by direction and preset and lists them with the width picks', async () => {
  const checkout = mkdtempSync(join(tmpdir(), 'studio-sketch-width-notes-'));
  const design = join(checkout, DESIGN_DIR);
  const dir = join(design, 'acme', 'sketches', 'pages-dashboard.options');
  const target = 'pages/dashboard@options';
  const date = '2026-01-01T10:00:00.000Z';
  const picks = { phone: { variant: 'b', decidedAt: date }, desktop: { variant: 'a', decidedAt: date } };
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const run = (...argv: string[]) => designSketch({ target: checkout, argv, invocation: 'et design' });
  const list = async () => {
    log.mockClear();
    expect(await run('list', '--json')).toBe(0);
    return JSON.parse(String(log.mock.lastCall?.[0]));
  };
  const note = (variant: string, preset: string, text: string) =>
    run('note', target, variant, text, '--preset', preset, '--by', 'claude-opus-5-5');

  try {
    mkdirSync(join(dir, 'a'), { recursive: true });
    mkdirSync(join(dir, 'b'));
    writeFileSync(
      join(design, 'config.json'),
      JSON.stringify({ products: { acme: { presets: { phone: { width: 390 }, desktop: { width: 1440 } } } } }),
    );
    writeFileSync(
      join(dir, 'sketch.json'),
      JSON.stringify({
        target,
        targets: ['pages/dashboard', 'components/toolbar'],
        status: 'in progress',
        createdAt: date,
        createdBy: { cmd: 'design sketch new pages/dashboard components/toolbar --name options --variants a,b' },
        baseline: {},
        rounds: [{ key: 'r1', title: 'Dashboard', note: 'Explore the layout.' }],
        variantInfo: {
          a: { authors: ['claude-opus-5-5'], round: 'r1', note: 'Inline filters.' },
          b: { authors: ['claude-opus-5-5'], round: 'r1', note: 'Filters in a menu.' },
        },
        widthPicks: picks,
      }),
    );

    const [legacy] = await list();
    expect(legacy.variantInfo.a).not.toHaveProperty('widthNotes');

    expect(await note('a', 'phone', '  Wrap the filters.  '), error.mock.calls.flat().join('\n')).toBe(0);
    expect(await note('a', 'desktop', 'Leave room for another filter.')).toBe(0);
    expect(await note('b', 'phone', 'Keep the menu reachable.')).toBe(0);
    expect(await note('a', 'phone', 'Check the wrapped filters.')).toBe(0);

    const expected = {
      target,
      widthPicks: picks,
      variantInfo: {
        a: {
          note: 'Inline filters.',
          widthNotes: { phone: 'Check the wrapped filters.', desktop: 'Leave room for another filter.' },
        },
        b: { note: 'Filters in a menu.', widthNotes: { phone: 'Keep the menu reachable.' } },
      },
    };
    expect(await list()).toMatchObject([expected]);

    const answer = await sketchesAnswer({
      target: checkout,
      url: new URL('http://localhost/__design/sketches?product=acme&unchanged=no&targets=no'),
      request: { method: 'GET' } as IncomingMessage,
      load: async () => undefined,
    });

    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ sketches: [expected] });
  } finally {
    log.mockRestore();
    error.mockRestore();
    rmSync(checkout, { recursive: true, force: true });
  }
});
