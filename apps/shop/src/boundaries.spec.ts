import { describe, expect, it } from 'vitest';

// Step 26a: the shop's import rules. They live here and not in .dependency-cruiser.cjs, because
// dependency-cruiser cannot read .astro files, and the pages are .astro files: a rule there would
// pass while a page broke it. Vite's import.meta.glob reads every source file as text.
// Step 26c: .tsx too, for the checkout's React island
const files = import.meta.glob<string>(['./**/*.{ts,tsx,astro}', '!./**/*.spec.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

// The module names in `import x from '...'`, `import '...'` and `export ... from '...'`
const IMPORT = /^\s*(?:import|export)\s(?:[^'"]*\sfrom\s)?['"]([^'"]+)['"]/gm;

function importsOf(source: string, pattern = IMPORT): string[] {
  return [...source.matchAll(pattern)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

// Step 26b: the imports that stay in the built JavaScript. `import type { X } from '...'` is
// removed by the compiler; `import { type X } from '...'` is not (an empty import still runs the
// module), so it counts
const VALUE_IMPORT = /^\s*import\s(?!type\s)(?:[^'"]*\sfrom\s)?['"]([^'"]+)['"]/gm;
const SCRIPT = /<script>([\s\S]*?)<\/script>/g;

describe('shop imports', () => {
  it('reads the source files', () => {
    // A broken glob would find nothing and pass every rule below
    expect(Object.keys(files).length).toBeGreaterThan(10);
  });

  it('reaches the mock only through data/source.ts', () => {
    // A page that imports the mock would stay on fake data when source.ts switches to the API
    const offenders = Object.entries(files)
      .filter(([path]) => !path.startsWith('./data/'))
      .filter(([, source]) => importsOf(source).some((name) => name.includes('/mock/')))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('reaches data/source.ts only from the middleware', () => {
    // Step 26f.5: the source is per request (the shop of the request's host). A page that imported
    // sourceFor() could ask it with another URL than the middleware's, or keep one shop's source in
    // a module variable for the next shop's request. Pages read Astro.locals.source instead
    const offenders = Object.entries(files)
      .filter(([path]) => path !== './middleware.ts')
      .filter(([, source]) => importsOf(source).some((name) => name.endsWith('/data/source')))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('never imports the ERP app or the API', () => {
    // The shop is a public site: their code would bring signed-in screens and server code into it
    const offenders = Object.entries(files)
      .filter(([, source]) =>
        importsOf(source).some((name) => /(^@omnivo\/(app|api)\b)|\/apps\/(app|api)\//.test(name)),
      )
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('reaches src/server only from the API routes, the cookies and the track form from pages', () => {
    // Step 26b: server/ is request handling (Response objects, the contracts, Zod). A component
    // that imported it could pull it into a <script> and ship Zod to every shopper's browser.
    // Step 26c: a page's frontmatter runs only on the server, and /checkout/verify and
    // /order/<no> read the order cookies. They may import server/cookies.ts, which imports
    // nothing, and only that.
    // Step 26e: /track answers its own form's POST (26e.2's server/track.ts), so that one page
    // may import that one module, like an API route. Named page by page, not "any page": a page
    // has <script>s too, and the rule should stay as narrow as what needs it
    // Step 26f.5: the middleware answers /api/* for a host with no shop with problem JSON, like
    // the routes, so it may import server/problem.ts. It runs only on the server.
    // Step 27d: the middleware runs the origin check (server/origin-check.ts), and the gateway's
    // return path is a route outside pages/api/ (it is SHOP_PAYMENT_RETURN_PATH, on /checkout)
    // Step 29c.8: the middleware adds the browser's Cache-Control to a fast-navigation shop's
    // browsing pages (server/browser-cache.ts)
    // Step 29e: the middleware turns a design preview link into its cookie and stops a preview's
    // orders (server/design-preview.ts)
    // Step 29f: the middleware sends a subdomain on to the shop's own domain (server/own-domain.ts)
    // Step 35a: the account's pages answer their own forms, like /track, and the checkout asks who is
    // signed in. Bento's layout reads the sign-in's cookie for its saved items: a layout's
    // frontmatter runs only on the server too
    // 2026-12-20: /favicon.png reads the logo's icon from the storage (server/favicon-file.ts). It is
    // a .ts route with no <script>, so it runs only on the server
    const pageMay = (path: string, name: string) =>
      (path.startsWith('./pages/') && name.endsWith('/server/cookies')) ||
      (path === './designs/bento/Layout.astro' && name.endsWith('/server/cookies')) ||
      (path.startsWith('./pages/account/') && /\/server\/account(-words)?$/.test(name)) ||
      (path === './pages/checkout.astro' && name.endsWith('/server/account')) ||
      (path === './pages/track.astro' && name.endsWith('/server/track')) ||
      (path === './middleware.ts' && name.endsWith('/server/problem')) ||
      (path === './middleware.ts' && name.endsWith('/server/origin-check')) ||
      (path === './middleware.ts' && name.endsWith('/server/browser-cache')) ||
      (path === './middleware.ts' && name.endsWith('/server/design-preview')) ||
      (path === './middleware.ts' && name.endsWith('/server/own-domain')) ||
      (path === './pages/checkout/pay/return.ts' && name.endsWith('/server/payments')) ||
      (path === './pages/favicon.png.ts' && name.endsWith('/server/favicon-file'));
    const offenders = Object.entries(files)
      .filter(([path]) => !path.startsWith('./pages/api/') && !path.startsWith('./server/'))
      .filter(([path, source]) =>
        importsOf(source).some((name) => /(^|\/)server\//.test(name) && !pageMay(path, name)),
      )
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('keeps Zod, React and the translations out of the browser scripts', () => {
    // Step 26b: what runs in the shopper's browser is every <script> in a component and the lib
    // files those scripts import. The contracts bring Zod (25 KB gz), and '@omnivo/i18n' starts
    // i18next with its English words (about 150 KB gz); '@omnivo/i18n/format' is the small part
    // that formats numbers. Their types are free: `import type` leaves nothing behind
    const scripts = Object.entries(files)
      .filter(([path]) => path.endsWith('.astro'))
      .flatMap(([path, source]) =>
        [...source.matchAll(SCRIPT)].map((match) => ({ path, source: match[1] ?? '' })),
      );
    // '../lib/cart' in a component is ./lib/cart.ts here; then the lib files that one imports
    // ('./money'). One level is all the shop has
    const libs = new Set(
      scripts
        .flatMap(({ source }) => importsOf(source, VALUE_IMPORT))
        .flatMap((name) => /\/lib\/([\w-]+)$/.exec(name)?.[1] ?? [])
        .map((name) => `./lib/${name}.ts`),
    );
    for (const lib of [...libs]) {
      for (const name of importsOf(files[lib] ?? '', VALUE_IMPORT)) {
        const sibling = /^\.\/([\w-]+)$/.exec(name)?.[1];
        if (sibling) libs.add(`./lib/${sibling}.ts`);
      }
    }
    // A broken pattern would find nothing to check; cart, quote and money at least
    expect(libs.size).toBeGreaterThanOrEqual(3);

    // Step 26d: '@omnivo/i18n/shop' as well, which imports the main entry and adds the shop's words
    const heavy = /^(zod|react|react-dom|@omnivo\/contracts|@omnivo\/i18n(\/shop)?)$/;
    const offenders = [
      ...scripts,
      ...[...libs].map((path) => ({ path, source: files[path] ?? '' })),
    ]
      .filter(({ source }) => importsOf(source, VALUE_IMPORT).some((name) => heavy.test(name)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  // Step 26c (decision 1): React, Zod and the form library reach the browser only in an island,
  // and only /checkout loads one. The rest of the shop stays plain HTML with small scripts
  const browserHeavy = /^(react|react-dom|zod|react-hook-form|@hookform\/resolvers(\/.*)?)$/;

  it('imports React, Zod and react-hook-form only in src/islands', () => {
    // '@hugeicons/react' is not on the list: an Astro component draws its icons on the server,
    // and nothing of it reaches the browser
    const offenders = Object.entries(files)
      .filter(([path]) => !path.startsWith('./islands/'))
      .filter(([, source]) =>
        importsOf(source, VALUE_IMPORT).some((name) => browserHeavy.test(name)),
      )
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('keeps the translations out of the islands', () => {
    // The page translates the words and passes them as props. `import type` is free; a value
    // import of '@omnivo/i18n' (or lib/locale.ts, which starts it) would put i18next and every
    // English word into the checkout's chunk
    const islands = Object.entries(files).filter(([path]) => path.startsWith('./islands/'));
    expect(islands.length).toBeGreaterThan(0);
    const offenders = islands
      .filter(([, source]) =>
        importsOf(source, VALUE_IMPORT).some(
          (name) => /^@omnivo\/i18n(\/shop)?$/.test(name) || name.endsWith('/lib/locale'),
        ),
      )
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  // Step 29c.6: the checkout's body is drawn per design by a dispatcher (designs/CheckoutBody.astro),
  // so that file names the islands and hydrates the one the shop's design uses. It may, because only
  // the checkout pages draw it (the next rule), so React still reaches no other page
  const checkoutDispatcher = './designs/CheckoutBody.astro';

  it('hydrates islands only on the checkout pages', () => {
    // client:load and the other client:* directives are what send an island's JavaScript to the
    // browser. A product card with one would load React on every page of the shop
    const offenders = Object.entries(files)
      .filter(([path]) => path.endsWith('.astro') && !path.startsWith('./pages/checkout'))
      .filter(([path]) => path !== checkoutDispatcher)
      .filter(([, source]) => /\sclient:(load|idle|visible|media|only)\b/.test(source))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('draws the checkout’s dispatcher only on the checkout pages', () => {
    expect(files[checkoutDispatcher]).toBeDefined();
    const offenders = Object.entries(files)
      .filter(([path]) => !path.startsWith('./pages/checkout'))
      .filter(([, source]) =>
        importsOf(source).some((name) => name.endsWith('/CheckoutBody.astro')),
      )
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
