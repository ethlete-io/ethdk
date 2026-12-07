import { describe, expect, it } from 'vitest';
import { switchCombinationsOf } from './switch-combinations';

describe('switchCombinationsOf', () => {
  it('lists every combination of the switch values', () => {
    const { cases, impossible, problems } = switchCombinationsOf({
      switches: { variant: ['filled', 'outline'], size: ['sm', 'md', 'lg'], loading: [false, true] },
    });

    expect(cases).toHaveLength(12);
    expect(cases[0]).toEqual({ variant: 'filled', size: 'sm', loading: false });
    expect(cases.at(-1)).toEqual({ variant: 'outline', size: 'lg', loading: true });
    expect(impossible).toEqual([]);
    expect(problems).toEqual([]);
  });

  it('moves a combination an impossible entry matches out of the cases, with its reason', () => {
    const { cases, impossible } = switchCombinationsOf({
      switches: { variant: ['filled', 'transparent'], loading: [false, true], disabled: [false, true] },
      impossible: [{ when: { loading: true, disabled: true }, reason: 'a loading button is never disabled' }],
    });

    expect(cases).toHaveLength(6);
    expect(cases.some((combination) => combination['loading'] && combination['disabled'])).toBe(false);
    expect(impossible).toEqual([
      { case: { variant: 'filled', loading: true, disabled: true }, reason: 'a loading button is never disabled' },
      { case: { variant: 'transparent', loading: true, disabled: true }, reason: 'a loading button is never disabled' },
    ]);
  });

  it('reports an impossible entry that names no switch, an unknown value or no reason', () => {
    const { problems } = switchCombinationsOf({
      switches: { size: ['sm', 'md'] },
      impossible: [
        { when: { colour: 'danger' }, reason: 'colour comes from the theme' },
        { when: { size: 'xl' }, reason: 'no such size' },
        { when: { size: 'sm' }, reason: ' ' },
        { when: {}, reason: 'empty' },
      ],
    });

    expect(problems).toEqual([
      'impossible[0] names "colour", which is no switch of the part',
      'impossible[1] sets "size" to "xl", which is no value of that switch',
      'impossible[2] gives no reason',
      'impossible[3] names no switch',
    ]);
  });

  it('draws one case for a part without switches', () => {
    expect(switchCombinationsOf({}).cases).toEqual([{}]);
  });
});
