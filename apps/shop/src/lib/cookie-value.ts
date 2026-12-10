// Step 29d.7: one cookie's value from a Cookie header ("a=1; b=2"), decoded, or null. The server
// passes the request's header, a browser script document.cookie: the same format. Its own file, with
// no imports, so a page, a component and a browser script may all use it (server/cookies.ts is the
// server's, and src/boundaries.spec.ts keeps components out of src/server)
export function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (cookieHeader === null) return null;
  for (const part of cookieHeader.split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        // A broken % escape: not a value this shop wrote
        return null;
      }
    }
  }
  return null;
}
