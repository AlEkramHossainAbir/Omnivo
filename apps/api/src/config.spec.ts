import { describe, expect, it } from 'vitest';

import { loadConfig, loadWorkerConfig } from './config.js';

// Step 26f: the shop's settings in the API's config. Every other value is the same as in
// testConfig (testing/app.ts); only the ones under test change.
function env(extra: Record<string, string>): Record<string, string> {
  return {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgres://omnivo_app:app@localhost:5432/omnivo',
    REDIS_URL: 'redis://localhost:6379',
    API_BASE_URL: 'http://localhost:3000',
    APP_ORIGIN: 'http://localhost:5173',
    BETTER_AUTH_SECRET: 'test-better-auth-secret-at-least-32-bytes',
    JWT_SECRET: 'test-jwt-secret-that-is-at-least-32-bytes',
    S3_ENDPOINT: 'http://localhost:9000',
    S3_ACCESS_KEY_ID: 'omnivo',
    S3_SECRET_ACCESS_KEY: 'omnivo-dev-secret',
    ...extra,
  };
}

// The worker's own values; the rest come from env() above
function workerEnv(extra: Record<string, string>): Record<string, string> {
  return env({
    WORKER_DATABASE_URL: 'postgres://omnivo_worker:worker@localhost:5432/omnivo',
    SMTP_URL: 'smtp://localhost:1025',
    ...extra,
  });
}

describe('storefront config', () => {
  it('serves the photos from the storage bucket in dev, on localhost', () => {
    const { storefront } = loadConfig(env({}));
    expect(storefront).toMatchObject({
      baseDomain: 'localhost',
      mediaUrl: 'http://localhost:9000/omnivo',
      shopScheme: 'http',
      shopPort: 4321,
    });
  });

  it('takes the public address and the base domain, without a slash at the end', () => {
    const { storefront } = loadConfig(
      env({
        NODE_ENV: 'production',
        SHOP_BASE_DOMAIN: 'omnivo.shop',
        STOREFRONT_MEDIA_URL: 'https://media.omnivo.shop/',
      }),
    );
    expect(storefront).toMatchObject({
      baseDomain: 'omnivo.shop',
      mediaUrl: 'https://media.omnivo.shop',
      shopScheme: 'https',
      shopPort: null,
    });
  });

  // Step 26g: the "View shop" link's port. The shop runs on its own port in dev only
  it('puts the shop port in the address only where one is set or in dev', () => {
    expect(loadConfig(env({ SHOP_PUBLIC_PORT: '4331' })).storefront.shopPort).toBe(4331);
    expect(
      loadConfig(
        env({
          NODE_ENV: 'production',
          STOREFRONT_MEDIA_URL: 'https://media.omnivo.shop',
          SHOP_PUBLIC_PORT: '8443',
        }),
      ).storefront.shopPort,
    ).toBe(8443);
    expect(() => loadConfig(env({ SHOP_PUBLIC_PORT: '70000' }))).toThrow(/Invalid environment/);
  });

  // The contract takes http only on this computer, so a production API with an http address would
  // answer every shop page with a broken contract. It refuses to start instead, and says why
  it('refuses to start in production with photos on plain http', () => {
    expect(() => loadConfig(env({ NODE_ENV: 'production' }))).toThrow(/https address/);
    expect(() =>
      loadConfig(env({ NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'http://media.omnivo.shop' })),
    ).toThrow(/STOREFRONT_MEDIA_URL/);
  });

  it('refuses a base domain that is not one lower-case DNS name', () => {
    for (const domain of ['Omnivo.shop', 'omnivo.shop:4331', '.omnivo.shop', 'omnivo.shop.']) {
      expect(() => loadConfig(env({ SHOP_BASE_DOMAIN: domain })), domain).toThrow(
        /Invalid environment/,
      );
    }
  });
});

// Step 27a: the shop server's key and the phone code's key
describe('order keys', () => {
  it('has no shop key until one is set, and refuses a short one', () => {
    expect(loadConfig(env({})).storefront.shopKey).toBeNull();
    const key = 'a-shop-key-of-at-least-thirty-two-chars';
    expect(loadConfig(env({ STOREFRONT_SHOP_KEY: key })).storefront.shopKey).toBe(key);
    expect(() => loadConfig(env({ STOREFRONT_SHOP_KEY: 'short' }))).toThrow(/Invalid environment/);
  });

  // Step 34a: whether a shop may newly pick the SMS code for its Cash on Delivery orders
  it('takes the SMS as live in dev, and in production only when told so', () => {
    const production = {
      NODE_ENV: 'production',
      STOREFRONT_MEDIA_URL: 'https://media.omnivo.shop',
    };
    expect(loadConfig(env({})).storefront.smsLive).toBe(true);
    expect(loadConfig(env(production)).storefront.smsLive).toBe(false);
    expect(loadConfig(env({ ...production, SHOP_SMS_LIVE: 'true' })).storefront.smsLive).toBe(true);
    expect(loadConfig(env({ SHOP_SMS_LIVE: 'false' })).storefront.smsLive).toBe(false);
  });

  it('derives the code key from JWT_SECRET: 32 bytes, never the secret itself', () => {
    const { codeKey } = loadConfig(env({})).storefront;
    expect(codeKey).toHaveLength(32);
    expect(codeKey.toString('utf8')).not.toContain('test-jwt-secret');
    // The same secret gives the same key (a code sent before a restart still works) …
    expect(loadConfig(env({})).storefront.codeKey.equals(codeKey)).toBe(true);
    // … and another secret another key
    const other = loadConfig(env({ JWT_SECRET: 'another-jwt-secret-that-is-32-bytes-long' }));
    expect(other.storefront.codeKey.equals(codeKey)).toBe(false);
  });
});

// Step 27d.3: the gateway and the key that seals its passwords
describe('payment config', () => {
  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
  const key = Buffer.alloc(32, 7).toString('base64');

  it('uses the fake gateway outside production and SSLCommerz in production', () => {
    expect(loadConfig(env({})).payments.gateway).toBe('fake');
    expect(loadConfig(env(production)).payments.gateway).toBe('sslcommerz');
    expect(loadConfig(env({ PAYMENT_GATEWAY: 'sslcommerz' })).payments.gateway).toBe('sslcommerz');
  });

  it('refuses the fake gateway in production', () => {
    expect(() => loadConfig(env({ ...production, PAYMENT_GATEWAY: 'fake' }))).toThrow(
      /PAYMENT_GATEWAY=fake/,
    );
  });

  it('has no key until one is set, and takes only 32 bytes', () => {
    expect(loadConfig(env({})).payments.credentialsKey).toBeNull();
    const { credentialsKey } = loadConfig(env({ CREDENTIALS_KEY: key })).payments;
    expect(credentialsKey?.version).toBe(1);
    expect(credentialsKey?.key.equals(Buffer.alloc(32, 7))).toBe(true);
    const short = Buffer.alloc(16, 7).toString('base64');
    expect(() => loadConfig(env({ CREDENTIALS_KEY: short }))).toThrow(/Invalid environment/);
  });
});

// Step 24b: Omnivo's own store, where the workspaces pay for their plan. All three names or none
describe('billing store config', () => {
  const store = {
    BILLING_STORE_ID: 'omnivo_live',
    BILLING_STORE_PASSWORD: 'omnivo-store-password',
    BILLING_STORE_MODE: 'live',
  };

  it('takes no payments until the store is set, and an empty name counts as unset', () => {
    expect(loadConfig(env({})).payments.billingStore).toBeNull();
    // compose.yml passes a name the .env leaves out as ""
    const blank = { BILLING_STORE_ID: '', BILLING_STORE_PASSWORD: '', BILLING_STORE_MODE: '' };
    expect(loadConfig(env(blank)).payments.billingStore).toBeNull();
  });

  it('reads the three names into one store, for the API and the worker alike', () => {
    const expected = {
      provider: 'sslcommerz',
      mode: 'live',
      storeId: 'omnivo_live',
      password: 'omnivo-store-password',
    };
    expect(loadConfig(env(store)).payments.billingStore).toEqual(expected);
    // The worker asks the gateway about old tries (the sweep), so it needs the same store
    expect(loadWorkerConfig(workerEnv(store)).payments.billingStore).toEqual(expected);
    // The demo pays on SSLCommerz's sandbox, and the demo runs as production
    const sandbox = loadConfig(env({ ...store, BILLING_STORE_MODE: 'sandbox' }));
    expect(sandbox.payments.billingStore?.mode).toBe('sandbox');
  });

  it('refuses to start with only some of the three, and names what is missing', () => {
    const { BILLING_STORE_ID: storeId, BILLING_STORE_MODE: mode } = store;
    expect(() => loadConfig(env({ BILLING_STORE_ID: storeId, BILLING_STORE_MODE: mode }))).toThrow(
      /Missing: BILLING_STORE_PASSWORD\./,
    );
    expect(() => loadConfig(env({ BILLING_STORE_ID: storeId }))).toThrow(
      /Missing: BILLING_STORE_PASSWORD, BILLING_STORE_MODE\./,
    );
    // An empty password is a missing one, not a store with no password
    expect(() => loadWorkerConfig(workerEnv({ ...store, BILLING_STORE_PASSWORD: '' }))).toThrow(
      /Missing: BILLING_STORE_PASSWORD\./,
    );
    expect(() => loadConfig(env({ ...store, BILLING_STORE_MODE: 'test' }))).toThrow(
      /Invalid environment/,
    );
  });
});

// Step 28a.3: the couriers, like the gateway, and the same key
describe('shipping config', () => {
  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
  const key = Buffer.alloc(32, 7).toString('base64');

  it('uses the fake courier outside production and the real ones in production', () => {
    expect(loadConfig(env({})).shipping.mode).toBe('fake');
    expect(loadConfig(env(production)).shipping.mode).toBe('live');
    expect(loadConfig(env({ COURIER_MODE: 'live' })).shipping.mode).toBe('live');
  });

  it('refuses the fake courier in production', () => {
    expect(() => loadConfig(env({ ...production, COURIER_MODE: 'fake' }))).toThrow(
      /COURIER_MODE=fake/,
    );
  });

  it("seals with the gateway's key", () => {
    expect(loadConfig(env({})).shipping.credentialsKey).toBeNull();
    const config = loadConfig(env({ CREDENTIALS_KEY: key }));
    expect(config.shipping.credentialsKey).toBe(config.payments.credentialsKey);
  });
});

// Step 44a: the chat inbox
describe('chat config', () => {
  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };

  it('uses the fake chat outside production and Telegram in production', () => {
    expect(loadConfig(env({})).chat.mode).toBe('fake');
    expect(loadConfig(env(production)).chat.mode).toBe('live');
    expect(loadConfig(env({ CHAT_MODE: 'live' })).chat.mode).toBe('live');
  });

  it('refuses the fake chat in production', () => {
    expect(() => loadConfig(env({ ...production, CHAT_MODE: 'fake' }))).toThrow(/CHAT_MODE=fake/);
  });
});

// Step 44b: a stack with no key has no AI, and says so instead of failing
describe('assistant config', () => {
  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
  const key = { ANTHROPIC_API_KEY: 'sk-ant-test-key-of-no-use' };

  it('has an AI with the fake, or with a key', () => {
    expect(loadConfig(env({})).assistantAvailable).toBe(true);
    expect(loadConfig(env({ ASSISTANT_MODE: 'live' })).assistantAvailable).toBe(false);
    expect(loadConfig(env(production)).assistantAvailable).toBe(false);
    expect(loadConfig(env({ ...production, ...key })).assistantAvailable).toBe(true);
  });

  it('refuses the fake in production, and a model it does not know', () => {
    expect(() => loadConfig(env({ ...production, ASSISTANT_MODE: 'fake' }))).toThrow(
      /ASSISTANT_MODE=fake/,
    );
    expect(() => loadWorkerConfig(workerEnv({ ASSISTANT_MODEL: 'claude-opus' }))).toThrow(
      /ASSISTANT_MODEL/,
    );
  });
});

// Step 23b: the Admin console is off until its address is set, and its address is an origin
describe('admin config', () => {
  const key = Buffer.alloc(32, 7).toString('base64');

  it('has no console until ADMIN_ORIGIN is set', () => {
    expect(loadConfig(env({})).admin.origin).toBeNull();
  });

  it('keeps only the origin, so a "/" at the end still matches the browser’s Origin', () => {
    expect(loadConfig(env({ ADMIN_ORIGIN: 'https://admin.omnivosoft.com/' })).admin.origin).toBe(
      'https://admin.omnivosoft.com',
    );
    expect(loadConfig(env({ ADMIN_ORIGIN: 'http://localhost:5174' })).admin.origin).toBe(
      'http://localhost:5174',
    );
  });

  it("seals the authenticator secrets with the gateway's key", () => {
    const config = loadConfig(env({ CREDENTIALS_KEY: key }));
    expect(config.admin.credentialsKey).toBe(config.payments.credentialsKey);
  });
});

// Real email: the emails may go to the real email service (Resend), the SMS never do
describe('mail config', () => {
  const resend = 'smtps://resend:re_test_key@smtp.resend.com:465';

  it('sends the SMS where the emails go outside production (Mailpit)', () => {
    const config = loadWorkerConfig(workerEnv({}));
    expect(config.sms.mailUrl).toBe('smtp://localhost:1025');
  });

  it('keeps the SMS on their own server while the emails go to Resend', () => {
    const config = loadWorkerConfig(
      workerEnv({
        NODE_ENV: 'production',
        SMTP_URL: resend,
        SMS_SMTP_URL: 'smtp://mail:1025',
        // Step 44b: the worker reads the shop's photo address too, and production wants https
        STOREFRONT_MEDIA_URL: 'https://files.example.com',
      }),
    );
    expect(config.mail.url).toBe(resend);
    expect(config.sms.mailUrl).toBe('smtp://mail:1025');
  });

  // Without the line, production would send every phone code to the real email service
  it('refuses production without SMS_SMTP_URL', () => {
    expect(() => loadWorkerConfig(workerEnv({ NODE_ENV: 'production', SMTP_URL: resend }))).toThrow(
      /SMS_SMTP_URL/,
    );
  });
});

// Step 23c: the website's CDN purge after a release. The zone and the token turn it on
describe('website purge config', () => {
  const ZONE = '023e105f4ecef8ad9ca31a8372d0c353';
  const TOKEN = 'Y8wq2m4b1c3d5e6f7g8h9i0jKlMnOpQrStUvWxYz';

  it('clears nothing where no Cloudflare is set up (development, CI)', () => {
    expect(loadWorkerConfig(workerEnv({})).websitePurge).toBeNull();
  });

  // compose.yml gives every stack's worker SITE_ORIGIN; a stack with no token yet still starts
  it('clears nothing with only the site address', () => {
    expect(
      loadWorkerConfig(workerEnv({ SITE_ORIGIN: 'https://omnivosoft.com' })).websitePurge,
    ).toBeNull();
  });

  it('clears the pricing page by its whole address, without a doubled slash', () => {
    const config = loadWorkerConfig(
      workerEnv({
        SITE_ORIGIN: 'https://omnivosoft.com/',
        CLOUDFLARE_ZONE_ID: ZONE,
        CLOUDFLARE_PURGE_TOKEN: TOKEN,
      }),
    );
    expect(config.websitePurge).toEqual({
      zoneId: ZONE,
      token: TOKEN,
      urls: ['https://omnivosoft.com/'],
    });
  });

  // A half-set pair would only show as prices that take 5 minutes to change: refused at the start
  it('refuses a token without its zone and site, and names what is missing', () => {
    expect(() => loadWorkerConfig(workerEnv({ CLOUDFLARE_PURGE_TOKEN: TOKEN }))).toThrow(
      /Missing: SITE_ORIGIN, CLOUDFLARE_ZONE_ID\./,
    );
  });

  it('refuses a token without its zone when the site address is there', () => {
    expect(() =>
      loadWorkerConfig(
        workerEnv({ SITE_ORIGIN: 'https://omnivosoft.com', CLOUDFLARE_PURGE_TOKEN: TOKEN }),
      ),
    ).toThrow(/Missing: CLOUDFLARE_ZONE_ID\./);
  });

  // Step 29f: the zone may be there for the shops' own domains, with no purge token
  it('clears nothing with the zone alone', () => {
    expect(
      loadWorkerConfig(
        workerEnv({ SITE_ORIGIN: 'https://omnivosoft.com', CLOUDFLARE_ZONE_ID: ZONE }),
      ).websitePurge,
    ).toBeNull();
  });

  it('refuses a zone id that is not one', () => {
    expect(() =>
      loadWorkerConfig(
        workerEnv({
          SITE_ORIGIN: 'https://omnivosoft.com',
          CLOUDFLARE_ZONE_ID: 'omnivosoft.com',
          CLOUDFLARE_PURGE_TOKEN: TOKEN,
        }),
      ),
    ).toThrow(/CLOUDFLARE_ZONE_ID/);
  });
});

// Step 29f (G8): the shops' own domains. Fake outside production, live and off-by-default in it
describe('domains config', () => {
  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
  const ZONE = '023e105f4ecef8ad9ca31a8372d0c353';
  const TOKEN = 'cf-saas-token-at-least-twenty-chars';
  const live = {
    CLOUDFLARE_ZONE_ID: ZONE,
    CLOUDFLARE_SAAS_TOKEN: TOKEN,
    SHOP_FALLBACK_ORIGIN: 'shops.omnivosoft.com',
  };

  it('uses the fake outside production, with a fallback origin to show', () => {
    expect(loadConfig(env({})).domains).toEqual({
      mode: 'fake',
      fallbackOrigin: 'shops.localhost',
    });
    expect(
      loadWorkerConfig(workerEnv({ SHOP_FALLBACK_ORIGIN: 'shops.omnivo.test' })).domains,
    ).toEqual({ mode: 'fake', fallbackOrigin: 'shops.omnivo.test' });
  });

  // The demo (G8): production, and no token. The zone alone is the website purge's
  it('is off in production without the Cloudflare for SaaS settings', () => {
    expect(loadConfig(env(production)).domains).toBeNull();
    expect(loadConfig(env({ ...production, CLOUDFLARE_ZONE_ID: ZONE })).domains).toBeNull();
  });

  it('is live with all three, the same for the API and the worker', () => {
    const want = {
      mode: 'live',
      zoneId: ZONE,
      token: TOKEN,
      fallbackOrigin: 'shops.omnivosoft.com',
    };
    expect(loadConfig(env({ ...production, ...live })).domains).toEqual(want);
    expect(
      loadWorkerConfig(workerEnv({ ...production, ...live, SMS_SMTP_URL: 'smtp://mail:1025' }))
        .domains,
    ).toEqual(want);
  });

  it('refuses one or two of the three, and names what is missing', () => {
    expect(() => loadConfig(env({ ...production, CLOUDFLARE_SAAS_TOKEN: TOKEN }))).toThrow(
      /Missing: CLOUDFLARE_ZONE_ID, SHOP_FALLBACK_ORIGIN\./,
    );
    expect(() =>
      loadConfig(
        env({
          ...production,
          CLOUDFLARE_ZONE_ID: ZONE,
          SHOP_FALLBACK_ORIGIN: 'shops.omnivosoft.com',
        }),
      ),
    ).toThrow(/Missing: CLOUDFLARE_SAAS_TOKEN\./);
  });

  it('refuses the fake in production', () => {
    expect(() => loadConfig(env({ ...production, DOMAINS_MODE: 'fake' }))).toThrow(
      /DOMAINS_MODE=fake/,
    );
  });

  it('refuses a fallback origin that is not a host name', () => {
    expect(() => loadConfig(env({ SHOP_FALLBACK_ORIGIN: 'https://shops.omnivosoft.com' }))).toThrow(
      /SHOP_FALLBACK_ORIGIN/,
    );
    expect(() => loadConfig(env({ SHOP_FALLBACK_ORIGIN: 'localhost' }))).toThrow(
      /SHOP_FALLBACK_ORIGIN/,
    );
  });
});
