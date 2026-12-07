import { describe, expect, it } from 'vitest';
import { encodePng } from './part-compare';
import { switchEquivalenceLinesOf, switchEquivalenceOf } from './switch-equivalence';

const old = {
  states: {
    rest: { label: 'Save', variant: 'filled' },
    big: { label: 'Save', variant: 'filled', size: 'lg' },
    toggled: { label: 'Grid', variant: 'outline', pressed: true },
    off: { label: 'Save', variant: 'filled', disabled: true },
    ring: { label: 'Cancel', variant: 'outline' },
    tint: { label: 'Filter', variant: 'tonal' },
    odd: { label: 'Delete', variant: 'filled', color: 'danger' },
    busy: { label: 'Save', variant: 'filled', disabled: true, loading: true },
    hover: { label: 'Save', variant: 'filled', interaction: 'hover' },
    plain: 'not props',
  },
};

const switches = {
  variant: ['filled', 'outline', 'tonal'],
  size: ['sm', 'md', 'lg'],
  pressed: [true, false],
  disabled: [true, false],
  loading: [true, false],
  color: ['default', 'error', 'surface'],
};

const converted = {
  states: old.states,
  switches,
  impossible: [{ when: { disabled: true, loading: true }, reason: 'a disabled button cannot load' }],
};

const DEFAULTS: Record<string, unknown> = {
  size: 'md',
  pressed: false,
  disabled: false,
  loading: false,
};

const hashOf = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 16_777_216, 7);

const shooter =
  (options: { ignore?: string }) =>
  async ({
    state,
    sketch,
    compose,
  }: {
    state: string;
    sketch: unknown;
    compose?: Record<string, Record<string, unknown>> | null;
  }) => {
    const own = (old.states as unknown as Record<string, Record<string, unknown>>)[state];
    const props: Record<string, unknown> = {
      ...DEFAULTS,
      ...(!sketch && own?.['variant'] === 'outline' && !('size' in own) ? { size: 'lg' } : {}),
      ...(!sketch && own?.['variant'] === 'tonal' && !('color' in own) ? { color: 'surface' } : {}),
      ...own,
      ...Object.values(compose ?? {})[0],
    };

    if (!sketch && props['color'] === 'danger') props['color'] = 'error';

    if (sketch && options.ignore) delete props[options.ignore as keyof typeof props];

    const colour = hashOf(JSON.stringify(Object.entries(props).sort()));
    const data = Buffer.from([colour >> 16, (colour >> 8) & 255, colour & 255, 255]);

    return { png: encodePng({ width: 1, height: 1, data }) };
  };

const themes = { color: ['danger'], colorTypes: { danger: 'error' } };

const run = (
  overrides: {
    ignore?: string;
    converted?: unknown;
    themes?: { color: string[]; colorTypes: Record<string, string> };
  } = {},
) =>
  switchEquivalenceOf({
    product: 'acme',
    part: 'components/button',
    old,
    converted: overrides.converted ?? converted,
    convertedOn: { target: 'components/button@switches', variant: 'a' },
    pictureOf: shooter({ ignore: overrides.ignore }) as never,
    themes: overrides.themes,
  });

describe('switchEquivalenceOf', () => {
  it('finds the default of each left-out switch and names every state', async () => {
    const results = await run();
    const verdict = (state: string) => results.find((entry) => entry.state === state);

    expect(verdict('rest')).toMatchObject({
      verdict: 'equal',
      inputs: { variant: 'filled', size: 'md', pressed: false, disabled: false, loading: false },
    });
    expect(verdict('rest')).not.toMatchObject({ inputs: { color: expect.anything() } });
    expect(verdict('big')).toMatchObject({ verdict: 'equal', inputs: { size: 'lg' } });
    expect(verdict('toggled')).toMatchObject({ verdict: 'equal', inputs: { variant: 'outline', pressed: true } });
    expect(verdict('hover')).toMatchObject({ verdict: 'equal' });
    expect(results).toHaveLength(Object.keys(old.states).length);
  });

  it('moves a left-out switch to the value that draws the old state when the first default does not', async () => {
    const results = await run();

    expect(results.find((entry) => entry.state === 'ring')).toMatchObject({
      verdict: 'equal',
      inputs: { variant: 'outline', size: 'lg' },
    });
  });

  it('reports a registered colour of no declared type, an impossible case and a non-props state as unmatched', async () => {
    const results = await run({ themes: { color: ['danger'], colorTypes: {} } });

    expect(results.find((entry) => entry.state === 'odd')).toMatchObject({
      verdict: 'unmatched',
      reason: expect.stringContaining('color="danger" is no declared value'),
    });
    expect(results.find((entry) => entry.state === 'busy')).toMatchObject({
      verdict: 'unmatched',
      reason: expect.stringContaining('a disabled button cannot load'),
    });
    expect(results.find((entry) => entry.state === 'plain')).toMatchObject({ verdict: 'unmatched' });
  });

  it('compares a colour that is no registered theme and no declared value as the unset colour', async () => {
    const results = await run({ themes: { color: ['other'], colorTypes: {} } });

    expect(results.find((entry) => entry.state === 'odd')).toMatchObject({ verdict: 'different' });
    expect(results.find((entry) => entry.state === 'odd')).not.toMatchObject({ inputs: { color: expect.anything() } });
  });

  it('draws a state without a colour with no colour input and reports the pixels of a state with one', async () => {
    const results = await run();

    expect(results.find((entry) => entry.state === 'tint')).toMatchObject({ verdict: 'different', pixels: 1 });
    expect(results.find((entry) => entry.state === 'tint')).not.toMatchObject({ inputs: { color: expect.anything() } });
  });

  it('maps a colour that is no declared value to the value of its theme type', async () => {
    const results = await run({ themes });

    expect(results.find((entry) => entry.state === 'odd')).toMatchObject({
      verdict: 'equal',
      inputs: { color: 'error' },
    });
  });

  it('counts the pixels of a case that draws other than the old state', async () => {
    const results = await run({ ignore: 'pressed' });

    expect(results.find((entry) => entry.state === 'toggled')).toMatchObject({ verdict: 'different', pixels: 1 });
  });

  it('is unmatched for a left-out switch no value of which draws like the part without it', async () => {
    const results = await run({ converted: { ...converted, switches: { ...switches, size: ['sm', 'lg'] } } });

    expect(results.find((entry) => entry.state === 'rest')).toMatchObject({
      verdict: 'unmatched',
      reason: expect.stringContaining('size switch draws like the part without it'),
    });
    expect(results.find((entry) => entry.state === 'big')).toMatchObject({ verdict: 'equal' });
  });

  it('prints one line per state and a summary', async () => {
    const lines = switchEquivalenceLinesOf(await run());

    expect(lines).toHaveLength(Object.keys(old.states).length + 1);
    expect(lines.at(-1)).toBe('10 states: 6 equal, 2 different, 2 unmatched');
  });
});
