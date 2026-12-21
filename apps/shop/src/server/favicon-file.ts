// Shop favicons: reads the logo's square icon.png from the file storage, so /favicon.png
// (pages/favicon.png.ts) can send it from the shop's own host. Never throws: null means "send the
// mark instead", and a favicon that answers 500 would bring back Google's grey globe.
// `send` is fetch, given from outside only so the tests can pass a fake one.

// A 192 × 192 PNG is 10 to 30 KB. Anything bigger is not our icon
const MAX_BYTES = 100_000;
// A favicon must never hold the shop's server for long
const TIMEOUT_MS = 3_000;

export async function readFaviconFile(
  iconUrl: string,
  send: typeof fetch = fetch,
): Promise<ArrayBuffer | null> {
  let response: Response;
  try {
    response = await send(iconUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // No connection, or the timeout
    return null;
  }
  if (!response.ok) return null;
  // The storage's errors are XML (a missing file is an XML 404). The image job and the worker's
  // backfill both store the icon as exactly image/png
  if (response.headers.get('content-type') !== 'image/png') return null;
  // A size the header already says is too big is refused before the body is read. Without the
  // header (a chunked answer) this is 0, and the check after the read catches it
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_BYTES) return null;
  const bytes = await response.arrayBuffer().catch(() => null);
  if (bytes === null || bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;
  return bytes;
}
