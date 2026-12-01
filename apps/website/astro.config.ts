import node from '@astrojs/node';
import { defineConfig, envField } from 'astro/config';

// Step 23c (decision 1): every page is drawn per request on a Node server, like the shop. The
// pricing section comes from the API's newest release, and the CDN keeps the drawn page for 5
// minutes (src/server/plan-reader.ts), so a busy day still costs the server almost nothing. One
// image serves both stacks: nothing that differs between them is read at build time.
export default defineConfig({
  output: 'server',
  adapter: node({
    // `node dist/server/entry.mjs` is the whole server. It reads HOST and PORT from the environment
    mode: 'standalone',
    // The website takes no form posts today; part 3's preview posts one token (under 1 KB). The
    // default is 1 GB, which would let anyone make the server read a huge body into memory
    bodySizeLimit: 8 * 1024,
  }),
  trailingSlash: 'never',
  build: { format: 'file' },
  vite: {
    // The book's chunk is three.js (about 560 KB, 140 KB gzipped). It loads with a dynamic
    // import after the page's text has painted, never on the page's critical path, so the
    // default 500 KB warning only hides a real one. Anything else this large is still flagged
    build: { chunkSizeWarningLimit: 600 },
  },
  // "secret" is Astro's word for "read when the server runs, never written into the build"
  // (src/server/config.ts). Neither value is a secret in the usual sense, and neither reaches a
  // browser script (context: 'server'): the page writes the app's address into its HTML itself
  env: {
    schema: {
      // Where Sign in, Start free trial, the workspace form and the plans' buttons go. The stack
      // sets https://${APP_HOST}; the default is the app's dev server
      APP_URL: envField.string({
        context: 'server',
        access: 'secret',
        default: 'http://localhost:5173',
      }),
      // The ERP API as the website's server reaches it: http://api:3000 inside the stack, the
      // API's dev server by default. A browser never calls it
      API_URL: envField.string({
        context: 'server',
        access: 'secret',
        default: 'http://localhost:3000',
      }),
    },
  },
});
