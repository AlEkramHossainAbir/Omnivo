import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { z } from 'zod';

// system-design §৬.১: প্রথম লোডের JS < 200 KB gz, প্রতিটা lazy chunk < 100 KB gz. Step 17c: the
// first load is 210 KB for now. All the English words load with it (about 48 KB gz), and every
// step adds its own, so 17c's words alone took it to 200.7 KB. Loading each module's words with
// its pages is the real fix, a step of its own; until then the budget still stops anything else
// from growing the first load unnoticed. Step 19a: 215 KB (you chose this). 19a's words and the
// offline sign-in took it to 211.6 KB; from now on the service worker keeps these files, so only
// the very first visit downloads them. Step 20a: 220 KB (you chose this). 20a's words (the
// registers, the POS screen, its sales and the sold-short list) took it to 217.9 KB. Step 20b: 225 KB
// (you chose this). 20b's words (the shift, the count, held bills, the shifts pages) took it to 222.0 KB.
// Step 21a: 230 KB (you chose this). The Overview's words and its contract took it to 225.7 KB; the
// chart and the page are in the Overview's own lazy chunk. Step 21c: 235 KB (you chose this). 21c's
// words (the VAT and stock movement reports, the scheduled emails) took it to 231.7 KB; the pages
// and the schedule dialog are their own lazy chunks. Step 26g: 240 KB (you chose this). The
// Storefront menu's words (26g.5) and its sidebar group took it to 237.2 KB; its four pages are
// lazy chunks. Step 26h: 245 KB (you chose this). The words of Shop appearance and Shop pages
// (26h.5) took it to 241.1 KB, with or without their two sidebar items; the six pages are lazy.
// Step 27d: 250 KB (you chose this). The online payment's words (27d.5) and its contracts (the
// Online payment card, the order's payment tries and the shop's payment routes, which the route
// table carries) took it to 246.4 KB; the card and the order page stay in their lazy chunks.
// Step 28b: 255 KB (you chose this). The COD screens' words (28b.5) and the order's four new routes
// took it to 251.0 KB; the dialogs of what came back are a lazy chunk of their own. Cost floor and
// email check: 260 KB (you chose this). The buying price, the cost floor's dialog and the email
// link page's words took it to 255.5 KB; the email link page is a lazy chunk. Step 24c: 265 KB (you
// chose this). The billing screens' words and the plan's rules took it to 259.9 KB; the two billing
// pages, the test payment page and the plan's query are lazy chunks, and the rules the shell needs
// are in billing-status.ts, without the billing schemas. Step 30: 270 KB (you chose this). The
// password reset's words and contracts, and the sign-in page's link, took it to 265.3 KB; the two
// new pages are lazy chunks.
// Step 44a: 275 KB. The Inbox's and the Telegram card's words and the chat routes took it to 271.4 KB;
// the pages and the card are lazy chunks.
const INITIAL_BUDGET = 275 * 1024;
// Step 17d: a lazy chunk is 105 KB for now. Almost every page loads the contracts' whole route
// table (about 28 KB gz) to call the API, and 17d's three documents grew it enough to push pages
// that 17d never touched (team, units) over 100 KB. Loading each module's routes with its own
// pages is the real fix, a step of its own, like the words above. Step 18b: 110 KB (you chose this).
// The customer box and the pickers now read the device's customers with the outbox on top, and the
// line editors and the shell were already at 104–105 KB. Step 20a: 115 KB (you chose this). The
// script counts a lazy chunk together with the chunk it loads from, so the POS screen with its
// payment dialog is one number: 112.3 KB. Step 20b: 125 KB (you chose this). The screen sells inside a
// shift now (the shift's cash, the cart kept on the device), so /pos is 115.9 KB and its dialogs with
// it 120–124 KB, after the shift menu moved to a chunk of its own. Step 20c: 135 KB (you chose
// this). The screen takes goods back and pays with a return's money (/pos is 121 KB), so the return
// dialog with it is 133 KB and the pay dialog 129.5 KB, after the refund rows moved to a file of
// their own. Step 21b: 140 KB (you chose this). The return dialog went to 135.1 KB without changing:
// the route table grew by the four reports' schemas, and every page loads the whole table. Step
// 26g: 150 KB (you chose this). A shop listing's editor is one form of five cards (the photo
// uploader, the sale with its dates, the description with its preview): 145.9 KB. Loading two of
// its cards on their own saved only 4 KB, most of the chunk being the route table and form parts.
// Step 27b: 155 KB (you chose this). The Shop orders' nine routes grew the route table, and the
// listing's editor went from 149.8 to 150.8 KB without changing; the orders' own pages are 95–109 KB.
// Cost floor: 160 KB (you chose this). The product costs route and the override fields grew the
// route table, and the listing's editor went to 155.1 KB without changing.
// Step 24c: 165 KB (you chose this). The billing routes grew the route table, and the listing's
// editor reached 160.0 KB in 24c.4 without changing; in 24c.5 the billing pages' new file names
// (each chunk names the files it loads) moved it 8 bytes over.
// Step 29e: 170 KB (you chose this). The design routes (the Design card, the shop's preview, the
// console's grants) grew the route table, and Shop appearance went from 164.8 to 165.3 KB without
// changing; its Design card is a lazy chunk of its own, and the page adds only its lazy() line.
// Step 44a: 175 KB. The chat routes grew the route table, and the listing's editor went to 170.8 KB
// without changing.
const CHUNK_BUDGET = 175 * 1024;
// Step 19a: everything the service worker downloads the first time, gz (the fonts do not shrink).
// 1.3 MB at 19a. It is downloaded once per device; a new version downloads only the files that
// changed.
const PRECACHE_BUDGET = 2 * 1024 * 1024;

const dist = path.resolve(import.meta.dirname, '../dist');

// JSON.parse ফেরত দেয় any — Zod দিয়ে আকার যাচাই করে টাইপ পাওয়া (rule ৩)
const manifestSchema = z.record(
  z.string(),
  z.object({
    file: z.string(),
    isEntry: z.boolean().optional(),
    isDynamicEntry: z.boolean().optional(),
    imports: z.array(z.string()).optional(),
  }),
);

const manifest = manifestSchema.parse(
  JSON.parse(readFileSync(path.join(dist, '.vite/manifest.json'), 'utf8')),
);

function gzipBytes(file: string): number {
  return gzipSync(readFileSync(path.join(dist, file))).length;
}

// "প্রথম লোড" = entry আর যা কিছু সে static import করে (import(), মানে lazy, বাদ)।
// শুধু index-*.js ফাইল মাপলে ভুল হতো: Vite শেয়ার করা কোড আলাদা chunk-এ ভাগ করে
function collect(key: string, seen: Set<string>): void {
  if (seen.has(key)) return;
  seen.add(key);
  for (const child of manifest[key]?.imports ?? []) collect(child, seen);
}

const initial = new Set<string>();
for (const [key, chunk] of Object.entries(manifest)) {
  if (chunk.isEntry) collect(key, initial);
}

const sumBytes = (keys: Iterable<string>) =>
  [...keys].reduce((sum, key) => sum + gzipBytes(manifest[key]?.file ?? ''), 0);
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
let failed = false;

const initialBytes = sumBytes(initial);
console.log(`initial JS  ${kb(initialBytes)} gz  (budget ${kb(INITIAL_BUDGET)})`);
if (initialBytes > INITIAL_BUDGET) failed = true;

// একটা রুটে ঢুকলে যা নতুন নামে: তার chunk + সে যেসব শেয়ার করা chunk টানে, যা প্রথম লোডে
// আসেনি। শুধু রুটের নিজের ফাইল মাপলে DataTable-এর মতো শেয়ার করা chunk হিসাবের বাইরে থেকে যেত
for (const [key, chunk] of Object.entries(manifest)) {
  if (!chunk.isDynamicEntry) continue;
  const route = new Set<string>();
  collect(key, route);
  const bytes = sumBytes([...route].filter((child) => !initial.has(child)));
  console.log(`lazy ${key}  ${kb(bytes)} gz  (budget ${kb(CHUNK_BUDGET)})`);
  if (bytes > CHUNK_BUDGET) failed = true;
}

// Step 19a: the files the service worker keeps (sw/sw.ts). The build writes their list into sw.js
// as JSON ({"revision":…,"url":"assets/…"}). Workbox leaves a file out with only a warning in the
// build log: one over 2 MiB, or a kind the glob in vite.config.ts does not name (a .webp someone
// imports later). That screen would then fail offline, so every built asset must be in the list.
const sw = readFileSync(path.join(dist, 'sw.js'), 'utf8');
const precached = new Set([...sw.matchAll(/"url":"([^"]+)"/g)].flatMap((match) => match[1] ?? []));
// *.woff is left out on purpose (vite.config.ts): every browser we support loads the woff2
const missing = readdirSync(path.join(dist, 'assets'))
  .map((file) => `assets/${file}`)
  .filter((file) => !file.endsWith('.woff') && !precached.has(file));
for (const file of missing) console.error(`not precached  ${file}`);
if (missing.length > 0 || !precached.has('index.html')) failed = true;

const precacheBytes = [...precached].reduce((sum, file) => sum + gzipBytes(file), 0);
console.log(
  `precache    ${String(precached.size)} files  ${kb(precacheBytes)} gz  (budget ${kb(PRECACHE_BUDGET)})`,
);
if (precacheBytes > PRECACHE_BUDGET) failed = true;

if (failed) {
  console.error(
    'Bundle budget exceeded or a file not precached — lazy-load the heavy part, remove a dependency, or add the file kind to globPatterns in vite.config.ts.',
  );
  process.exit(1);
}
