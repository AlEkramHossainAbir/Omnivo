// Nest DI token — এগুলোর পেছনের টাইপ (Db, Auth, WithTenant…) interface/type, class না,
// তাই emitDecoratorMetadata টাইপ দেখে inject করতে পারে না; @Inject(TOKEN) লাগে
export const CONFIG = Symbol('CONFIG');
export const DB = Symbol('DB');
export const WITH_TENANT = Symbol('WITH_TENANT');
export const WITH_USER = Symbol('WITH_USER');
export const REDIS = Symbol('REDIS');
export const AUTH = Symbol('AUTH');
// Only the storage part of the config: the worker has it too, without the API's auth secrets
export const STORAGE_CONFIG = Symbol('STORAGE_CONFIG');

// The worker's second database pool, as omnivo_worker: only the outbox relay and its cleanup use it
export const RELAY_DB = Symbol('RELAY_DB');

// Step 27d: the payment part of the config (the API's and the worker's), and the gateway made from
// it (payments/gateway.ts)
export const PAYMENTS_CONFIG = Symbol('PAYMENTS_CONFIG');
export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

// Step 28a: the couriers' part of the config, and the adapters made from it (shipping/courier.ts):
// one per provider that books by API
export const SHIPPING_CONFIG = Symbol('SHIPPING_CONFIG');
export const COURIERS = Symbol('COURIERS');
// Step 44a: the chat's part of the config, and the adapters made from it (chat/chat.ts)
export const CHAT_CONFIG = Symbol('CHAT_CONFIG');
export const CHATS = Symbol('CHATS');
// Step 44b: the AI of the chat (assistant/assistant.ts), or null where this server has none. Worker only
export const ASSISTANT = Symbol('ASSISTANT');
// Step 39: the Steadfast panel reader for the phone check (shipping/phone-history.ts). API only
export const PHONE_HISTORY = Symbol('PHONE_HISTORY');

// Step 23c: the worker's Cloudflare purge for the website, or null where none is set up
// (website/cloudflare-purge.ts)
export const WEBSITE_PURGER = Symbol('WEBSITE_PURGER');

// Step 29f: the shops' own domains. The config part (both processes), and the worker's adapter
// made from it (domains/custom-hostnames.ts), or null where own domains are off
export const DOMAINS_CONFIG = Symbol('DOMAINS_CONFIG');
export const CUSTOM_HOSTNAMES = Symbol('CUSTOM_HOSTNAMES');
