import { firstValueFrom } from 'rxjs';
import { MERGE_LABELS } from '../i18n/sketches-labels';
import { SketchPickRequest, sketchPickOutcome$ } from './sketch-pick';

const REQUEST: SketchPickRequest = {
  address: { port: 4402, product: 'web', sketch: 'components/card' },
  variant: 'a',
};

const answering = (status: number, body: unknown) => {
  const bodies: unknown[] = [];

  vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body ?? '{}')));

    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });

  return bodies;
};

describe('sketchPickOutcome$', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the merge and answers merged', async () => {
    const bodies = answering(200, { merged: ['components/card'] });

    expect(await firstValueFrom(sketchPickOutcome$(REQUEST))).toEqual({ merged: true, error: null });
    expect(bodies).toEqual([{ kind: 'merge', variant: 'a' }]);
  });

  it.each([
    {
      kind: 'stale baseline',
      status: 422,
      body: { error: 'stale', changed: ['components/card'], rebase: 'design sketch rebase' },
      error: MERGE_LABELS.needsRebase(['components/card']),
    },
    {
      kind: 'failed check',
      status: 422,
      body: {
        error: 'the check failed after the merge',
        reason: 'check-failed',
        findings: ['INLINE-SVG components/title-bar/shared/chrome.ts: draws an <svg> inline'],
      },
      error:
        'the check failed after the merge\nINLINE-SVG components/title-bar/shared/chrome.ts: draws an <svg> inline',
    },
    { kind: 'server failure', status: 500, body: { error: 'boom' }, error: 'boom' },
  ])('names a $kind refusal and answers not merged', async ({ status, body, error }) => {
    answering(status, body);

    expect(await firstValueFrom(sketchPickOutcome$(REQUEST))).toEqual({ merged: false, error });
  });
});
