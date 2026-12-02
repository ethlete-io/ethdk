import { describe, expect, it } from 'vitest';
import { pageSlotsOf } from './page-slots';

describe('pageSlotsOf', () => {
  it('gives a spare page only while one is free and nobody waits for one', async () => {
    const slots = pageSlotsOf(2);
    const giveBack = slots.spare();

    expect(giveBack).not.toBeNull();

    let release = () => undefined as void;
    const held = slots.run(() => new Promise<void>((resolve) => (release = resolve)));

    expect(slots.spare()).toBeNull();

    const waiting = slots.run(async () => 'ran');

    giveBack?.();
    giveBack?.();

    expect(await waiting).toBe('ran');

    release();
    await held;

    expect(slots.spare()).not.toBeNull();
  });
});
