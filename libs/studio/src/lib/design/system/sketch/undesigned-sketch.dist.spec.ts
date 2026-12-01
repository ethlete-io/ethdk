import { resolve } from 'path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readConfig } from '../../design-config';
import { resolveProduct } from '../resolve-product';
import { shootBuiltState } from './undesigned-sketch';

const REPO = resolve(__dirname, '../../../../../../..');
const DESIGN_SAMPLE = { author: 'human', initials: 'H', text: 'design sample' };

describe('shootBuiltState on the committed Studio comment-row (B1064)', () => {
  let shot: Awaited<ReturnType<typeof shootBuiltState>>;

  beforeAll(async () => {
    const entry = readConfig(REPO)?.products?.['studio'];

    if (!entry) throw new Error(`${REPO} has no studio product`);

    shot = await shootBuiltState({
      target: REPO,
      product: resolveProduct({ target: REPO, name: 'studio', config: entry }),
      part: 'components/comment-row',
      state: 'pinned',
      props: DESIGN_SAMPLE,
      branch: '@if (pinned())',
    });
  }, 600_000);

  it('drives the built look from the inputs of a comment row in the live app', () => {
    expect(typeof shot === 'string' || Buffer.isBuffer(shot) ? shot : shot.props).toEqual(
      expect.objectContaining({
        thread: expect.objectContaining({ id: expect.any(String), author: expect.any(String) }),
        selected: false,
      }),
    );
  });

  it('draws the built look at the first width the part declares', () => {
    const picture = typeof shot === 'string' ? null : Buffer.isBuffer(shot) ? shot : shot.picture;

    expect(picture?.readUInt32BE(16)).toBe(320);
  });
});
