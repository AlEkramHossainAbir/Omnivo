// Step 26f.5 (decision 24): the shop's server keeps the API's answers for a short time. The API
// says no-store, because a cache in front of it would key an answer by its address and could hand
// one shop's page to another. This cache is inside the shop's server and keys every answer by the
// shop's host too, so it cannot.
// Step 29c.1 (fast navigation, layer C): an answer has two ages. While it is fresh (30 seconds) it
// is used as it is. While it is stale (up to 60 seconds) it is still used at once, and one request
// in the background fetches a new one. So a page that anyone opened in the last minute never waits
// for the API, and the ERP's "Changes show in the shop within a minute" still holds.

// What is kept: the status and the body as JSON, before the contract's parse. The client parses
// each time it reads, so one cache holds every route's answer without a cast to each one's type
export interface ApiAnswer {
  status: number;
  body: unknown;
}

export interface AnswerCache {
  // The kept answer for this key, or the one `load` fetches. Callers that ask for the same key
  // while it is on the way share the one request
  read(key: string, load: () => Promise<ApiAnswer>): Promise<ApiAnswer>;
  readonly size: number;
}

interface Entry {
  // Until then the answer is used as it is
  freshUntil: number;
  // Until then a stale answer is still used while a new one is fetched; after it, a read waits
  keptUntil: number;
  answer: Promise<ApiAnswer>;
  // True once the answer arrived and is one to keep. A request still on the way is never served
  // stale: if it hangs past freshUntil, the next read starts a new one (as before 29c)
  ready: boolean;
  // True while a background request for this key is on the way, so many stale reads start one
  refreshing: boolean;
}

export function createAnswerCache({
  freshMs,
  keptMs,
  maxEntries,
  now = () => Date.now(),
}: {
  freshMs: number;
  // At least freshMs. Equal to it turns the stale answers off (the cache before 29c)
  keptMs: number;
  maxEntries: number;
  // For the tests, which move time
  now?: () => number;
}): AnswerCache {
  // A Map keeps the order keys went in, so its first key is the oldest. Dropping that one when the
  // map is full is enough here: every entry ends after keptMs anyway
  const entries = new Map<string, Entry>();

  // Deleted before the set, so the key moves to the end of the order (the newest)
  function put(key: string, entry: Entry) {
    entries.delete(key);
    entries.set(key, entry);
    // The map's size is the only thing that grows with traffic. A crawler walking every filter of
    // every shop makes new keys all day; without the limit they would fill the memory
    for (const oldest of entries.keys()) {
      if (entries.size <= maxEntries) break;
      entries.delete(oldest);
    }
  }

  // Only the entry that failed: a newer one for the same key (asked after this one ended) stays
  function forget(key: string, entry: Entry) {
    if (entries.get(key) === entry) entries.delete(key);
  }

  // A read that waits: nothing kept, the kept answer is past keptUntil, or still on the way
  function start(key: string, load: () => Promise<ApiAnswer>, at: number): Entry {
    const entry: Entry = {
      freshUntil: at + freshMs,
      keptUntil: at + keptMs,
      answer: load(),
      ready: false,
      refreshing: false,
    };
    put(key, entry);
    // A failure is never kept: no answer at all (the API down, a timeout) or a 5xx. The next page
    // asks again instead of showing the error for 30 seconds. A 4xx is an answer ("no such
    // product") and is kept like a 200, so a wrong link asked again and again costs one request.
    // `void`: the caller awaits the same promise and handles its rejection; this branch only
    // tidies up, and its own rejection handler stops an "unhandled rejection"
    void entry.answer.then(
      (answer) => {
        if (answer.status >= 500) forget(key, entry);
        else entry.ready = true;
      },
      () => {
        forget(key, entry);
      },
    );
    return entry;
  }

  // Step 29c.1: the background request for a stale entry. Its ages count from when it was asked
  // (`at`), like start's, so no answer is ever served more than keptMs after it was fetched
  function refresh(key: string, stale: Entry, load: () => Promise<ApiAnswer>, at: number) {
    stale.refreshing = true;
    void load().then(
      (answer) => {
        // A 5xx is not an answer: the stale one stays until its keptUntil, and the next stale read
        // tries again. Never more than one request at a time, so an API that is down gets at most
        // one request per read, never a burst
        if (answer.status >= 500) {
          stale.refreshing = false;
          return;
        }
        // The stale entry was dropped (the map was full) or replaced while this was on the way:
        // the newer entry wins, and this answer is not put back
        if (entries.get(key) !== stale) return;
        put(key, {
          freshUntil: at + freshMs,
          keptUntil: at + keptMs,
          answer: Promise.resolve(answer),
          ready: true,
          refreshing: false,
        });
      },
      () => {
        stale.refreshing = false;
      },
    );
  }

  return {
    read(key, load) {
      const at = now();
      const kept = entries.get(key);
      if (kept !== undefined) {
        if (kept.freshUntil > at) return kept.answer;
        if (kept.ready && kept.keptUntil > at) {
          if (!kept.refreshing) refresh(key, kept, load, at);
          return kept.answer;
        }
      }
      return start(key, load, at).answer;
    },
    get size() {
      return entries.size;
    },
  };
}
