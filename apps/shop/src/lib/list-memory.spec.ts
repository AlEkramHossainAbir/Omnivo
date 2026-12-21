import { beforeEach, describe, expect, it } from 'vitest';

import {
  forgetList,
  KEEP_CARDS,
  KEEP_LISTS,
  keepMore,
  keptList,
  LIST_MEMORY_KEY,
} from './list-memory';

// sessionStorage's three methods over a Map, so the tests need no browser
class MemoryStore {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

const NEXT = { href: '/c/all?cursor=b', more: '/c/all/more?cursor=b' };

let store: MemoryStore;
beforeEach(() => {
  store = new MemoryStore();
});

describe('keepMore and keptList', () => {
  it('keeps the cards of each "Load more" in order, with the latest next page', () => {
    keepMore(store, '/c/all', ['<li>1</li>', '<li>2</li>'], {
      href: '/c/all?cursor=a',
      more: '/c/all/more?cursor=a',
    });
    keepMore(store, '/c/all', ['<li>3</li>'], NEXT);
    expect(keptList(store, '/c/all')).toEqual({
      cards: ['<li>1</li>', '<li>2</li>', '<li>3</li>'],
      next: NEXT,
    });
  });

  it('keeps each address apart; the search is part of the address', () => {
    keepMore(store, '/c/all', ['<li>a</li>'], NEXT);
    keepMore(store, '/c/all?sort=price_asc', ['<li>b</li>'], null);
    expect(keptList(store, '/c/all')?.cards).toEqual(['<li>a</li>']);
    expect(keptList(store, '/c/all?sort=price_asc')).toEqual({ cards: ['<li>b</li>'], next: null });
    expect(keptList(store, '/c/honey')).toBeNull();
  });

  it('keeps only the last five lists used', () => {
    for (let index = 0; index <= KEEP_LISTS; index += 1) {
      keepMore(store, `/c/list-${String(index)}`, ['<li></li>'], null);
    }
    expect(keptList(store, '/c/list-0')).toBeNull();
    expect(keptList(store, `/c/list-${String(KEEP_LISTS)}`)).not.toBeNull();
    // Using an old list again makes it the newest, so it stays when the next one comes
    keepMore(store, '/c/list-1', ['<li></li>'], null);
    keepMore(store, '/c/list-new', ['<li></li>'], null);
    expect(keptList(store, '/c/list-1')).not.toBeNull();
    expect(keptList(store, '/c/list-2')).toBeNull();
  });

  it('forgets a list grown past the limit rather than cutting it', () => {
    const page = Array.from({ length: 20 }, () => '<li></li>');
    for (let loaded = 0; loaded < KEEP_CARDS; loaded += page.length) {
      keepMore(store, '/c/all', page, NEXT);
    }
    expect(keptList(store, '/c/all')?.cards).toHaveLength(KEEP_CARDS);
    keepMore(store, '/c/all', page, NEXT);
    expect(keptList(store, '/c/all')).toBeNull();
  });

  it('reads nothing from text it did not write', () => {
    store.setItem(LIST_MEMORY_KEY, 'not json');
    expect(keptList(store, '/c/all')).toBeNull();
    store.setItem(
      LIST_MEMORY_KEY,
      JSON.stringify([
        { address: '/c/all', cards: [1, 2], next: null },
        { address: '/c/honey', cards: ['<li></li>'], next: { href: '/c/honey' } },
        { address: '/c/tea', cards: ['<li>tea</li>'], next: null },
      ]),
    );
    expect(keptList(store, '/c/all')).toBeNull();
    expect(keptList(store, '/c/honey')).toBeNull();
    expect(keptList(store, '/c/tea')).toEqual({ cards: ['<li>tea</li>'], next: null });
  });

  it('never throws when the storage refuses', () => {
    const refusing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(() => {
      keepMore(refusing, '/c/all', ['<li></li>'], null);
      forgetList(refusing, '/c/all');
    }).not.toThrow();
    expect(keptList(refusing, '/c/all')).toBeNull();
  });
});

describe('forgetList', () => {
  it('drops one list and leaves the others; the last one empties the storage', () => {
    keepMore(store, '/c/all', ['<li></li>'], null);
    keepMore(store, '/c/tea', ['<li></li>'], null);
    forgetList(store, '/c/all');
    expect(keptList(store, '/c/all')).toBeNull();
    expect(keptList(store, '/c/tea')).not.toBeNull();
    forgetList(store, '/c/tea');
    expect(store.items.has(LIST_MEMORY_KEY)).toBe(false);
  });
});
