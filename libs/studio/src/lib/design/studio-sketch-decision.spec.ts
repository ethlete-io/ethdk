import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { IncomingMessage } from 'http';
import { tmpdir } from 'os';
import { join } from 'path';
import { Readable } from 'stream';
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_DIR, readConfig } from './design-config';
import { sketchDecisionAnswer } from './studio-api';
import { resolveProduct } from './system/resolve-product';
import { newPartAlternativesProblemOf } from './system/sketch/several-variants';
import { createSketch, findSketch, markSketchReady, mergeVariantOf, parseTarget, Sketch } from './system/sketch/sketch';

vi.mock('./typecheck', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./typecheck')>()),
  typecheck: () => ({ kind: 'ok' }),
  typecheckAsync: async () => ({ kind: 'ok' }),
}));

const acme = () => {
  const target = mkdtempSync(join(tmpdir(), 'cli-studio-pick-'));

  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  return target;
};

const productOf = (target: string) =>
  resolveProduct({ target, name: 'acme', config: readConfig(target)?.products?.['acme'] ?? {} });

const opened = (target: string, part: string, variants: string[], merge?: 'override') => {
  const parsed = parseTarget(part);

  if (typeof parsed === 'string') throw new Error(parsed);

  const created = createSketch({ product: productOf(target), sketch: parsed, variants, ...(merge ? { merge } : {}) });

  if (typeof created === 'string') throw new Error(created);

  return created;
};

const reread = (target: string, part: string) => {
  const parsed = parseTarget(part);

  if (typeof parsed === 'string') throw new Error(parsed);

  const found = findSketch({ productDir: join(target, DESIGN_DIR, 'acme'), product: 'acme', sketch: parsed });

  if (!found || typeof found === 'string') throw new Error(`no sketch on ${part}`);

  return found;
};

const ready = (target: string, sketch: Sketch) => {
  const readied = markSketchReady({ checkout: target, sketch });

  if (typeof readied === 'string') throw new Error(readied);

  return readied;
};

const readied = (variants = ['a']) => {
  const target = acme();

  ready(target, opened(target, 'elements/hero', variants));

  return { target, sketchDir: join(target, DESIGN_DIR, 'acme/sketches/elements-hero') };
};

const decide = (target: string, body: Record<string, string>, part = 'elements/hero') =>
  sketchDecisionAnswer({
    target,
    url: new URL(`http://localhost/?product=acme&sketch=${part}`),
    request: Object.assign(Readable.from([JSON.stringify(body)]), {
      method: 'POST',
    }) as unknown as IncomingMessage,
    signal: new AbortController().signal,
  });

const merge = (target: string, variant: string, part = 'elements/hero') =>
  decide(target, { kind: 'merge', variant }, part);

const mergedJson = (target: string) =>
  existsSync(join(target, DESIGN_DIR, 'acme/merged.json'))
    ? (JSON.parse(readFileSync(join(target, DESIGN_DIR, 'acme/merged.json'), 'utf8')) as Record<string, unknown>)
    : {};

describe('the Studio decision route', { timeout: 60_000 }, () => {
  // Rule: a sketch runs Erkunden (round 1, three clearly different directions), then Ausarbeiten, then Mergen.
  it('readies three distinct exploration directions, records a choice without installing files, and readies only its worked direction for merge', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const target = acme();
    const part = 'elements/banner';
    const two = opened(target, 'elements/banner@two', ['a', 'b']);

    expect(newPartAlternativesProblemOf({ product: productOf(target), sketch: two })).toContain('3');

    const explored = opened(target, part, ['a', 'b', 'c']);

    for (const [variant, colour] of [
      ['a', 'red'],
      ['b', 'green'],
      ['c', 'blue'],
    ] as const)
      writeFileSync(join(explored.dir, variant, 'elements/banner/banner.css'), `.acme-banner { color: ${colour}; }\n`);

    expect(newPartAlternativesProblemOf({ product: productOf(target), sketch: reread(target, part) })).toBeNull();

    ready(target, reread(target, part));

    const chosen = await decide(target, { kind: 'direction', variant: 'b' }, part);
    const working = reread(target, part);

    expect(chosen.status).toBe(200);
    expect(working).toMatchObject({ status: 'in progress', direction: { variant: 'b' } });
    expect(existsSync(join(target, DESIGN_DIR, 'acme/elements/banner'))).toBe(false);
    expect(mergedJson(target)).not.toHaveProperty(part);
    expect(newPartAlternativesProblemOf({ product: productOf(target), sketch: working })).toBeNull();

    const worked = ready(target, working);

    expect(Object.keys(worked.readyContent ?? {})).toEqual(['b']);
    expect(mergeVariantOf(worked)).toBe('b');
    expect(await merge(target, 'a', part)).toMatchObject({
      status: 422,
      body: { error: 'elements/banner merges variant b, not a' },
    });
    expect(existsSync(join(target, DESIGN_DIR, 'acme/elements/banner'))).toBe(false);
  });

  // Rule: one click is one merge; every merge is its own click, bottom-up.
  it('merges only the explicitly requested ready sketch; a parent merge leaves its separately managed child sketches alone', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const target = acme();
    const productButton = join(target, DESIGN_DIR, 'acme/components/button/button.css');
    const before = readFileSync(productButton, 'utf8');
    const child = opened(target, 'components/button', ['a'], 'override');

    writeFileSync(join(child.dir, 'a/components/button/button.css'), '.acme-button { color: teal; }\n');
    ready(target, reread(target, 'components/button'));

    const parent = opened(target, 'elements/hero', ['a']);

    cpSync(join(target, DESIGN_DIR, 'acme/components/button'), join(parent.dir, 'a/components/button'), {
      recursive: true,
    });
    writeFileSync(join(parent.dir, 'a/components/button/button.css'), '.acme-button { color: orange; }\n');
    ready(target, reread(target, 'elements/hero'));

    const childBefore = readFileSync(join(child.dir, 'a/components/button/button.css'), 'utf8');

    expect(await merge(target, 'a')).toMatchObject({ status: 200, body: { merged: ['elements/hero'] } });
    expect(readFileSync(productButton, 'utf8')).toBe(before);
    expect(mergedJson(target)).not.toHaveProperty('components/button');
    expect(reread(target, 'components/button').status).toBe('ready');
    expect(readFileSync(join(child.dir, 'a/components/button/button.css'), 'utf8')).toBe(childBefore);

    expect(await merge(target, 'a', 'components/button')).toMatchObject({
      status: 200,
      body: { merged: ['components/button'] },
    });
    expect(readFileSync(productButton, 'utf8')).toContain('teal');
  });

  it('refuses a merge that is refused and leaves no pick behind', async () => {
    const { target, sketchDir } = readied();
    const file = join(sketchDir, 'sketch.json');
    const sketch = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

    writeFileSync(file, JSON.stringify({ ...sketch, baseline: undefined }));

    const before = readFileSync(file, 'utf8');
    const answer = await merge(target, 'a');

    expect(answer.status).toBe(422);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});
