// Step 23c: the website server's two addresses (astro.config.ts declares them). A plain function of
// the values, so the unit tests check the rules without Astro's env module (src/server/site.ts
// reads that one).
export interface WebsiteConfig {
  // The app's address, without a "/" at its end: pages add "/login", "/sign-up?plan=…"
  appUrl: string;
  // The API's address, without a "/" at its end: routes add "/public/v1/…"
  apiUrl: string;
}

// http or https only. A typo such as "api:3000" reads as the scheme "api:" and would fail every
// page with "fetch failed" and nothing to say why; it fails here instead, naming the setting. A
// path is kept (an API behind a proxy at "/api"), and the "/" at its end is dropped
function address(name: string, value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not an address: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must start with http:// or https://, not ${url.protocol}`);
  }
  return url.href.replace(/\/+$/, '');
}

export function websiteConfigOf(appUrl: string, apiUrl: string): WebsiteConfig {
  return { appUrl: address('APP_URL', appUrl), apiUrl: address('API_URL', apiUrl) };
}
