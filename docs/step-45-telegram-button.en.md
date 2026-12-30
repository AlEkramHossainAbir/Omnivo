# Step 45: a "Message us on Telegram" button in the shop

A shop can connect a Telegram bot (step 44a), but its online shop does not say so. A shopper only finds the bot when the
owner shares the link by hand. This step adds a link to the bot in the shop. The owner turns it on.

**Status: built (2026-12-30), not deployed yet.** The owner agreed to T1–T7. § 11 says which checks ran.

## 1. How it works

1. The owner ticks "Show a Telegram button in the shop" on Shop → Chat channels.
2. Within about a minute (70 seconds at most), the shop shows a link in the footer and on the product page.
3. The shopper presses it. Telegram opens on `https://t.me/<the bot's username>`, and the shopper presses Start and writes.
4. The message comes to the Inbox, as today.

A bot can never write first. That is why the link matters: the shopper has to start the chat.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| T1 | **Off until the owner ticks it.** | nirvorshop and Sunan Mart sell today. Their shops must not change by a deploy. |
| T2 | **One tick box, on the Telegram card.** Not in Shop settings. | The link needs a connected bot. In one place, nobody can turn on a button for a bot that is not there. |
| T3 | **Two places: the footer and the product page,** beside the hotline. | A shopper asks about a product, and looks for contact details in the footer. |
| T4 | **No floating bubble in the corner.** | On a phone it covers Bento's cart bar and the buttons. |
| T5 | **Every design,** Classic too. No `designHas()` feature. | Asking a question is not a matter of looks. |
| T6 | **The link goes away by itself** when the bot is disconnected, its token is refused, or another program took it over. | A link to a bot nobody can answer is worse than no link. |
| T7 | **The product is not sent with the link** in this step. | See § 8. It is useful, but it changes the Inbox too. |

## 3. Database (`packages/db`)

In `src/schema/chat.ts`, on `chatChannels`:

```ts
// The shop's pages link to this bot. Off until the owner ticks it (T1)
shopButton: boolean('shop_button').notNull().default(false),
```

The column is on the channel, not on `storefront_settings`, because WhatsApp (44c) will need its own switch. The default
keeps old code working while the migration runs.

Two migrations: `0134` (made by Drizzle, the column) and `0135` (by hand, because Drizzle knows no grants or policies):

```sql
GRANT SELECT (tenant_id, provider, username, shop_button, disconnected_at, problem)
  ON chat_channels TO omnivo_public;

CREATE POLICY storefront_public_button ON chat_channels
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (
    shop_button
    AND disconnected_at IS NULL
    AND (problem IS NULL OR problem NOT IN ('rejected', 'webhook_taken'))
    AND EXISTS (SELECT 1 FROM storefront_settings s WHERE s.tenant_id = chat_channels.tenant_id)
  );
```

- **Named columns, never the whole table.** The row holds the sealed bot token, the webhook secret's hash and the AI's
  notes. With a plain `GRANT SELECT`, one mistake in a public query could show them.
- **`RESTRICTIVE`** is added to `tenant_isolation` with AND. A normal policy would be added with OR, and would show other
  workspaces' bots.
- **The `EXISTS`** follows the rule of `storefront_settings`: a launched shop, or the shop being previewed. Migration
  `0110` does the same for domains.
- `problem IS NULL` is written out, because `NULL NOT IN (…)` is not true in SQL. Without it, every healthy bot would be
  hidden.

## 4. Contracts (`packages/contracts`)

`src/chat.ts`:

- `chatChannelSchema`: `shopButton: z.boolean()`.
- `updateChatChannelInputSchema`: `shopButton: z.boolean().optional()`. Left out means "keep what is saved". An app tab
  opened before the deploy does not send it, and must not turn the button off.

`src/storefront.ts`, on `publicShopSchema`:

```ts
// An app this shop server does not know is dropped before the check
const shopChatsSchema = z.preprocess(
  (value) =>
    Array.isArray(value)
      ? value.filter(
          (chat: unknown) =>
            typeof chat === 'object' &&
            chat !== null &&
            'provider' in chat &&
            isChatProvider(chat.provider),
        )
      : value,
  z.array(z.object({ provider: z.enum(CHAT_PROVIDERS), url: linkSchema })),
);

// on publicShopSchema
chats: shopChatsSchema.default([]),
```

- **A list, not `telegramUrl`:** WhatsApp then needs no new field.
- **A `preprocess`, not a `transform`:** the output stays a plain list, so `openapi.json` still names the apps. The badges
  do the same.
- **Unknown apps are dropped first.** When 44c adds `whatsapp`, a shop server that is still on the old version meets a word it
  does not know. A strict enum would fail the whole answer, and every shop on that server would go down.
- **The default** covers a new shop server that asks an old API during a deploy.
- `CHAT_PROVIDERS` moved from `chat.ts` to `src/chat-providers.ts`, a small file with no schema in it. The shop needs the
  list, not the Inbox's schemas.

## 5. API (`apps/api`)

- `storefront/public-storefront.service.ts`, `shop()`: read `provider` and `username` from `chat_channels` by tenant, and
  answer `https://t.me/${username}` (from `CHAT_URLS`, one rule per app: a new app does not compile without one). Select those two columns by name: `select()` asks for every column, and the database
  refuses it.
- `storefront/chat/channels.service.ts`:
  - `update()` saves `shopButton` when it is sent.
  - `snapshot()` gets it, so the audit log says who turned the button on. Its label goes into the audit words.
  - `check()` also saves the bot's username. Today it is saved only when the bot is connected. If the owner renames the
    bot in @BotFather, the shop's link would go to a name that is gone, or that someone else took.

No new route and no new permission. The channel's `PUT` needs `storefront.manage` already, and a read-only workspace is
refused as on any other save.

## 6. The app (`apps/app`)

- `components/storefront-telegram-card.tsx`, `ConnectedView`: a `Checkbox` under the greeting, in the same form.
  - Label: "Show a Telegram button in the shop". Hint: "In the footer and on every product page. Shows within about a
    minute."
  - The form now saves two things, so "Save greeting" becomes "Save changes", and the toast "Greeting saved" becomes
    "Telegram settings saved". The Inbox browser tests use both texts.
  - `applyApiError` gets `shopButton` in its list of fields.
- The mock (`src/mocks/`): the new field, with the API's rule for a missing value.
- Words in `en.ts` first, then `bn.ts`.

## 7. The shop (`apps/shop`)

| Place | File | How it looks |
|---|---|---|
| Classic footer | `src/components/Footer.astro` | One more circle in the social row, `TelegramIcon`. The row must also show when the shop has a chat and no social page. |
| Classic product page | `src/components/ProductInfo.astro` | A line under "Hotline:", the same size and gap, with "Message us on Telegram" as a link |
| Bento footer | `src/designs/bento/Footer.astro` | A line under the hotline |
| Bento product page | `src/designs/bento/ProductInfo.astro` | A second row in the hotline's card |

- `src/lib/shop-chats.ts` gives every design the same list: address, icon and words. A new app does not compile without
  them.
- The link has `target="_blank"` and `rel="noopener noreferrer"`. The shop and its cart stay open behind it, and Telegram
  does not learn which page the shopper was on.
- It is a plain link with no script, so it works before any script runs and needs nothing for the router.
- Words in the shop's own files (`packages/i18n/src/locales/shop/`): `shop.chat.telegram`, "Message us on Telegram" /
  "Telegram-এ লিখুন".
- `src/data/mock/shop.ts`: `chats: []`. The mock shop shows no button, so the Classic guard's pictures stay the same. That
  is the proof that a shop which ticks nothing sees no change.

## 8. Not in this step

- **Which product the shopper asks about.** Telegram can carry a short code: `t.me/<bot>?start=<listing id>`. The API
  already reads `/start abc` as "opened the chat" and drops the code. To use it, the Inbox has to keep it and show "Asked
  from: Neem face wash". This is the best next step after the button.
- **WhatsApp's link** comes with 44c, through the same `chats` list.
- **A button on the order pages.** "Where is my order?" is a common question, but the tracking page answers most of it.

## 9. Tests

| Test | What it proves |
|---|---|
| API integration, public shop | The link is there when ticked. It is not there when unticked, disconnected, or refused by Telegram. |
| API integration, channel | A `PUT` without `shopButton` keeps it. "Check connection" saves a new username. The audit row names the change. |
| Tenant leak | `omnivo_public` never sees another shop's bot, and `SELECT token_sealed` answers "permission denied". |
| Contracts, unit | An unknown provider is dropped and the rest of the shop's answer still reads. No `chats` gives `[]`. |
| App browser test | Tick, save, reload the card: still ticked. |
| Shop browser tests | A Playwright project per design with the button on, from a mock switch (`SHOP_MOCK_CHATS=on`), like the accounts' one: the link's address, on both places, at 390px too, with no sideways scroll. |
| Classic guard | Run before and after. No picture changes. |

Break it on purpose: take `shop_button` out of the policy. The "unticked" test must fail.

## 10. Order of work and deploy

1. Database, 2. contracts, 3. API, 4. app, 5. shop, 6. tests, 7. `CLAUDE.md`.

One deploy, no new `.env` name. On the demo: tick the box, open the shop, press the link on a phone, and write. The demo's
shop runs on mock data (`SHOP_SOURCE=mock`), so **the button does not show there without the mock switch**. The first real
look is on production: tick it for nirvorshop, look at both places on a phone, and untick it if something is wrong. That
is safe, because the box is off for everyone until then.

## 11. What was built differently, and the checks

- **Audit words:** the AI's two fields of step 44b (`assistant`, `assistantNotes`) had no label in the audit log. They got
  theirs together with `shopButton`.
- **`openapi.json`** was made again (`pnpm --filter @omnivo/contracts gen:openapi`).

| Check | Result |
|---|---|
| Type check, unit tests, bundle size, OpenAPI, boundaries | Passed |
| ESLint and Prettier on the changed files | Passed |
| API: `chat.int`, `chat.tenant-leak`, `public-storefront.int`, `storefront.tenant-leak`, `rls-coverage` | Passed |
| App: `storefront-inbox.e2e.ts`, computer and phone | Passed |
| Shop: `chat-button.e2e.ts` in both designs, `extras.e2e.ts` | Passed |
| Classic guard, before and after | No picture changed |
| Broken on purpose: `shop_button` taken out of the policy | The "unticked" tests failed, as they should |
| Migrations on the dev database | Ran |

**Left to CI, so not run here:** the full lint, integration, tenant-leak and browser suites, and the build.

**Not tested at all:** a press on the real link, on a real phone. Do it on production after the deploy (§ 10).
