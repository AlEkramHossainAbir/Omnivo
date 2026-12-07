import { describe, expect, it } from 'vitest';

import { type ApiAnswer, createAnswerCache } from './answer-cache';

// Lets the background request's answer reach the cache: its `.then` runs on a later turn
function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// A cache on a clock the test moves, and a loader that counts its calls
function setup(maxEntries = 10) {
  let time = 0;
  const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries, now: () => time });
  let loads = 0;
  const load = (answer: ApiAnswer = { status: 200, body: { n: loads + 1 } }) => {
    return () => {
      loads += 1;
      return Promise.resolve(answer);
    };
  };
  return {
    cache,
    load,
    loads: () => loads,
    wait: (ms: number) => {
      time += ms;
    },
  };
}

describe('createAnswerCache', () => {
  it('keeps an answer for 30 seconds, then asks again', async () => {
    const { cache, load, loads, wait } = setup();
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
    wait(29_999);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
    expect(loads()).toBe(1);
    // Step 29c.1: at 30 seconds the read still answers the kept one, and asks in the background
    wait(1);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
    expect(loads()).toBe(2);
    await settle();
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
    expect(loads()).toBe(2);
  });

  it('sends one request for callers that ask at the same time', async () => {
    const { cache, load, loads } = setup();
    const answers = await Promise.all([cache.read('a', load()), cache.read('a', load())]);
    expect(answers[0]).toBe(answers[1]);
    expect(loads()).toBe(1);
  });

  it('keeps a refusal, such as "no such product"', async () => {
    const { cache, load, loads } = setup();
    const missing = { status: 404, body: { code: 'not_found' } };
    await cache.read('a', load(missing));
    expect(await cache.read('a', load())).toEqual(missing);
    expect(loads()).toBe(1);
  });

  it('never keeps a failure', async () => {
    const { cache, load, loads } = setup();
    await cache.read('a', load({ status: 502, body: null }));
    await expect(cache.read('a', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    // The rejected load has been forgotten too: the third read loads again (the second answer of
    // the counting loader, which the rejected one is not)
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
    expect(loads()).toBe(2);
    expect(cache.size).toBe(1);
  });

  it('does not let an old failure remove a newer answer', async () => {
    const { cache, load, wait } = setup();
    let fail: (error: Error) => void = () => undefined;
    const slow = cache.read('a', () => new Promise<ApiAnswer>((_, reject) => (fail = reject)));
    // The slow answer has ended (its 30 seconds are over) before it fails; a new one comes in
    wait(30_000);
    await cache.read('a', load());
    fail(new Error('late'));
    await expect(slow).rejects.toThrow('late');
    expect(cache.size).toBe(1);
  });

  it('drops the oldest answer when it is full', async () => {
    const { cache, load, loads } = setup(2);
    await cache.read('a', load());
    await cache.read('b', load());
    await cache.read('c', load());
    expect(cache.size).toBe(2);
    // b is still kept; a was dropped and loads again
    await cache.read('b', load());
    expect(loads()).toBe(3);
    await cache.read('a', load());
    expect(loads()).toBe(4);
  });
});

// Step 29c.1: fresh for 30 seconds, stale (answered at once, fetched again in the background) up to
// 60, then a read waits
describe('createAnswerCache, stale answers', () => {
  it('answers a stale answer at once and fetches a new one in the background', async () => {
    const { cache, load, wait } = setup();
    await cache.read('a', load());
    wait(45_000);
    // The background request is on the way and never answers here: the read must not wait for it
    let answered = false;
    const stale = cache.read('a', () => new Promise<ApiAnswer>(() => undefined));
    void stale.then(() => (answered = true));
    await settle();
    expect(answered).toBe(true);
    expect(await stale).toEqual({ status: 200, body: { n: 1 } });
  });

  it('starts one background request for many stale reads', async () => {
    const { cache, load, loads, wait } = setup();
    await cache.read('a', load());
    wait(30_000);
    let finish: (answer: ApiAnswer) => void = () => undefined;
    let started = 0;
    const slow = () => {
      started += 1;
      return new Promise<ApiAnswer>((resolve) => (finish = resolve));
    };
    await Promise.all([cache.read('a', slow), cache.read('a', slow), cache.read('a', slow)]);
    expect(started).toBe(1);
    finish({ status: 200, body: { n: 'new' } });
    await settle();
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 'new' } });
    expect(loads()).toBe(1);
  });

  it('counts the new answer as fresh for 30 seconds from when it was asked', async () => {
    const { cache, load, loads, wait } = setup();
    await cache.read('a', load());
    wait(40_000);
    await cache.read('a', load());
    await settle();
    // 29 seconds after the background request: still fresh, no new request
    wait(29_000);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
    expect(loads()).toBe(2);
    // 30 seconds after it: stale, so one more background request
    wait(1_000);
    await cache.read('a', load());
    expect(loads()).toBe(3);
  });

  it('keeps the stale answer when the background request fails, and tries again', async () => {
    const { cache, load, loads, wait } = setup();
    await cache.read('a', load());
    wait(30_000);
    expect(await cache.read('a', load({ status: 503, body: null }))).toEqual({
      status: 200,
      body: { n: 1 },
    });
    await settle();
    expect(await cache.read('a', () => Promise.reject(new Error('down')))).toEqual({
      status: 200,
      body: { n: 1 },
    });
    await settle();
    // Each failure freed the way for the next try: this read starts a third request, which works
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
    await settle();
    expect(loads()).toBe(3);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 3 } });
  });

  it('waits for a new answer after 60 seconds', async () => {
    const { cache, load, loads, wait } = setup();
    await cache.read('a', load());
    wait(60_000);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
    expect(loads()).toBe(2);
  });

  it('never serves a request that is still on the way as stale', async () => {
    const { cache, load, loads, wait } = setup();
    // The first request hangs past its 30 seconds: the next read does not wait for it
    void cache.read('a', () => new Promise<ApiAnswer>(() => undefined));
    wait(30_000);
    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
    expect(loads()).toBe(1);
  });

  it('does not put back a background answer for a key that was dropped meanwhile', async () => {
    const { cache, load, wait } = setup(1);
    await cache.read('a', load());
    wait(30_000);
    let finish: (answer: ApiAnswer) => void = () => undefined;
    await cache.read('a', () => new Promise<ApiAnswer>((resolve) => (finish = resolve)));
    // A second key fills the cache of one, so 'a' is dropped before its new answer comes
    await cache.read('b', load());
    finish({ status: 200, body: { n: 'late' } });
    await settle();
    expect(cache.size).toBe(1);
    expect(await cache.read('b', load())).toEqual({ status: 200, body: { n: 2 } });
  });
});
