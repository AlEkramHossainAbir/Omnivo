// Step 29f: what the worker needs from Cloudflare for SaaS, for a shop on its own domain
// (docs/step-29-storefront-designs.en.md § 15). Two adapters: CloudflareSaas (the real API) and
// FakeHostnames (DOMAINS_MODE=fake, G8), chosen by create-hostnames.ts. Like the couriers'
// adapters (shipping/courier.ts), the rest of the code never sees Cloudflare's own shapes: only
// the four states below.
//
// Errors: a method resolves with Cloudflare's answer about the domain, and throws only when the
// call itself went wrong (no answer, 429, 5xx, a refused token). A throw is never the domain's
// fault, so the job tries again later and the domain keeps its status; a wrong token shows in the
// worker's log, never as a red card in every shop.

// Where a domain stands at Cloudflare:
// - active: the CNAME points at us and the certificate is issued. The shop answers on it
// - pending: still waiting (the CNAME is not there yet, or the certificate is being issued).
//   detail: Cloudflare's own words about what it waits for, when it said any
// - refused: Cloudflare will not serve it (blocked, or it belongs to another Cloudflare account)
// - gone: it was there and is not any more (the CNAME moved away, or it was deleted)
export type HostnameState =
  | { kind: 'active' }
  | { kind: 'pending'; detail: string | null }
  | { kind: 'refused'; detail: string | null }
  | { kind: 'gone'; detail: string | null };

// One custom hostname at Cloudflare. id is Cloudflare's own (storefront_domains.cf_hostname_id)
export interface CustomHostname {
  id: string;
  hostname: string;
  state: HostnameState;
}

// What a create ends with. refused: Cloudflare said no to the name itself (another account has it,
// it is not a name it takes); its words go on the card
export type CreateAnswer =
  { kind: 'made'; hostname: CustomHostname } | { kind: 'refused'; detail: string };

export interface CustomHostnames {
  // Make the custom hostname, with a certificate checked over HTTP through the CNAME (G3: the
  // owner adds no TXT record)
  create(hostname: string): Promise<CreateAnswer>;
  // The one with this name, or null. The worker asks this before it makes one: a create whose
  // answer was lost (a timeout after Cloudflare made it) must not make a second, and a name taken
  // over from another workspace (G10) still has the old one there
  find(hostname: string): Promise<CustomHostname | null>;
  // By Cloudflare's id. null when it is not there any more
  get(id: string): Promise<CustomHostname | null>;
  // Delete it. One that is not there any more is not an error: the work is done
  remove(id: string): Promise<void>;
}

// Cloudflare's words are kept on the row and shown on the card: short, one line
export function detailOf(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  const line = text.replace(/\s+/g, ' ').trim();
  if (line === '') return null;
  return line.length > 300 ? `${line.slice(0, 299)}…` : line;
}
