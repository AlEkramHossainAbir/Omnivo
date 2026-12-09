import { describe, expect, it } from 'vitest';

import { parseSaved, SAVED_MAX, withoutMissing, withToggled } from './saved';

const A = '0190f1e2-7a1b-7c3d-8e4f-5a6b7c8d9e01';
const B = '0190f1e2-7a1b-7c3d-8e4f-5a6b7c8d9e02';
const C = '0190f1e2-7a1b-7c3d-8e4f-5a6b7c8d9e03';

function id(index: number): string {
  return `lst-${String(index)}`;
}

describe('the saved list in storage', () => {
  it('reads nothing as an empty list', () => {
    expect(parseSaved(null)).toEqual([]);
    expect(parseSaved('not json')).toEqual([]);
    expect(parseSaved('{"a":1}')).toEqual([]);
  });

  it('keeps the good ids of a list with a broken entry, each once', () => {
    expect(parseSaved(JSON.stringify([A, 42, '', 'x'.repeat(65), B, A]))).toEqual([A, B]);
  });

  it('never holds more than the lookup takes', () => {
    const many = Array.from({ length: SAVED_MAX + 5 }, (_, index) => id(index));
    expect(parseSaved(JSON.stringify(many))).toHaveLength(SAVED_MAX);
  });
});

describe('the heart', () => {
  it('saves a listing first, and a second click takes it out', () => {
    const saved = withToggled([A], B);
    expect(saved).toEqual([B, A]);
    expect(withToggled(saved, B)).toEqual([A]);
  });

  it('makes room by dropping the oldest at the limit', () => {
    const full = Array.from({ length: SAVED_MAX }, (_, index) => id(index));
    const saved = withToggled(full, C);
    expect(saved).toHaveLength(SAVED_MAX);
    expect(saved[0]).toBe(C);
    expect(saved).not.toContain(id(SAVED_MAX - 1));
  });
});

describe('after the lookup', () => {
  it('drops what the shop no longer shows, and keeps one saved meanwhile', () => {
    // Asked about A and B; C was saved in another tab while the page waited
    expect(withoutMissing([C, A, B], new Set([A]), [A, B])).toEqual([C, A]);
  });

  it('changes nothing when every one was found', () => {
    const ids = [A, B];
    expect(withoutMissing(ids, new Set([A, B]), ids)).toBe(ids);
  });
});
