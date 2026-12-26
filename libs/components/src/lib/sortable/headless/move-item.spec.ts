import { describe, expect, it } from 'vitest';
import { moveItem } from './move-item';

describe('moveItem', () => {
  const list = ['a', 'b', 'c', 'd'];

  it('moves an item down and up without changing the list it got', () => {
    expect(moveItem(list, { previousIndex: 0, currentIndex: 2 })).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(list, { previousIndex: 3, currentIndex: 1 })).toEqual(['a', 'd', 'b', 'c']);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps an item that is undefined', () => {
    expect(moveItem([undefined, 1], { previousIndex: 0, currentIndex: 1 })).toEqual([1, undefined]);
  });

  it('clamps the target and ignores an item that is not there', () => {
    expect(moveItem(list, { previousIndex: 1, currentIndex: 99 })).toEqual(['a', 'c', 'd', 'b']);
    expect(moveItem(list, { previousIndex: 1, currentIndex: -5 })).toEqual(['b', 'a', 'c', 'd']);
    expect(moveItem(list, { previousIndex: 7, currentIndex: 0 })).toEqual(list);
  });
});
