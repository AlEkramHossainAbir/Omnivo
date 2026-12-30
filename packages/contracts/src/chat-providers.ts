// The apps a customer can write to the shop from. A file of its own with no schema in it: the
// shop's answer (storefront.ts, step 45) needs the list, not the inbox's schemas (chat.ts).
// WhatsApp is 44c: one more word here, one more adapter in the API
export const CHAT_PROVIDERS = ['telegram'] as const;
export type ChatProvider = (typeof CHAT_PROVIDERS)[number];

export function isChatProvider(value: unknown): value is ChatProvider {
  return typeof value === 'string' && (CHAT_PROVIDERS as readonly string[]).includes(value);
}
