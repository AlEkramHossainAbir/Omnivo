import { describe, expect, it } from 'vitest';

import { readFaviconFile } from './favicon-file';

const URL_OF_ICON = 'https://files.omnivosoft.com/omnivo/storefront/1/icon.png';

// A fetch that always gives this answer
function answering(response: Response): typeof fetch {
  return async () => response;
}

describe('readFaviconFile', () => {
  it('gives the bytes of a PNG', async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const bytes = await readFaviconFile(
      URL_OF_ICON,
      answering(new Response(png, { headers: { 'content-type': 'image/png' } })),
    );
    expect(bytes === null ? null : new Uint8Array(bytes)).toEqual(png);
  });

  it('gives null for a missing file', async () => {
    const answer = new Response('<Error><Code>NoSuchKey</Code></Error>', {
      status: 404,
      headers: { 'content-type': 'application/xml' },
    });
    expect(await readFaviconFile(URL_OF_ICON, answering(answer))).toBeNull();
  });

  it('gives null for an answer that is not a PNG', async () => {
    const answer = new Response('<Error/>', { headers: { 'content-type': 'application/xml' } });
    expect(await readFaviconFile(URL_OF_ICON, answering(answer))).toBeNull();
  });

  it('gives null for a file the header says is too big', async () => {
    const answer = new Response('x', {
      headers: { 'content-type': 'image/png', 'content-length': '200000' },
    });
    expect(await readFaviconFile(URL_OF_ICON, answering(answer))).toBeNull();
  });

  it('gives null for a file too big with no size in the header', async () => {
    const answer = new Response(new Uint8Array(100_001), {
      headers: { 'content-type': 'image/png' },
    });
    expect(await readFaviconFile(URL_OF_ICON, answering(answer))).toBeNull();
  });

  it('gives null when the storage does not answer', async () => {
    const failing: typeof fetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await readFaviconFile(URL_OF_ICON, failing)).toBeNull();
  });
});
