import { hkdfSync, randomBytes } from 'node:crypto';

import { PAYMENT_GATEWAY_MODES, WORKSPACE_CLEANUP_MODES } from '@omnivo/contracts';
import { z } from 'zod';

import type { GatewayAccount } from './payments/gateway.js';
import { WEBSITE_PRICING_PATHS } from './website/website-purge-job.js';

// Both processes (API and worker) read the same .env, but each checks only what it uses. So the
// worker never holds the JWT secret, and the API never holds the SMTP password.
const sharedEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Step 41 (U10): the unused-workspace cleanup. off: nothing; dry_run: nothing either, the
  // console's Cleanup page shows what would happen; live: the warnings and the deletes. Left out:
  // off in every environment, production too, so nothing is deleted until someone wrote live on
  // purpose. Both processes read it: the worker runs the job, the API shows the mode on the page
  WORKSPACE_CLEANUP_MODE: z.enum(WORKSPACE_CLEANUP_MODES).optional(),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  APP_ORIGIN: z.url(),
});

// S3-এর মতো storage: dev-এ MinIO (docker-compose), production-এ Cloudflare R2 (system-design §৩.৭).
// Both processes use it from step 11: the API for uploads and downloads, the worker to store the
// report files it writes.
const storageEnvSchema = z.object({
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().min(3).default('omnivo'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});

// Step 27d: online payment. Both processes use it: the API opens payment pages and asks the
// gateway about payments, and the worker's sweep asks it before it deletes an unpaid online order.
const paymentEnvSchema = z.object({
  // Which gateway the API talks to. fake: the shop's own fake page (SHOP_FAKE_GATEWAY_PATH), for
  // development, CI and the tests; it pays nothing and is refused in production (paymentConfig).
  // Left out: sslcommerz in production, fake everywhere else
  PAYMENT_GATEWAY: z.enum(['fake', 'sslcommerz']).optional(),
  // The key that seals each shop's gateway password in the database (decision 4): 32 random bytes,
  // base64 (openssl rand -base64 32). Its own secret, not derived from JWT_SECRET: changing the JWT
  // secret signs everyone out, and must not also make every saved password unreadable. Left out:
  // the Payment card cannot save a password (storefront_gateway_key_missing), and nothing else in
  // the API changes, so a server that takes no online payments needs no key
  CREDENTIALS_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, {
      message: 'CREDENTIALS_KEY must be 32 bytes in base64 (openssl rand -base64 32)',
    })
    .optional(),
  // Step 24b: Omnivo's own SSLCommerz store, where the workspaces pay for their plan (not a shop's
  // store: those are sealed in the database, one per tenant). All three or none: without them the
  // pay routes answer billing_payments_off (503) and nothing else changes, so a stack whose .env
  // has no store yet runs as before. compose.yml passes an unset name as "", which counts as unset
  BILLING_STORE_ID: z.preprocess(emptyAsUnset, z.string().min(1).max(100).optional()),
  BILLING_STORE_PASSWORD: z.preprocess(emptyAsUnset, z.string().min(1).max(200).optional()),
  BILLING_STORE_MODE: z.preprocess(emptyAsUnset, z.enum(PAYMENT_GATEWAY_MODES).optional()),
});

// An env line written as NAME= (or a compose ${NAME:-}) is "", which means "not set" here
function emptyAsUnset(value: unknown): unknown {
  return value === '' ? undefined : value;
}

// Step 28a: couriers. Both processes use it: the API books a manual parcel and answers the
// courier's webhook and "Test connection", and the worker books an API parcel and polls.
const shippingEnvSchema = z.object({
  // Which couriers the API talks to (decision 6). fake: an answer in the courier's shapes from
  // this process itself (shipping/fake-courier.ts), for development, CI and the tests; it books
  // nothing and is refused in production. live: each provider's own API (Steadfast). Left out:
  // live in production, fake everywhere else, like PAYMENT_GATEWAY
  COURIER_MODE: z.enum(['fake', 'live']).optional(),
});

// Step 44a: the chat inbox. fake: chat/fake-chat.ts, for development, CI and the tests. live:
// Telegram's own API. Left out: live in production, fake everywhere else, like COURIER_MODE. Both
// processes read it: the API connects a bot, and the worker sends the messages
const chatEnvSchema = z.object({ CHAT_MODE: z.enum(['fake', 'live']).optional() });

// Step 44b: the AI that answers a shop's chats. The worker asks it; the API only wants to know
// whether there is one, for the Telegram card
const assistantEnvSchema = z.object({
  // fake: assistant/fake-assistant.ts, which thinks nothing. Left out: live in production, fake
  // everywhere else, like CHAT_MODE
  ASSISTANT_MODE: z.enum(['fake', 'live']).optional(),
  // Anthropic's key. Left out in live: this stack has no AI, and nothing else changes
  ANTHROPIC_API_KEY: z.string().min(20).optional(),
  // The exact names only: a typo here must stop the process, not every answer
  ASSISTANT_MODEL: z
    .enum(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'])
    .default('claude-haiku-5-5'),
});
export type AssistantModel = z.output<typeof assistantEnvSchema>['ASSISTANT_MODEL'];

// Step 44b: how a shop's address and its photos are written. Only the API needed them until now;
// the worker places a chat's order with the API's own code
const shopEnvSchema = z.object({
  // Step 26f: the domain every shop's address ends with. A shop's subdomain is put before it:
  // "acme" + "localhost" = acme.localhost (dev), "acme" + "omnivo.shop" = acme.omnivo.shop. One
  // DNS name, lower case, no port and no dot at either end
  SHOP_BASE_DOMAIN: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/)
    .default('localhost'),
  // Step 26f: the public address of the storage's storefront/ folder's parent, as a shopper's
  // browser reaches it. Left out: the storage's own address and bucket (S3_ENDPOINT/S3_BUCKET),
  // which is right for MinIO in dev and on staging. Cloudflare R2 serves public files from another
  // address than its API, so production sets it
  STOREFRONT_MEDIA_URL: z.url().optional(),
  // Step 26g: the port in a shop's own address, which the Storefront screens link to ("View
  // shop"). In dev the shop's server has its own port (apps/shop runs on 4321); behind a proxy the
  // address has none. Left out: 4321 outside production, none in production
  SHOP_PUBLIC_PORT: z.coerce.number().int().min(1).max(65535).optional(),
});

// Step 29f: a shop on its own domain (docs/step-29-storefront-designs.en.md § 15, decisions G3 and
// G8). Both processes read it, through one function (domainsConfig), so the two never disagree: the
// API says on the card whether own domains work here and which name the CNAME points at, and the
// worker asks Cloudflare for SaaS to make and check each domain
const domainsEnvSchema = z.object({
  // fake: an answer in Cloudflare's shapes from this process itself (domains/fake-hostnames.ts),
  // for development, CI and the tests; it makes nothing at Cloudflare and is refused in
  // production. live: Cloudflare's API. Left out: live in production, fake everywhere else, like
  // COURIER_MODE
  DOMAINS_MODE: z.enum(['fake', 'live']).optional(),
  // The zone the shops' fallback origin lives in (omnivosoft.com). Step 23c's website purge uses
  // the same zone, so it is one name for both
  CLOUDFLARE_ZONE_ID: z
    .string()
    .regex(/^[0-9a-f]{32}$/, {
      message: 'CLOUDFLARE_ZONE_ID is 32 hex digits (the zone overview)',
    })
    .optional(),
  // A token that may edit that zone's custom hostnames ("SSL and Certificates: Edit"). Its own
  // token, never the purge token: each one can do only its own job, so a leaked purge token can't
  // add a domain to the zone
  CLOUDFLARE_SAAS_TOKEN: z.string().min(20).optional(),
  // The name every shop's CNAME points at (shop.omnivosoft.com, production's SHOP_HOST): the zone's
  // fallback origin, whose own DNS record goes to the tunnel. One DNS name, lower case, no port and
  // no dot at either end, like SHOP_BASE_DOMAIN
  SHOP_FALLBACK_ORIGIN: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/)
    .optional(),
});

// process.env-এর সব মান string | undefined — এখানে একবার যাচাই করে টাইপ-নিরাপদ Config বানানো
const envSchema = sharedEnvSchema
  .extend(storageEnvSchema.shape)
  .extend(paymentEnvSchema.shape)
  .extend(shippingEnvSchema.shape)
  .extend(chatEnvSchema.shape)
  .extend(assistantEnvSchema.shape)
  .extend(shopEnvSchema.shape)
  .extend(domainsEnvSchema.shape)
  .extend({
    PORT: z.coerce.number().int().positive().default(3000),
    API_BASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    JWT_SECRET: z.string().min(32),
    // "true" only when a proxy you run (Caddy on staging) is the one thing that can reach the API.
    // Fastify then takes the client's address from X-Forwarded-For, so the audit log records the
    // person's IP, not the proxy's. Left off, a client could write any IP into that header.
    TRUST_PROXY: z.stringbool().default(false),
    // Step 27a: the key the shop's server sends in X-Shop-Key on the order routes (27a's decision
    // 13); the shop's own SHOP_API_KEY has the same value. Long and random, like the JWT secret
    // (openssl rand -base64 32). Left out: the order routes answer 401 to everyone, so a shop with
    // no key set can show its pages but take no orders, and nothing else in the API changes
    STOREFRONT_SHOP_KEY: z.string().min(32).optional(),
    // Step 34a: "true" once the shops' SMS reach real phones (a provider behind the worker's
    // SmsSender). Until then the SMS go to Mailpit, so no shop may newly pick the SMS code for its
    // Cash on Delivery orders: no shopper would ever get one. Left out: true outside production,
    // where Mailpit is where a developer reads the code, and false in production
    SHOP_SMS_LIVE: z.stringbool().optional(),
    // Step 23b: the Admin console's own address (apps/admin), e.g. https://admin.omnivosoft.com.
    // CORS lets it call the API, and the staff sign-in routes answer only a request from it
    // (decision 5). Left out: the console's sign-in answers admin_console_off, and nothing else
    // in the API changes, so a stack whose .env has no console yet runs as before
    ADMIN_ORIGIN: z.url().optional(),
  });

const workerEnvSchema = sharedEnvSchema
  .extend(storageEnvSchema.shape)
  .extend(paymentEnvSchema.shape)
  .extend(shippingEnvSchema.shape)
  .extend(chatEnvSchema.shape)
  .extend(assistantEnvSchema.shape)
  .extend(shopEnvSchema.shape)
  .extend(domainsEnvSchema.shape)
  .extend({
    // The relay's own database role (omnivo_worker): it may read every tenant's outbox rows, and
    // nothing else. The jobs themselves use DATABASE_URL (omnivo_app) with a tenant context.
    WORKER_DATABASE_URL: z.url(),
    // ইমেইল: dev-এ docker-compose-এর Mailpit (smtp://localhost:1025, সব চিঠি http://localhost:8025-এ),
    // production-এ আসল SMTP (smtps://user:pass@host:465)। পাসওয়ার্ড URL-এর ভেতরেই — একটাই secret
    // Production uses Resend: smtps://resend:<API key>@smtp.resend.com:465 (docs/email-resend.en.md).
    // A password with + / = or @ in it must be percent-encoded, or the URL is read wrong
    SMTP_URL: z.url(),
    MAIL_FROM: z.string().min(3).default('Omnivo <no-reply@omnivo.app>'),
    // Where the SMS go until a real SMS provider is chosen: a mail server that keeps them (Mailpit),
    // never the real one. MailSmsSender writes each SMS as an email to <phone>@sms.invalid, which a
    // real provider refuses or bounces, and bounces count against the account (Resend and SES block
    // an account that bounces too much, and then the invitations stop too). Left out: SMTP_URL,
    // outside production only (smsConfig)
    SMS_SMTP_URL: z.url().optional(),
    // Step 23c: clearing the CDN's copy of the website's pricing page after a release (decision
    // 3). SITE_ORIGIN is the website's public address (https://omnivosoft.com); the zone
    // (CLOUDFLARE_ZONE_ID, with the domains' names above since 29f) and a token that may only
    // purge that zone's cache come from Cloudflare. The token turns it on, and then SITE_ORIGIN
    // and the zone are needed too. Without it (development, CI, a stack whose .env has no token
    // yet) the job does nothing and the CDN's 5 minutes do the work
    SITE_ORIGIN: z.url().optional(),
    CLOUDFLARE_PURGE_TOKEN: z.string().min(20).optional(),
  });

const DAY = 24 * 60 * 60;

function storageConfig(e: z.output<typeof storageEnvSchema> & { NODE_ENV: string }) {
  return {
    endpoint: e.S3_ENDPOINT,
    region: e.S3_REGION,
    bucket: e.S3_BUCKET,
    accessKeyId: e.S3_ACCESS_KEY_ID,
    secretAccessKey: e.S3_SECRET_ACCESS_KEY,
    // dev আর test-এ bucket না থাকলে API নিজে বানায়; production-এ bucket IaC-র কাজ (ধাপ ২৫),
    // সেখানে API-র bucket বানানোর অধিকারই থাকবে না
    createBucket: e.NODE_ENV !== 'production',
  };
}

export type StorageConfig = ReturnType<typeof storageConfig>;

// Step 27d: the gateway and the sealing key, for the API and the worker alike. The key's version is
// 1 for now: a second key (a key change) gets 2, and each sealed password says which one sealed it
// (storefront_payment_gateways.key_version)
function paymentConfig(e: z.output<typeof paymentEnvSchema> & { NODE_ENV: string }) {
  const production = e.NODE_ENV === 'production';
  const gateway = e.PAYMENT_GATEWAY ?? (production ? 'sslcommerz' : 'fake');
  // The fake gateway says "paid" to any val_id that names an amount: on a live shop that would be
  // goods for nothing. Refused here, before the API takes a single request
  if (production && gateway === 'fake') {
    throw new Error(
      'Invalid environment — PAYMENT_GATEWAY=fake pays nothing for real, so production cannot use it.',
    );
  }
  return {
    gateway,
    // Step 24b: the account every subscription payment is made with; null = paying is off
    billingStore: billingStoreOf(e),
    credentialsKey:
      e.CREDENTIALS_KEY === undefined
        ? null
        : { version: 1, key: Buffer.from(e.CREDENTIALS_KEY, 'base64') },
  };
}

export type PaymentsConfig = ReturnType<typeof paymentConfig>;

// Step 24b: Omnivo's store as a gateway account, or null when none is set. Two of the three is a
// typo in .env, and it would only show as "payments are off" on the Plan and billing page: the
// process refuses to start instead, and says which name is missing
function billingStoreOf(e: z.output<typeof paymentEnvSchema>): GatewayAccount | null {
  const {
    BILLING_STORE_ID: storeId,
    BILLING_STORE_PASSWORD: password,
    BILLING_STORE_MODE: mode,
  } = e;
  if (storeId === undefined && password === undefined && mode === undefined) return null;
  if (storeId === undefined || password === undefined || mode === undefined) {
    const missing = [
      storeId === undefined && 'BILLING_STORE_ID',
      password === undefined && 'BILLING_STORE_PASSWORD',
      mode === undefined && 'BILLING_STORE_MODE',
    ].filter((name) => name !== false);
    throw new Error(
      `Invalid environment — Omnivo's store needs BILLING_STORE_ID, BILLING_STORE_PASSWORD and BILLING_STORE_MODE together. Missing: ${missing.join(', ')}.`,
    );
  }
  return { provider: 'sslcommerz', mode, storeId, password };
}

// Step 28a: the couriers' mode and the key that seals each courier account's keys. The key is the
// payment gateway's CREDENTIALS_KEY (decision 7): one secret that seals what the tenants typed,
// with the table in each seal's context (payments/credentials.ts), so a key sealed for a courier
// never opens as a gateway password
function shippingConfig(
  e: z.output<typeof shippingEnvSchema> & { NODE_ENV: string },
  payments: PaymentsConfig,
) {
  const production = e.NODE_ENV === 'production';
  const mode = e.COURIER_MODE ?? (production ? 'live' : 'fake');
  // The fake courier "books" every parcel without telling anyone: on a live shop the order would
  // say Booked and no rider would ever come. Refused before the API takes a request
  if (production && mode === 'fake') {
    throw new Error(
      'Invalid environment — COURIER_MODE=fake books nothing for real, so production cannot use it.',
    );
  }
  return { mode, credentialsKey: payments.credentialsKey };
}

export type ShippingConfig = ReturnType<typeof shippingConfig>;

// Step 44a: the chat's mode, and CREDENTIALS_KEY for the bots' tokens (sealed for 'chat_channels')
function chatConfig(
  e: z.output<typeof chatEnvSchema> & { NODE_ENV: string },
  payments: PaymentsConfig,
) {
  const production = e.NODE_ENV === 'production';
  const mode = e.CHAT_MODE ?? (production ? 'live' : 'fake');
  // The fake says "sent" and sends nothing: on a live shop every customer would wait for good
  if (production && mode === 'fake') {
    throw new Error(
      'Invalid environment — CHAT_MODE=fake sends nothing for real, so production cannot use it.',
    );
  }
  return { mode, credentialsKey: payments.credentialsKey };
}

export type ChatConfig = ReturnType<typeof chatConfig>;

// The SMS's mail server (SMS_SMTP_URL above). In development and the tests SMTP_URL is Mailpit, so
// the SMS go there too. Production must name it: there SMTP_URL may be the real email service, and
// a guess would send every phone code to it. Refused before the worker takes a job
function smsConfig(e: z.output<typeof workerEnvSchema>) {
  if (e.NODE_ENV === 'production' && e.SMS_SMTP_URL === undefined) {
    throw new Error(
      'Invalid environment — set SMS_SMTP_URL (Mailpit, smtp://mail:1025). Production must not send the SMS to SMTP_URL, the real email service.',
    );
  }
  return { mailUrl: e.SMS_SMTP_URL ?? e.SMTP_URL };
}

// Step 23c: what the worker's website job clears, or null when it clears nothing. The purge token
// switches it on. compose.yml always gives the worker SITE_ORIGIN (it is built from SITE_HOST),
// so SITE_ORIGIN alone means "no Cloudflare here", not a typo. Since 29f the zone alone is not one
// either: it may be there for the shops' own domains (domainsConfig). The token without the zone
// or SITE_ORIGIN is a typo in .env, and a typo here would only show as prices that take 5 minutes
// to change: the worker refuses to start instead, and says which name is missing
function websitePurgeConfig(e: z.output<typeof workerEnvSchema>) {
  const { SITE_ORIGIN: site, CLOUDFLARE_ZONE_ID: zoneId, CLOUDFLARE_PURGE_TOKEN: token } = e;
  if (token === undefined) return null;
  if (site === undefined || zoneId === undefined) {
    const missing = [
      site === undefined && 'SITE_ORIGIN',
      zoneId === undefined && 'CLOUDFLARE_ZONE_ID',
    ].filter((name) => name !== false);
    throw new Error(
      `Invalid environment — the website's purge needs SITE_ORIGIN, CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN together. Missing: ${missing.join(', ')}.`,
    );
  }
  // Whole addresses, as Cloudflare's purge by URL wants them. new URL(…).origin drops a path or a
  // "/" at the end, so "https://omnivosoft.com/" in .env still clears https://omnivosoft.com/
  const origin = new URL(site).origin;
  return { zoneId, token, urls: WEBSITE_PRICING_PATHS.map((path) => new URL(path, origin).href) };
}

// Step 29f (G8): how this process reaches Cloudflare for SaaS, or null when own domains are off
// here (the card says so, and adding one answers 503 storefront_domains_off).
// - fake: the domains go active by themselves (domains/fake-hostnames.ts). The fallback origin is
//   only words on the card, so it has a default
// - live: the zone, the token and the fallback origin, all three or none. None is a stack that
//   does not offer own domains (the demo, G8). One or two of them is a typo in .env, which would
//   only show as domains that wait forever: both processes refuse to start, and say what is missing.
//   The zone alone is not a typo: step 23c's website purge may use it
function domainsConfig(e: z.output<typeof domainsEnvSchema> & { NODE_ENV: string }) {
  const production = e.NODE_ENV === 'production';
  const mode = e.DOMAINS_MODE ?? (production ? 'live' : 'fake');
  // The fake makes every domain active without Cloudflare: on production the card would say
  // "active" for a domain no shopper can reach. Refused before the process takes any work
  if (production && mode === 'fake') {
    throw new Error(
      'Invalid environment — DOMAINS_MODE=fake makes no domain for real, so production cannot use it.',
    );
  }
  if (mode === 'fake') {
    return { mode, fallbackOrigin: e.SHOP_FALLBACK_ORIGIN ?? 'shops.localhost' } as const;
  }
  const {
    CLOUDFLARE_ZONE_ID: zoneId,
    CLOUDFLARE_SAAS_TOKEN: token,
    SHOP_FALLBACK_ORIGIN: fallbackOrigin,
  } = e;
  if (token === undefined && fallbackOrigin === undefined) return null;
  if (zoneId === undefined || token === undefined || fallbackOrigin === undefined) {
    const missing = [
      zoneId === undefined && 'CLOUDFLARE_ZONE_ID',
      token === undefined && 'CLOUDFLARE_SAAS_TOKEN',
      fallbackOrigin === undefined && 'SHOP_FALLBACK_ORIGIN',
    ].filter((name) => name !== false);
    throw new Error(
      `Invalid environment — own shop domains need CLOUDFLARE_ZONE_ID, CLOUDFLARE_SAAS_TOKEN and SHOP_FALLBACK_ORIGIN together. Missing: ${missing.join(', ')}.`,
    );
  }
  return { mode, zoneId, token, fallbackOrigin } as const;
}

export type DomainsConfig = ReturnType<typeof domainsConfig>;

function parseEnv<S extends z.ZodType>(schema: S, env: Record<string, string | undefined>) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(
      `Invalid environment — compare your .env with .env.example:\n${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

// Step 26f: where the shop's photos are, without a "/" at the end (media.ts adds the path). The
// contract allows http only on this computer (dev MinIO), so a production API with an http address
// would answer every page with a broken contract; it refuses to start instead, with the reason
function storefrontMediaUrl(
  e: z.output<typeof storageEnvSchema> & z.output<typeof shopEnvSchema> & { NODE_ENV: string },
): string {
  const url = (
    e.STOREFRONT_MEDIA_URL ?? `${e.S3_ENDPOINT.replace(/\/+$/, '')}/${e.S3_BUCKET}`
  ).replace(/\/+$/, '');
  if (e.NODE_ENV === 'production' && !url.startsWith('https://')) {
    throw new Error(
      `Invalid environment — the shop's photos need an https address. Set STOREFRONT_MEDIA_URL (now ${url}).`,
    );
  }
  return url;
}

// Step 27a: the key of the phone code's HMAC (storefront/orders/order-secrets.ts), derived from
// JWT_SECRET with HKDF instead of being one more secret to set. HKDF with its own label gives a key
// that tells nothing about the JWT secret, and that no JWT can be signed with. Changing JWT_SECRET
// signs everyone out anyway; here it only spoils the codes of the next 10 minutes
function phoneCodeKey(jwtSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', jwtSecret, '', 'omnivo storefront phone code', 32));
}

// Step 44b: the part of `storefront` both processes read
function shopConfig(
  e: z.output<typeof storageEnvSchema> & z.output<typeof shopEnvSchema> & { NODE_ENV: string },
) {
  return {
    baseDomain: e.SHOP_BASE_DOMAIN,
    mediaUrl: storefrontMediaUrl(e),
    // Step 26g: how a shop's address starts and ends (storefront/shop-url.ts). https in
    // production, where the browser would refuse a shop on plain http anyway
    shopScheme: e.NODE_ENV === 'production' ? 'https' : 'http',
    shopPort: e.SHOP_PUBLIC_PORT ?? (e.NODE_ENV === 'production' ? null : 4321),
  };
}

// Step 44b: the AI's mode, key and model
function assistantConfig(e: z.output<typeof assistantEnvSchema> & { NODE_ENV: string }) {
  const production = e.NODE_ENV === 'production';
  const mode = e.ASSISTANT_MODE ?? (production ? 'live' : 'fake');
  // The fake repeats what a customer says: on a live shop that would be its answer to everyone
  if (production && mode === 'fake') {
    throw new Error(
      'Invalid environment — ASSISTANT_MODE=fake answers nobody for real, so production cannot use it.',
    );
  }
  return { mode, apiKey: e.ANTHROPIC_API_KEY ?? null, model: e.ASSISTANT_MODEL };
}

export type AssistantConfig = ReturnType<typeof assistantConfig>;

export function assistantAvailable({ mode, apiKey }: AssistantConfig): boolean {
  return mode === 'fake' || apiKey !== null;
}

export function loadConfig(env: Record<string, string | undefined>) {
  const e = parseEnv(envSchema, env);
  const payments = paymentConfig(e);
  return {
    port: e.PORT,
    apiBaseUrl: e.API_BASE_URL,
    trustProxy: e.TRUST_PROXY,
    // /openapi.json আর /docs — production-এ API-র পুরো নকশা বাইরে দেখানো হয় না
    exposeDocs: e.NODE_ENV !== 'production',
    databaseUrl: e.DATABASE_URL,
    redisUrl: e.REDIS_URL,
    appOrigin: e.APP_ORIGIN,
    // localhost-এ http, তাই dev-এ Secure cookie বন্ধ; production-এ বাধ্যতামূলক
    secureCookies: e.NODE_ENV === 'production',
    storage: storageConfig(e),
    // Step 27d: the payment gateway and the key that seals its passwords
    payments,
    // Step 28a: the couriers (fake or live) and the same key, for the courier accounts' keys
    shipping: shippingConfig(e, payments),
    // Step 44a: the chat inbox
    chat: chatConfig(e, payments),
    // Step 44b: whether there is an AI. Only the answer: the API never asks it, so it keeps no key
    assistantAvailable: assistantAvailable(assistantConfig(e)),
    // Step 29f: the shops' own domains (the card's words; the API never calls Cloudflare)
    domains: domainsConfig(e),
    // Step 41 (U10): shown on the console's Cleanup page
    cleanupMode: e.WORKSPACE_CLEANUP_MODE ?? 'off',
    // Step 23b: the Admin console. origin is what a browser sends in Origin: scheme, host and
    // port, never a path or a "/" at the end, so a .env that writes "https://admin.x.com/" still
    // matches. The key seals each staff member's authenticator secret, like a gateway password;
    // the console's sign-in needs both, so either null turns it off
    admin: {
      origin: e.ADMIN_ORIGIN === undefined ? null : new URL(e.ADMIN_ORIGIN).origin,
      credentialsKey: payments.credentialsKey,
    },
    // Step 26f: the public shop API (storefront/)
    storefront: {
      ...shopConfig(e),
      // Step 27a: null = no shop server may call the order routes (STOREFRONT_SHOP_KEY above)
      shopKey: e.STOREFRONT_SHOP_KEY ?? null,
      codeKey: phoneCodeKey(e.JWT_SECRET),
      // Step 34a (decision S5)
      smsLive: e.SHOP_SMS_LIVE ?? e.NODE_ENV !== 'production',
    },
    auth: {
      betterAuthSecret: e.BETTER_AUTH_SECRET,
      baseURL: e.API_BASE_URL,
      sessionTtlSeconds: 30 * DAY,
      accessToken: {
        secret: e.JWT_SECRET,
        issuer: e.API_BASE_URL,
        audience: 'omnivo-api',
        ttlSeconds: 15 * 60,
      },
      // Step 23a: the Admin console's token. The same secret, so no new .env name on the two
      // stacks; another audience, which jose checks on every verify, so the two never mix
      staffAccessToken: {
        secret: e.JWT_SECRET,
        issuer: e.API_BASE_URL,
        audience: 'omnivo-admin',
        ttlSeconds: 15 * 60,
      },
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;

export function loadWorkerConfig(env: Record<string, string | undefined>) {
  const e = parseEnv(workerEnvSchema, env);
  const payments = paymentConfig(e);
  return {
    databaseUrl: e.DATABASE_URL,
    relayDatabaseUrl: e.WORKER_DATABASE_URL,
    redisUrl: e.REDIS_URL,
    // Links inside emails (the invitation link) point at the app
    appOrigin: e.APP_ORIGIN,
    mail: {
      url: e.SMTP_URL,
      from: e.MAIL_FROM,
    },
    // The SMS's own mail server (Mailpit), apart from the real email service
    sms: smsConfig(e),
    // The report exports (step 11) go to the same bucket as the uploads
    storage: storageConfig(e),
    // Step 27d: the sweep asks the gateway before it deletes an unpaid online order
    payments,
    // Step 28a: the worker books the API parcels and polls the ones on their way
    shipping: shippingConfig(e, payments),
    // Step 44a: the chat inbox
    chat: chatConfig(e, payments),
    // Step 44b: the AI, and what placing a chat's order needs from the API's `storefront`
    assistant: assistantConfig(e),
    storefront: {
      ...shopConfig(e),
      // Placing a Cash on Delivery order writes a phone code's hash and empties it in the same
      // transaction. A chat's order never waits for a code, so any key will do: the API's comes
      // from JWT_SECRET, which the worker must not have
      codeKey: randomBytes(32),
    },
    // How long the AI waits for the customer to finish writing: people send three short lines
    assistantQuietMs: 3_000,
    // Step 29f: the shops' own domains: the worker makes and checks them at Cloudflare
    domains: domainsConfig(e),
    // Step 23c: the CDN purge after a release; null = nothing to clear
    websitePurge: websitePurgeConfig(e),
    // Step 41 (U10): the hourly cleanup job reads it on every run
    cleanupMode: e.WORKSPACE_CLEANUP_MODE ?? 'off',
    relay: {
      // How long the relay sleeps when it found nothing to publish. One second keeps an invitation
      // email about a second behind the click, for one cheap index read per second.
      idleMs: 1_000,
      batchSize: 100,
      // How long one publish to Redis may take before the relay gives up and rolls back
      publishTimeoutMs: 5_000,
    },
    retry: {
      // A failed job runs again after 2, 4, 8 and 16 seconds, then gives up (about 30 seconds in
      // all). Long enough to ride out a mail server restart, short enough that "Email not sent"
      // shows up while the admin is still looking at the team page.
      attempts: 5,
      backoffMs: 2_000,
    },
    // Step 28a (decision 4): booking a parcel tries five times too, but over about 15 minutes (1,
    // 2, 4 and 8 minutes apart): a courier's API that is down is usually down for minutes, not
    // seconds, and a parcel booked 10 minutes late is still picked up the same day. Then the
    // parcel fails, the bell rings and the page offers "Book again"
    courierRetry: {
      attempts: 5,
      backoffMs: 60_000,
    },
    // Step 44a: a chat message tries again after 5, 10, 20, 40 and 80 seconds, about 2.5 minutes in
    // all. Long enough for Telegram's "wait" after too many messages; short enough that the member
    // still has the chat open when it says "not sent"
    chatRetry: {
      attempts: 6,
      backoffMs: 5_000,
    },
    // Published outbox rows are kept this long for debugging ("did the event go out?"), then
    // deleted by an hourly job
    outboxRetentionDays: 7,
  };
}

export type WorkerConfig = ReturnType<typeof loadWorkerConfig>;
