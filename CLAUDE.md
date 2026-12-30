# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

Omnivo — a multi-tenant, offline-first cloud ERP. See [README.md](README.md) for the
product overview and tech stack, [docs/system-design.bn.md](docs/system-design.bn.md)
for the architecture, and [docs/adr/](docs/adr/) for decision records.

## Working agreement

### 1. I write the code, you tell me what to do

I prefer to write the code myself. Do **not** write or edit any line of code until I
explicitly tell you to.

By default, your output is guidance, not code:

- Explain what to do and why, step by step.
- Name the exact files and locations to touch (`path/to/file.ts:42`).
- Describe the approach, the data flow, the edge cases and the trade-offs.
- Point out what will break and what needs to change alongside it.

Short illustrative snippets inside your explanation are fine when they make the
instruction clearer, but do not apply them to files. Never call Edit, Write or
`sed`-style file mutations on source files until I say "write it", "implement it",
"apply it" or something equally explicit.

Non-source files I asked you to maintain (this file, notes, docs I requested) are
excluded from this rule.

Reading, searching, running type checks, tests and other read-only commands are
always allowed without asking.

### 2. Type check every line

TypeScript is end to end here. Everything you propose must type check.

- After I implement something, run the type checker before declaring it done.
- Reason about types as you explain: what the inferred type is, where it narrows,
  where it can be `null` or `undefined`.
- Prefer types inferred from the source of truth — Zod schemas (`z.infer`), Drizzle
  table types (`InferSelectModel` / `InferInsertModel`) — over hand-written duplicates.

### 3. Never use `any`

`any` is banned. No `any`, no implicit `any`, no silent `as any` escape hatch.

When the type is genuinely unknown, use `unknown` and narrow it with a type guard or
a Zod `parse`. Prefer generics, discriminated unions and `satisfies` over casts. If a
third-party library forces a cast, say so explicitly and keep it in one isolated,
commented place instead of spreading it.

`@ts-ignore` and `@ts-expect-error` need the same justification.

### 4. HugeIcons for all icons

Every icon comes from [HugeIcons](https://hugeicons.com): the `HugeiconsIcon` component
from `@hugeicons/react` plus icon data from `@hugeicons/core-free-icons`
(`<HugeiconsIcon icon={Mail01Icon} size={17} strokeWidth={1.5} />`). The older
`hugeicons-react` package is not used. Do not
introduce lucide-react, react-icons, heroicons, Font Awesome or inline SVG icon sets,
and do not mix icon libraries — even if a shadcn/ui snippet ships with lucide by
default; swap it for the HugeIcons equivalent.

Keep the icon style consistent across the app (one variant — stroke/solid — chosen
once and used everywhere). **The chosen variant is Stroke Rounded** (the free
`@hugeicons/core-free-icons` set, 1.5px stroke, `currentColor`). Sizes: 18px default,
17px inside inputs and buttons, 16px in list/table rows, 13–14px inside pills.

### 5. ফিচার নিয়ে আলোচনা বাংলায় করতে হবে

আমি যখনই কোনো ফিচার তৈরি করতে চাই, চেষ্টা করি বা জিজ্ঞেস করি, তখন কোড না লিখে
(নিয়ম ১ অনুযায়ী) নিচের কাঠামোতে বাংলায় পরামর্শ দাও:

- **কী করতে হবে** — approach/পদ্ধতিটা কী, ধাপে ধাপে।
- **কেন** — এই পদ্ধতিই কেন উপযুক্ত, অন্য অপশনের তুলনায় trade-off কী।
- **কোথায়** — ঠিক কোন ফাইল, কোন লোকেশনে যোগ/তৈরি/সরাতে হবে
  (`path/to/file.ts:42` ফরম্যাটে)।
- **কী বাদ দিতে/সরাতে হবে** — পুরনো কোনো কোড, ফাইল বা dependency বাদ দেওয়া লাগলে
  সেটা স্পষ্ট করে বলো।

ব্যাখ্যা/আলোচনার পুরো অংশ বাংলায় লিখতে হবে। ফাইলের পাথ, ভেরিয়েবল নাম, ফাংশন নাম,
টাইপ নাম ইত্যাদি টেকনিক্যাল টার্ম যেমন আছে তেমনই (ইংরেজিতে) থাকবে — শুধু অনুবাদ
করার দরকার নেই। ছোট illustrative কোড স্নিপেট ব্যাখ্যার ভেতরে দেখানো যাবে, কিন্তু
তার comment/description বাংলাতেই হবে।

#### Writing docs (step guides, notes, ADRs)

Docs are written in **simple English**, not Bangla. This overrides the Bangla rule
above for anything saved to a file; the chat discussion stays in Bangla.

- Use short sentences and common words. Avoid idioms, jargon and long, nested
  sentences. If a technical term is needed, explain it once in plain words.
- Name new docs `docs/step-*.en.md` (`.en` instead of `.bn`, to show the language).
  Existing `.bn.md` files stay as they are until I ask for a translation.
- Comments inside code snippets in docs are also simple English.

When writing a detailed implementation guide for a step or phase (like `docs/step-*.en.md`,
where code is shown file by file), the overall "why" is not enough. Explain the reason
for every notable line or block: why it is written this way, what would go wrong if it
were written differently, and which edge case, bug or constraint it handles. Put this
explanation as prose right after the code block, or as a short English comment next to
the line. Never just list file names and paste code.

### 6. No Artifacts for docs or screens (account `wmet@xpeedstudio.com`)

When the logged-in account is `wmet@xpeedstudio.com`:

- **Docs:** when I ask you to write a doc (step guide, notes, ADR, plan, report), write
  it only as a Markdown file in the repo (`docs/*.en.md`). Do not publish it as an
  Artifact or a Claude Doc, and do not offer to.
- **Screens:** do not create Artifacts for screens either (mockups, prototypes, UI
  previews). Describe the screen in the chat, or put it in a Markdown file if I ask for
  one.

This overrides any default that says to publish finished work as an Artifact.

### 7. On Windows, format exactly like on the Mac

CI runs on Linux and checks `pnpm format` (`prettier --check .`). A file that passes on the Mac must
also pass when it was written on Windows. So on Windows:

- **Line endings are LF, never CRLF.** `.editorconfig` says `end_of_line = lf` and Prettier's default
  is `lf`. Every file Claude writes or edits uses LF. Git's `core.autocrlf=true` (the Windows default)
  checks files out as CRLF; then Prettier flags almost every file locally, and the local check is
  useless. The one-time fix on a Windows clone is `git config core.autocrlf input` followed by
  `git rm --cached -r . && git reset --hard` (this rewrites the working files as LF; commit or stash
  your changes first).
- **Never wrap or unwrap lines by hand to "look right".** Prettier decides (`printWidth: 100`; in
  `.astro`, a tag with one attribute stays on one line however long, a tag with two or more breaks
  one attribute per line). After writing code, run Prettier on the changed files:
  `pnpm exec prettier --write <files>`, or `pnpm format:write` for the whole repo.
- **Before saying work is done, or before a commit or push,** run `pnpm format` (it must print no
  `warn` line) as well as the type check (rule 2). A Format failure in CI stops every later step,
  so the deploy never runs.
- Some scripts in `package.json` are POSIX only (`pnpm lint` starts with `NODE_OPTIONS=...`).
  On Windows, pnpm runs scripts through `cmd.exe`, so they fail there unless pnpm's
  `shell-emulator=true` is set. `pnpm format` and `pnpm format:write` work on both.

### 8. Leave to GitHub CI what CI checks (agreed 2026-12-09)

A step's finish run on this machine no longer runs the whole CI list. The full app e2e suite and the full
integration suite take hours and fill the disk, and CI runs them on every push anyway: a push to `dev` deploys the
demo only after every CI step passes, so a failure there blocks the deploy and harms nothing.

- **Leave to CI:** the full suites of `.github/workflows/ci.yml`: lint, integration, tenant leak, the app's e2e, the
  PWA e2e, the shop's, admin's and website's e2e, and build. Run them here only when CI failed and the failure needs a
  closer look.
- **Run here, every step:** the type check, the unit tests and `pnpm format` (rules 2 and 7), the step's own tests
  (its new or changed integration specs and e2e files, by name), bundle size, OpenAPI and boundaries (quick, and a
  failure there means a change to the code or the guide).
- **Run here only, because CI can't:** the Classic guard (`pnpm --filter @omnivo/shop test:guard`; its pictures are
  gitignored and fonts differ per OS), the "break it on purpose" checks of a step guide, and the migrations on the
  dev database (`pnpm db:migrate`).
- A step guide's checks section says which checks ran here and which were left to CI, so nobody reads "not run" as
  "passed".

## Environments and deploys (since 2026-11-25)

Two separate stacks run on the home VPS, from the same files in `infra/staging/` (the folder kept
its old name). Runbook: [docs/vps-deploy.en.md](docs/vps-deploy.en.md); addresses:
[docs/domains.en.md](docs/domains.en.md); one-time setup checklist:
[docs/demo-production-rollout.en.md](docs/demo-production-rollout.en.md).

| | Demo (staging) | Production (live users) |
|---|---|---|
| Deployed from | every push to `dev` that passes CI | every push to `main` (a merged PR from `dev`) that passes CI |
| App / API | `demo.omnivosoft.com` / `demo-api.omnivosoft.com` | `app.omnivosoft.com` / `api.omnivosoft.com` |
| Files / mail / shop | `demo-files`, `demo-mail`, `demo-shop` `.omnivosoft.com` | `files`, `mail`, `shop` `.omnivosoft.com` |
| Marketing website | `demo-site.omnivosoft.com` | `omnivosoft.com` (`www` redirects to it) |
| Admin console (behind Cloudflare Access, since step 23c) | `demo-admin.omnivosoft.com` | `admin.omnivosoft.com` |
| Server folder | `/srv/omnivo-demo` | `/srv/omnivo` |
| Compose project | `omnivo-demo` | `omnivo-production` (never rename a running stack: a new name starts an empty database) |
| Tunnel | `omnivo-demo` | `omnivo` |
| GitHub environment | `demo` | `production` (only `main` may deploy) |

- **Separate data:** each stack has its own Postgres, Valkey, MinIO, Mailpit and secrets. Nothing
  is shared but the machine. Never point one stack at the other's database or tunnel.
- **"Clean the DB" means the demo only.** Run `infra/staging/reset-demo.sh` in `/srv/omnivo-demo` (it refuses
  anything but the demo). Never delete, reset or `down -v` production's data, even when asked to "clean the
  database"; production is only backed up and restored. Production starts empty on its first `main` deploy;
  the old stack's test data (its users, workspaces and files) was copied into the demo on 2026-11-27, so it
  lives on there.
- **A push to `dev` never reaches the users.** Users get a change only when `dev` is merged into
  `main`; their open tabs show the update notice and get it on reload. Pull requests never deploy.
- **Migrations run on production at the `main` deploy**, on real data. Every migration must work
  with the old code too (the old API keeps running while it runs).
- The workflow is `.github/workflows/deploy.yml` (`target: demo | production`, called from
  `ci.yml`). The `web` image is per target (`omnivo-web:<commit>-<target>`), because the API's
  address is built into the app and the console's own and the website's into the console
  (`DEMO_`/`PRODUCTION_` `API_URL`, `ADMIN_URL` and `SITE_URL` repository variables, plus `APP_URL`). `api`,
  `migrate`, `shop` and `website` are `<commit>` for both. A production deploy refuses a commit not on `main`.
- Each stack's `.env` has `DEPLOY_TARGET` and `COMPOSE_PROJECT_NAME`; `compose.yml` refuses to start
  without the project name, and `deploy.sh <tag> [target]` refuses a build for the other target.
  A new `.env` name a deploy needs goes into **both** `.env` files first.
- SSH secrets are repository secrets (`VPS_SSH_HOST`, `VPS_SSH_PORT`, `VPS_SSH_USER`, `VPS_SSH_KEY`,
  `VPS_KNOWN_HOSTS`): both stacks are on one server.
- **Email (since 2026-11-28):** production sends real email through Resend once its `.env` has
  `SMTP_URL` (`smtps://resend:<API key>@smtp.resend.com:465`; without it, Mailpit). The demo never
  sets it and stays on Mailpit. The SMS (phone codes) go to Mailpit on both stacks through their own
  `SMS_SMTP_URL` (`SMS_MAIL` in `worker.module.ts`), never to Resend: `<phone>@sms.invalid` would
  bounce and get the account blocked; a production worker without `SMS_SMTP_URL` refuses to start.
  Runbook: [docs/email-resend.en.md](docs/email-resend.en.md).
- **Shops (since 2026-11-28):** production serves every workspace's real shop at
  `<subdomain>.omnivosoft.com` (`SHOP_SOURCE=api`, `SHOP_BASE_DOMAIN=omnivosoft.com`, a proxied `*` DNS
  record to the production tunnel, the Caddyfile's `*.{$SHOP_BASE_DOMAIN}` site). The demo keeps the mock
  shop at `demo-shop.omnivosoft.com` (`SHOP_SOURCE=mock`, `SHOP_BASE_DOMAIN=demo-shop.omnivosoft.com`, so
  its "View shop" links never reach production). Both `.env` files also have `STOREFRONT_SHOP_KEY` (the
  shop gets it as `SHOP_API_KEY`) and `CREDENTIALS_KEY`. The shop's health check and `deploy.sh` use
  `/health`, which answers on any host without the API. The demo's host names are reserved shop names
  (`STOREFRONT_RESERVED_SUBDOMAINS`), because their own DNS records beat the wildcard. Runbook:
  [docs/vps-deploy.en.md](docs/vps-deploy.en.md#workspace-shops).
- **A shop on its own domain (since 2026-12-10, step 29f):** Cloudflare for SaaS. The owner adds one name
  (`www.sunanshop.com`) on Shop settings' "Your own domain" card and one CNAME to our fallback origin
  (`SHOP_FALLBACK_ORIGIN`, `shop.omnivosoft.com` on production; the certificate is checked over HTTP, no TXT). The
  API's and the worker's `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_SAAS_TOKEN` and `SHOP_FALLBACK_ORIGIN` are all set or none
  (none = the card says own domains are not available; the demo has none); `DOMAINS_MODE` is `fake` outside
  production and `live` in it (fake is refused in production). The purge of the website needs only its own token
  now. Caddy has a catch-all `http://` site for the shop with no `noindex`; the tunnel needs no change. Sunan Mart's
  shop runs on its own domain (2026-12-13). Runbook:
  [docs/vps-deploy.en.md](docs/vps-deploy.en.md) "Shops on their own domains".

## Platform routes and plans (since 2026-11-29, step 23a)

The Omnivo team's own data (the plans the website sells, the team's people) belongs to no workspace. Guide:
[docs/step-23a-plans.en.md](docs/step-23a-plans.en.md).

- **`/admin/*` is staff only.** A route there is `auth: 'staff'` with a `staffPermission` in its contract
  (`STAFF_PERMISSIONS` in `@omnivo/contracts`). The global `StaffGuard` checks it; there is no decorator to forget. A
  staff token is signed with the same `JWT_SECRET` but has the audience `omnivo-admin` (a member's is `omnivo-api`),
  no workspace and no role: the guard reads the role from `platform_staff` on every request. 401 `staff_only` means
  no staff token, 403 `staff_only` a real token of someone not on the team.
- **Only through `PlatformDb`** (`apps/api/src/platform/platform-db.ts`). `omnivo_app` has no grant on the `plan_*`
  or `platform_*` tables. `staff()` runs as `omnivo_platform` (reads read only and `REPEATABLE READ`), `publicRead()`
  as `omnivo_public` (three columns of `plan_releases`), `previewRead()` as `omnivo_platform`, always read only. A new
  platform table gets its grants for those roles in its migration.
- **Audit with `platformAudit()`**, into `platform_audit_logs`, never `audit()`: a staff transaction has no tenant,
  and a staff change must never land in a workspace's log.
- **Plans:** the tables say `plan_*`, never `catalog_*` ("catalog" is a workspace's units and categories, and the
  shop's Catalog menu). A price row is never changed or deleted (a trigger): a new price is a new row and the
  product's pointer moves. Every draft change and every publish takes `lockDraft()` first. Publish copies the whole
  draft into a `plan_releases` snapshot that never changes; the website reads only the newest release. The feature
  keys are fixed in `PLAN_FEATURE_KEYS` (`PLAN_FLAG_KEYS` then `PLAN_LIMIT_KEYS`); since step 24a the API gates by
  them (below).
- **A workspace's plan (since 2026-12-01, step 24a):** one row per workspace in `tenant_subscriptions` (RLS, `period_kind`
  `trial | paid | free`, a copy of the plan's entitlements, never a pointer to a release). `omnivo_app` may only read
  it; only `omnivo_platform` writes it (through `PlatformDb`), so a workspace's own code can never give it a bigger
  plan. The status (trialing, active, grace, read only) is worked out from `access_ends_at` and `grace_ends_at` on
  every read (`subscriptionStatus()`), never stored. A trigger on `tenants` (`tenants_start_trial`) makes the 14-day
  trial for every new workspace, whatever made it; sign-up sets `app.chosen_plan_code` first (`?plan=` only preselects).
  A trial gives everything (`TRIAL_ENTITLEMENTS`; its row keeps `[]`). Guide:
  [docs/step-24a-entitlements.en.md](docs/step-24a-entitlements.en.md).
  - **Gating lives in the contracts**, never `if (plan === 'growth')`: `PLAN_GATED_ROUTES` and
    `READ_ONLY_ALLOWED_ROUTES` in `packages/contracts/src/gating.ts`, read by the global `EntitlementGuard` (after
    `PermissionGuard`). A flag closes only routes that START work (create, restore, launch, claim); reads and routes
    that finish work stay open. A new create or restore route of a gated feature goes into the list or its spec's
    `FINISHING` list, or `gating.spec.ts` fails. The POS's sales, shifts and returns in `/sync/push` are never refused
    for the plan or for read only.
  - **Limits** are checked with `assertWithinLimit()` (`apps/api/src/billing/plan-limits.ts`) inside the transaction
    that makes the row, under an advisory lock per workspace and key: users (members + open invitations), branches
    and registers not archived, invoices posted this month in the workspace's time zone (the shop's Delivered invoice
    is never refused). A limit not named in the plan is 0, never unlimited; `null` is no limit. Over a limit after a
    smaller plan, nothing is archived; only new rows are refused.
  - **Read only** (after the 7 grace days) refuses every non-GET bearer route except `READ_ONLY_ALLOWED_ROUTES` (423
    `workspace_read_only`); a flag missing is 403 `plan_feature_missing`, a limit 403 `plan_limit_reached`. The shop
    stops new orders (422 `shop_not_taking_orders`); couriers' news, payment notices and COD go on; scheduled reports
    skip their run. Nothing is ever deleted for not paying.
  - The guard and the shop read a cached copy (`EntitlementService`, Redis `t:<tenant>:plan`, 5 minutes); code that
    writes the row clears it. Limits, approvals and the worker read it in their own transaction
    (`readWorkspacePlan()`). The hourly `subscriptions.free-plan-sweep` job moves ended trials to the newest release's
    ৳0 plan (if it has one). Routes: `GET /billing/plan` (any member) and `GET /billing/usage` (`core.billing.manage`).
  - **Paying (since 2026-12-02, step 24b):** prepaid months or years on Omnivo's own SSLCommerz store, never a shop's:
    `BILLING_STORE_ID`, `BILLING_STORE_PASSWORD` and `BILLING_STORE_MODE` (`sandbox | live`) for the API and the
    worker, all three or none (two of three stop both at start; none = the pay routes answer 503
    `billing_payments_off` and the rest works). Routes (`core.billing.manage`, all in `READ_ONLY_ALLOWED_ROUTES`):
    `POST /billing/quote`, `POST /billing/checkout` (sends the quote's `total`; a different fresh total is 409
    `billing_quote_changed`), `GET /billing/payments`, `GET /billing/payments/:paymentId` and `POST …/check`. The
    gateway's return and notice are public form routes under `/public/v1/billing/sslcommerz/` (`bodyType: 'form'`; a
    form on a JSON route, or JSON on a form route, is 415 `unsupported_media_type`); the return answers 303 to the
    app's `/billing?payment=<id>`. The API never believes the browser: the settle (`billing-settle.ts`) asks the
    gateway, locks the payment `FOR UPDATE` and applies it in the same tenant transaction, switching to
    `omnivo_platform` only for the platform's rows (`asPlatform()` / `asApp()`); the member's payment goes to the
    workspace's own `audit()` (`subscription_payment.started`, `.paid`). The rules are pure functions in
    `packages/contracts/src/billing-payments.ts` (not `billing.ts`: the first load): a bigger plan (a higher monthly
    price, or month → year) starts now with the unused days as money off; a smaller plan or fewer add-ons wait for the
    paid days to end; only one paid period may wait (409 `billing_period_ahead`), and once paid it moves the end dates
    at once while the plan changes at its start; paying in a trial starts at the trial's end; add-ons end with the
    plan, and more of them mid-period cost the share of the days left; a total the credit leaves between ৳0.01 and
    ৳9.99 is charged ৳10, and ৳0 needs no gateway. The platform's coupons (`plan_coupons`, platform only) count a use
    when it is paid. Tables: `subscription_payments` (RLS, `omnivo_app` SELECT only; a trigger keeps it from being
    deleted, lets the status only move forward and fixes a paid row), `tenant_subscription_items` (the add-ons) and
    `subscription_receipt_counters`; migrations 0096–0097. `subscriptions.billing-sweep` (every 5 minutes) starts the
    due waiting periods and asks the gateway about tries started over 30 minutes ago, then expires them. Code that
    starts a period clears the cached plan after its commit. A paid payment gets a receipt number with no gap per
    fiscal year (`OMN-2026-27-00001`); the worker draws its PDF once (step 16's layout, in the payer's language) and
    emails it to the payer and every owner (outbox `billing.payment_paid`, then `billing.receipt_email`). No refunds
    (Finance puts a wrong payment right, 24d). Still open: `OMNIVO_SELLER` (`apps/api/src/billing/receipt-seller.ts`)
    has placeholders, and no payment has run on the real SSLCommerz sandbox (everything ran on the fake gateway).
    Guide: [docs/step-24b-payments.en.md](docs/step-24b-payments.en.md). The console's Workspaces, Payments and
    Coupons pages and the reminder emails are 24d (below).
  - **The app's screens (since 2026-12-03, step 24c):** Setup → Workspace → Plan and billing (`/billing`) and
    `/billing/plans`, both `core.billing.manage` and online only; the test payment page `/billing/test-payment` (no
    shell, no sign-in, `noindex`, in every build: on production the API asks SSLCommerz, so a fake `val_id` pays
    nothing). `GET /billing/plan` also answers `interval` and `nextPeriod` (`{ plan, interval, startsAt } | null`,
    the paid period that waits), 24c's only API change. The zod-free rules (`subscriptionStatus()`, `hasFeature()`,
    `limitOf()`, `planNotice()`) are in `packages/contracts/src/billing-status.ts`, for the app's first load. The
    shell reads the plan once (`apps/app/src/lib/plan.ts`, 5 minutes stale) for the banner and the menu's locks;
    screens never read the answer's `status`, always `statusIn()` / `planNotice()` with the server's clock
    (`apps/app/src/lib/plan-rules.ts`, pure). The device keeps the answer sealed (`keepPlan` / `keptPlan` /
    `planNow` in `packages/sync/src/plan.ts`, table `plan`, Dexie version 9; the newer `serverTime` wins, and
    `planNow` is never before it, so a clock set back can't undo a status). Nothing kept = everything open: a device
    is never locked out for having no copy. The POS reads the plan from the copy only (`lib/device-plan.ts`), so the
    query stays out of its chunks. The app only says early what the API would refuse; the API stays the guard. A
    menu link names its flag (`feature` in `nav.ts`): its page keeps reads and finishing, hides its "New …" buttons
    and shows the locked notice; a page that only sets a feature up (Approval levels, the POS's chooser and "Open a
    shift") shows the locked state. A shift already open goes on. With approvals off, a draft's approval card says
    submitting approves it (a bill or a supplier payment: posts it). Read only: the banner and the API's 423 text,
    nothing disabled online; a device-mode form with a kept read-only plan has no save button. Sign-up sends
    `?plan=` as `plan`. Guide: [docs/step-24c-billing-screens.en.md](docs/step-24c-billing-screens.en.md).
  - **The console and the reminders (since 2026-12-06, step 24d):** the console's Workspaces, Payments and Coupons
    pages, on six staff keys: `platform.workspaces.read` and `platform.workspaces.extend` (super admin, Support,
    Finance), `platform.payments.read` (super admin, Support, Finance), `platform.payments.record` (super admin,
    Finance), `platform.coupons.read` (super admin, catalog manager, Finance), `platform.coupons.manage` (super admin,
    catalog manager). Routes in `packages/contracts/src/console.ts` (`/admin/workspaces…`, `/admin/payments…`,
    `/admin/payment-summary`, `/admin/coupons…`), code in `apps/api/src/console/`. Omnivo's own day is Dhaka's
    (`PLATFORM_TIME_ZONE`): a coupon's days, a transfer's day and the payments' date filter count in it. The console
    never reads what is inside a workspace and never signs in as one: owners come from the view
    `platform_workspace_owners` (name and email only) and usage from the `SECURITY DEFINER` function
    `platform_workspace_usage()` (counts only, the same as `usageOf()`), so `omnivo_platform` gets no grant on a
    workspace's tables (only 5 columns of `tenants` and `tenant_settings.timezone`). A list's state (Trial, Active,
    Payment due, Read only, Free) is worked out in SQL with `now()`, never stored. **More days** (1–30 and a reason):
    trial days only in a trial and never while a paid period waits (409 `console_period_waiting`), from the later of
    the old end and now, the grace moving with it; grace days only past due or read only, moving the grace's end only
    (a read-only workspace opens at once). Under `lockSubscription()` and a version check; the cached plan is cleared
    after the commit; no email. **Bank transfer** (Finance, on a workspace's page): a plan of the newest release (hidden
    and "Talk to us" plans too, never the ৳0 plan), interval, add-ons, coupon, the day the money arrived (Dhaka, not
    after today, at most 90 days back), the bank's reference and a note; priced by the checkout's own rules (a changed
    total is 409 `billing_quote_changed`, ৳0 is `console_bank_transfer_zero`); a "Talk to us" plan takes Finance's
    typed price and names no price row (`plan_price_id` NULL, allowed only on `bank_transfer`). It is inserted paid
    and settled by 24b's `settleFreePayment()`: same receipt numbering, English receipt emailed to the owners. **No void
    and no refund:** money given back leaves the bank by hand and is written as a payment note
    (`subscription_payment_notes`, platform only, add-only). "Check with SSLCommerz" needs only
    `platform.payments.read`. **Coupons:** once any payment names one (paid or not), its code, kind, value and duration
    are locked (a trigger); its days, uses and plans still change. Every staff action goes to `platformAudit()`, which
    now names its workspace (`platform_audit_logs.workspace_id`), so a workspace's page shows its own history to
    Support without `platform.audit.read`. **Reminders:** the hourly worker job `subscriptions.reminders` emails 7, 3
    and 1 days before the trial or the paid days end (only when no paid period waits, never on the Free plan; the
    text says what comes next: the Free plan, or 7 grace days then read only), and 7, 4 and 1 days before the grace
    ends (its 1st, 4th and 7th day); to every owner and every member with `core.billing.manage`, each in their own
    language, on the first run after 09:00 in the workspace's time zone. A row in `subscription_reminders` (key
    tenant, kind, end, day) and the outbox event `billing.reminder_email` commit together, so none goes twice or is
    lost; the handler drops an email whose end moved. Template `apps/api/src/mail/subscription-reminder-email.ts`.
    Migrations 0099–0100, no new `.env` name. Not built: signing in as a workspace, refunds, a plan given by hand,
    coupons for one workspace, suspending or deleting a workspace, a payments CSV. Guide:
    [docs/step-24d-console-reminders.en.md](docs/step-24d-console-reminders.en.md).
- **Staff sign-in (since 2026-11-30, step 23b):** two steps under `/staff-auth/*` (public, all POST): the password,
  then a 6-digit code from an authenticator app (our own TOTP in `packages/auth`, never Better Auth's `twoFactor`
  plugin: it hooks every email sign-in and would break the ERP's sign-in for staff who are also members) or a
  recovery code. The first sign-in sets the app up (QR) and shows 10 recovery codes once (only hashes kept). A
  sign-in lasts at most 12 hours; the refresh cookie `omnivo_admin_rt` (path `/staff-auth`) lives in its own table
  `platform_staff_refresh_tokens`. The routes answer only `ADMIN_ORIGIN` (dev `http://localhost:5174`), and wrong
  passwords and codes count in Redis (5 per email, 20 per address, 15 minutes). Without `ADMIN_ORIGIN` or
  `CREDENTIALS_KEY` the sign-in answers `503 admin_console_off`. Guide:
  [docs/step-23b-admin-console.en.md](docs/step-23b-admin-console.en.md).
- **The team:** people join only by the command on the server, `staff add --email … --role … --password-stdin`
  (also `staff list` and `staff reset-two-step --email …`; `node dist/staff-cli.js` in `apps/api`, its script
  `staff`, so build first), which also makes the first super admin. The Team
  page (`platform.staff.manage`, super admins only) changes roles, removes people and resets their second step;
  nobody changes their own account there, and the last super admin can't go (the API and a trigger). The audit page
  needs `platform.audit.read` (Super Admin and Finance). `staffPermission: null` on a route means any staff member.
- **People (since 2026-12-11, step 31a):** the console's People page finds any person with an account and helps them
  in: send the confirmation link again, mark the email confirmed by hand, turn the account off or on. Super admins only
  (`platform.accounts.read`, `platform.accounts.manage`); routes `/admin/people…` in
  `packages/contracts/src/console-people.ts`, code `apps/api/src/console/console-people.*`. The console reads a person
  through migration `0113`'s column grants on `users` and the view `platform_person_workspaces`, never a workspace's own
  tables. The writes run as `omnivo_app` (the same `restartVerificationLink()` / `confirmEmailByHand()` in
  `apps/api/src/auth/account-links.ts` as the app's own flow, so a confirm by hand emits `workspace.created` once and
  writes nothing in the workspace's audit log) and switch to `omnivo_platform` for `platform_staff` and
  `platformAudit()`; the three actions with a reason (confirm, off, on) need one. `users.disabled_at` (migration `0112`)
  deletes every session and refresh token at once and is checked at sign-in (403 `account_disabled`, after the
  password, so a wrong password stays `invalid_credentials`), refresh, invitation accept, the email link and the
  password reset (a turned-off person gets no reset email); the access token's last minutes run out (at most 15). No
  email is sent when an account goes off or on. The team's own accounts are never turned off here (409
  `console_person_is_staff`, and a trigger). `users.last_signed_in_at` is written only by a sign-in. Guide:
  [docs/step-31a-people.en.md](docs/step-31a-people.en.md).
- **Deleting a person (since 2026-12-22, step 31b):** "Delete account" on a person's page and "Delete workspace" on a
  workspace's page (only with one owner whose email is not confirmed) open one dialog (`person-delete-dialog.tsx`):
  what goes, then the email typed again and a reason. Super admins only (`platform.accounts.manage`); routes `GET
  /admin/people/:userId/deletion` and `POST …/delete` (204). Only a person who never confirmed the email, is in no
  other workspace and is not on the team, with the workspace their open email link names (none: only the account
  goes), and only while nobody else is in it (members or open invitations) and it has no journal entry, POS sale,
  shop order, plan payment of any status, granted design, launched shop or own domain. The API asks the database
  again inside the delete's transaction. The delete is migration `0123`'s `SECURITY DEFINER` functions (owned by the
  migrator, `EXECUTE` only for `omnivo_platform`): `platform_person_delete_blockers()`,
  `platform_workspace_delete_blockers()`, `platform_workspace_contents()` (the dry run), `platform_delete_workspace()`
  and `platform_delete_user()`, called through `apps/api/src/platform/workspace-delete.ts`. It finds the tables in
  the catalog (every foreign key to `tenants` that is not `SET NULL`, and every `tenant_id` column) and deletes in
  passes until nothing is left, through a `workspace_purge` policy keyed on `app.purge_tenant`. **A new table with
  `tenant_id` and RLS gets that policy in its migration**, or `console-people-delete.int.spec.ts` names it. Audit:
  `workspace.deleted` and `user.deleted` in `platformAudit()` (they keep the email, name, subdomain and reason, since
  nothing else is left). After the commit the cached plan is cleared and the files go on the API's own BullMQ queue
  `storage` (`StoragePurgeQueue`, never the outbox: the workspace's outbox is gone), deleted by the worker's
  `StoragePurgeRunner`. The email and the subdomain can be used again at once. Guide:
  [docs/step-31b-delete-person.en.md](docs/step-31b-delete-person.en.md).
- **The Admin console (`apps/admin`):** its own app on the App UI design system (port 5174, `dev:mock` for MSW,
  Playwright on 4174 in its own CI step), English only through `@omnivo/i18n/admin`, no service worker and nothing
  kept on the device, a sidebar with no module rail: Workspaces, People, Templates, Payments, Coupons, Plans, Publish, Releases,
  Team, Audit log, Your account, each only with its permission. A workspace's shop template is picked on Templates
  (step 42, `platform.designs.manage`, super admins only). `/` opens the first link the person may see (Workspaces
  for a super admin, Support and Finance; Coupons for a catalog manager). The preview link's button shows only with `VITE_WEBSITE_URL` (in a deploy it comes from the `SITE_URL` build argument).
- **The website's pricing (since 2026-12-01, step 23c):** `apps/website` draws its pricing section on every page from
  the newest release (`GET /public/v1/plans`, 3 s): plans as cards, modules and add-ons as a list under them, the
  rules in `src/data/pricing.ts`. The page is `s-maxage=300`; the site keeps the last good answer only for when the API
  fails (30 s then), and with nothing kept hides the section (30 s). After a publish or a restore commits, the API
  puts a job on its own BullMQ queue `website` (never the outbox: a release has no workspace) and the worker asks
  Cloudflare to clear the page by its address. The worker's `SITE_ORIGIN`, `CLOUDFLARE_ZONE_ID` and
  `CLOUDFLARE_PURGE_TOKEN` are all set or none; without the zone and token nothing is cleared (development, CI).
  Cloudflare keeps HTML only with the Cache Rule on the site's host (and a URL Rewrite Rule drops the query string).
  The console's preview link opens `/pricing/preview#<token>`: no book, `no-store`, `noindex`; its script POSTs the
  token to the site's own `/pricing/preview/draft`, which asks the API. Guide:
  [docs/step-23c-website-and-deploy.en.md](docs/step-23c-website-and-deploy.en.md).
- **The console on the servers (since 2026-12-01, step 23c):** its files are in the `web` (Caddy) image
  (`/srv/admin`), built with `ADMIN_URL` and `SITE_URL` (repository variables `DEMO_ADMIN_URL`, `DEMO_SITE_URL`,
  `PRODUCTION_ADMIN_URL`, `PRODUCTION_SITE_URL`), served on `.env`'s `ADMIN_HOST` (`admin.` /
  `demo-admin.omnivosoft.com`), which also sets the API's `ADMIN_ORIGIN`. That host passes `/staff-auth/*` and
  `/admin/*` to the API; the API's own host answers 404 to them, so every staff route is reached only through
  Cloudflare Access. The Access application is made before the tunnel's hostname (and before the merge into
  `main`), and `deploy.sh` stops if the console answers `200`. Caddy does not check Access's token itself (open
  point). On the server, `staff` runs as `docker compose run --rm -T --no-deps -e MIGRATOR_DATABASE_URL api node
  dist/staff-cli.js …`. Setup: [docs/vps-deploy.en.md](docs/vps-deploy.en.md).

## Password reset (since 2026-12-10, step 30)

A person who forgot their password sets a new one from an email link. Guide:
[docs/step-30-forgot-password.en.md](docs/step-30-forgot-password.en.md) (decisions H1–H8).

- **Never Better Auth's own reset** (`sendResetPassword`): it keeps the token in plain text and sends the email inside
  the request. Ours is `password_resets` (migration `0111`, a global table like `users`: no RLS, no tenant), one row per
  person: only the token's SHA-256 hash, `expires_at` 60 minutes after the request, `used_at`. A new request ends the
  old link. The token is made by the worker right before the email goes (like the confirmation link), never in a queue.
- **Routes** (public, POST, `packages/contracts/src/auth.ts`): `/auth/forgot-password` (always 204, whether the email
  has an account or a limit was reached), `/auth/reset-password/check` (204 or 400 `password_reset_link_invalid`,
  uses nothing up) and `/auth/reset-password` (204; `no-store`, clears the refresh cookie). Limits
  (`auth/password-reset-limits.ts`, Redis): 1 email a minute and 5 an hour per address, 20 requests an hour per
  network address (IPv6 /64).
- **The reset**, in one transaction: the row locked `FOR UPDATE`, the new hash saved with `savePasswordHash()`
  (`packages/auth`; `hashPassword()` runs before the transaction), the row used, and every `sessions` row of the
  person deleted (their refresh tokens go with them). Devices are not revoked: the copy and its waiting changes stay
  (H2), and a device opened offline with its PIN stays open until it is online (H7). It never confirms an unconfirmed
  email (H4: confirming emits `workspace.created`). Then `auth.password_reset` goes into the audit log of every
  workspace of the person, and a "Your password was changed" email (H5).
- **Emails** go on the API's own BullMQ queue `account-mail` (`auth/account-mail-queue.ts`, kinds `password_reset`
  and `password_changed`, the job holds only `userId`), never the outbox (a person has no tenant); the worker's
  `AccountMailRunner` sends them in the person's language (`mail/password-reset-email.ts`,
  `password-changed-email.ts`). The link is `${APP_ORIGIN}/reset-password#<token>`.
- **The app:** no sign-in after the reset (H3): the tab is signed out on the device (`signOut('password_reset')`, no
  logout call, the copy kept) and `/login` shows the notice. The staff console's passwords are out of scope (the
  `staff` command resets them).

## Pending work (to do later)

Features we agreed to build later. Nothing here is built yet. When I ask what is left, what to do next or what I
missed, list every item here (and step 28d, Pathao). Before building one, discuss it first (rule 5), then remove
it from this list once it is done.

- **Delete unused workspaces after 3 months (added 2026-11-29, timing agreed 2026-12-08):** a scheduled worker
  job that finds workspaces nobody has signed in to for 3 months. **Agreed flow (2026-12-08):** after 3 months with
  no sign-in, one warning email goes to every owner: the workspace is deleted in 7 days. A sign-in by any member
  in those 7 days keeps it (the clock starts again). With no sign-in by the date, the job deletes the workspace,
  then every person whose only workspace it was (their `users` row, sessions, devices). A person who is also in
  another workspace keeps their account and only loses this membership. Points to decide: whether "used" also
  counts a POS sync or a shop order (a shop that sells while nobody signs in must not vanish), that a paying
  workspace (an active or waiting paid period) or a launched shop is never deleted by the job, freeing its
  subdomain and shop address, deleting its files in MinIO, that books (journal entries, VAT records) may have a
  legal keep period, and whether an account that never confirmed its email goes sooner (for example 7 days after
  sign-up, with no warning, since the address may not be real). It runs on production's real data, so it needs a
  dry-run mode (a list of what would go, in the console), an audit record per deletion (`platformAudit()`) and a
  backup before the first real run. It uses the same delete code as the console's "Delete" (see "Deleting a
  person" under "Platform routes and plans"): step 31b's `platform_delete_workspace()` (migration `0123`) through
  `apps/api/src/platform/workspace-delete.ts`, with `platform_workspace_contents()` as its dry run; this job's own
  rules decide whether a workspace with records may go (then `platform_workspace_delete_blockers()` changes).
  **Warning email (draft, agreed 2026-11-29):** `apps/api/src/mail/workspace-deletion-email.ts`, built like
  `verification-email.ts`: one language per email (the owner's `users.language`, English when empty), not both
  side by side, and the shared `layout.ts` frame. It goes to every owner of the workspace once, 7 days before the
  date (agreed 2026-12-08; the old draft said 30, 7 and 1 days). Dates in the workspace's time zone, in the UI's format (`30 Nov 2026`; in Bangla with
  Bangla digits, `৩০ নভে, ২০২৬`). The layout has no eyebrow or title yet, so `EmailBody` gets an optional
  `title` (and `eyebrow`) for this email.
  - English. Subject: "nirvorshop will be deleted on 30 Nov 2026". Eyebrow: "Action required". Title: "Your
    workspace will be deleted on 30 Nov 2026". Body: "Hi Al Ekram Hossain, nobody has used nirvorshop since 28 Aug
    2026, so it will be deleted on 30 Nov 2026. After that day every record in it (accounts, stock, customers,
    files and the online shop) is deleted and cannot be brought back. To keep it, sign in before 30 Nov 2026.
    Signing in once is enough." Button: "Keep my workspace" (the sign-in page of that workspace; signing in is
    what keeps it, so the link itself never changes anything). Footer: "You get this email because you are an
    owner of nirvorshop on Omnivo." and "Thanks, the Omnivo team".
  - Bangla. Subject: "nirvorshop ৩০ নভে, ২০২৬ তারিখে মুছে ফেলা হবে". Eyebrow: "জরুরি". Title: "আপনার
    workspace ৩০ নভে, ২০২৬ তারিখে মুছে ফেলা হবে". Body: "Al Ekram Hossain, ২৮ আগ, ২০২৬-এর পর থেকে nirvorshop
    কেউ ব্যবহার করেননি, তাই এটা ৩০ নভে, ২০২৬ তারিখে মুছে ফেলা হবে। ওই দিনের পর এর সব তথ্য (হিসাব, স্টক,
    কাস্টমার, ফাইল আর অনলাইন শপ) মুছে যাবে, আর ফেরত আনা যাবে না। রাখতে চাইলে ৩০ নভে, ২০২৬-এর আগে সাইন ইন
    করুন। একবার সাইন ইন করলেই হবে।" Button: "Workspace রাখুন". Footer: "আপনি Omnivo-তে nirvorshop-এর একজন
    owner বলে এই ইমেইল পেয়েছেন।" and "ধন্যবাদ, Omnivo টিম".
  - Only once billing exists (build plan step 23) and the workspace's plan has lapsed, add "If its plan has
    ended, choose a plan after you sign in." / "এর plan শেষ হয়ে গেলে সাইন ইন করার পর একটা plan বেছে নিন।"
  - The words live in the template (like the other emails), not in `en.ts`/`bn.ts`. The names are typed by
    people, so they go through `escapeHtml` (the layout already does it).
- **Country of origin badge in the shop (added 2026-12-08):** nirvorshop sells products with the same name made in
  different countries (Pond's Bright Beauty from India and from Thailand). Today the only way to tell them apart is
  to put the country in the name ("Ponds bright beauty indian"), and the shop shows that name as it is. Build: the
  product (not the shop listing, so purchase, stock and the POS can use it too) gets an optional country of origin,
  an ISO 3166-1 alpha-2 code (`IN`, `TH`, `BD`), never free text. The shop's product card, product page, cart and
  checkout show it as a small badge ("India", in Bangla "ভারত") next to or under the name, so the name can stay
  "Pond's Bright Beauty". Empty = no badge, so a shop that sets nothing looks the same as today. It is shared data
  for every design (Classic and Bento), so the column has a default and the contract field a default (rule:
  "Shared data for every design"). Points to decide: whether it lives on the product or on each variant (one product
  with an Indian and a Thai variant, or two products); the country names come from `Intl.DisplayNames` in the
  shopper's language, so no list of names is kept in `en.ts`/`bn.ts`; the badge's look on Classic's card (where the
  ribbon and badges already sit on the image box) and on Bento's; no flag emoji (no emoji in the shop) and no flag
  pictures unless agreed; whether search finds "indian" or "ভারত" through the country; whether the ERP's product
  form, the product list and printed documents (invoice line, POS receipt) show it too; and, once added, renaming
  nirvorshop's products to drop the country from their names (by hand, the listing's slug stays).

- **A shop's own SMS provider (step 34b, agreed 2026-12-13):** a card in Shop settings like Online payment: a provider
  from our fixed list (never a free address), its keys sealed with `CREDENTIALS_KEY`, the sender name, "Test SMS". Free
  on every plan with the online shop. Waits for the owner to name the providers. Guide:
  [docs/step-34-cod-check.en.md](docs/step-34-cod-check.en.md) § 8.
- **SMS credits in the plans (step 34c, agreed 2026-12-13):** `limit.sms_per_month` (1 credit = 1 SMS part, no carry
  over, 20 in a trial), extra credits as an add-on, the bell and an email at 80% and 100%, and a fall back to "Your team
  calls" when they end. Every SMS of the shop uses them, and the owner ticks which go. Waits for Omnivo's own SMS
  provider. Same guide, § 9.
- **Sign in to a shop by mobile number (agreed 2026-12-15, decision A1 of step 35):** once the SMS reach phones (34b/34c).
  `storefront_shoppers.email` is required today, so it needs a migration.

## Parked: points and campaigns for shoppers (parked 2026-12-15)

The owner decided on 2026-12-15 that the shoppers' account (35a) is enough for now. Nothing here is built, and it is
**not** pending work: don't offer it as the next step, and don't list it under "what is left" except as one line,
"parked". Start only when the owner asks, and discuss it first (rule 5): the decisions below were agreed on 2026-12-15 and
may be old by then. Both need 35a; points (35b) come before campaigns (35c), each on the demo first. The guide's § 11 and
§ 12 ([docs/step-35a-shop-accounts.en.md](docs/step-35a-shop-accounts.en.md)) say the same.

- **35b, points:** a signed-in shopper earns points and spends them in the same shop.
  - **Earning (A5):** at Delivered only, so a cancelled order earns nothing. None for orders from before points were
    turned on. A return takes them back.
  - **The numbers (A7):** ৳100 = 1 point, 1 point = ৳1, for 12 months. These are the start values; the owner turns points
    on in Shop settings and may change all three.
  - **Spending (A6):** at the checkout, as a discount on the items next to the coupon. The two work together, but never
    take off more than the items cost, so the total is never below the delivery charge. They go on the invoice as a
    discount, so the VAT is right.
  - **Data:** a ledger of rows that are only added, never changed (earned, taken back, spent, ended). The balance is their
    sum, never a column of its own.
  - **To decide first:** whether the promised points go into the books as a liability, and what a partly returned order
    gives back.
- **35c, campaigns:** the owner writes to the shoppers who said yes.
  - **What:** a subject, a text, an optional coupon and a date. It also shows in the account page of everyone signed in.
  - **Who gets the email:** only shoppers with `marketing_consent_at` (the box "Email me about offers", unticked at
    first, A8). The box is hidden since 2026-12-15, because no email would come. The column, the API and the words
    (`shop.account.marketing`) are there: 35c puts the box back in `components/account/AccountBody.astro`.
  - **Unsubscribe:** a link in every email, one click, no sign-in. It clears the same consent.
  - **Sending:** slowly, in batches, so one shop's campaign never holds up another shop's sign-in codes.
  - **To decide first:** the limit of campaign emails per plan (A9: the owner gives the numbers, because Omnivo pays for
    each email), and a sender address of its own, so spam complaints never hurt invoices and sign-in codes.

## App UI design system (approved 2026-09-24)

Every screen in the ERP app, Admin console and auth flows (login, sign-up) uses this
system. Reference mockups: login, sign-up, admin (Omnivo artifacts, v3). Treat the
values below as the source of truth. Do not invent new colors, sizes or radii. If
something is missing, extend this section first, then use it.

**Character:** minimal, light, corporate, still attractive. The audience is garments,
pharmaceutical, distribution and manufacturing companies in Bangladesh, so the UI has
to feel like trustworthy business software. Attractiveness comes from spacing, crisp
type, soft shadows and real, industry-specific content, never from decoration.

**Never in the app UI:** WebGL/3D, glassmorphism, tilt or parallax, gradients as
decoration, glow, dark-luxury themes, security-print or ornamental patterns, emoji,
more than one accent color. (Both directions were tried and rejected.) Heavy 3D and
motion belong only on the marketing website, per the section below.

### Color tokens

Define these as CSS variables and map them into Tailwind (see "Tailwind wiring"). Use
only the tokens in components, never raw hex values.

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F6F7F9` | `#0B0F17` | Page background |
| `surface` | `#FFFFFF` | `#111722` | Cards, inputs, sidebar, table |
| `subtle` | `#F1F3F6` | `#171E2B` | Table header, hover rows, KPI wells, secondary fills |
| `line` | `#E4E7EC` | `#212938` | Card borders, dividers, table rules |
| `line-strong` | `#D0D5DD` | `#2F394B` | Input and secondary-button borders |
| `ink` | `#0F1728` | `#EEF1F6` | Primary text, headings, numbers |
| `ink-2` | `#475467` | `#A3ADBD` | Body/secondary text, nav items |
| `ink-3` | `#8A94A6` | `#6B768A` | Labels, hints, placeholders, axis text, icons at rest |
| `brand` | `#1F47B5` | `#7C9CF2` | The single accent: primary buttons, links, active nav, focus, chart line |
| `brand-hover` | `#193B97` | `#95AFF5` | Primary button hover |
| `brand-soft` | `#EDF1FB` | `#16203A` | Active nav background, selected card, brand pill, auth side panel |
| `brand-line` | `#C9D5F3` | `#2A3A66` | Borders on brand-soft areas, secondary bars |
| `brand-ink` | `#FFFFFF` | `#0B0F17` | Text/icons on `brand` |
| `good` / `good-bg` | `#0A7A4B` / `#ECF8F1` | `#4CC98F` / `#0E2A1E` | Success, active, synced, positive change |
| `warn` / `warn-bg` | `#B25E09` / `#FEF6E7` | `#F2B35A` / `#2C2211` | Pending, delayed sync, attention |
| `crit` / `crit-bg` | `#B42318` / `#FEF1F0` | `#F4837A` / `#321614` | Errors, failed payment, overdue, destructive |
| `overlay` | `rgb(15 23 40 / .45)` | `rgb(0 0 0 / .6)` | Dialog backdrop only |

Rules:
- Status colors (`good`/`warn`/`crit`) are semantic only. Never use them as a second
  accent or a chart series color. Always pair them with an icon and a label, never
  color alone.
- The dark theme follows `prefers-color-scheme` plus a `[data-theme="dark"]` override
  (`[data-theme="light"]` must beat a dark OS). Set `color-scheme: dark` on the dark
  palette.
- Focus ring: `0 0 0 4px` of `brand` at 14% opacity (dark: 20%), plus a `brand` border
  on inputs. Error inputs use a `crit` border and a `crit-bg` ring.

### Typography

- **Family:** `Geist` (400, 500, 600) for everything, and `Geist Mono` (400, 500) only
  for code-like values: workspace URLs in monospace contexts, IDs, keyboard hints.
  Fallback stack: `"Geist Variable", "Noto Sans Bengali", "Segoe UI", system-ui,
  sans-serif`. `Noto Sans Bengali` is in the stack for the `৳` glyph and Bangla text.
  Self-host the fonts (`@fontsource-variable/geist`, `@fontsource-variable/geist-mono`,
  `@fontsource/noto-sans-bengali` weights 400/500/600) rather than calling Google Fonts
  at runtime (the app is offline-first).
- **Font-family names:** the variable fontsource packages register the families as
  `"Geist Variable"` and `"Geist Mono Variable"`, not `"Geist"`. Writing `"Geist"` in a
  stack silently falls back to the system font, with no error.
- **Server PDFs** (pdfkit, `apps/api/src/pdf/text.ts`) draw Bangla with Hind Siliguri
  (`@fontsource/hind-siliguri`), not Noto Sans Bengali: pdfkit's shaper (fontkit) breaks Noto's ন্দ্র
  (কেন্দ্র, চন্দ্র). The app's screens keep Noto Sans Bengali.
- **No other families.** No serif display faces. Hierarchy comes from size and weight
  only.
- Headings use weight 600, `letter-spacing: -0.02em` and `text-wrap: balance`. Large
  numbers use `-0.03em`.
- Every number that lines up or updates (money, counts, tables, KPIs) uses
  `font-variant-numeric: tabular-nums` (Tailwind `tabular-nums`).

| Role | Size / line-height | Weight | Where |
|---|---|---|---|
| `display` | 34px / 1.15 | 600 | Auth side-panel headline only |
| `h1` page title | 26px / 1.2 (auth form: 28px) | 600 | Page headers ("Overview", "Sign in") |
| `h2` section | 24px / 1.25 | 600 | Wizard step titles |
| `kpi` | 26px / 1.1 | 600 | KPI values |
| `h3` card title | 15px / 1.4 | 600 | Card and panel titles |
| `body` | 14.5px / 1.5 | 400 | Default body, inputs, buttons |
| `body-sm` | 13.5px / 1.45 | 400–500 | Table cells, nav items, list rows, secondary buttons |
| `label` | 13px / 1.4 | 500 | Form labels, card subtitles (`ink-3`) |
| `caption` | 12px / 1.35 | 500 | Pills, KPI labels, table headers, footnotes |
| `micro` | 11px / 1.3 | 400 | Chart axes, and the module rail's labels (500) |

Exception: the auth side-panel product preview (`apps/app/src/components/auth-preview.tsx`)
is a scaled-down illustration of the real UI, so it may use the mockup's smaller sizes
(20px KPI value, 12.5px and 11.5px text) as arbitrary values. Only that file.

### Shape, spacing, elevation

- **Radius:** `10px` for controls (inputs, buttons, list rows, industry cards). `14px`
  for cards and panels. `8px` for small items (nav items, chips, table avatars, icon
  tiles). `999px` for pills. `20px` only for the large auth side panel.
- **Spacing:** 4px base. Common steps are 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32.
  Card padding is 20px (32px for wizard panels, 22px/18px on mobile). Gaps between
  cards are 20px. Form field stacks use an 18–20px gap. Label-to-input gap is 6px.
- **Page gutters:** content padding is 32px on desktop and 16px on phones. Never let
  the page body scroll sideways; wide tables scroll inside their own container.
- **Shadows (light):**
  - `shadow-sm`: `0 1px 2px rgba(16,24,40,.05)` on inputs, buttons and cards at rest.
  - `shadow`: `0 1px 2px rgba(16,24,40,.04), 0 8px 24px -6px rgba(16,24,40,.10)` on
    wizard panels and tooltips.
  - `shadow-lg`: `0 2px 4px rgba(16,24,40,.04), 0 24px 48px -12px rgba(16,24,40,.16)`
    on floating previews, popovers and toasts.
  - The dark theme uses the same offsets with black at 30–60%.
  - Tailwind utilities (see "Tailwind wiring"): `shadow-sm`, `shadow-md` (the design's
    `shadow`, because Tailwind v4 has no bare `shadow`), `shadow-lg`, plus `shadow-ring`
    and `shadow-ring-crit` for the focus rings.
- **Borders:** 1px `line` on every card. Lift with a shadow only when an element
  floats. Not everything needs to be a card.
- **Layout:** the app shell is a 72px module rail, a 244px module menu and fluid
  content. The rail holds the eight modules; the menu holds only the open module's
  links, so no screen ever shows more than about twelve of them. Below 860px both
  collapse into the top bar: the modules are one horizontally scrolling row and the open
  module's links are the row under it. Grids collapse to one column on phones.

### Components

- **Primary button:** `brand` background, `brand-ink` text, weight 500, 14.5px, height
  42px (36px for `sm`), radius 10px, padding 0 16px, `shadow-sm`, hover `brand-hover`.
  Use one primary button per view.
- **Secondary button:** `surface` background, 1px `line-strong` border, `ink` text,
  hover `subtle`.
- **Text link / inline action:** `brand` text, weight 500, underline on hover (3px
  offset).
- **Input:** height 42px, `surface` background, 1px `line-strong` border, radius 10px,
  17px leading icon in `ink-3` (it stays `ink-3` on focus), `shadow-sm`. Hover border is `ink-3`. Focus uses a `brand` border plus the ring.
  Suffixes/prefixes (`.omnivo.app`, `+880`) sit inside the control in `ink-3`/`ink-2`.
- **Form label:** sits above the input, 13px/500 `ink`. Optional fields say
  "(optional)" in `ink-3`. Errors show below the input as `crit` text with an
  `Alert02` icon, and the message says what to fix. A field never grows wider than its
  grid column (`Field` is `grid-cols-1`).
- **Checkbox:** 17px, radius 5px, checked fill `brand` with a `brand-ink` `Tick02` icon.
  The label sits to the right (13.5px `ink-2`) and clicking it toggles the box. A
  checkbox with a hidden label (`hideLabel`) still needs a label for screen readers.
- **Checkbox group:** a `fieldset` with a 13px/500 `legend`, the checkboxes in a 1px `line`
  box (radius 10px, 12px padding), and the hint or error below like a form field. Use it
  for picking several of a few (roles, modules).
- **Permission matrix:** a table card with the permission names as sticky row headers
  (label plus the key in `Geist Mono` `ink-3`), one column per role, group rows in `ink-3`
  caption text, and a sticky save bar (card, `shadow-md`) that appears only when something
  changed. Locked cells are checked and disabled.
- **Money input:** a `৳` prefix inside the control, the value right-aligned and
  `tabular-nums`, shown grouped (`18,42,600.50`) when not focused. Focusing it (Tab or a
  click) shows the plain digits and selects all of them, so typing replaces the amount. The input always
  shows ASCII digits; Bangla digits typed on a Bangla keyboard are accepted and
  converted. The form value is a decimal string, never a `number`.
- **Discount input:** `DiscountInput` from `@omnivo/ui`, the money input's box with a number (right-aligned,
  `tabular-nums`, 2 decimals) and a native `%` / `৳` select inside it on the right, after a 1px `line` divider,
  13.5px/500 `ink-2` with an `ArrowDown01` icon. The select is the unit, so there is no `৳` prefix. The ring
  shows while either part has the focus. The form value is a decimal string plus a type (`percent` | `amount`).
- **Date picker:** the trigger looks exactly like an input, with a `Calendar03` leading
  icon. The calendar opens in a popover; the selected day is filled `brand` with
  `brand-ink` text, today is `brand` text at weight 600. Form values are ISO date
  strings (`2026-09-23`), read and written with local date parts, never UTC. The
  calendar's code loads the first time the picker opens (`calendar.tsx`); the button is
  there at once.
- **Pill / status badge:** 12px/500, radius 999px, padding 2px 8px 2px 6px, soft
  background plus a matching icon. Variants: `good` (Active, Synced), `warn` (Sync
  delayed), `crit` (Payment due), `brand` (Trial, Recommended), neutral (`subtle` +
  `ink-3`, e.g. Suspended).
- **Card:** `surface`, 1px `line`, radius 14px, `shadow-sm`. The header is a 15px/600
  title plus a 13px `ink-3` subtitle, padded 18px 20px 0.
- **KPI strip:** `KpiStrip` from `@omnivo/ui`, one card split into one to four equal cells by 1px `line` rules (the
  card's `line` background showing through a 1px gap); four cells are two by two on a phone. Each cell has a
  caption label, a 26px/600 value, an optional 12px `ink-3` line under it, and an optional 12px/500 change line:
  `good` with an arrow up, `crit` with an arrow down, or `ink-3` with no arrow when it only compares. The words say
  more or less too, so the color is never the only sign.
- **Statement table (trial balance, profit and loss, balance sheet):** a real `<table>` in a card (`surface`,
  1px `line`, radius 14px, `shadow-sm`), not the DataTable: section headings as `ink-3` caption rows, accounts
  indented 16px per level (code in `Geist Mono` `ink-3`), groups and totals at weight 500, total rows on
  `subtle`, the report's own total in `<tfoot>`. Amounts right-aligned, `tabular-nums`, 2 decimals. It stays a
  table on phones: it scrolls sideways inside its card with the account column sticky. A ledger account's
  name links to its ledger with the report's dates.
- **Balance check pill:** `good` "Balanced" or `crit` "Out by ৳x", next to the report's dates.
- **Table:** header row on `subtle` with 12px/500 `ink-3` text. Cells are 13.5px with
  12px 20px padding and 1px `line` rules. Row hover is `subtle`. Numbers are
  right-aligned and `tabular-nums`. The first column is a 30px avatar tile
  (`brand-soft`/`brand` initials) plus the name and an `ink-3` sub-line. Wrap tables
  in an `overflow-x-auto` container.
- **Data table:** the table is itself a card (`surface`, `line` border, radius 14px,
  `shadow-sm`), so never nest it inside another card; put a section header above it.
  Long lists are virtualized, with a sticky header. Sortable headers show an
  `ArrowUpDown`/`ArrowUp01`/`ArrowDown01` icon and set `aria-sort`. Below 860px every
  table becomes a list of cards: each column opts in with `meta.card` (`title`,
  `subtitle`, `trailing`, `detail`), and columns without it are hidden on phones.
  Paged lists sort on the server (`sorting` prop) and load the next page with
  `onEndReached`. A list whose rows are on the device (the active products and customers) searches, filters and
  sorts in the browser and shows 100 more rows at its end (`onEndReached`); its Archived tab stays a paged server
  list, online only.
  **Selection (step 32):** the `selection` prop adds a checkbox first on every row (beside the card on a phone, with
  "Select every product shown" above the list) and one in the header (`indeterminate` when some are ticked; it ticks
  the rows loaded so far, never the whole list). A ticked row is `brand-soft`; a row that can't be picked has a
  disabled box. The page keeps the ids, with the filter they were ticked under: a new search starts with none. The
  box's click and Space never open the row.
- **Selection bar:** `SelectionBar` (`apps/app/src/components/selection-bar.tsx`), what to do with the ticked rows:
  sticky at the bottom (a card with `shadow-md`, a named `section`), "3 selected" (500, `role="status"`), Clear
  (secondary `sm`), then on the right an optional 13px `ink-3` reason and the one primary button. While it shows, the
  page header's primary button is secondary.
- **Products list's shop tools (step 32):** with `storefront.manage`, the shop set up, online, on the Active tab: a
  "Shop" column right after the product (the listing pills In the shop / Draft as a link to the listing, or a dash),
  and, with the shop in the plan, the selection with "Add to shop" (`Store04`) in the bar. A service, and a product
  whose every variant is in the shop, can't be ticked. For everyone else the list has none of it.
- **Tree list:** `TreeList` from `@omnivo/ui`, for lists with a parent (chart of accounts, product categories).
  A card (`surface`, 1px `line`, radius 14px, `shadow-sm`) of nested lists; rows 44px high with a 1px `line`
  rule, hover `subtle`, indented 16px per level. Each group has a 28px show/hide button (`ArrowRight01` closed,
  `ArrowDown01` open, 16px `ink-3`, no rotation) with `aria-expanded`; rows without children get an empty
  28px box so codes line up. The page keeps the open state; while a search is on, every group on the way to a
  match is open. Codes in `Geist Mono` `ink-3` `tabular-nums`, group names `ink`/500, others `ink-2`. A row
  action that would repeat on every row (an "add here" button) shows on row hover or focus with a mouse
  (`pointer-fine:`), always on touch screens.
- **Page header:** the 26px `h1` page title, a 13px `ink-3` description below it, and
  the view's actions on the right (they wrap below the title on phones).
- **Overview (`/`):** the page header ("Overview", the branch select on the right: `Building03`, "All branches"
  first, only with a card it changes and more than one active branch), then the KPI strip (Sales today, Sales this
  month, Gross margin this month, Cash and bank), "Sales, last 30 days" (the line chart, two thirds) beside "Top
  products" (one third), then the cash accounts, the dues ("Customers owe" above "Owed to suppliers" in one card,
  the overdue part in `crit` with `Alert02`, or "Nothing overdue") and "Low stock" (a `warn` count pill,
  `PackageOutOfStock`, "40 of 200 strips", the emptiest first). Each card shows by its own permission, and a card
  alone takes the whole row. A role with no card gets the empty state "No numbers for your role". The branch
  changes the sales, the margin and the top products only. Amounts are whole taka. The page asks again every
  minute. Offline it shows the answer the device kept (sealed), "As of 10:42" in the header's line, a neutral
  document notice, and the branch select disabled; with nothing kept, "Needs a connection".
- **Sales and purchase reports (`/reports/sales`, `/reports/purchases`):** the page header with the Export menu; a
  card of filters (period preset and dates, Group by, branch, customer or supplier group, category); the KPI strip with
  the server's totals, never a total row at the end of a paged table (Sold, Returns, Net sales, and Margin only with
  `inventory.stock.value`; Billed, Debit notes, Net purchases); then a data table, sorted on the server and paged,
  whose columns come from the answer (`withCost`). A row that stands for many things ("Walk-in customers", "No
  category", "Expenses", "Products") has an icon on `subtle` in place of the initials, so it never reads as one more
  party. On the sales report, between the strip and the table, the books' line ("In the books: ৳39,19,000" and a "Books
  agree" or "Out by ৳x" pill, the difference to the paisa); with a customer group or a category, a neutral sentence
  instead. Online only ("Needs a connection").
- **Aging (`/reports/ar-aging`, `/reports/ap-aging`):** the page header with the Export menu; as-of date, customer or
  supplier group, "Everyone / Overdue only" (the day and the filters are in the address, the sort is not); the KPI
  strip (Total due, Overdue with "৳8,000 over 90 days" under it, Advances, Balance); a data table sorted A to Z at
  first: name (a link that keeps the day), Current, 1–30, 31–60, 61–90, Over 90, Total due, Advances, Balance. A zero
  is a dash. The balance reads in words ("৳50,000 in advance", "They owe you ৳50,000"). From 860px a name keeps 192px
  (`min-[860px]:min-w-48`), and the table scrolls inside its own box. The books' line sits between the strip and the
  table, with a neutral sentence under "Overdue only".
- **A party's aging page (`/reports/ar-aging/$customerId`, `/reports/ap-aging/$supplierId`):** a back link that keeps
  the day and the filters, the party's name as the title, the same KPI strip and books' line as its row, then its open
  documents, oldest due date first and not sortable (number as a link, date, due date, total, still open, days overdue,
  age; a bill has "Their bill PSM/2026/0412" under the number), and its advances.
- **VAT report (`/reports/vat`):** the page header with the Export menu; period (last month at first, the month
  presets and dates) and branch; the KPI strip: Output VAT ("৳75 taken off by credit notes and POS returns" under it),
  Input VAT ("taken off by debit notes", and "৳450 on bills with no Mushak 6.3 number"), Net VAT without its sign and
  in words ("To pay", "To carry forward", "Nothing to pay"); the books' line for each side; the rates as a statement
  table in a card (a sticky first column, "VAT 15% · 15%" with its kind under it, zero-rated and exempt each their
  own row, the total in `<tfoot>`); then a section header "Documents" with an Output / Input segmented control and a
  data table in the register's order, not sortable (number as a link with its kind, date, customer or supplier, BIN,
  and on Input the Mushak 6.3 number or a `warn` "No Mushak 6.3" pill, before VAT, VAT; a credit or debit note is a
  minus). Every amount on the page with paisa, because it fills in a return. Online only.
- **Stock movement (`/reports/stock-movement`):** the page header with the Export menu; period (this month at first),
  warehouse, category, "Only what moved / Also what did not move"; the KPI strip (Products, with "In each product's
  base unit, so the quantities have no total", Opening value, Closing value); a data table sorted on the server and
  paged, one row per variant in its base unit: product (a link to its stock card), Opening, Purchased, Sold,
  Transfers, Adjusted, Closing, then Opening value and Closing value. A zero is a dash; a minus in Transfers is stock
  still on the way, and a line under the table says so. Without `inventory.stock.value` the value cells and KPIs are
  left out. Online only.
- **Scheduled emails (`/reports/schedules`, `core.report.schedule`):** the page header with no New button (a schedule
  is made from a report's Export menu, "Email on a schedule"), "5 of 20 scheduled emails", and a data table (cards on a
  phone), not sortable: the report (a `brand-soft` icon tile, its name and its filter lines in 12px `ink-3`), when
  ("Every Sunday at 08:00"), sent to ("3 people", and "1 person gets nothing" in `warn`), the next email and "Last sent
  …" or "Not sent yet", the status (Active `good` `CheckmarkCircle02`, or Paused neutral `PauseCircle` with its
  reason under it) and a row menu: Change, Pause or Resume, Delete (asks first). Only the schedules of reports the
  person may read. Empty state: "Open a report, like the sales report, choose Export, then Email on a schedule."
- **Schedule dialog:** the dialog, "Email the VAT report on a schedule" or "Change the VAT report email". File (Excel
  or PDF); How often, then Day (weekly) or Day of the month (1–28, monthly), and Time (whole hours, in the workspace's
  time zone), with a hint of what each email holds ("Each email has the 7 days up to yesterday."); the filters as
  lines on `subtle`, never boxes (they never change once saved); "Send to", a checkbox group of the members who may
  read the report (up to 10). On a change, someone who may not read it any more is listed unticked and disabled with
  "Gets nothing: may not read this report now", and saving drops them. "Schedule email" / "Save changes".
- **Section header:** a 15px/600 title plus a 13px `ink-3` subtitle with no card and no
  padding, used above content that is already a card (such as a data table).
- **Empty state:** centered, a 40px `brand-soft`/`brand` icon tile (radius 8px), a
  15px/600 title, a 13.5px `ink-2` description that says what to do to fill the view,
  and an optional action button. When something failed to load, the tile is `crit-bg`/`crit` (`tone="crit"`), with
  Retry as the action.
- **Device copy states:** `LocalState` (`apps/app/src/components/local-state.tsx`), what a list read from the
  device shows in its place while the copy is not ready, as an empty state: not set up (`ComputerPhoneSync`, a
  "Choose the branch" button), copying (`CloudDownload`, a 12px `ink-3` `tabular-nums` `role="status"` count, "1,250
  items copied so far"), copy failed (`CloudOff`, Retry), offline with no copy (`WifiDisconnected02`), storage
  refused (`HardDrive`), device removed (`ComputerRemove`). A picker shows only the title, as its status line. A
  problem that needs a reload (`sync_protocol_mismatch`) is a neutral document notice above the list, which still
  shows the copy, with a Reload text link. A server-backed tab offline is the empty state "Needs a connection"
  (`WifiDisconnected02`).
- **Device branch dialog:** after sign-in, when the workspace has more than one active branch: the dialog, "Which
  branch is this device in?", a select that starts empty ("Pick a branch", active branches only), "Not now"
  (secondary) and "Use this branch" (primary), then the toast "This device is set up for Chattogram depot". Closing
  it any way is "Not now".
- **Device lists (My devices, Devices):** a data table (cards on a phone) with no row click; a row's actions are a
  menu (`MoreHorizontal` icon button, "Actions for Front desk PC"): Rename, Change branch (only on this device's
  row, with its copy ready) and Revoke; a revoked device has no menu. The first column is a 30px `brand-soft` tile
  with a `ComputerPhoneSync` icon, the name, a `brand` "This device" pill (`ComputerCheck`) on this browser's row,
  and for a revoked one "Revoked by Nusrat Jahan · " and the date and time in 12px `ink-3`. Columns: device, person
  (workspace list only), branch, last synced ("Never synced"), status. My devices is in the account menu, for
  everyone; Devices is in the Workspace group with `core.device.manage`, with a search (device or person), a
  branch select and an Active / Revoked segmented control, sorted on the server by name or last sync.
- **Device status pills:** Active (`good`, `CheckmarkCircle02`), "Not synced for 3 days" (`warn`, `Time04`, in
  Active's place 24 hours after the last sync), Revoked (neutral, `ComputerRemove`).
- **Device dialogs:** Rename (one name box), Change branch (only on this device: the copy of the old branch is
  deleted and the new one copied; a neutral notice and a disabled button while offline, or while changes wait,
  with a Sync link; the select leaves out the current branch), Revoke (says it stops syncing and signs out at
  once, that changes not synced on it are lost, and that a revoked device cannot be restored; on this device it
  says how many changes wait). Cancel (secondary) and "Revoke device" (primary).
- **Revoked sign-out:** a device that finds out it was revoked deletes its copy and signs out; the sign-in page
  then shows a neutral document notice, "This device was revoked, so its data was deleted and you were signed
  out.", until the next sign-in, which asks the branch again (a new device).
- **Sync line (sidebar):** the last item of the module menu, under a 1px `line` rule, so it shows in every module
  (and in the phone's top bar, after the module's links), linking to `/sync`:
  `Wifi01` and "Online" (or "Syncing…"), `WifiDisconnected02` and "Offline". The count on the right is the changes
  waiting on the device, or, when any was refused, the refused ones in `crit`. 24 hours after the last sync, "Last
  synced 2 days ago" in `warn` takes the place of the words (the icon still says online or offline), unless it is
  syncing. Its accessible name is the whole sentence ("Sync: Offline, Last synced 2 days ago, 2 changes waiting").
- **Outbox pills:** a change on the device is Waiting (`brand`, `Clock01`), Sending (`brand`, `CloudUpload`) or
  Needs attention (`warn`, `Alert02`). A row read from the device that the server has not got yet has a neutral
  "Not synced" pill (`CloudUpload`); a customer without its code yet says "No number yet". A change that waits for
  another stays Waiting, with "Waits for Sylhet Pharmacy to sync first" under it.
- **Device mode on a form:** offline (or online, for a customer with changes still on the device), the customer
  and sales order forms show a neutral document notice that says the work is saved on this device and sent when
  the connection is back, and their primary button says "Save on this device". An order saved this way is a
  draft: no "Confirm order". Then the toast "Saved on this device. It syncs when the connection is back." 7 days
  after the last sync, offline, the notice is `warn` and says the device can't save new work offline, and there is
  no save button. The changes already waiting still go when the connection is back.
- **Sync page (`/sync`):** the page header (title, description, "Sync now" secondary with
  `ArrowReloadHorizontal`, disabled offline), a 13px `ink-3` "Last synced …" line (24 hours after the last sync it
  says "Last synced 2 days ago", with a `warn` document notice under it about what may be out of date; after 7 days
  the notice says that new work stops until the device syncs), then two cards: "Kept from the
  server" (only when there is a notice: the customer's name and "Not changed: Credit limit" in 12px `ink-3`, a
  Dismiss text link per row) and "Changes on this device", a list with 1px `line` rules. A row: what the change is
  ("New customer Sylhet Pharmacy"), when it was saved, its pill, and for a refused one the error in `crit` with an
  `Alert02` icon. On the right, Edit (a text link), Retry (secondary `sm`, refused ones only) and Discard
  (secondary `sm`); none while it is Sending. Discard asks first in a dialog that says how many changes that need
  it go with it. With nothing waiting: the empty state with `CloudSavingDone01`, "Everything is synced".
  A POS sale ("Sale POS1-000124", "3 lines · ৳2,300") has no Edit, and Discard only once the server refused it.
  A shift's open and close are named by the shift's number, a pay in or out by its sentence; none shows an amount.
  A return is "Return POS1-R000012" with its line count under it ("2 lines"), and no amount.
- **Orders on the device:** above the sales orders list, a section header "On this device · not synced" and its
  own table (cards on a phone) of the drafts in the outbox, each with "No number yet" and its pill. Offline, the
  server's list below is the empty state "Needs a connection".
- **Sign-out with changes waiting:** the dialog "Sign out and lose the changes?", which says how many changes have
  not synced; "Sign out anyway" (secondary, pushed left) and "Stay signed in" (primary).
- **Update notice:** `UpdateNotice` (`apps/app/src/components/update-notice.tsx`), outside the router so it stays on
  every page. The toast's look (`ink` background, `bg` text, radius 10px, `shadow-lg`), fixed at the bottom (centered
  on a phone, bottom-right from `sm`), `role="status"`, with a `bg`/`ink` Reload button; it never closes by itself and
  has no close button. "A new version of Omnivo is ready. Save what you are working on, then reload." in the tab
  that may reload; "Omnivo was updated in another tab. Reload this tab to keep working." in the others. The app
  never reloads by itself.
- **Plan banner:** `PlanBanner` from `@omnivo/ui`, drawn by `AppShell`'s `banner` slot: one full-width line above
  `<main>` (not inside it), edge to edge across the content column with a 1px bottom rule in its tone, 13.5px,
  padded 10px and the page's gutters (16px / 32px), a 17px icon, a `<section>` landmark labelled "Plan" (never `role="alert"`), no close button, `print:hidden`.
  Only when there is something to do (`planNotice()`): the trial or the paid days end within 7 days with nothing paid
  after them (`brand-soft`/`brand`, `Clock01`; from 3 days `warn-bg`/`warn`, `Hourglass`), "Your plan ended on …"
  (past due, `warn`, `Hourglass`), read only (`crit-bg`/`crit`, `Alert02`). The Free plan and more than 7 days left
  have none. The action ("Choose a plan", "Pay now", 500, underline on hover) is a link to `/billing/plans` in the
  banner's own text color, never `brand` on `warn` or `crit`; without `core.billing.manage` the sentence ends "Ask a
  workspace owner to choose a plan." with no link.
- **Locked menu link:** a link whose plan flag is off stays in the menu with a 14px `SquareLock02` icon on the right
  (`aria-hidden`, after the count in one `ml-auto` box; `brand` on the active link) and ", not in your plan" in its
  accessible name (`NavItem`'s `lockLabel`). The rail's items get no lock.
- **Locked feature:** `PlanLockedNotice` (`apps/app/src/components/plan-parts.tsx`), a neutral document notice with
  `SquareLock02` under the page header: "Purchase: requisitions, orders and bills is not in your plan. What was
  started here can still be opened and finished.", with "See plans" (or "Ask a workspace owner…"). The page's "New …"
  buttons (and its empty state's) are hidden. `PlanLockedState`, the empty state with a `SquareLock02` tile, takes
  the place of a page that only sets the feature up (Approval levels, the POS's register chooser and "Open a shift").
- **Limit line:** `LimitLine` under the page header of Team, Branches and POS registers, 13px `ink-3`: "4 of 5
  users" (members and open invitations; Branches and registers count the Active ones). At the limit it is
  `warn`/500 with a 15px `Alert02` and says what frees a place ("Full. Archive a branch to add another."), and
  the add button stays, disabled. No line when the limit is unknown or none, or when Team's members fill more than
  one page.
- **Plan and billing (`/billing`):** the page header with the primary link "Choose a plan" (trial, Free), "Pay for
  the next period" (ended) or "Change plan"; a return notice when the address has `?payment=<id>` (paid with the
  receipt's number, `good`; "Checking the payment with SSLCommerz…" while started, which asks `check` once, then
  every 4 seconds for a minute, then "Check again"; `warn` for failed, cancelled, expired or not opened, with "Try
  again" to `/billing/plans?from=<id>`); then "Your plan" (the name, a status pill, one sentence of dates, "Then
  Growth, by the year, from 30 Dec. Already paid." when a period waits, and what it has: each feature with an icon
  and `sr-only` ", not in your plan" when missing) beside "Usage" (one row per limit, a `brand` bar, "4 of 5" or "4 ·
  no limit", `warn` "Full" and "Over the limit" pills); then "Payments", a data table (cards on a phone) paged by the
  server, newest first, not sortable: date, plan and interval, what it did, total, status, receipt ("Download
  OMN-2026-27-00001", or "Preparing the receipt…" asked every 5 seconds for a minute). Offline: "Needs a connection".
- **Plan status pills:** Trial (`brand`, `Clock01`), Active (`good`, `CheckmarkCircle02`), Payment due (`warn`,
  `Hourglass`), Read only (`crit`, `Alert02`).
- **Plan payment statuses:** Waiting for the payment (`brand`, `Clock01`), Paid (`good`, `CheckmarkCircle02`), Failed
  (`CreditCardNotAccept`), Cancelled (`CancelCircle`), Expired (`Hourglass`), Page did not open (`Unlink04`), the last
  four neutral (a refused card is not `crit`). A paid payment whose days have not started has a second `brand` pill,
  "Starts 30 Dec".
- **Choosing a plan (`/billing/plans`):** a "Plan and billing" back link, the page header, a Month / Year segmented
  control, the plan cards from the website's release (`GET /public/v1/plans`) as radio cards in a label (the
  selectable card's look: name, the badge as a `brand` pill with `Star`, a neutral "Your plan" pill
  (`CheckmarkCircle02`), the chosen interval's price, "৳2,500 a month, paid yearly" rounded down, the bullets);
  "Talk to us" and the ৳0 plan are plain cards with no radio. It starts on the `?from=` payment's choice, else
  `chosenPlanCode`, else the current plan, else the highlighted one. Then the add-ons (a quantity box, 1–100, "Add" /
  a remove icon button) and a coupon form (an input with `CouponPercent`, "Apply"; Enter applies). Beside them,
  sticky from `lg`, the price card "What you pay": the lines, "For the days left", the coupon, "Unused days of your
  plan", the total at 500, when it starts, the coupon's problem in `crit`, and "Pay ৳1,250" (primary, full width;
  "Change the plan" at ৳0) with "You pay on SSLCommerz’s page…" under it. The quote is asked 300ms after the last
  change; the old total stays at 60% opacity meanwhile. Pay is disabled while a quote works, after a refusal and
  while a typed coupon was not taken. `409 billing_quote_changed`: "The price changed" above the new quote; `503
  billing_payments_off`: "Paying is not open yet", no Pay.
- **Test payment page (`/billing/test-payment?tranId&amount`):** no shell, the `bg` page with the logo over one
  centered card (at most 440px, padding 24px, 18px on phones): "Test payment", a `subtle` notice ("This is Omnivo’s test page, not SSLCommerz. No money
  moves."), Amount and Transaction (`Geist Mono`), and one real form that posts to the API's return path with three
  submit buttons, each its own `val_id`: "Pay ৳1,250" (primary), "Fail the payment" and "Cancel the payment"
  (secondary). A link cut short shows one sentence instead.
- **Console Workspaces (`/workspaces`, `platform.workspaces.read`):** the page header ("Every workspace, newest first:
  who owns it, its plan and when its days end."), a search box ("Name, address or owner’s email", 300ms after the
  last key) and a state select (`FilterHorizontal`, "Every status" first), both in the address with `replace`; a data
  table (cards on a phone) paged by the server, newest first, not sortable: Workspace (a `Building06` avatar tile, the
  name, the subdomain in `Geist Mono` `ink-3`), Owner (the first owner's email, "and 2 more owners", or "No owner"),
  Plan (the plan's name and the state pill; a trial row the pill alone), Ends (the one date that matters: the trial's
  or the paid days' end, the day it goes read only, the day it went read only, nothing on Free), Made. A row click
  opens the workspace. Empty: "No workspaces yet", or "No workspace matches" with "Show every workspace".
- **Console workspace page (`/workspaces/$tenantId`):** a "Workspaces" back link (`ArrowLeft01`), the name with its
  state pill, the subdomain and "Made …" under it; on the right "More trial days" / "More grace days" (secondary,
  `CalendarAdd01`, only with `platform.workspaces.extend` and only when the API's `canExtendTrial` / `canExtendGrace`
  say so) and "Record bank transfer" (primary, `Bank`, `platform.payments.record`). Two columns from `lg`: "Plan" (the
  name, "By the year · release 4", one sentence of dates, the day it goes read only if nothing is paid, "Then Growth,
  by the year, from 30 Dec. Already paid." while a period waits, the website button a trial came from, the add-ons,
  "What it has" with `CheckmarkCircle02` or `MinusSignCircle` and an `sr-only` ", not in its plan", and who changed
  the dates last) beside "Usage" (the app's usage rows: `brand` bar, "Full" / "Over the limit" pills, the time zone
  in the subtitle); then "Owners" (name and email as a `mailto:` link, oldest first), "Payments" (the payments table
  without the workspace column, with `platform.payments.read`) and "What the team did" (the platform audit rows of
  this workspace, newest first, a reason or note as a `<q>`, "Days end: 10 Dec 2026, 18:00 → 17 Dec 2026, 18:00",
  "Show more"). Nothing from inside the workspace is shown.
- **Console Templates (`/templates`, `platform.designs.manage`, super admins only, since step 42):** the page header, then
  one card per template (its picture, name, one line and "2 workspaces"), then a search box and a Template select
  ("Every template" first), both in the address, and a data table (cards on a phone) paged by the server, newest
  first: workspace (a link to its page), Template, Shop (Not set up neutral `MinusSignCircle`, Not open yet `brand`
  `Clock01`, Open `good` `Store04`) and "Change template" (secondary `sm`).
- **Shop template card (console workspace page, since step 42):** after Owners, "Shop template": a 30px `brand-soft`
  `PaintBoard` tile, the name, "Given by Nusrat Jahan, 3 Dec 2026" or the template's line, "Change template" (secondary
  `sm`) with the permission, and "Its shop is not set up yet. It starts with this template." when so.
- **Change template dialog:** "Change the template of Sunan Mart", the templates as radio cards, what a change does (the
  products, orders, logo and colors stay), and Why (required, 10–500). "Change template" (primary) is disabled on the
  one it has. The toast: "Sunan Mart is on Bento now".
- **Console People (`/people`, `platform.accounts.read`, since 31a):** the page header ("Everyone with an Omnivo
  account, newest first…"), a search box ("Email or name", 300ms after the last key) and a Show select
  (`FilterHorizontal`: Everyone, Email not confirmed, Turned off), both in the address with `replace`; a data table
  (cards on a phone) paged by the server, newest first, not sortable: Person (initials tile, the name, an "Omnivo team"
  pill), Email, Workspaces (a count, "None"), Last signed in ("Not known yet"), Joined, Status (the email pill and, when
  off, the account pill). A row click opens the person. Empty: "No one has an account yet", or "No one matches" with
  "Show everyone". A workspace page's owner names link here.
- **Console person page (`/people/$userId`):** a "People" back link, the name with its pills, the email and "Joined …"
  under it; on the right "Turn off account" (`UserBlock01`) or "Turn on account" (`UserCheck01`), secondary (no action
  here is the page's one primary), only with `platform.accounts.manage` and never for the team. A turned-off person has
  a neutral document notice (`UserBlock01`, "Turned off on … by …. They can’t sign in."); someone on the team has one
  that points to the Team page. Cards: "Email" (one sentence of where the link stands, "Send the link again"
  (secondary `sm`, `MailSend01`, the app's limits: a second is 429) and "Mark as confirmed" (secondary `sm`,
  `MailValidation01`) while not confirmed), "Sign-in" (last signed in, open sign-ins), "Workspaces" (a `Building06`
  tile, the name as a link to the workspace, the role, a neutral "Owner" / "Only owner" pill with `Crown`, devices and
  their last sync), then "What the team did" (the shared `HistoryCard`, newest first, "Show more"). The person's
  insides (orders, records) are never shown.
- **Person action dialog:** one form for Mark as confirmed, Turn off and Turn on: "Confirm Farhana’s email?" / "Turn off
  …’s account?" / "Turn on …’s account?", a description of what happens (turning off: every sign-in ends within 15
  minutes, nothing is deleted, no email), Why (a text area, required, "Only the team reads this…"), and for Turn off a
  `warn` notice (`Alert02`) per workspace where they are the only owner ("… will have no owner who can sign in."). The
  submit says the action; the toast names the person.
- **Person delete dialog (step 31b):** "Delete Karim Hossain’s account?", what goes (a 1px `line` box: the person, the
  workspace with its subdomain in `Geist Mono`, "214 rows in 12 tables · 0 files" and a `<details>` of the tables), the
  email typed again (`Mail01`) and Why; "Delete for good" (primary) only when the email matches. A blocker is a `warn`
  notice (`Alert02`) with what to do instead, and then there is no form. Opened by "Delete account" on a person's page
  and "Delete workspace" on a workspace's page (secondary, `Delete02`).
- **Console person pills:** email Confirmed (`good`, `CheckmarkCircle02`) or Not confirmed (`warn`, `Alert02`: nobody
  gets in until someone acts); account Active (`good`, `CheckmarkCircle02`) or Turned off (`crit`, `UserBlock01`);
  Omnivo team (`brand`, `UserShield01`).
- **More days dialog:** "More trial days for Sylhet Pharmacy" or "More grace days for …", what moves in the
  description, Days (`CalendarAdd01`, 1–30, a "days" suffix), Why (a text area, required; the hint says only the team reads
  it), and a 13px `ink-3` line
  that says the new end before it is sent (a trial that ended gets its days from today). "Give more trial days" /
  "Give more grace days". A `version_conflict` shows at the top with the other person's end.
- **Bank transfer dialog:** "Record a bank transfer for …", 600px wide (two columns of boxes beside the quote). It waits
  for the newest release; with no plan that costs money, one sentence and no form. Plan (`Layers01`, starting on the
  sign-up's choice, else the workspace's plan, else the highlighted one), interval, "Agreed price, by the year" (a money
  input, only for a "Talk to us" plan), one quantity box per add-on (empty = none, 0–100, a `crit` border on anything else),
  Coupon (`CouponPercent`, its reason under the box when not taken), Money arrived (a date picker on Omnivo's today in
  Dhaka, "The day it shows on the bank statement. At most 90 days ago."), Bank reference (`Tag01`), Note (`Note01`, "For
  the team only…"). The quote on `subtle` like the app's price card (the lines, "For the days left of its plan", the
  coupon, "Unused days of its plan", the total at 500, when its days run), asked 300ms after the last change, the old
  one at 60% opacity meanwhile. "Record ৳1,250" (primary) is disabled while the quote works, after a refusal, with a
  coupon not taken and at ৳0. `409 billing_quote_changed`: a `warn` notice "The price changed since you saw it…"
  above the new quote. The toast: "৳1,250 recorded, receipt OMN-2026-27-00012".
- **Console Payments (`/payments`, `platform.payments.read`):** the page header, a filter row (search "Receipt,
  transaction or workspace", max 64 characters; method ("Every way" first) and status selects; From and To date pickers, Dhaka days, both
  included; all in the address; To before From is a field error under To and nothing is asked), the KPI strip (Paid
  with the count, SSLCommerz, Bank transfer, and "Covered by a coupon or unused days" with a count only), then a data
  table (cards on a phone) paged by the server, newest first, not sortable: date, workspace, plan and interval
  ("Growth, by the year"), paid with, total (whole taka unless paisa, right-aligned), the plan payment status pill,
  receipt. A row click opens the payment. Empty: "No payments yet", or "No payment matches" with "Show every payment".
- **Console payment page (`/payments/$paymentId`):** at most 880px wide; a "Payments" back link, the receipt number (or
  "Payment") with its pill, "Check with SSLCommerz" (secondary, `ArrowReloadHorizontal`, only on a started gateway
  payment; the toast says the answer) and the receipt (secondary-looking link, `Pdf01`, or "Preparing the receipt…").
  Cards: "Payment" (plan, kind, method, release, its days, started by, paid at, the lines), "SSLCommerz" (transaction
  ID, validation ID and bank transaction ID in `Geist Mono` with `wrap-anywhere`, paid with, gateway fee, SSLCommerz
  pays out) or "Bank transfer" (money arrived, bank reference, recorded by), then "Notes" (oldest first, who and when, "No notes
  yet."; with `platform.payments.record` a text area "Add a note" and "Add note" secondary; a note never changes).
- **Console Coupons (`/coupons`, `platform.coupons.read`):** the page header with "Add coupon" (primary, `PlusSign`,
  `platform.coupons.manage`), a search box (`Search01`) and a Current / Archived segmented control (not in the address),
  then a data table (cards on a phone): code (`Geist Mono` 500, its plans under it, "Every plan" when none), takes off
  ("20% off", "৳500 off", and "First payment" or "First 3 months"), days (Dhaka days, both included), used ("12 of 100
  used"), the coupon status pill, and a row menu (`MoreHorizontal`): Edit (`Edit02`) and Archive (`Archive02`, asks
  first), or Restore alone (`ArchiveRestore`, no question, a toast). A row click opens Edit; an archived row opens
  nothing. Empty: "No coupons yet" (`CouponPercent`, "Add a code for a launch offer, like LAUNCH20…") and "No archived
  coupons".
- **Console coupon dialog:** "Add a coupon" or "Edit LAUNCH20": Code (`CouponPercent`, upper-cased), Percent off / Taka
  off, the value (1–100 percent or a money input), First payment / First months (with a months box), First day and
  Last day (date pickers, "Both days included, in Dhaka’s time. Empty = no limit."), Number of uses, and Plans (a
  checkbox group of the draft's plans, "None ticked = every plan"; a saved plan no longer in the draft keeps its box
  with its code). A locked coupon (a payment named it) shows code, kind, value and duration as facts with
  `LockKeyhole` and "A payment has named this code, so what it takes off can’t change…".
- **Console workspace state pills:** Trial (`brand`, `Clock01`), Active (`good`, `CheckmarkCircle02`), Payment due
  (`warn`, `Hourglass`), Read only (`crit`, `Alert02`), Free (neutral, `Gift`: nobody has to act on it). Payments use
  the plan payment statuses above, coupons the shop coupon statuses.
- **Install app:** an item in the account menu after My devices (`Download04`), only where the browser can
  install: Chrome and Edge open their own prompt; Safari opens a dialog with its own steps (iPhone and iPad: Share,
  Add to Home Screen; Mac: File, Add to Dock). Hidden in the installed app. "Omnivo is installed" is the toast.
- **Storage card (Sync page):** the last card: "Storage on this device", a `good` "Kept" pill
  (`CheckmarkCircle02`) or a `warn` "May be cleared" pill (`Alert02`) with "Ask to keep it" (secondary `sm`), and the
  space used in 12px `ink-3` `tabular-nums` ("24.5 MB used. The browser allows up to 1.2 GB.").
- **Opened offline:** a reload with no answer from the server opens the last person's copy. The Sync page then
  shows a neutral document notice ("Omnivo opened without a connection…") until the sign-in is checked. The
  sign-in page shows a neutral notice with `WifiDisconnected02` while the browser is offline, and "You were signed
  out while offline…" when the check was refused. On a device without a PIN, an offline reload shows the sign-in
  page with "This device has no PIN…" in place of the offline notice, and with a PIN it shows the lock screen first.
- **PIN field:** `PinField` (`apps/app/src/components/pin-field.tsx`), the input box with a 17px `LockKeyhole` icon,
  `type="password"`, `inputmode="numeric"` and `autocomplete="off"`, 6 digits. Bangla digits become ASCII ones as
  they are typed, so the value is always ASCII. Easy PINs (`000000`, `123456`) and two different PINs are refused
  under the box, like any field error.
- **Lock screen:** `LockScreen`, in the sign-in page's layout (`AuthLayout`, with the side panel), drawn by
  `AppFrame` in the shell's place: "Omnivo is locked" (the auth form's 28px title), a line that says why it asks
  (after Lock now, after an offline reload, after the server's key changed), the person's name and email in a 1px
  `line` box, one PIN field, Unlock (primary, full width), "Forgot PIN? Sign in with your password" (a text link;
  offline a sentence with `WifiDisconnected02` that says to connect first) and Sign out (a text link, asks first
  when changes wait). A wrong PIN says how many tries are left. After 5 the PIN field goes: a `warn` notice and
  "Sign in with your password" (primary) take its place, or offline a neutral notice that says to connect.
- **PIN dialog:** the dialog, after the device is set up ("Set a PIN for this device", with "Not now"), after
  "Forgot PIN?" or 5 wrong PINs ("Set a new PIN"), and from the Sync page's card ("Change the PIN of this device",
  the current PIN first). PIN and "Type the PIN again", with the hint that the PIN works only on this device;
  "Set PIN" / "Change PIN" (primary), "Setting the PIN…" while it works (up to a second, on purpose). Toasts
  "Device PIN set" and "Device PIN changed".
- **Device PIN card (Sync page):** before the storage card: "Device PIN", a `good` "PIN set" pill
  (`CheckmarkCircle02`), a `warn` "Stopped working" pill (`Alert02`) or a neutral "No PIN" pill
  (`SquareUnlock02`), a 13.5px `ink-2` sentence, and "Set a PIN" / "Change PIN" (secondary `sm`).
- **Lock now:** an item in the account menu after Install app (`SquareLock02`). Without a PIN it is "Set a PIN to
  lock" (`LockKey`) and opens the PIN dialog. Other tabs lock too, and a reload keeps the lock until the PIN or a
  sign-in with the password. The words never say "key" or "encryption".
- **App icon badge:** the installed app's icon shows the changes waiting on the device (the sync line's count),
  where the browser has the badge API.
- **POS screen (`/pos`):** full screen inside `AppFrame` (the lock, the sync and the update notice still work), no
  sidebar. A 56px `surface` top bar with a 1px `line` rule: "Leave the POS" (`ArrowLeft01`), a `brand` register pill
  (`CashierIcon`, "POS1 · Front counter"), the cashier and the next receipt number in `ink-3` `tabular-nums` (hidden
  as the screen narrows), the sync line, Change register (`ArrowLeftRight`) and a shortcuts icon button
  (`Keyboard`). With a shift open, the bar also has the shift's button ("Shift POS1-S0042" and an `ArrowDown01` icon,
  the input's look at 36px; on a phone the number alone, and the `brand` register pill hides so the bar fits 390px).
  Then "Return" (secondary `sm`, `ArrowTurnBackward`, with its `F6` key; on a phone the icon alone).
  Below it, from 860px, the products on the left and a 400px cart on the right, each scrolling inside
  itself (`h-dvh`; the page never scrolls). The search box ("Scan or search") has the focus; a scanner types the
  barcode and Enter. Tiles: radius 10px, 1px `line`, the name (13.5px/500, two lines), the SKU in `Geist Mono` `ink-3`,
  the price (600) and the stock (`ink-2`; with nothing on hand, `crit`/500 "Out of stock" with `Alert02` on a
  disabled `subtle` tile when the workspace does not sell below zero, else the count in `warn`/500 with `Alert02` on
  a tile that still sells), two columns on a phone. In the cart, the stepper's count is a box: focusing it selects
  the digits, Bangla digits become ASCII, it takes no more decimals than the unit, and empty or zero goes back to 1
  when it loses the focus. Keys: F2 search, F4 customer, F6 return, F7 bill discount, F8 hold, F9
  held bills, F12 pay, Enter complete and new sale, `?` the shortcuts dialog.
- **POS cart:** the customer box (walk-in by default), then one row per line that opens on a click
  (`aria-expanded`): a quantity stepper that never goes below 1, "× ৳420 · bag", a `brand` "5% off" pill, the batch;
  open, the quantity, price, discount, batch and serial boxes. A price the cashier may not change is read-only with
  a 12px `ink-3` sentence saying why; over the register's limit, the discount says it needs `pos.price.override` and
  Pay waits. A line that sells for less than its average cost (after its share of the bill discount, without VAT)
  says "Less than it cost…" (or "Less than cost + 5%…" with a lowest margin, Settings → Sales) in `crit` with
  `Alert02` and Pay waits; with `pos.sale.below_cost` it is a
  `warn` line and Pay goes on. The screen never shows the cost itself. The totals block on `subtle`: bill discount (`DiscountInput`), line discounts only when there are any,
  VAT, the total at the KPI size, and "Pay ৳2,300" (primary, full width). On a phone the cart is a bar at the bottom
  (count, total, Pay) that opens it over the products.
- **Pay and done dialogs:** "Take payment": rows of method select, amount and reference (each method's own
  placeholder, "TrxID BK7XQ2M4"), a remove icon button; cash first with the focus; note chips ("Notes the customer
  gave", the filter chip style) and "Exact amount"; "Add another method" starts at what is still to pay; Still to
  pay / Paid / Change on `subtle`; "Complete sale" (primary). Then "POS1-000123 is done": a 40px `good-bg` tile with
  `CheckmarkCircle02`, "Give back ৳200 in cash" at the KPI size (or "No change to give"), "Saved on this device…"
  when offline, "Print again" (secondary, `Printer`) and "New sale" (primary, with the focus).
- **Register chooser ("Which counter is this?"):** a card (max 440px) in the screen's place with a `brand-soft`
  `CashierIcon` tile, a select of the branch's registers that starts empty ("Pick a register"), a register held by
  another device named "POS2 · held by Store office PC", and "Use this register" (primary). Online only; offline a
  sentence with `WifiDisconnected02`. The toast: "This device is POS1 now. The next receipt is POS1-000001."
- **Thermal receipt:** `PosReceipt` (`apps/app/src/components/pos-receipt.tsx`), a print sheet like `PrintSheet`:
  `@page { size: auto; margin: 0 }`, 72mm wide on 80mm paper and 48mm on 58mm, black on white, no fills and no
  logo. The company (legal name, address, BIN, phone), the number, counter, cashier, date and customer, the lines,
  the totals, the payments and change, the register's footer, then "Thank you. Please come again." Amounts always
  with 2 decimals. It prints by itself after a sale, once; a sale's page prints it again from a button. The return
  slip ("Return of POS1-000164", what came back, "Given back", and "Used on sale POS1-000188" for an exchange) and the
  X and Z reports use the same sheet. An exchange prints its slip and the new sale's receipt in one print, the slip
  first.
- **POS sale statuses:** Posted (`good`, `CheckmarkCircle02`), plus a second `warn` "Sold short" pill (`Alert02`)
  when a line went below zero. A sold-short line: Below zero (`warn`, `TimeQuarterPass`) until the stock there is
  back at zero or above, then Put right (`good`, `CheckmarkCircle02`).
- **POS registers (Settings):** a data table (code, name, warehouse, holder "Front counter PC · Sumi Akter" or
  "Free", last number, status) and a dialog form: code (shown, not a box, once saved), name, warehouse (starts
  empty), an account per method (cash required, the others "Not taken here"), the most a cashier may take off (%),
  paper width (58 / 80 mm), the receipt's footer, and a "Shifts" group: the cash over and short account (an income
  or expense account, required), the bell for a difference over (whole taka) and "Lock the POS after". Then a
  "Returns" group: "Returns allowed for (days)" (whole days 0–365, 7 by default, 0 = the same day only) and the
  exchange account (an active liability, not a group; empty = "No exchanges: refunds only"). A held register cannot
  be archived. Read-only without `pos.register.manage`.
- **POS shift (`/pos`):** a register sells only inside a shift. Without one, the screen's place is the "Open a shift"
  card (max 560px, the wizard panel's padding): a "By notes" / "As a total" segmented control, ten note boxes in two
  columns (`৳1,000` … `৳1`, each "= ৳3,000" in `ink-3` `tabular-nums`) with the total on `subtle`, or one money input;
  on a register's first shift a neutral document notice and a "Brought in as" select of the "in" reasons; "Open shift"
  (primary, full width). The count is blind: what the last shift left shows only in the toast after the open. A
  register with no over/short account, or one that locks without the device's PIN, shows an empty state that says
  why (with "Set a PIN" for the second).
- **Shift menu:** the bar's shift button opens a dropdown: "Opened 23 Sep 2026, 09:02 · Sumi Akter" (group label),
  Pay in (`MoneyAdd01`), Pay out (`MoneyRemove01`), Held bills with the count (`Note01`), Close shift (`Lock`).
- **Pay in and pay out dialog:** a reason select (that direction's reasons only, never an account), a money input
  and a note; the primary button says the amount ("Pay out ৳500"). The toast is the Sync page's name for it ("৳500
  paid out for Bank deposit"). The drawer's amount is never shown (the count stays blind).
- **Held bills:** the cart's header has Hold (secondary `sm`, `Pause`, F8) and "Held (2)" (`Note01`, F9). Hold asks
  for an optional name ("Customer in the blue shirt"); the list dialog has rows in a 1px `line` box (the name or "Held
  at 10:42", "2 items · ৳736" in 12px `ink-3`), Resume (secondary `sm`) and a drop icon button (`Cancel01`). At most
  20 on a device; resuming holds the cart on the screen first.
- **Close shift dialog and its result:** the same count as the open, a neutral notice when held bills will be dropped,
  and "The count can’t change after the shift is closed." in 13px `ink-3` on the left of the footer, "Close the
  shift" (primary). Then "POS1-S0042 is closed": a 40px `good-bg` tile with `CheckmarkCircle02`, a KPI strip
  (Counted, Expected, Difference in words: "৳520 short", "৳20 over", "No difference"), a `warn` document notice
  (`Coins01`) only when there is a difference, then Sign out (secondary, pushed left) and "Open the next shift"
  (primary, with the focus).
- **Shift before sign-out:** with a shift open, sign-out shows "Close the shift first" (Cancel, "Close shift"
  primary, which opens the close on `/pos`); on the lock screen the dialog only says why. "Change register" says the
  same.
- **Idle lock:** a register's "Lock the POS after" (Never, 2, 5, 10, 15 minutes) locks `/pos` with the device's PIN
  after that long with no key, click, touch or scroll; the lock screen's line says why.
- **POS shift statuses:** Open (`brand`, `Clock01`), Closed (`good`, `CheckmarkCircle02`), Not counted (neutral,
  `MinusSignCircle`). Not counted is not `warn`: the next shift's opening count finds any missing money.
- **POS shifts (Sales, `pos.shift.manage`):** a data table (shift number in `Geist Mono`, register, cashier,
  opened, closed, expected, counted, difference in words, status), filtered by a register select and a status
  select that starts with "All shifts". A shift's page: the page header with "Close without a count" (secondary,
  open shifts only, a dialog with an optional "Why"), the KPI strip, the opening and closing counts (notes in a
  table, or "Counted as a total"), the cash in the drawer (opening, cash taken, change given, paid in, paid out,
  expected), what each method took, the pay ins and outs, and its journal entries. Every amount with paisa. A
  neutral document notice when the device and the server expected different cash (the books use the server's), and
  for a shift closed without a count.
- **POS cash reasons (Settings, after POS registers):** a data table (reason, kind as a neutral pill with the menu's
  icons, account by code, status), an Active / Archived segmented control, and a dialog form: name, kind (a select
  when new, shown but not offered once saved), account (active, not a group, not receivable, payable or stock).
  Read-only without `pos.register.manage`.
- **POS return (`/pos`, F6):** a dialog in three steps, inside a shift only. "Take goods back": the receipt number
  (any case, a scanner's too) and "Find the sale"; offline a neutral document notice (`WifiDisconnected02`) says the
  device finds only this register's sales of the last 30 days. "Return from POS1-000164": "Goods can come back until
  30 Sep 2026.", the lines in a 1px `line` box, each a checkbox ("Take back …"), "2 of 3 pcs left to return" in 12px
  `ink-3`, the amount on the right, and once ticked a quantity stepper (in the sale line's unit) or serial ticks; a
  line that all came back is a `subtle` row, "All of it came back". "Why it came back (optional)", the money back on
  `subtle` at the KPI size, "Pay back ৳368" (primary). "Pay the money back": refund rows like the pay dialog's (cash
  first, then the ways the sale was paid that the register takes), Still to give back / Given back on `subtle`, then
  the exchange as a button row (`brand-soft` `ArrowLeftRight` tile, "Exchange: use on a new sale", its hint, an
  `ArrowRight01`), Back (secondary, pushed left) and "Complete return" (primary). Then "POS1-R000012 is done": the
  40px `good-bg` tile, "Give back ৳368 in cash" at the KPI size (or "No cash to give back"), "Saved on this device…"
  offline, "Print again" and "New sale" (primary, with the focus). The slip prints by itself.
- **Exchange in the cart:** a `brand-soft` box with a 1px `brand-line` border at the top of the cart
  (`ArrowLeftRight`, "Exchange from POS1-R000012", "৳368 to spend on this sale" in 13px `ink-2`, a "Drop the exchange"
  text link that asks first: "Keep the exchange" / "Drop the exchange"). In the pay dialog, a fixed first row (the
  method's name and the amount read-only on `subtle`, "From return POS1-R000012"); a sale smaller than the return has a
  neutral document notice ("৳120 of the return is left over…") and "Paid back by" rows for the rest. The return and
  the sale are saved together at "Complete sale"; the close waits until the exchange is completed or dropped.
- **X and Z reports:** "Print X report" (`Printer`) in the shift menu before Close shift, offline too, and "Print Z
  report" (secondary, `Printer`) on the close's result and a closed shift's page. The thermal sheet: register, shift,
  cashier, opened (and closed), sales and returns with their counts, sold, given back, taken in the end, discounts,
  VAT on sales and on returns, what each method took and paid back, paid in and out. The X report is blind: no drawer
  total, and a line that says the count at the close shows it. The Z report adds the drawer (expected, counted,
  difference), or "Closed without a count…".
- **POS return statuses:** Posted (`good`, `CheckmarkCircle02`), plus After the window (`warn`, `Hourglass`) when it
  came after the register's days (the books took it, the audit log has it) and "Exchanged for POS1-000188" (neutral,
  `ArrowLeftRight`).
- **POS returns (Sales, after POS sales, everyone):** a data table like POS sales (number in `Geist Mono`, date, sale,
  register, customer, cashier, given back, status) with the register select; from a shift's page "See the returns"
  opens it filtered, "The returns of shift POS1-S0042" with a "Show every return" text link. A return's page: the
  page header with "Print return slip" (secondary, `Printer`), its facts (sale, sold on, shift, taken back at,
  device, cashier, customer, why), the lines (the batch it went back into, its serial numbers), what was paid back
  (an exchange says "Used on POS1-000188" as a link) and its journal entry. A neutral document notice when it came
  after the window or its day was closed in the books. A sale's page says per line "1 pcs came back", lists its
  returns, and its exchange payment links "From return POS1-R000012". A shift's page has "Cash paid back" in the
  drawer's sum, the sales' discounts and VAT, and a refunds card (count, VAT on returns, per method).
- **Storefront menu (`storefront.manage`, `storefront.order.read`, `storefront.payout.manage`):** a sidebar group
  "Storefront", hidden when the person has none of the three (an accountant with only `storefront.payout.manage` sees the
  group with Shop payouts alone): Shop orders first (`ShoppingBag01`, with `storefront.order.read`, and a `crit` count of the new
  orders on the right, asked every 30 seconds like the approvals count), then, with `storefront.manage`, Catalog
  (`Store04`), Shop coupons (`CouponPercent`), Shop categories (`FolderLibrary`), Shop appearance (`PaintBoard`),
  Shop pages (`Files01`), Shop settings (`WebDesign01`), Chat channels (`BubbleChatAdd`), Shop couriers (`ShippingTruck01`), then, with
  `storefront.payout.manage`, Shop payouts (`Bank`, not Money receipts' `MoneyReceive02`: an accountant sees both). The links say "Shop …" because the phone's nav row has no group labels. A page under
  another (a listing, the hero, a collection, a text page) keeps its item marked, because its address starts with
  the item's link. Every page is online only: offline it is the
  empty state "Needs a connection" (`WifiDisconnected02`). Once the shop is set up, each page header has "View
  shop" (a real `<a>` to a new tab that looks like the secondary button, `LinkSquare02`) and, under the description,
  a 13px `ink-3` line with a 14px `Clock01` icon: "Changes show in the shop within a minute". A long form shows a
  sticky save bar while it has changes (a card with `shadow-md`: "Changes not saved yet", "Discard changes"
  secondary, Save primary). A shop price shows its paisa only when it has some (`৳229`, `৳247.50`).
- **Shop settings (`/storefront/settings`):** cards (Name and address: the shop address with `Globe02` and the
  `.omnivo.shop` suffix in the box, the shop name, the language; Contact; Social pages; Stock and delivery: the
  warehouse select, up to 6 delivery zones as rows of a name, a 180px money input and a remove icon button, "Add
  zone" secondary `sm`, then free delivery from and minimum order, empty = none, and the "Delivery charge’s service"
  select (the workspace's active services, "name · SKU"; empty = "Made by the first order with a charge", and it
  can't be emptied again once an order used one); Payment: a checkbox group of Cash on Delivery and Pay online, where
  Pay online is disabled while it is unticked and the Online payment card is not ready, with an `InformationCircle`
  line under the group that says to save that card first; a ticked box stays enabled so it can be unticked; while Cash
  on Delivery is ticked, "Check Cash on Delivery orders" under it, three selectable cards: "Your team calls" (`Call02`),
  "SMS code" (`SmartPhone01`) and "No check" (`MinusSignCircle`); where the SMS are not live the SMS code card shows only
  to a shop that has it, with a `warn` notice, and the others read a 13px `ink-3` line) beside a
  340px column, sticky from `lg`. Before the first save the form starts from the company's details under a neutral
  document notice, and "Set up the shop" is the primary button; after it, the save bar. The column is the "Open
  the shop" checklist: three rows with 1px `line` rules, each a 22px circle (`good-bg` with a `good` `Tick02` when
  done, a dashed `line-strong` ring when not), the sentence and a caption "Done" (`good`) or "Not done yet"
  (`ink-3`); then "Open the shop" (`Rocket01`, full width, primary once all three are done, else a disabled
  secondary), disabled with "Save the settings first…" while the form has changes. It asks first and says a shop
  can't be closed again. Once open, the card is "The shop is open": a 40px `good-bg` `StoreVerified01` tile, "Open
  since 16 Nov 2026 at …", a `good` "Open" pill and a full-width "View shop". Changing an open shop's address asks
  first: the old address stops working and nothing sends shoppers on.
- **Online payment card (Shop settings):** `storefront-gateway-card.tsx`, a card of its own with its own form and
  footer under the settings form (never inside it), shown only once the shop is set up. "Online payment", "Your
  SSLCommerz store…", and a pill at the header's right: neutral "Not set up" (`MinusSignCircle`), `good` "Ready"
  (`CheckmarkCircle02`) or `warn` "Needs an account" (`Alert02`, with a `warn` document notice that the checkout does
  not offer Pay online until an account is picked again). Inside, two columns from `sm`: Gateway as a fact ("SSLCommerz",
  not a select), Store as a Sandbox / Live segmented control in a `Field`, Store ID (`Store01`), Store password
  (`LockKeyhole`, `type="password"`, `autocomplete="new-password"`, write-only: it starts empty, "Saved" as the
  placeholder once saved, and empty keeps it), "Account the money goes into" (`Wallet01`, active accounts that hold
  money, `code · name`) and "Gateway fee account" (`Coins01`, active expense accounts). A saved account that is no
  longer offered starts empty with its error shown at once. The footer (1px `line` rule): on the left the last test's
  line (`good` `CheckmarkCircle02` accepted, `crit` `Alert02` refused, `warn` `Alert02` no answer, `ink-3`
  `InformationCircle` "Not tested yet." or, while the form has changes, "Save your changes first…"); on the right
  "Save gateway" alone before the first save, then "Test connection" (secondary, `Plug01`, disabled while the form
  has changes; it tests what is saved), and "Discard changes" and "Save changes" only with changes.
- **Your own domain card (Shop settings, since 29f):** `storefront-domain-card.tsx`, its own lazy chunk under the
  Online payment card, shown once the shop is set up (launched or not), `storefront.manage`, its own query (asked
  every minute while pending). "Your own domain" with a pill at the header's right: neutral "Not added"
  (`MinusSignCircle`), `brand` "Waiting for the DNS record" (`Clock01`), `good` "Active" (`CheckmarkCircle02`) or
  `warn` "Not working" (`Alert02`, never `crit`: the shop still sells at its Omnivo address). No domain: the Domain box
  (`Globe02`, `inputMode="url"`, no autocomplete or spell check) with the hint to use the `www.` name, and "Add domain".
  With one: the name (a link once active, "Active since …"), what happens next, a `warn` document notice with the
  reason on a failed one (refused, timed out, stopped) and "Cloudflare said: “…”", then "The DNS record to add" as a
  description list in a 1px `line` box (Type CNAME, Name, Points to; values in `Geist Mono` with `wrap-anywhere`, Copy
  on Name and Points to, each named "Copy www.sunanshop.com"); the record stays on an active domain. The footer:
  "Remove domain" (secondary, pushed left, asks first: "Keep the domain" / "Remove domain"), "Last checked …", and
  "Check again" (secondary, pending or failed only). A stack without Cloudflare for SaaS says "Own domains are not
  available here yet…" with no box. A status change reads the storefront answers again, so "View shop" follows the
  domain.
- **Chat channels (`/storefront/channels`, `storefront.manage`):** where a customer can write to the shop, one card per
  channel, max 880px. Connecting is here; answering is in the one Inbox for every channel. No card for a channel that
  does not work yet. Before the shop is set up: "Set up the shop first" with "Go to shop settings". No "View shop" and
  no "Changes show in the shop" line.
- **Telegram card (Chat channels, since 2026-12-30; on Shop settings before):** `storefront-telegram-card.tsx`.
  A pill: neutral "Not connected" (`MinusSignCircle`), `good` "Connected" (`CheckmarkCircle02`) or `warn` "Needs
  attention" (`Alert02`). No bot: three numbered steps, "Bot token" (`Key01`, a password box, write-only), "Greeting"
  (optional, 500) and "Connect bot". With one: its name, a `t.me/…` link, the last message's time, the greeting;
  "Disconnect" (secondary, pushed left, `Unlink01`, asks first), "Check connection" (secondary, `Plug01`) and "Save
  changes" only with a change. Since 45 a tick box under the greeting, in the same form: "Show a Telegram button in the
  shop".
  Since 44b the AI has a form of its own under it (`storefront-assistant-form.tsx`): "Let the AI answer customers" (a
  checkbox with its hint), "What the AI should know" (a text area, 3,000) and "Save AI settings" (secondary) only with a
  change. A server with no AI shows one 13px `ink-3` line.
- **Inbox (`/storefront/inbox`, `storefront.chat.read`):** after Shop orders in the menu (`BubbleChat`, a `crit` count of the
  waiting chats). From `lg` a 360px list beside the open chat; on a phone one of them. The list: a search, a Waiting /
  Mine / Open / Closed segmented control, rows with the name, the time, the last line ("You: …") and the pills. The
  chat: a card with the name, "Take it" / "Give it back" and "Close" / "Open again" (secondary `sm`), the messages in a
  `bg` box that scrolls inside, and the reply box ("Send", primary; Enter sends only with a real keyboard). A bubble has
  radius 10px, 1px border, at most 85% wide: ours right, `brand-soft` with `brand-line`; theirs left, `surface` with
  `line`. Under ours: Sending… (`Clock01`), Sent (`CheckmarkCircle02`), or the reason in `crit` with "Send again".
  Since 44b: the AI's messages are named "AI assistant"; a neutral document notice above the messages says why the AI passed
  the chat on; "Order W-000123" in the header links to the chat's newest order; the reply box says "Your answer takes the
  chat over from the AI."
  With no bot connected, someone with `storefront.manage` gets "No chat channel is connected" in the empty list and a
  "Connect a channel" link there and on an old chat's notice, both to Chat channels.
- **Chat states:** Waiting (`brand`, `Clock01`), Answered (`good`, `CheckmarkCircle02`), Closed (neutral,
  `BubbleChatDone`), Blocked the bot (neutral, `UserBlock01`),
  With the AI (neutral, `AiChat02`, in Answered's place).
- **Shop couriers (`/storefront/couriers`, `storefront.manage`):** the couriers the shop's parcels go with. Works
  before the shop is set up, with no "Changes show in the shop" line. The page header ("The couriers your parcels go
  with, and the one the Packed dialog books with first") with "View shop" once the shop is set up and "Add courier
  account" (primary, `PlusSign`). Then the
  "Book at Packed" card: a "Book with" select (max 420px, `ShippingTruck01`) of the active API accounts, "Don’t book
  at Packed" first, and Save (secondary, disabled until it changes: the page's one primary is Add); with no API
  account, a neutral line that says to add a Steadfast account. Then an Active / Archived segmented control (it
  filters in the browser) and a data table (cards on a phone), not sortable: Account (a 30px `brand-soft`
  `ShippingTruck01` tile, the name, a `brand` "Books first" pill (`CheckmarkBadge01`) on the default, and "Steadfast ·
  books by its API" or "Pathao · booked by hand" under it), Holds (what the courier holds of the shop's cash: the
  posted COD receipts of its parcels, whole taka, `tabular-nums`, "৳45,200 · 18 parcels"; "Nothing yet" or "No COD
  account" in `ink-3`; a voided receipt drops out, and so does a parcel a posted payout took; the card's detail on a
  phone), Courier’s news ("Last arrived …"; a manual account says
  "Moved by hand"; an API account with none is `warn` `Alert02` "None yet" with the line that says to paste the
  webhook), Last test (`good` "Keys accepted …", `crit` "Keys refused …" or "No answer …", "Not tested", a dash for a
  manual account), Status, and a row menu (`MoreHorizontal`, "Actions for Steadfast Dhaka"): Edit (`Edit02`), Test
  connection (`Plug01`, API only), New webhook token (`Webhook`, API only, asks first: the old token stops at once),
  Record payout (`Bank`, only with `storefront.payout.manage` and on an account with a COD account; it opens the new
  payout page with the account picked) and Archive (`Archive02`, asks first; on the default it says Packed then books with no courier), or on an archived
  row Restore alone (`ArchiveRestore`, no question). A row click opens Edit; an archived row opens nothing. Empty:
  "No courier account yet" (`ShippingTruck01`, "Add courier account") and "No archived courier account". Online only.
- **Courier account dialog:** "Add a courier account" or "Edit Steadfast Dhaka", its own lazy chunk. New: "How it
  books" as two radio cards (`SelectableCardGroup`): "Steadfast, by its API" or "Another courier, by hand", each with
  its hint; on edit the provider is a fact on `subtle` with "An account’s courier can’t change…". Name (`Tag01`, "Only
  your team sees it…"). Steadfast: API key (`Key01`) and Secret key (`LockKeyhole`), both write-only like the store
  password (start empty, "Saved" as the placeholder once saved, an empty box keeps its key, `autocomplete="new-password"`).
  By hand: a Courier select (`ShippingTruck01`) of the five couriers the tracking page knows. Then, for both kinds,
  two native selects of the workspace's active accounts (`code · name`): "COD account" (`Wallet01`, accounts that
  hold money; first "None: record the rider’s cash by hand"; on a saved one the hint says a change counts for the
  next receipts only) and "Courier charges account" (`Coins01`, expense accounts; first "None yet"; the payout's
  charges go there, and without it a payout takes only parcels with no charge). With no account to offer, the hint says where to add one. A saved account that is no longer offered
  starts empty with its error shown at once, like the Online payment card. "Add account" / "Save changes".
- **Webhook dialog:** after an API account is added and after New webhook token: "Paste the webhook into Steadfast",
  the Callback URL and the "Auth token (Bearer)" in read-only boxes that select all on focus, each with Copy
  (secondary `sm`, `Copy01`; when the clipboard refuses, the toast says to select it by hand), the hint that the token
  is shown only this once, a neutral document notice that Omnivo asks Steadfast every 15 minutes until the first news
  arrive, and Done (primary) as the only button.
- **Shop payouts (`/storefront/payouts`, `storefront.payout.manage`):** the courier's transfers of the riders' cash
  to the bank. Works before the shop is set up, with no "View shop" and no "Changes show in the shop" line. The page
  header ("The COD money your couriers send to the bank, with their charges taken off") with "Record payout"
  (primary, `PlusSign`), a courier account select ("All courier accounts" first, an archived one "Steadfast Dhaka
  (archived)") and an All / Posted / Voided segmented control (both in the address), then a data table (cards on a
  phone), newest date first, paged by the server, not sortable: number (`Geist Mono` 500), date, courier account,
  courier's reference, parcels, Collected, Charges, To the bank (500), all right-aligned whole taka, and the status. A
  voided payout stays in the list with its pill. A row click opens the payout. Empty: "No payouts yet" (`Bank`) and
  "No payout matches" with "Show every payout". Online only.
- **New payout (`/storefront/payouts/new`, `?account=<id>` from the row menu):** a "Shop payouts" back link
  (`ArrowLeft01`), "Record a courier payout", then a form card: Courier account (`ShippingTruck01`, across two
  columns; each option says what it holds, "Steadfast Dhaka · holds ৳45,200 in 18 parcels", and an account with no
  COD account is shown disabled, "· no COD account"), Date (the bank statement's day), Paid into (`Wallet01`, the
  active accounts that hold money, never this account's COD account), Courier's reference (`Tag01`,
  "SFC-23618228") and Note (`Note01`). With no charges account, a neutral document notice says only parcels with no
  charge can be paid out. Then the Parcels card ("Match a payout file", secondary `sm`, `FileImport`; Tick all and
  Clear, secondary `sm`): every parcel of the account that no payout has taken, none ticked at first. A row: a checkbox ("Pay out
  W-000123"), the courier's invoice in `Geist Mono` with "Delivered with cash" or "Charge only: no cash came" under
  it, the parcel pill, the COD receipt as a link, Collected (fixed, the receipt's amount), a Charge money input
  (enabled and required only when ticked, starting at the courier's own charge, with "Steadfast said ৳60" or
  "Steadfast has not said its charge" in 12px `ink-3` under it) and To the bank. On a wide card (`@3xl`) one grid
  template with a caption header; on a narrow one each parcel is a card of its own with labels. The totals on
  `subtle` under the table ("3 parcels ticked", Collected, Charges, To the bank), with paisa; after a match, "The file
  says ৳2,040 reached the bank" and a `good` "Agrees" or `crit` "Out by ৳20" pill. "Record payout" (primary) with
  the hint that saving posts it and a mistake is voided. Toast "CPO-2026-27-0001 recorded", then the payout's page.
  Empty: "Nothing to pay out" (`Bank`).
- **Payout file dialog:** "Match the courier’s payout file", its own lazy chunk, at 560px. "Choose CSV file"
  (secondary, `Upload04`), the hint (one payout at a time, up to 1 MB and 5,000 rows, read and never kept), then
  "Reading the file…" / "Matching…". The browser POSTs the file's text; nothing is uploaded. A mapping step ("Which
  column is which?", `Csv01`) only when the saved map or the Steadfast preset names a column the file lacks (it says
  which, in quotes) or there is no map: "Parcels are named by" (Invoice, Tracking code, Courier’s ID), Its column,
  Collected column and Charge column (native selects of the file's header, "Not in the file" for an amount), then
  "Match the file" ("Choose another file" secondary, pushed left). The map is kept on the courier account for the
  next file. The result: the file's name (`Csv01`) with a "Change the columns" text link, a count pill per outcome,
  then one row per line of the file ("Row 4", the number in `Geist Mono`, its pill and a 12px `ink-3` line), the ones
  to look at first (Other amount, Not found, Can’t be read, Twice in the file), then Already paid out, Not ready,
  Found. In the footer the hint on the left, "Choose another file" (secondary) and "Tick 12 parcels" (primary), which
  ticks the Found and Other amount rows with the file's charges, keeping what was ticked before. The toast says how
  many were ticked.
- **Payout match outcomes:** Found (`good`, `CheckmarkCircle02`), Other amount (`warn`, `Alert02`, "The file says
  ৳770 collected, the money receipt ৳730…"), Already paid out (neutral, `TaskDone01`, "Paid out on CPO-…"), Not ready
  (neutral, `Hourglass`), Not found (`warn`, `HelpCircle`), Twice in the file (neutral, `Copy01`), Can’t be read
  (`warn`, `FileNotFound`). `warn` is what the member must look at; neutral only says why nothing was ticked.
- **Payout page (`/storefront/payouts/$payoutId`):** laid out like a money receipt's: the back link, the number with
  the courier account under it, the status pill and "Print voucher" (secondary, `Printer`, posted only); a voided
  payout has a neutral document notice ("Voided on 25 Nov 2026: Recorded twice… Its parcels can be paid out again.").
  A facts card (Courier account, Paid into, Date, Courier’s reference, Out of (the COD account), Charges to, Branch,
  Note) with the Journal entry and Reversal links; then "Parcels paid", a table of the lines (the invoice and its
  order, a link only with `storefront.order.read`, the tracking code, the money receipt, Collected, Charge with
  "Steadfast said ৳60" under a changed one, To the bank) with paisa and the Total in `<tfoot>`. "Void payout"
  (secondary) at the bottom, pushed left, on a posted payout only: the money receipt's void dialog (void date, never
  before the payout's date, and a reason), "Void CPO-…", which says the entry is reversed and the parcels are freed.
- **Payout statuses:** Posted (`good`, `CheckmarkCircle02`), Voided (neutral, `CancelCircle`).
- **Payout voucher:** `PayoutPrint` in `print-documents.tsx`, a `PrintSheet`, "Courier payout": number, date,
  courier, reference, Paid into; the lines (parcel, tracking code, collected, charge); Collected, Courier’s charges and
  "Paid into the bank" under a 1px `ink` rule; "Prepared by" and "Authorised by" signature lines. A voided payout does
  not print.
- **Shop coupons (`/storefront/coupons`):** works before the shop is set up (a coupon can wait for it), so "View shop"
  shows only once it is, and there is no "Changes show in the shop" line (the shop's price check is not cached, so a
  coupon acts at once). The page header with "Add coupon" (primary, `PlusSign`), a search box ("Code", max 320px, in
  the tab only), a Current / Archived segmented control, then a data table (cards on a phone), not sortable, newest
  first, paged: code (`Geist Mono` 500, "Once per mobile number" in caption `ink-3` under it when on), takes off ("10%
  off, up to ৳200", "৳50 off"), minimum order ("From ৳500" or "Any amount"), days ("1 Nov 2026 – 30 Nov 2026", "From …",
  "Until …", "Any day", both days included, in the workspace's time zone), used (right, "12 of 100 used" or "12
  used"), status, and a row menu (`MoreHorizontal`, "Actions for WELCOME10"): Edit (`Edit02`) and Archive
  (`Archive02`, asks first: the shop stops taking it at once, orders keep their discount), or on an archived row
  Restore alone (`ArchiveRestore`, no question, a toast). A row click opens Edit; an archived row opens nothing.
  Empty: "No coupons yet" (`CouponPercent`, "Add coupon"), "No archived coupons" (`Archive02`), "No coupon matches"
  (`Search01`). The used count may be up to 30 seconds old (the app's list cache).
- **Coupon dialog:** "Add a coupon" or "Edit WELCOME10": Code (`CouponPercent`, upper-cased, up to 20 letters,
  digits or hyphens; once an order used it, a read-only `subtle` box with `LockKeyhole` and "An order has used this
  code, so it can’t change."), Discount as a Percent off / Taka off segmented control, the value (the label follows
  the kind: "Percent off (1 to 99)", whole percent, or "Amount off", a money input), "Up to" (a money input, percent
  only: switching to Taka off hides and empties it), Minimum order, First day and Last day (date pickers), Number of
  orders (whole, 1 to 1,000,000) and the checkbox "Once per mobile number"; every box but the code and the value is
  "(optional)" (`Field`'s `optional`, `ink-3`) and empty means no limit. "Add coupon" / "Save changes".
- **Shop coupon statuses:** Active (`good`, `CheckmarkCircle02`), Scheduled (`brand`, `Calendar03`, before its first
  day), Ended (neutral, `Hourglass`, after its last day or used up), Archived (neutral, `Archive02`). The API works
  the status out from the days and the uses.
- **Shop categories (`/storefront/categories`):** the page header with "Add category" (primary, `PlusSign`), a
  search box (max 384px), then a `TreeList`. A row: the name as a button that opens the edit dialog, the link
  (`/c/skin-care`, `Geist Mono` caption `ink-3`, from `sm`), "12 listings" (caption `ink-3` `tabular-nums`), then
  icon buttons: `FolderAdd` (add one inside it, the tree list's hover rule), `ArrowUp01` / `ArrowDown01` (Move up /
  down, disabled at the ends and while a search is on) and a `MoreHorizontal` menu (Edit `Edit02`, Delete
  `Delete02`). The dialog form: Inside (a select, "Top level" first), Name, Link name (empty = made from the name),
  Fills from (optional, `FolderLibrary`, the ERP's product categories, "None" first: where a bulk "Add to shop" puts that
  category's products; taking one from another shop category says so in the hint). A linked row says "From Snacks" in
  caption `ink-3` from `md`.
  Delete asks first; a category with listings or categories inside is refused with the reason.
- **Catalog (`/storefront/listings`):** "View shop" and "Add to shop" (primary, `PlusSign`) in the header; before
  the shop is set up, the empty state "Set up the shop first" (`Store04`) with "Go to shop settings". A filter row
  (search "Name or SKU", max 320px; a Show segmented control All / In the shop / Drafts; a category select with
  `FolderLibrary`), then a data table sorted on the server and paged, a row click opens the editor: listing (a 40px
  photo, radius 8px, 1px `line`, `object-contain`, or a `subtle` tile with `Image01`; the name at 500 and "SKU ·
  150 ml" in caption `ink-3`, the SKU in `Geist Mono`), category, shop price (right, the struck old price under it,
  or "No price"), stock (`good` "In stock" `CheckmarkCircle02`, `warn` "Out of stock" `Alert02`, or "No warehouse"
  in `ink-3`), status (`good` "In the shop" `Store04`, neutral "Draft" `FileEdit`), and the day it changed. The tab is
  in the address (`?status=draft`). On **Drafts** the status column is "Before it can show": `warn` "Needs a photo" and
  "Needs a price" (`Alert02`, both when both) or `good` "Ready to show" (`CheckmarkCircle02`), and the day gives its
  place to the row's actions: "Add photo" (secondary `sm`, `ImageAdd01`: the file picker, then "Uploading…" /
  "Preparing the photo…", saved with the listing's name as its alt text) and "Set price" (opens the editor at its price
  box). Its selection bar says "4 selected · 2 ready · 2 need a photo" and "Show 2 in the shop"; the toast says why
  each other one stayed, and those stay ticked.
- **Add many to the shop dialog (step 32):** `add-to-shop-dialog.tsx`, its own lazy chunk, 600px: "Add 3 products to the
  shop", a "Match each product" / "One for all" segmented control, then one row per product in a 1px `line` box that
  scrolls inside (the name, "Snacks · 2 variants", a shop category select; "Matched by name" in caption `ink-3`; with no
  match an empty required select and a `warn` `Alert02` line that says why; once picked, a ticked "Remember: Snacks →
  this category"). Products already in the shop, or that can't be added, are one sentence under the list. "Add 4
  drafts" (primary) is disabled while a category is missing. The toast has "Open drafts".
- **Add to shop dialog:** "Add a product to the shop": a `Combobox` of the products not in the shop yet (the server
  searches; detail "SKU · ৳price"), since step 43 a "Sell as" select when the product has a pack not in the shop yet
  ("carton (500 pcs) · ৳3,000"), a shop category select ("Add categories" when there are none), and "Add to shop".
  It makes a draft and opens its editor, with the toast "Neem face wash 150 ml added as a draft".
- **Listing editor (`/storefront/listings/$listingId`):** a "Catalog" back link (`ArrowLeft01`), then the page
  header: the listing's name, its status pill above "Sells Neem face wash · NFW-150" and the shop line; on the right
  a 42px `MoreHorizontal` menu button (View in the shop, Delete listing) and "Show in the shop" (primary, `Store04`)
  or "Take out of the shop" (secondary, `FileEdit`), disabled with "Save your changes first…" while the form has
  changes, and on a saved draft with no photo or no price (a 13px `warn` line says which to add first). A `warn` notice (`Alert02`) when the product is archived, a neutral one on a draft. The cards Basics,
  Photos, Price and sale, Description and Search engines sit beside a 320px column, sticky from `lg`, with "In the
  shop now": the first photo (56px), the name, the price at the KPI size, the struck price, a `brand` `Tag01` pill
  ("10% OFF") and when the sale starts or ends. Sale days are whole days in the workspace's time zone, Until
  included. Save waits until every photo is ready.
- **Share link card (listing editor, since 2026-12-13):** `storefront-share-link.tsx`, under "In the shop now": "Share
  link", the saved listing's address in a read-only input (selected on focus), the checkbox "Put it in the cart when the
  link opens" (ticked at first, adds `?add=1`) and "Copy link" (secondary `sm`, `Copy01`, the toast "Link copied"). A
  draft, or a shop not opened yet, shows one sentence in its place.
- **Listing photos card:** up to 4 tiles, two columns from `sm` (1px `line`, radius 10px, 12px padding): "Photo 1"
  with move earlier / later (`ArrowLeft01` / `ArrowRight01`) and remove icon buttons, a 4:3 `subtle` box with the
  photo (`object-contain`, `mix-blend-multiply`), a `brand` "On the shop's card" pill (`Image01`) on the first one,
  and the alt text box ("What the photo shows", required). While the image job runs the box says "Uploading…" or
  "Preparing the photo…" (`Loading03`, spinning only without reduced motion, `role="status"`) and the page asks
  again every 2 seconds; a failed photo says why in `crit` with an `Alert02` icon and a "Remove it" text link. The
  Add tile: a dashed `line-strong` border, a 40px `brand-soft` `ImageAdd01` tile, "Add photo" and "1 more can be
  added".
- **Sections card (a listing's Description, a text page's Sections):** `SectionsCard`
  (`apps/app/src/components/storefront-sections.tsx`), one editor for both; each page owns its `useFieldArray` and
  passes the rows, its title, placeholders and caption. Each section in a 1px `line` box (radius 10px, 16px
  padding): "Section 1" with move up / down and remove icon buttons, Heading, Text (a text area: `- ` lists, `1.`
  numbered lists, `**bold**`, links) and a Preview / Hide preview button (`View` / `ViewOffSlash`). The preview is
  the shop's own HTML (`renderSections`, which escapes everything typed) under a `subtle` caption row ("As the
  product page shows it", "As the shop shows it"). "Add section" (secondary `sm`, `PlusSign`), at most 12.
- **Shop appearance (`/storefront/appearance`):** the page header ("Your shop's logo, colors, hero banner and home
  page") and three cards; before the shop is set up, the empty state "Set up the shop first" (`PaintBoard`) with
  "Go to shop settings". Once set up, the first card is **Design** (its own lazy chunk),
  read only since step 42: the shop's one design (a 16:10 picture, radius 8px, 1px `line`, the name at 500, a neutral
  "In use" pill (`CheckmarkCircle02`), a 13px `ink-3` line) and "The Omnivo team picks your shop’s design…"
  (`InformationCircle`). Another design is never named. "Preview" (secondary, `LinkSquare02`, a new tab) shows only
  until the shop is open. **Logo and colors** is its own form with its own footer (no save bar): "Use the default
  colors" (a text link, pushed left), "Discard changes" (secondary, only with changes) and Save; inside, the logo
  (a 64px `subtle` box, radius 8px, `object-contain`, or the Omnivo mark with "No logo. The shop shows the Omnivo
  mark.", then Upload / Replace / Remove picture, secondary `sm`), Brand color and Accent color side by side from
  `sm`, the contrast list, and from `lg` a 380px "In the shop" drawing (the shop's header, a chip and two of the
  shop's own cards in the colors typed; two grey shapes when it has no listing). **Hero banner:** with none, a
  centered 40px `brand-soft` `Image02` tile, "No hero banner. The home page starts with its products." and "Add
  hero banner" (secondary `sm` link, `PlusSign`); with one, "Edit hero banner" (`Edit02`) in the header, the
  drawing (computer from `sm`, phone below), the headline and "Goes to /c/all?offer=1" in caption `ink-3`. **Home
  page:** "4 of 12 blocks" (caption `ink-3` `tabular-nums`) on the right of the header, a caption line with
  `InformationCircle` ("The hero banner and the product grid always come first."), then the blocks in a 1px `line`
  box (radius 10px), one 64px row each with 1px `line` rules: a 96 × 40 thumbnail from `sm` (the banner's picture,
  `object-cover`, or a `brand-soft` tile of three small cards for a collection), the name (a picture banner by its
  alt text, opening its dialog; a collection a link to its page, with a 14px `ink-3` `Fire` when it has the flame)
  and a caption line ("Picture banner · Goes to /c/all", "Collection · 8 products", "5 of 8 in the shop", or `warn`
  with `Alert02` "None in the shop now, so the row is hidden"), then Move up / Move down icon buttons and a
  `MoreHorizontal` menu (Edit `Edit02`, Delete `Delete02`, which asks first). Empty: "Nothing under the product grid
  yet" (`DashboardSquareAdd`). Under the list "Add picture banner" (`ImageAdd01`) and "Add collection"
  (`PlusSign`), secondary `sm`, each disabled at its limit (6 banners, 8 collections, 12 blocks) with a 13px
  `ink-3` line that says why. A new banner or collection goes to the end.
- **Color box and contrast list:** `ColorInput` (`storefront-color.tsx`), the input box with a 26px swatch on the
  left (radius 8px, 1px `line-strong`) that opens the browser's color picker ("Pick Brand color on a palette") and
  the code in `Geist Mono` (`#005859`). Under the boxes, `ContrastList`: a 1px `line` box (radius 10px) of one row
  per pair ("Brand color on light backgrounds", "Brand and accent together"), the ratio in caption `ink-3`
  `tabular-nums` ("4.4:1, needs 4.5:1", cut, never rounded up) and a `good` "Easy to read" (`CheckmarkCircle02`)
  or `crit` "Too low" (`Alert02`) pill. The form refuses a low pair on the box itself, and the API refuses it too.
- **Picture box:** `PictureField` (`storefront-picture.tsx`), one picture of the hero, a picture banner or (its own
  smaller box) the logo: the label, then a 1px `line` box (radius 10px, 12px padding) with the picture in a
  `subtle` box at the shop's own shape (at most 180px tall), Replace picture / Remove picture (secondary `sm`) and
  the alt text box ("What the picture shows", required). Empty, the box is a button with a dashed `line-strong`
  border, a 40px `brand-soft` `ImageAdd01` tile and "Upload picture". It uses the listing photos' upload and job
  ("Uploading…", "Preparing the picture…", the 2-second ask, a failed one in `crit` with "Remove it"); a save tried
  with no picture says "Upload a picture." under it. The hint gives the file rule and the size that looks sharp.
- **Links to:** `LinkPicker` (`storefront-link.tsx`), for the hero and a picture banner. A select (`Link01`): A
  shop category, A product, Products on offer, All products, Another address; the first two add a second box
  beside it from `sm` (a category select with `FolderLibrary`, or a product `Combobox` with `Store04`), the last an
  address box ("/pages/about", or a whole `https://` link). Under it, "Goes to /c/skin-care" in 13px `ink-3`. A
  saved address that names nothing now, or a draft product, gets a `warn` line with `Alert02` that says the link
  shows "page not found". Only the address is saved (`href`); the select keeps its own choice while typing.
- **Hero banner page (`/storefront/appearance/hero`):** a "Shop appearance" back link (`ArrowLeft01`), "Add the hero
  banner" or "Edit the hero banner" with a `MoreHorizontal` menu (Delete hero banner, which asks first). Cards, one
  column: "In the shop" (a Computer / Phone segmented control and the drawing at the shop's own size, scaled to the
  card: the computer one at 1280 × 280 so the headline wraps where the shop wraps it, the phone one 361 × 220 on
  `subtle`; it follows every key), Words (Headline, then Button and Tag side by side from `sm`, Line under the
  headline, Links to; each hint says where it shows), Pictures (computer and phone side by side from `md`), and
  Colors (Background, Panel, Button, Button's words, two by two from `sm`, then the contrast list: "Button's words
  on the button" 4.5:1 and "White headline on the panel" 3:1). The save bar shows with changes, and always on a
  new hero ("Discard changes" then goes back). Since step 33 the first card is "Banner type", two radio cards
  (`SelectableCardGroup`): "Words beside a picture" (`LayoutLeft`, all of the above) and "One full picture"
  (`Image02`): then the drawing is the picture alone at the shop's shape, the headline box is "What the banner says"
  (not drawn; it names the link and becomes both pictures' alt text), the pictures have no alt text boxes and their
  own hints, and Button, Tag, Line, Colors and Tile layout are not drawn, but their values stay in the form and go
  back with the save (an empty button label gets "Shop now" when the picture is picked).
- **Picture banner dialog:** the dialog at 560px (two pictures do not fit 520px), "Add a picture banner" or "Edit
  picture banner", with "A picture with its words in it, like a sale, across the home page." The picture for
  computers (shown 1,280 × 280) and for phones (about 360 × 140), each with its alt text ("The banner's words are
  in the picture, so type them here…"), then Links to. "Add banner" / Save (primary), Cancel, and on a saved one
  Delete (secondary, pushed left).
- **Collection page (`/storefront/appearance/collections/$collectionId`, `…/new`):** at most 880px wide; a "Shop
  appearance" back link, the title (or "New collection") with a `MoreHorizontal` menu (Delete collection, which
  asks first), and a `warn` document notice (`Alert02`) while none of its products is in the shop ("…the home page
  hides this row until one is"). Cards: the title box and a checkbox "Show a flame after the title" (`Fire`);
  then Products ("Up to 24, in the order the row shows them.", "5 of 24" on the right): a product `Combobox`
  (`Store04`, max 520px; detail "SKU · ৳229 · Draft", no photos; the ones already in it are left out), then the
  list in a 1px `line` box (radius 10px): the number from `sm` (caption `ink-3`), a 40px photo, the name, "SKU ·
  150 ml" (SKU in `Geist Mono`), the price and the status pill from `sm`, then Move up / Move down / Remove icon
  buttons. Empty, a neutral notice "No products yet…"; with a draft, "Drafts stay here and show in the row once
  they are in the shop." A new one has "Add collection" (primary, right-aligned); a saved one the save bar.
- **Shop pages (`/storefront/pages`):** the page header ("The four pages linked from the shop's footer") and a data
  table of the four, no sort and no paging, a row click opens the editor: page (a 30px `brand-soft` tile with the
  page's icon, `SecurityCheck` / `LegalDocument01` / `Store01` / `CallIncoming01`, the footer's name and an `ink-3`
  sub-line of what the page is for), status (`good` "In the footer" `CheckmarkCircle02`, or neutral "Not written"
  `MinusSignCircle`), sections ("3 sections" or a dash), changed (or a dash), and a Write / Edit text link.
- **Text page editor (`/storefront/pages/$slug`):** at most 880px wide; a "Shop pages" back link, the status pill
  above the page's name, "View page" (the View shop look) and a `MoreHorizontal` menu (Delete page, which asks
  first and says the footer drops its link). A page not written yet has a neutral notice that its link is not in
  the footer and its address shows "page not found". Then the sections card ("Sections", "Each with a heading and
  its text, like Delivery and Returns.") and the save bar. The first save puts it in the shop ("Terms & Condition is
  in the shop"); a page always keeps at least one section, so taking it out is Delete.
- **Shop orders (`/storefront/orders`, `storefront.order.read`):** the page header ("Orders from your online shop,
  from the checkout to the shopper’s door"; "View shop" only with `storefront.manage`, and no "Changes show in
  the shop" line; "Export for courier", secondary with `Download04`, on every tab, with `storefront.order.manage`
  and online only: a CSV of the packed orders with no parcel, at most 500, in Steadfast's bulk upload columns
  (Invoice, Name, Address, Phone, Amount, Note), with a byte order mark so Excel reads Bangla, a `'` before a cell
  that starts with `=`, `+`, `-` or `@`, the amount with paisa and the local day in the file name; nothing waiting is
  a toast, never an empty file, and the same toast says when more orders wait than one file holds), a search box ("Order number, name or phone", max 320px, inside the tab only), a segmented control
  New / Packed / Shipped / Delivered / Cancelled / Returned / All (the tab is in the address, `?view=packed`; New, the
  default, has none), then a data table sorted on the server and paged: order (number in `Geist Mono`, "3 items" under it),
  confirmed (date and time, newest first at first, sortable), shopper (name, phone under it), delivery zone,
  payment ("Cash on Delivery" or "Paid online"), total (sortable) and status (the status pill; on a shipped order
  whose newest parcel did not all reach the shopper (`parcelStatus`), a second `warn` pill, "Partly delivered"
  (`PackageRemove`) or "Coming back" (`DeliveryReturn01`); and a `crit` "Needs attention" pill when its sales order,
  its parcel's booking or its COD receipt failed; and a "Call to confirm" pill (`Call02`, `brand`, `warn` once it waited
  24 hours) on a new order whose shopper nobody has called, step 34a). A row click opens the
  order. On a phone the card leaves out Payment. A pending order (waiting for its phone code) never shows. Under the
  search row (step 37), the checkbox "Email me when a new order comes in" with a 13px `ink-3` hint, the member's own
  choice. Empty: "No
  shop orders yet" on All, the tab's own line on the others, and "No order matches" with "Search every order" (moves
  to All, keeps the search). Online only.
- **Shop order page (`/storefront/orders/$orderId`):** a "Shop orders" back link (`ArrowLeft01`), the number (`h1`) with
  its pills beside it and "Placed …" under it; on the right "Cancel order" (secondary,
  `CancelCircle`, while New or Packed), "Book courier" (secondary, `ShippingTruck01`, on a packed order with no
  parcel on its way, also while a failed one waits, so another account can take it) and the next step's primary
  button: "Confirmed by phone" (`Call02`, an order that waits for its call; on a phone it and Cancel each take a whole
  row), "Make the sales order" (`Agreement01`, a
  New order without one), "Mark packed" (`Package`), "Mark shipped" (`DeliveryTruck01`, at once; it stays while an
  API parcel is on its way, as a way out when the courier's news are late). A shipped order has three buttons, the
  primary last: "Record what came back" (`PackageRemove`), "Receive the return" (`PackageReceive`) and "Mark
  delivered" (`PackageDelivered`, its own dialog: it posts an invoice); the primary is the one the newest parcel
  asks for (partly delivered → Record what came back; going back or returned → Receive the return; else Mark
  delivered), the other two secondary. On a phone the buttons are two columns and the step's button takes the whole
  second row. One notice under
  the header: while it waits for the call "Call Farhana before you pack…" (neutral, `Call02`; after 24 hours `warn`,
  `Hourglass`) with a `tel:` link at its end, else `crit` "The sales order could not be made." with the error's own words, else `crit` "The COD receipt
  could not be made." with the error's words and a "Make the receipt" text link (with `storefront.order.manage`), else
  `crit` "Steadfast Dhaka
  did not book the parcel." with the error's words and a "Book again" button (books the same parcel with the same
  account), else neutral "This order has
  no sales order yet…", else what the next step does (a delivered order's ends with a "Record payment" link to a new
  money receipt for that invoice, with `sales.receipt.manage`; a delivered order paid online says "The invoice is
  paid: it took the online payment’s money receipt." with no link; one whose COD receipt was made says "The rider’s
  cash came in on money receipt MR-…, into …’s COD account…" with no link; one where the rider collected ৳0 says
  no receipt was made, with the link). A shipped order whose parcel came back in part or is coming back says so
  ("Steadfast Dhaka delivered part of the parcel. Once the goods that came back are on the shelf, record what came
  back…", "…is bringing the parcel back. Once it is on the shelf, receive the return…"). A paid order that must give
  money back (cancelled after it was paid, paid twice, paid online and then switched to cash on delivery, or paid
  online and partly delivered) also has a `warn` notice
  (`MoneyRemove01`) with the amount and a "Record refund" link (with `sales.refund.manage`, a new refund of the last
  paid try's receipt); it comes after the sales order's error and before the step's line. Once the order has a
  parcel, the step's line says who moves it next: "Omnivo is booking the parcel with …", "The order moves to Shipped
  by itself when …’s rider picks the parcel up", "…to Delivered by itself when … delivers it. That posts the
  invoice."; a manual parcel keeps the buttons ("Mark it shipped when Pathao picks the parcel up."), and a packed
  order with none says "Book a courier, or mark it shipped…". While a parcel is booking the page asks again every 3
  seconds. Without `storefront.order.manage`, no buttons and a
  neutral notice that says which permission moves orders. From `xl` two columns: Items (a 40px photo, name, "SKU ·
  150ml", "2 pcs × ৳229", the amount; then Subtotal, Discount only when there is one, Delivery charge or "Free", and
  the Total at 500, all on `subtle`), the parcel cards under it (newest first), the Payments card (only when the
  order has a payment try) and Timeline (oldest first, 24px round icons on `subtle`, the step it is at on
  `brand-soft`/`brand`, a 1px `line` between them, the time in 12px `ink-3`, and "Why: …" under Cancelled), beside a
  340px column of Deliver to (name, mobile number with this phone's other orders in this shop under it in caption
  `ink-3`, "Other orders from this phone: 3 delivered, 1 returned" or "First order from this phone", address with its line breaks, zone, payment ("Paid online"), "Customer in Omnivo"
  or "Found by the phone with the sales order") and Documents (sales order, challan, invoice, sales return; each
  number a link, or when it comes: "When it is packed"; a cancelled order lists only what it made). On a phone the
  cards are Items, Parcels, Payments, Deliver to, Documents, Timeline. Amounts like the shop (paisa only when there is some). Online
  only.
- **Payments card (shop order page):** `storefront-order-payments.tsx`, "Payments", "Each visit to the SSLCommerz
  page…", one row per try, oldest first, with 1px `line` rules: "Try 2" (13.5px/500), its pill and the amount on the
  right, "Started …" and "Answered …" in 12px `ink-3`, then a grid of facts with caption labels (two columns on a
  phone, three from `sm`): Transaction ID in `Geist Mono`, and for a paid try Paid with ("BKASH-BKash"), Bank’s
  transaction ID (`Geist Mono`, `break-words`), Gateway fee (amount − what SSLCommerz pays out), SSLCommerz pays out,
  and Money receipt as a link. A try that did not pay shows only its transaction ID. A paid try whose receipt could
  not be made has a `subtle` box with the error in `crit` with `Alert02` and, with `storefront.order.manage`, "Make
  the receipt" (secondary `sm`, sends the order's version).
- **Shop payment try statuses:** Started (`brand`, `Clock01`), Page did not open (neutral, `Unlink04`), Paid (`good`,
  `CheckmarkCircle02`), Failed (neutral, `CreditCardNotAccept`), Cancelled (neutral, `CancelCircle`). Failed is not
  `crit`: a refused card is the shop's normal day. Only Paid is final; a later Paid replaces a Failed or a Cancelled.
- **Parcel card (shop order page):** `storefront-order-parcels.tsx`, one card per parcel, "Parcel" ("Parcel 2" above
  "Parcel 1" when the order was booked again), the parcel pill beside the title, "Sent with Steadfast Dhaka" under
  it, and "Print label" (secondary `sm`, `Printer`) on the right once it has a tracking code and is not cancelled.
  While booking, a `role="status"` line with `Loading03` (spinning only without reduced motion), "Booking with …"
  and "Tried 2 times. Omnivo tries again by itself." once a try failed. A failed booking shows "The courier said:
  “Invalid phone number”" when the courier sent words, else our error's words. Then a grid of facts with caption
  labels (two columns on a phone, three from `sm`), only the ones that exist: Courier, Tracking code, Courier’s ID,
  Rider collects ("Nothing: paid online" for a paid order; paisa only when there is some), Booked, Last news, then
  from 28b Rider collected (the courier's notice or what the member typed; ৳0 is shown), Courier’s charge and Money
  receipt (the COD receipt's number in `Geist Mono` as a link), then from 28c "Paid out on" (the posted payout's
  `CPO-…` number in `Geist Mono`, a link only with `storefront.payout.manage`, else plain text). A COD receipt that failed adds a `crit` line with
  `Alert02` ("The COD receipt could not be made. …"), with no button: "Make the receipt" is in the page's notice. An API
  parcel then lists "The courier’s news", newest first, in the Timeline card's style with the pills' icons ("No news
  from the courier yet."); a manual one says "Booked by hand. Move the order with its buttons."
- **Parcel statuses:** Booking (`brand`, `Clock01`), Booking failed (`crit`, `Alert02`), Booked (`brand`,
  `DeliveryBox01`), Picked up (`brand`, `PackageMoving`), In transit (`brand`, `DeliveryTruck01`), Out for delivery
  (`brand`, `DeliveryTracking01`), Delivered (`good`, `PackageDelivered`), Partly delivered (`warn`, `PackageRemove`),
  On hold (`warn`, `DeliveryDelay01`), Going back (`warn`, `DeliveryReturn01`), Returned (neutral, `PackageReceive`),
  Cancelled (neutral, `CancelCircle`). Work on its way is `brand`; `warn` is what the shop must act on. Booking and
  Booking failed are the ERP's own: the shop shows a parcel only once the courier gave it a tracking code.
- **Book courier dialog:** "Book a courier for W-000123", a line of what the courier gets and what the rider
  collects (or that the order is paid), a "Courier account" select ("Steadfast Dhaka · Steadfast", the active
  accounts, starting at the default), and for a manual account a "Tracking code" box (upper-cased, letters, digits
  and dashes, "Book the parcel on the courier’s website or app first…"); an API account's hint says Omnivo books it
  now. "Book courier" (primary). The toast: "Booking W-000123’s parcel with …", or "W-000123 booked with …, code …"
  for a manual one. With no active account, a line that says to add one in Shop couriers.
- **Parcel label:** a print sheet like the POS receipt (`data-print-sheet`, its own `@page { size: A6; margin: 0 }`),
  105 × 148 mm, black on white, no fills and no barcode (the courier prints its own): "Steadfast · SFR2611120042" in
  `Geist Mono` over a 2px rule, the order number, To (name, phone, the address with its line breaks, zone), the
  amount in a 2px box ("Collect ৳578.00", always with paisa, or "Paid. Collect nothing.") and From (the company's
  legal name, address and phone). It waits for the company's settings, prints once and leaves the page.
- **Packed dialog:** the dialog at 560px, "Pack W-000123", "The challan takes these goods out of Main warehouse…".
  One block per line in a 1px `line` box (radius 10px): the name and "Needs 3 pcs"; an untracked product says "No
  batch or serial number to pick."; a batch product has rows of a batch select ("AT-2408 · expires 30 Nov 2026 · 12
  pcs here", first expiry first as the server suggests) and a quantity box, a remove icon button (disabled on the
  last row), "Add another batch" (secondary `sm`) and "2 of 3 pcs picked" (`good` with `CheckmarkCircle02` once it adds up), or
  `crit` "No batch of this product has stock in …"; a serial product has the serial number box and "1 of 2 typed".
  A quantity shows without its zeros at the end, never rounded. Errors land under the box the API names
  (`lines.0.picks.1.quantity`). Under the lines, "Send with" (only when the shop has an API courier account): the
  active API accounts, starting at the default ("Book at Packed"), and "Don’t book now", with a hint of what each
  does; the dialog waits for the plan and the accounts together, and opens without the select when the accounts
  can't be read (packing never waits for a courier). "Mark packed" (primary); the toast then says the booking
  started.
- **Cancel shop order dialog:** "Cancel W-000123?", what happens (a new order frees its stock; a packed one gets a
  sales return), "Why" (optional, 200 characters, "Only your team sees this. The SMS does not say why."), "Keep the
  order" (secondary) and "Cancel order" (primary). With a booked parcel, a `warn` document notice says it is
  cancelled here too and must be cancelled on the courier's panel as well. A parcel still booking is refused
  (`storefront_order_parcel_booking`), and one the courier picked up is a return, not a cancel.
- **Mark delivered dialog:** `storefront-order-door.tsx`, "Mark W-000123 delivered?", what it posts: with the
  parcel's courier account's COD account, "This posts an invoice for ৳538, dated today, and a money receipt into
  Steadfast Dhaka’s COD account for what the rider collected."; paid online, that the invoice takes the online
  payment's receipt; else the invoice alone. Only with a COD account and something to collect, a money input "What
  the rider collected" (starts with the courier's figure, else what the rider was to collect; "The rider was to
  collect ৳538. Type less if the shopper paid less…"; never more than that, and ৳0 makes no receipt). Cancel and
  "Mark delivered" (primary). The toast names the invoice, and the money receipt when one was made.
- **Record what came back dialog:** `storefront-came-back.tsx`, its own lazy chunk, at 560px: "Record what came back
  of W-000123", "Tick the goods that came back. A sales return brings them back into Main warehouse…". The challan's
  lines in a 1px `line` box (radius 10px, 1px `line` rules), each a checkbox ("Came back: …") with the name, the SKU
  in `Geist Mono`, "3 pcs sent" and the batch in caption `ink-3`; once ticked, a quantity stepper (1 to what was
  sent) or ticks of the serial numbers that left. Then "What the rider collected" (a money input, only with a COD
  account; it starts with the courier's figure, else empty, with "Steadfast Dhaka says the rider collected ৳309."
  under it with `InformationCircle`), "Why it came back" (optional, it goes on the sales return), Cancel and "Record
  what came back" (primary). Nothing ticked is refused (that is Mark delivered), and everything ticked too (that is
  Receive the return). It posts the sales return before the invoice of the rest, then the COD receipt.
- **Receive the return dialog:** "Receive W-000123 back?", that a sales return brings everything on the challan back
  into stock, the sales order is cancelled, the order moves to Returned and the shopper gets an SMS; a neutral
  document notice "Do this once the parcel is on your shelf, not on the courier’s word alone."; "Why it came back"
  (optional); "Not yet" (secondary) and "Receive the return" (primary). The courier's returned never moves stock by
  itself.
- **Shop order statuses:** New (`brand`, `Clock01`), Packed (`brand`, `Package`), Shipped (`brand`,
  `DeliveryTruck01`), Delivered (`good`, `PackageDelivered`), Cancelled (neutral, `CancelCircle`), Returned (neutral,
  `PackageReceive`, after Receive the return), plus a second `crit` "Needs attention" pill (`Alert02`) while its sales
  order could not be made, its parcel's booking failed or a delivered parcel's COD receipt failed (`needsAttention`,
  set by the API). A shipped order whose newest parcel is partly delivered or going back has a second `warn` pill
  (Partly delivered, `PackageRemove`; Coming back, `DeliveryReturn01`). The timeline's icons: placed `ShoppingCart01`, confirmed `SmartPhone01` ("Confirmed with the phone
  code") or, on an order paid online, `CreditCardAccept` ("Confirmed when the payment arrived"), or with no phone
  code `ShoppingBag01` ("Came in, to be confirmed by phone", "Came in with no check") and the call `Call02` ("Confirmed
  by phone · Sumi Akter"), then the pills' icons.
- **Filter chips / segmented control:** radius 8px, 1px `line-strong` border. The
  selected chip is inverted (`ink` background, `bg` text). The selected segment uses a
  `subtle` background. With more options than fit (a sales order has six statuses), the control scrolls inside
  its own box on a phone; the page never scrolls sideways. Its `fieldset` is `relative`, so the `sr-only` radios
  stay inside the box that scrolls.
- **Sidebar nav:** 14px/500 `ink-2` items with `ink-3` icons, radius 8px, hover
  `subtle`. The active item uses a `brand-soft` background with `brand` text and icon.
  Group labels are 11.5px/500 `ink-3`. Counts are right-aligned (`crit` when they need
  action). The active state comes from `aria-current="page"`, not a separate prop. On
  phones the nav is one horizontally scrolling row and group labels are hidden.
  The desktop sidebar scrolls inside itself (`overflow-y-auto`) when the navigation is
  taller than the screen.
- **Module rail:** the eight modules — Home, Sell, Buy, Stock, Accounts, Shop, Reports, Setup — as a 72px column
  of 56px items: a 20px icon over a `micro`/500 label, centred, radius 8px, hover `subtle`, the open one
  `brand-soft` with `brand` text and icon. A module with work waiting shows a 6px `crit` dot at its icon's
  top-right, never a number (the number is on the menu's own link), and the item's accessible name says it
  ("Buy, 3 waiting"). Each item is a link to its module's landing page, so Back works and a page can be
  bookmarked; which item is open comes from the route, not from a click, and no module is marked on a page that
  belongs to none (`/sync`, `/my-devices`). A module whose every link is hidden by permission is not in the rail.
  On a phone the rail is a row of the top bar, above the module's links: the same items as 13.5px chips in a
  horizontally scrolling row. The logo, the bell and the account menu stay where they are.
- **Module menu:** the 244px column beside the rail: the module's name (15px/600, `sr-only` on phones), the
  workspace switcher, then the module's links in named sections (`NavGroup`), then the sync line. Sections are
  the order of work, not the alphabet (Sell: Counter, Orders, Money in, What comes back, Customers). A module
  with five links or fewer has no section label. The menu scrolls inside itself when a module is taller than the
  screen (Sell's fifteen links are, on a 900px laptop); the sync line is then sticky at the bottom of the menu,
  on `surface`, so it never goes under the fold. The `nav` is labelled by the module's name.
- **Icon button:** 18px `ink-3` icon, radius 8px, 8px padding, hover `subtle` with an
  `ink` icon. It always has an accessible label.
- **Notification bell:** an icon button (`Notification03Icon`) next to the logo on every screen size, with an
  unread badge: 18px `brand` circle, `brand-ink` 12px/500 `tabular-nums`, top-right, "9+" above nine, hidden
  from screen readers (the button's label says the count). The panel is a popover, 340px (never wider than the
  screen minus the gutters), a 15px/600 title with a "Mark all as read" text link, and rows with a `brand`
  unread dot, 13.5px text (`ink` unread, `ink-2` read) and a 12px `ink-3` time. Clicking a row marks it read and
  opens its page.
- **Dropdown menu / popover:** `surface`, 1px `line`, radius 10px, `shadow-lg`, 4px
  padding (12px for a popover). Items are 13.5px `ink-2`, radius 8px, highlighted
  (hover or keyboard) `subtle` with `ink` text. Group labels are 12px/500 `ink-3`. The
  selected radio item shows a `brand` `Tick02` icon.
- **Dialog:** `surface`, 1px `line`, radius 14px, `shadow-lg`, max-width 520px, padding 24px (18px on phones),
  16px from the screen edges on phones and scrolls inside when tall. The backdrop is `overlay`, no blur. Header is
  the card header (15px/600 title, 13px `ink-3` description) with a Close icon button; the footer is a right-aligned
  button row above a 1px `line` rule, destructive or secondary actions pushed left. No animation.
- **Select:** a native `<select>` inside the input box (same height, border, radius, focus), with an `ArrowDown01`
  icon in `ink-3` on the right. Use it for fixed lists (currency, month, time zone); use a dropdown menu for actions.
  Its open list (since 2026-12-17) is drawn like the dropdown menu (`surface`, 1px `line`, radius 10px, `shadow-lg`,
  4px padding, 13.5px `ink-2` rows of radius 8px, `subtle` on hover, the chosen one `ink`/500 with a `brand`
  `Tick02` at the end) where the browser allows it (`appearance: base-select`, Chrome and Edge 135+) and only with a
  mouse (`pointer: fine`); other browsers and touch screens keep their own list. The rules are unlayered in
  `packages/ui/src/styles.css`, on `Select`'s `control-select` class.
- **Select (bare):** `Select` from `@omnivo/ui` is the select box without its label, for controls labelled by a
  column header (journal lines). `SelectField` is built on it.
- **Combobox:** `Combobox` from `@omnivo/ui`, for picking one of many rows the server searches (a customer).
  The button looks exactly like an input (17px leading icon, an `ArrowDown01` icon on the right, the chosen
  label or the placeholder in `ink-3`). It opens a popover as wide as the button, at least 288px, with a search
  box on top and the matches below: 13.5px label, a 12px `ink-3` detail line (code · phone), highlighted
  `subtle`, the chosen one with a `brand` `Tick02` icon. "Searching…" and "Nothing matches" (or the page's own
  text, "No active customer matches") are a `role="status"` line. The focus stays in the search box (the ARIA
  combobox pattern). The page owns the search and runs it on the server, or on the device for the customer box
  (step 18a); use a native select for short fixed lists.
- **Search select:** `SearchSelect` from `@omnivo/ui` (since 2026-12-17), the Combobox's look and keys for a list
  already in the page but too long to scroll, built by people and growing: categories (the product form, a
  category's "Inside", the shop listing, "Add to shop", "Fills from"). The search runs in the component (case
  ignored, the name and the names above it). With nothing typed the list is the tree, each level indented 16px
  (`depth`); typed, the matches are a flat list with their path ("Skin care › Face care") as the `ink-3` detail line.
  The button shows the whole path. Options from a tree come from `treeSelectOptions()` (`categoryPickOptions()`,
  `storefrontCategoryPickOptions()` in the app). A form wires it with `FormField` (not `register`). Filters stay
  native selects. "Search categories" / "No category matches" (`common.*`).
- **Line editor (journal lines, opening balances):** a card that is a container (`@container`); each row is a
  `role="group"` labelled "Line 2". On a wide card (`@3xl`) the rows share one grid template with the header and
  the totals row, and each control's label is `sr-only`; on a narrow card the labels show and debit/credit sit
  side by side. Totals row on `subtle` with a `good` "Balanced" or `crit` "Out by" pill.
- **Sales line editor (quotations, orders, purchase orders, bills):** `SalesLinesEditor`, a card that is a container (`@container`) and
  its own lazy chunk. The lines are one controlled form value (a `Controller` on `lines`), so two form types
  share it. On a wide card (`@5xl`) item, unit, quantity, price, discount, VAT rate and amount share one grid
  template with a caption header; on a narrow card each control shows its label. The price column says "Price
  with VAT" or "Price before VAT" from the document's own setting. A new line shows where its price came from
  under the box (12px `ink-3`: "From their price list", "Product price", "No price set: type one"). When a line
  was priced for another customer, a text link at the top offers "Use this customer's prices on every line";
  changing the customer never reprices by itself. A purchase order uses the same editor with a supplier's
  `LinePricing`: the hints are "Last price from this supplier", "Last price paid", "From the average cost" and "No
  earlier price: type one", and the link says "Use this supplier's last prices on every line". A bill uses it with
  `totals={false}`, because its totals also count the expenses: a line from a goods receipt says "From GRN-… ·
  PO-…", that the item, unit and quantity are the receipt's, and "Order's price: ৳1,87,500 · ৳1,500 over the order"
  (12px `ink-3`, the difference `ink-2`/500); a `warn` document notice under the totals gives the sum. After a
  return before the bill, a receipt line bills what was kept, in the receipt's unit when that is a whole number of
  it, else in the base unit, and says "30 m went back before billing: this bills the rest". An invoice line from a
  challan follows the same rule after a return before billing ("12 pcs came back before billing: this bills the
  rest", then 4 of 5 dozen; 42 pcs of 2 cases of 24 bill in pcs), so the order's price is not rounded. Under the
  lines, a totals block on `subtle` (line discounts
  only when there are any, before VAT, VAT, total at 500) with paisa, and on the left whether prices include VAT.
- **Expenses card (bills):** `BillExpenses`, a card that is a container (`@container`) under the bill's lines:
  "Expenses" with "Costs with no product, like rent, electricity or a repair". On a wide card (`@3xl`) account,
  description, amount, VAT rate and the amount with VAT share one grid template with a caption header on
  `subtle`; on a narrow card each control shows its label. "Add expense" (secondary `sm`, `PlusSign`) at the
  bottom; a remove icon button per row. The bill's one totals block sits under both cards. A debit note uses the
  same card for the bill's expenses it takes money off ("Bill expenses to take money off, like a transport charge
  billed twice"), each row with "৳1,200 of this line can still be taken off" under it.
- **Sales document statuses:** quotation Open (`brand`, `Clock01`), Accepted (`good`, `CheckmarkCircle02`),
  Declined (neutral, `CancelCircle`), Expired (`warn`, `Hourglass`, worked out by the page: open and past its
  date). Order Draft (neutral, `FileEdit`), Confirmed (`brand`, `Agreement01`), Partly delivered (`brand`,
  `DeliveryTruck01`), Delivered (`good`, `PackageDelivered`), Closed (neutral, `StopCircle`), Cancelled (neutral,
  `CancelCircle`), plus a second `warn` "Late" pill (`Time04`) for a confirmed order past its delivery date.
  Delivery Draft (neutral, `FileEdit`), Posted (`good`, `CheckmarkCircle02`). Work in progress is `brand`, not
  `warn`; `warn` is for something the person must act on.
- **Invoice and receipt statuses:** invoice Draft (neutral, `FileEdit`), then by payment Unpaid (`brand`,
  `Clock01`), Partly paid (`brand`, `Coins01`), Paid (`good`, `CheckmarkCircle02`), plus a second `crit` "Overdue"
  pill (`Time04`) for a posted invoice not paid by its due date (worked out by the page, in the workspace's time
  zone). Money receipt Posted (`good`, `CheckmarkCircle02`), Voided (neutral, `CancelCircle`). A challan's billing:
  Not invoiced (neutral, `Invoice01`), Partly invoiced (`brand`, `Invoice03`), Invoiced (`good`, `Invoice02`), also
  per line. An overdue invoice has a `warn` document notice (`Hourglass`) that says how many days.
- **Return, credit note and refund statuses:** sales return and credit note Draft (neutral, `FileEdit`), Posted
  (`good`, `CheckmarkCircle02`); refund Posted (`good`, `CheckmarkCircle02`), Voided (neutral, `CancelCircle`). An
  invoice that credit notes took money off: Credited (neutral, `Invoice04`) in place of its payment pill when the
  whole total is credited, else Partly credited (neutral, `Invoice04`) beside it. A challan's returns: Partly
  returned (neutral, `DeliveryReturn01`), Returned (neutral, `PackageReceive`); nothing came back = no pill.
  Purchase return and debit note Draft (neutral, `FileEdit`), Posted (`good`, `CheckmarkCircle02`); supplier refund
  Posted (`good`, `CheckmarkCircle02`), Voided (neutral, `CancelCircle`). A bill that debit notes took money off:
  Debited (neutral, `Invoice04`) in place of its payment pill when the whole total is debited, else Partly debited
  (neutral, `Invoice04`) beside it. A goods receipt's returns: Partly returned (neutral, `TruckReturn`), Returned
  (neutral, `PackageRemove`); nothing went back = no pill.
- **Purchase statuses:** requisition Draft (neutral, `FileEdit`), Waiting for approval (`brand`, `Clock01`),
  Approved (`good`, `CheckmarkCircle02`), Cancelled (neutral, `CancelCircle`). An approval round and its steps:
  Waiting (`brand`, `Clock01`), Approved (`good`, `CheckmarkCircle02`), Rejected (`warn`, `ArrowTurnBackward`:
  the writer must act), Reopened (neutral, `Undo02`), and a step never reached "Not yet" / "Not decided"
  (neutral, `MinusSignCircle`). A requisition is also Closed (neutral, `StopCircle`), and an approved one has a
  second pill for how much is ordered: Partly ordered (`brand`, `ShoppingCart01`), Ordered (`good`,
  `ShoppingCartCheck01`), none while nothing is. Purchase order Draft (neutral, `FileEdit`), Waiting for approval
  (`brand`, `Clock01`), Approved (`good`, `CheckmarkCircle02`), Partly received (`brand`, `DeliveryTruck01`, in
  Approved's place), Received (`good`, `PackageReceive`), Closed (neutral, `StopCircle`), Cancelled (neutral,
  `CancelCircle`), plus a second `warn` "Late" pill (`Time04`) for an approved order past its expected date. Goods
  receipt Draft (neutral, `FileEdit`), Posted (`good`, `CheckmarkCircle02`). A goods receipt's billing: Not billed
  (neutral, `Invoice01`), Partly billed (`brand`, `Invoice03`), Billed (`good`, `Invoice02`), also per line. Bill
  Draft (neutral, `FileEdit`), Waiting for approval (`brand`, `Clock01`), Cancelled (neutral, `CancelCircle`), then
  by payment like an invoice: Unpaid (`brand`, `Clock01`), Partly paid (`brand`, `Coins01`), Paid (`good`,
  `CheckmarkCircle02`), plus a second `crit` "Overdue" pill (`Time04`). Supplier payment Draft (neutral,
  `FileEdit`), Waiting for approval (`brand`, `Clock01`), Posted (`good`, `CheckmarkCircle02`), Voided and
  Cancelled (both neutral, `CancelCircle`).
- **Approval card:** a card ("Approval", with a subtitle) on every document that needs an approval. A draft lists
  the levels its amount reaches now ("Purchase manager · from ৳20,000"). A round: "Round 2" (13.5px/500) with its
  pill, a 13px `ink-3` line (who submitted it, when, for how much), then its steps in a 1px `line` box (radius
  10px, one row each, 1px `line` rules): the level, its pill, a 12px `ink-3` "who and when", and the comment in a
  `<q>`. The waiting step gets a `subtle` box below: "Step 2 waits for you." with Approve (primary `sm`) and
  Reject (secondary `sm`, `ArrowTurnBackward`), "You submitted it, so someone else approves it." for the writer,
  or "Waiting for Purchase manager". Earlier rounds fold into a `<details>` with a `brand` text-link summary.
  Approve and Reject are on the document's page only, never on a list. On a bill or a supplier payment, the last
  approval posts it, and the dialog and the card say so ("This is the last step: BILL-2026-27-0004 is posted in the
  books when you do.", "No level applied, so it was posted when it was submitted.").
- **Approval dialogs:** the dialog. Approve says whether this click finishes the approval or passes it on, with
  an optional comment; Reject needs a comment (it says what to change). Errors that name no box show at the top.
- **Approval levels (Settings):** one card per kind of document, each its own form. A level is a box (1px `line`,
  radius 10px, 16px padding) with "Level 2" (13px/500 `ink-2`), a whole-taka money input "From amount" and a role
  select side by side, and a remove icon button. "Add a level" (secondary) and Save (primary) at the bottom, the
  rules in 13px `ink-3` above them; at most five levels. Without `core.settings.manage` the same page is read-only.
- **Document notice:** a line above a document that says what its state means and what to do next: radius
  10px, 13.5px text, a 17px icon, `warn-bg` with `warn` text and an `Hourglass` icon
  for an offer that has ended, a credit note more than 6 months after its invoice, an overdue bill or a bill whose
  prices differ from its orders, a device that has not synced for 24 hours or 7 days, or an `ArrowTurnBackward`
  icon and the approver's comment for a document sent back by an approval,
  `crit-bg` with `crit` text and an `Alert02` icon when the document can't go on until someone acts (a shop order
  whose sales order could not be made), and
  `subtle` with `ink-2` text and an `InformationCircle` icon otherwise. An optional action (a text link like "Record
  payment") sits at the end of the line and wraps under the words on a phone. It is `DocumentNotice` in
  `apps/app/src/components/document-notice.tsx` (since 18c; the sign-in page uses it, so it may not import any
  module's code).
- **Credit line and credit dialog:** under the customer box on an order or invoice form, a 13px line: "Credit
  left: ৳35,000 of ৳2,00,000 · ৳40,000 on confirmed orders" in `ink-3`, whole taka, `tabular-nums`; over the limit
  it is `crit`/500 with a 15px `Alert02` icon. Shown only with `sales.customer.balance`. When the API refuses a
  document over the limit, someone with `sales.credit.override` gets a dialog (what the customer would owe and the
  limit, in paisa; "The audit log records that you went over the limit."; Back and "Confirm anyway" / "Post
  anyway"); everyone else gets the error text under the form with the same amounts.
- **Cost floor dialog:** when the API refuses an order's confirm or an invoice's post because lines sell below their
  average cost plus the lowest margin (`sales_below_cost`), the price boxes of those lines show the error, and
  someone with `sales.cost.override` gets a dialog ("Below the buying price", "Lines 2, 4 sell below their buying
  price.", the margin when one is set, "The audit log records it."; Back and "Confirm anyway" / "Post anyway"). No
  amount is shown. Everyone else gets the sentence above the form. A document can be over the credit limit and
  below cost at once: each dialog's answer is kept for the next one.
- **Allocation table (money receipts, supplier payments, debit notes):** the invoices the customer still owes on, oldest due date first, in an
  `overflow-x-auto` box: invoice number (`Geist Mono`) with its dates under it, the total, what is still due
  (500), and a money input for this receipt. Above it "Apply oldest first" and "Clear" (secondary `sm`); below
  it a `subtle` row with Applied and "Left as advance" (or a `crit` "Over by ৳x" with an `Alert02` icon). A
  supplier payment uses the same table for the supplier's posted bills, with the supplier's own bill number
  ("Their bill PSM/2026/0412") under ours. A debit note's money is applied to the supplier's bills with the same
  table, in the payment's "Apply money" dialog.
- **Stock line rows (adjustments, transfers, goods receipts, purchase returns):** a card that is a container (`@container`); one grid template for a
  caption header and every row on a wide card (`@3xl`): item (name, SKU, stock here), unit, quantity (with
  "= 72 pcs" under it), and on a line that brings stock in, the unit cost per unit of the line (a `MoneyInput`
  with 4 decimals, "Cost per case", placeholder "At average cost", "= ৳3,600.00" under it), batch or serial
  numbers, remove. On a narrow card each control shows its label. Lines are added with the "Add items" dialog
  (search or scan; Enter adds the only match; the dialog stays open). On a goods receipt the quantity is
  "Accepted", with "Ordered 1,000 m · 400 m left on the order · Up to 430 m may come" under it (the last part only
  when the workspace lets more in), then "Rejected" in the line's unit and, once something is rejected, "Why it was
  rejected". On a purchase return, a line from a goods receipt says "From GRN-…", that the item and the batch are
  the receipt's, and "400 m can still go back"; a line on its own says "Not from a goods receipt: it leaves at the
  average cost".
- **Stock values:** a value worked out from the books is shown only with `inventory.stock.value`; without it the
  column is left out (lists) or shows a dash (documents). A stock document links its journal entries
  ("JV-2026-27-0042") for people who read the journal, and a stock entry links back ("From ADJ-…"). The product
  list's "Buying price" column (the average cost per base unit, 2 decimals, a range when the variants differ) is
  asked from the server for the rows shown (`GET /product-costs`, which needs the permission), like the customer
  balances: online only, a dash offline with "Buying prices need a connection." above the table.
- **Buying price card (product page, since 2026-12-22):** `ProductCostCard`
  (`apps/app/src/components/product-cost-card.tsx`), a card above the product form, only with `inventory.stock.value`
  and never for a service: "Buying price", the average cost per base unit at the KPI size with paisa ("৳185.00 per
  pcs"), a range when the variants differ, "Not bought yet…" when it has none, the offline line, and links to each
  variant's stock card. Never a box: the cost comes from the books (`GET /product-costs`) and changes by itself after a
  goods receipt, an adjustment with a cost or a revaluation (all refresh `['stock', tenantId]`).
- **Profit card (shop listing editor, since 2026-12-22):** `ListingProfitCard`
  (`components/storefront-listing-profit.tsx`, its own lazy chunk), under "In the shop now", only with
  `inventory.stock.value`: "Buying price and profit", the variant's average cost, then a `subtle` row for the shop price
  and one for the sale price (shown whether the sale is on, later or ended): a `good` Profit (`CheckmarkCircle02`),
  `crit` Loss (`Alert02`) or neutral Break even (`MinusSignCircle`) pill, "৳75.00 profit · 28.8%" and "৳260.00 without
  VAT". A shop price holds the VAT (shop sales orders use `pricesIncludeVat`), so the VAT of the product's rate (else
  the default) comes out first; coupons and delivery are not counted. Rules in `apps/app/src/lib/storefront-profit.ts`.
- **Serial number box:** the text area's look, `Geist Mono`, one serial number per line.
- **Expiry pill:** expired = `crit`, 30 days or less = `warn` ("12 days left"), later = the date alone.
- **Text area:** the input box, three rows tall, resizes vertically only.
- **Stepper (wizards):** numbered 26px circles, which is valid because the steps are a
  real sequence. The current step has a `brand` border and ring. Done steps are filled
  `brand` with a `Tick02` icon.
- **Selectable card (industry, module):** 1px `line-strong` border. When selected it
  gets a `brand` border, a `brand-soft` background and a `brand` icon tile. A group of them is
  `SelectableCardGroup`: real radio inputs, one choice.
- **Toast:** `ink` background with `bg` text, radius 10px, `shadow-lg`, bottom-center,
  about 3s. The copy names what happened ("Workspace created"). It may have one action (`toast(text, { label,
  onClick })`, a 500 underlined button in the toast's own text color: "Open drafts"), and then stays 8s.
- **Charts:** `LineChart` from `@omnivo/ui`, our own SVG (no chart library), in the page's lazy chunk. A single
  series uses a 2px `brand` line, a `brand` area fill fading from 14% to 0 down to the zero line, dashed `line`
  gridlines at round steps (below zero too, for a day with more returns than sales), 11px `ink-3` axis labels and
  an emphasized end point. It is drawn at its box's pixel width, so the labels stay 11px on a phone. Every chart
  gets a hover crosshair and tooltip (`surface`, `line` border, `shadow`), and takes the focus: the arrow keys,
  Home and End walk the days, and a live region says each one. Magnitude bars use `brand`, with `brand-line` for
  de-emphasized bars. Never use dual axes.
- **Logo:** two offset rounded squares, a filled `brand` square and an outlined
  `brand` square (debit/credit columns), next to "Omnivo" in 17px/600.
- **Print layout:** `PrintSheet` and `PrintBlock` from `@omnivo/ui`. A document page renders its sheet into
  `<body>`, hidden on screen; the browser's Print (`window.print()`) prints only the sheet, in the light palette
  whatever the theme, on A4 with 12mm margins. White paper, `ink` text, 1px rules (`ink` under the header and the
  table head, `line` between rows), no fills, no shadows, no radius. The header has the logo, the company (legal
  name, address lines, BIN, phone) on the left, the document's title (24px) and its details on the right. Lines
  are a real `<table>` whose `<thead>` repeats on every page; rows, blocks, totals and the signature lines use
  `break-inside-avoid`. Only a numbered document prints (a draft on paper looks real); a voided receipt, payment or refund does not.
- **Send menu (document output):** a secondary button "Send" (`Sent` icon, `ArrowDown01` on the right) next to
  Print on a quotation, purchase order, invoice, money receipt and credit note: Download PDF (the customer's language), Download
  PDF in the other language (named in its own script, "বাংলা"), Email, Share on WhatsApp. Without the send
  permission it is a single secondary "Download PDF" button (`Pdf01`). While the PDF is being made the button says
  "Making the PDF…"; after about 20 seconds it gives up with a message, never a spinner forever.
- **Email dialog:** the dialog with Language (a select), To and CC (one text box each, up to 5 addresses), Subject
  and Message (a text area). A line under the title says the PDF is attached and where replies go. "Send email"
  (`Mail01`) is the primary button. Changing the language writes the subject and the message again, and its hint
  says so.
- **Share dialog:** first the language and "Make link"; then the link in a read-only input (selected on focus,
  "shown once" as its hint), the WhatsApp message in a read-only text area, "Copy link" and "Copy message"
  (secondary `sm`, `Copy01`), and "Open WhatsApp" as a real link (`LinkSquare02`) in the footer. When the
  customer's phone is not a mobile number, a 13px `ink-3` line says WhatsApp will ask for the contact.
- **Document history cards:** "Emails" and "Share links" under the document, each a card with rows. An email:
  Sending (`brand`, `Clock01`), Sent (`good`, `CheckmarkCircle02`), Failed (`crit`, `Alert02`) with a `crit`
  hint, the addresses, CC, who and when. A link: Active (`good`, `Link01`), Ended (neutral, `Hourglass`), Turned
  off (neutral, `CancelCircle`), its language, who made it, until when, first and last opened; "Turn off"
  (secondary `sm`, `Unlink01`, asks first) on an active link for people with the send permission.
- **Check your email (after sign-up):** the sign-up card's place, once the workspace is made: the empty state
  with `Mail01`, "Check your email", "We sent a link to farhana@rahmangarments.com. Open it to confirm your email
  and open your workspace. The link works for 24 hours.", "Send the link again" (secondary, disabled with "Send the
  link again in 42 s" for 60 seconds after each email) and a 13px `ink-3` spam-folder hint. No "use another
  email": the workspace's address is taken by then.
- **Email link page (`/verify-email#<token>`):** no login, the invitation page's frame (logo, one centered card
  of at most 420px, the language switch). "Confirming your email…" (`role="status"`), then the toast "Email
  confirmed" and `/` (the setup wizard for a new owner), or `/login` when the address is confirmed but its
  sign-in has ended. A used, ended or unknown link: `crit` empty state, `LinkBackward`, "This link no longer
  works", a Sign in link (the sign-in sends a new one). No connection: `crit` empty state, `Alert02`, the error
  and Retry. The token leaves the address at once (`history.replaceState`).
- **Forgot password (`/forgot-password`):** in `AuthLayout` (the sign-in page's frame, with the side panel). "Forgot
  your password?" (the auth form's 28px title), one email box (`Mail01`) that starts with what the sign-in page's box
  held, "Email me a link" (primary, full width) and a "Back to sign in" text link; offline, a neutral document notice
  (`WifiDisconnected02`) above the box. After the submit, the empty state with `Mail01`, "Check your email", "If
  farhana@rahmangarments.com has an Omnivo account, we sent it a link…" (it never says whether the address has an
  account), "Send the link again" (secondary, disabled with "Send the link again in 42 s" for 60 seconds after each
  email) and the spam-folder hint. A signed-in person is sent to the app.
- **Reset password page (`/reset-password#<token>`):** in `AuthLayout`, open signed in or not. "Checking the link…"
  (`role="status"`), then "Set a new password": "New password" and "Type it again" (`LockPassword`,
  `autocomplete="new-password"`, one show/hide button for both), "Set new password" (primary, full width) and "Back to
  sign in". A different second box is a field error under it (`password_mismatch`). A used, ended, replaced or unknown
  link: `crit` empty state, `LinkBackward`, "This link no longer works", an "Ask for a new link" text link. No
  connection: `crit` empty state, `Alert02`, Retry. The token leaves the address at once (`history.replaceState`).
  After the reset, `/login` (replace) with a neutral document notice: "Your password was changed, and every device was
  signed out…".
- **Sign-in page's link:** "Forgot password?" (13.5px/500 `brand` text link) on the "Keep me signed in" row, on the
  right; it wraps under the checkbox on a narrow phone and carries the typed email to `/forgot-password`.
- **Public document page (`/d/<token>`):** no app shell and no login. The `bg` page with one centered card (at
  most 480px; padding 32px, 22px on phones): the company's logo and name, the document's name and number
  (`Geist Mono`, never broken), the customer or the supplier (`recipient`), then number, date, total (and for an invoice the due date and what
  is still due) in a two-column list, a full-width primary "Download PDF" (a `crit` line with `Alert02` instead
  when the PDF could not be made), and a 13px `ink-3` line that the link is private. A caption footer "Sent with
  Omnivo". It speaks the link's language and does not save it. An ended or unknown link shows the same "This link
  no longer works" state.

### Content and formatting

- **Money:** BDT with lakh/crore grouping via `Intl.NumberFormat('en-IN')`, prefixed
  `৳` (e.g. `৳18,42,600`). No decimals unless the value is a unit price. Chart axes
  may abbreviate as `৳18L`. In Bangla the grouping is the same with Bangla digits
  (`bn-BD`), and `৳` still comes first (`৳১৮,৪২,৬০০`). Money is a decimal string end
  to end, never a JavaScript `number`; round with `decimal.js`. Accounting documents
  (journal entries, ledgers, opening balances and the financial statements) show 2
  decimals, because their totals must visibly add up; dashboards and lists stay without
  decimals.
- **Money at the counter:** the POS screen shows whole taka unless an amount has paisa (`৳420`, `৳247.50`), so the
  lines add up on the screen; the receipt always shows 2 decimals.
- **Quantities:** decimal strings, never numbers, shown with the unit's decimals and code (`72 pcs`, `2.74 m`).
  Stock is always counted in the product's base unit.
- **Stock values:** to the paisa, like money; a unit cost keeps 4 decimals and is shown with 2. Lists and the
  stock card's KPIs show whole taka; documents, the stock card's history and the journal show paisa.
- **A customer's balance:** "Owes ৳1,15,000" when the customer owes the company, "৳20,000 in advance" when the
  company owes the customer (an advance or an overpayment), "Nothing owed" at zero. Shown only with
  `sales.customer.balance`; without it the balance column is left out. Offline the column shows a dash, and the
  list says "Balances need a connection".
- **Aging:** by the due date: Current (not due yet, or due that day), 1–30, 31–60, 61–90, Over 90 days. Money received
  and not applied is an advance, in its own column, never spread over the buckets.
- **VAT rates:** a rate is shown with its name and percent ("VAT 15% · 15%", "Exempt · 0%"). Zero-rated and
  exempt are different rates, even though both are 0%.
- **Dates:** `23 Sep 2026` in UI, `September 2026` for periods. In Bangla, `২৩ সেপ, ২০২৬`
  and `সেপ্টেম্বর ২০২৬`. The fiscal year defaults to July – June.
- **Language:** every user-facing string goes through `t()` from `@omnivo/i18n`, and
  money, numbers and dates through its `useLocale().format`. New keys go into `en.ts`
  first, then `bn.ts` (the type check fails if `bn.ts` is missing a key). The storefront's
  words (`shop.*`) live apart, in `packages/i18n/src/locales/shop/en.ts` and `bn.ts`, behind
  the `@omnivo/i18n/shop` entry that only `apps/shop` imports: the ERP app never loads them,
  and `t('shop.…')` does not type-check there. `errors.shop_*` stay in `en.ts` and `bn.ts`
  with the other error codes. Keep common
  office terms such as PO, LC, workspace and role in English inside Bangla text.
  Error messages are never written in code: the API and the Zod schemas send an
  error code (`slug_taken`, see `ERROR_CODES` in `@omnivo/contracts`), and the text
  lives in `errors.*` in `en.ts`/`bn.ts`. The dev-only kitchen sink stays English.
- **Copy:** sentence case everywhere and active voice. Buttons say exactly what happens
  ("Create workspace", "Retry", "Export"). Errors say how to fix the problem, without
  apologies.
- Use industry-real examples in empty states and demos: buyer PO, LC, cutting/sewing,
  batch and expiry, depots, Mushak 6.3, bKash/SSLCommerz. Never use lorem ipsum.

### Interaction

- **Every clickable element shows `cursor: pointer`.** Tailwind v4's preflight resets
  `<button>` to `cursor: default`, so restore it once in the global stylesheet's base
  layer instead of adding it per component:

  ```css
  @layer base {
    /* সব clickable element-এ pointer cursor */
    button:not(:disabled),
    [role="button"]:not([aria-disabled="true"]),
    a[href],
    label[for],
    summary,
    select:not(:disabled),
    input[type="checkbox"]:not(:disabled),
    input[type="radio"]:not(:disabled),
    input[type="file"]:not(:disabled) {
      cursor: pointer;
    }
    /* disabled হলে not-allowed */
    :disabled,
    [aria-disabled="true"] {
      cursor: not-allowed;
    }
  }
  ```

  Any other custom clickable element (a table row that opens a detail view, a card
  that selects something) must add Tailwind's `cursor-pointer` class. Prefer a real
  `<button>` or `<a>` over a clickable `<div>`. shadcn/ui components copied into the
  repo must follow this too, so check their class strings.
- **Class names:** merge them with `cn()` from `@omnivo/ui` (tailwind-merge extended
  with our type scale, radius and shadow names), never by string concatenation, so a
  caller's `className` reliably overrides a component's default.
- **Transitions:** 150ms for color, border and shadow only. No bounce and no scale.
  Respect `prefers-reduced-motion`.
- **Module switch motion:** the module menu's list enters with opacity 0 → 1 and a 4px upward slide over 160ms
  `ease-out`, keyed on the module id (`.module-menu-in` in `packages/ui/src/styles.css`). The rail item itself
  animates colors only. Nothing else in the app animates `transform`. Under `prefers-reduced-motion: reduce` the
  menu appears with no fade and no slide (the stylesheet's own base rule turns every animation off). No sliding
  active indicator, no bounce, no scale. A module switch never moves the content's edges: the rail and the menu
  keep their widths whatever is in them.
- **The router preloads on intent** (`defaultPreload: 'intent'`, `defaultPreloadDelay: 50` in
  `apps/app/src/router.tsx`). Every page is its own chunk (`lazyRouteComponent`), so pointing at a rail item or a
  nav link downloads that page while the pointer is on it and the click then paints at once. It is a download,
  not a render: a page must not do its work in a route loader.
- **Focus:** every interactive element shows a visible focus state, either the `brand`
  ring or a 2px `brand` outline with 2px offset.
- **The service worker keeps every built script, style and woff2 font** (`apps/app/sw/sw.ts`), so every screen loads
  offline in a production build, with nothing to list. A new kind of built file (an image a screen imports) needs
  its extension in `globPatterns` in `vite.config.ts`; `pnpm test:bundle-size` fails while a built file is missing
  from the worker's list. Mock mode has no worker of ours, so a screen that works offline also goes into
  `apps/app/src/mocks/offline-screens.ts`, or the mock e2e tests that go offline cannot load it.
- **The device's copy is sealed.** Every row in the device's database is `{ key, gen, box }` plus the ids an index
  needs, `box` sealed with AES-GCM by `LocalCopy` (`packages/sync/src/copy.ts`). A new table on the device goes
  through `sealed.ts`, and only ids, codes that are searched exactly (SKU, barcodes) and dates stay readable: never
  a name, a phone number, an amount or a command. Code that reads the copy takes the open `LocalCopy`, never the
  database.

### Tailwind wiring

Tokens live as CSS variables in the global stylesheet. Map them with Tailwind v4
`@theme inline` so utilities like `bg-surface`, `text-ink-2`, `border-line` and
`bg-brand-soft` exist. Shape of the mapping:

```css
@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-subtle: var(--subtle);
  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-ink: var(--ink);
  --color-ink-2: var(--ink-2);
  --color-ink-3: var(--ink-3);
  --color-brand: var(--brand);
  --color-brand-hover: var(--brand-hover);
  --color-brand-soft: var(--brand-soft);
  --color-brand-line: var(--brand-line);
  --color-brand-ink: var(--brand-ink);
  /* good / warn / crit এবং তাদের -bg একই ভাবে */
  --font-sans: "Geist Variable", "Noto Sans Bengali", "Segoe UI", system-ui, sans-serif;
  --font-mono: "Geist Mono Variable", ui-monospace, "SF Mono", Menlo, monospace;
  --radius-control: 10px; /* rounded-control */
  --radius-card: 14px; /* rounded-card */
  --radius-panel: 20px; /* rounded-panel — শুধু auth side panel; 8px-এর জন্য rounded-lg */
  /* shadow: :root-এ --elev-sm / --elev / --elev-lg / --focus-ring (light + dark) */
  --shadow-sm: var(--elev-sm);
  --shadow-md: var(--elev);
  --shadow-lg: var(--elev-lg);
  --shadow-ring: var(--focus-ring);
  --shadow-ring-crit: 0 0 0 4px var(--crit-bg);
}

/* টাইপ স্কেল — মান স্থির, তাই inline ছাড়া; text-body, text-label ইত্যাদি utility */
@theme {
  --text-display: 34px;
  --text-display--line-height: 1.15;
  --text-h1: 26px;
  --text-h1--line-height: 1.2;
  /* h2, kpi, h3, body, body-sm, label, caption, micro — Typography টেবিলের মান একই ভাবে */
}
```

Use the named utilities (`text-body`, `text-label`, `rounded-control`, `shadow-ring`)
instead of arbitrary values like `text-[14.5px]`. From step 4 on, the full stylesheet
lives in `packages/ui/src/styles.css` (before step 4 is implemented it is still
`apps/app/src/styles.css`). It does not import Tailwind itself: each app's own
stylesheet starts with `@import 'tailwindcss';` and then `@import '@omnivo/ui/styles.css';`,
and the ui stylesheet declares `@source './'` so Tailwind scans the ui components.
App-specific utilities (such as `auth-grid` for the login page) stay in the app's
stylesheet.

shadcn/ui's own variables (`--primary`, `--border`, `--ring`, `--muted` and so on)
must point at these tokens (`--primary: var(--brand)`, `--border: var(--line)`,
`--ring: var(--brand)`, `--muted: var(--subtle)`, `--muted-foreground: var(--ink-3)`)
so generated components match without per-component overrides.

## Storefront design system (approved 2026-11-07)

Since step 29 this section is the **Classic** design, the default every shop gets (see "Storefront designs" below;
nirvorshop uses it in production). The tenant's public online shop (`apps/shop`, Astro + React islands) has its own look. It does **not** use the
App UI design system above: no `@omnivo/ui/styles.css`, no ERP tokens, no `AppShell`. Source of truth is the
Figma file [Omnivo](https://www.figma.com/design/DPfaCGUrx2XFf6eJaEYHb5/Omnivo), page `design`: `home_page`
(37:3083), `product_details` (37:3521), `checkout_process` (37:3765), `confirmation_status` (41:4066) at 1440px,
and `home_page_mobile` (138:234) at 393px. The frames on the `draft` page are older copies; the `Checkout` frame
(33:2748, "britflow") is a reference from another site, not our design. Every screen must match Figma: sizes,
spacing, radius, colors, icons and copy, at 1440px and (for what the mobile frame shows) at 393px. The only
intended differences are the ones written below: the font, the contrast fixes, the cart icon, the logo, the
menu button on the phone, the "All Categories" and "Offer" chips without a chevron, the payment section ("Pay
online" in place of Figma's "Mobile Banking"), the removed Reviews tab, the account button only in a shop with accounts (step 35a), no emoji, one badge style on every screen size, banners as images,
the confirmation's SMS wording, the 2026-12-04 polish (shadows, hover motion, the product card's layout, the
sticky header, tighter spacing; see "Storefront elevation and motion"), and the full-picture hero (step 33).

**Storefront elevation and motion (2026-12-04, approved by the owner; replaces Figma's "no shadows"):**
- Three shadow tokens in `apps/shop/src/styles/shop.css`, tinted dark teal (`rgb(0 40 40 / …)`), never black:
  `shadow-card` (every card, chip, arrow, Load More and banner at rest), `shadow-lift` (under the pointer),
  `shadow-float` (the sticky header, the filter menus). No other shadows.
- Motion uses `ease-shop` (`cubic-bezier(0.2, 0.7, 0.2, 1)`): colors, borders and shadows 150ms; a product card
  lifts 4px over 200ms with `shadow-lift`, its photo zooms to 105% over 300ms and its name underlines; banners'
  pictures zoom to 102–104% over 500ms; buttons and chips sink to 97–98% while pressed (`active:`). Nothing
  else moves, no bounce. The base layer's `prefers-reduced-motion` rule turns all of it off.
- **Entrances (2026-12-08, both designs, `shop.css`):** a drawer comes 24px in from its edge with a fade
  (`motion-drawer-end` / `motion-drawer-start`), a dialog rises 8px (`motion-dialog`), a chip's menu drops 4px
  (`chip-menu`), 220ms (menus 160ms), and the backdrop fades with them; only `translate` and `opacity`, through
  `@starting-style`, never a full-width slide. A page change cross-fades over 160ms (by the router in both designs
  since step 38; a full load, like a form that ends at the gateway, by the browser's cross-document `@view-transition`). Cards Load More adds rise 4px and fade in, 30ms apart
  for the first 8 (`markArrived()`, `src/lib/arrive.ts`). Guide and Mac checks:
  [docs/step-shop-motion.en.md](docs/step-shop-motion.en.md).
- "Add to cart" answers on the button: for 1.4s it is `brand` with a `Tick02` and "Added to cart"
  (`data-added`, set by `ShopLayout`'s one listener; the accessible name does not change), and the cart badge
  pops once (`cart-bump`, 400ms).
- Action buttons (add, place order, confirm, checkout, dialogs) are radius 8, not Figma's 4.
- **A page change (since step 38):** no browser loading bar and no blank screen. The page on screen stays until the next
  one is in, and only when that takes over 400 ms a 2px `accent` line grows at the very top (`NavProgress.astro`).

What still applies from the rest of this file: HugeIcons Stroke Rounded only, no `any`, every string through
`t()` (keys under `shop.*`, from `@omnivo/i18n/shop`), money as decimal strings (formatted in browser scripts with `@omnivo/i18n/format`: the
package's main entry starts i18next with every word, so a browser script never imports it), `cursor: pointer` on
everything clickable, a visible focus state, the motion in "Storefront elevation and motion" and
`prefers-reduced-motion`. Light theme only for now
(`color-scheme: light`); Figma has no dark design. Pages are Astro with small scripts; the checkout form is the only
React island, and it gets its words from the server as props (no i18next in the browser). Every page and route reads
its data from `Astro.locals.source`, which `src/middleware.ts` sets for each request: the mock (the default,
`SHOP_SOURCE=mock`) or the ERP's `/public/v1` for the shop the host names (`SHOP_SOURCE=api` plus `SHOP_API_URL`).
Only the middleware imports `data/source.ts`. The API reads a shop only inside `ShopDb.read`, a read-only
transaction as the `omnivo_public` role, so a table or column the shop needs is granted to that role in a migration.
The order routes (place an order, the phone code, the payment's settle, wait, retry and pay on delivery,
`/order/<no>`, the tracking link, `/track`) are `auth: 'shop'`:
only the shop's server may call them, with `x-shop-key` (the shop's `SHOP_API_KEY`, required with `SHOP_SOURCE=api`,
equal to the API's `STOREFRONT_SHOP_KEY`) and the shopper's address in `x-shop-client-address`; every token goes in
a POST body, never in an address. The API writes them only inside `ShopDb.orders`, a transaction as `omnivo_shop`
(the public reads plus the order tables, nothing else). A text to the shopper goes through `SmsSender` on its own
`sms` queue, never through the outbox; in development and CI it is an email to `<phone>@sms.invalid` in Mailpit.
Astro's own `checkOrigin` is off: `src/middleware.ts` runs the same check first, with exactly two exceptions (the
gateway's return and notice paths), and refuses `same-site` too, because another tenant's shop is the same site.
Online payment goes through `apps/api/src/payments/` (`SslcommerzGateway`, `FakeGateway`): `PAYMENT_GATEWAY` is
`fake` outside production and `sslcommerz` in it (fake is refused in production), and the API never believes the
browser's post: it asks the gateway (by `val_id`, else by `tran_id`) and checks status, amount, currency and try
with the try's row locked. The tenant's store password is sealed with AES-256-GCM under `CREDENTIALS_KEY` (32 random
bytes, base64, the same on `api` and `worker`, with a key version) in `storefront_payment_gateways`, which only
`omnivo_app` reads, never the shop's roles; without the key the card answers `storefront_gateway_key_missing`. A
paid try gets a posted money receipt (an advance) from the worker, with the fee (`amount − store_amount`) on its own
line to the fee account, and the invoice takes it at Delivered.
Couriers go through `apps/api/src/shipping/` (`CourierAdapter`: `SteadfastAdapter`, `FakeCourier`; a manual account
has no adapter): `COURIER_MODE` is `fake` outside production and `live` in it (fake is refused in production). A
courier account's keys are sealed under the same `CREDENTIALS_KEY` in `courier_accounts`, which only `omnivo_app`
reads. Packed (or Book courier) writes the parcel row and an outbox event in the order's transaction; the worker
books it on its own `couriers` queue, never inside a request, with the order number as the courier's `invoice`
(`W-000123`, `W-000123-2` for a second parcel) and `UNIQUE` on it, and after a lost answer it asks the courier by
that invoice before trying again. Five tries, then the parcel is `booking_failed`, the order needs attention and
the bell rings (`storefront.shipment_failed`); it never fails quietly. The courier's news come by a webhook per
account (`POST /public/v1/couriers/steadfast/<account id>`, checked against the account's bearer token, of which only
the hash is kept; any wrong token is 401, an unknown parcel 200, and a body is never refused for its shape) and by a
15-minute poll of the parcels on their way. Every step goes into the append-only `storefront_shipment_events` once
(`event_key`). Picked up moves the order to Shipped (and texts the shopper), delivered to Delivered (the invoice). The
real Steadfast API has not been run yet: book one parcel with a real account before the first live shop.
**Open point (29d, decision E3):** the bKash, Nagad and Card buttons send SSLCommerz's `multi_card_name` from one map in
`sslcommerz-gateway.ts` (`bkash`, `nagad`, `visacard,mastercard,amexcard`), not checked yet: there is no SSLCommerz
account. Check them on the sandbox before the first live shop shows the buttons.
The rider's cash (step 28b) goes into the courier account's COD account (an account that holds money, "Cash with
Steadfast"; empty = typed by hand, as before). At Delivered, from the courier's news or from "Mark delivered", the
invoice is posted and then a posted money receipt (method `courier`, in `RECEIPT_METHODS` only, never offered by the
receipt form or a refund) for what the rider collected, applied to the invoice: Dr COD account / Cr receivable. The
receipt belongs to the parcel (`storefront_shipments.receipt_id`). What was collected comes from Steadfast's
`cod_amount` on a delivered or partly delivered notice, cut to the parcel's `codAmount` (the raw notice keeps the
courier's figure); `delivery_charge` is kept as the courier's charge, for the payout. ৳0 collected makes no receipt.
The receipt is made in a savepoint, so a refusal never loses the courier's news: the parcel keeps the error, the
order needs attention, the bell rings once per parcel (`storefront.cod_receipt_failed`), and "Make the receipt" tries
again. A trigger (`storefront_shipments_cod_guard`) keeps the link fixed once made and checks that the receipt is
posted, `courier`, for the collected amount and into that COD account. A partly delivered or returned parcel never
moves stock by itself: a member records what came back (a sales return before the invoice of the rest) or receives
the return (a sales return of the whole challan, the sales order cancelled, Returned, an SMS). A voided COD receipt
stays linked and drops out of Holds.
The courier's payout (step 28c) takes that money to the bank: a posted document `storefront_payouts` (`CPO-…`,
journal source `storefront_payout`, `storefront.payout.manage`: the Owner, and the Accountant, Shop manager and
Manager templates) with one line per parcel,
Dr bank (net) + Dr courier charges / Cr COD account. A COD line is a parcel with a posted COD receipt into the
account's current COD account (collected = the receipt's amount, fixed); a charge line is a parcel that brought no
cash but has a charge (returned, cancelled, paid online). The charge starts at the courier's `courier_charge` and the
member may change it; a net below zero is refused, a net of zero has no bank line, and the charges have no input VAT.
Saving posts it; there is no draft. The parcel keeps the payout (`storefront_shipments.payout_id`, set at post,
cleared at void, rows locked `FOR UPDATE`, guarded by triggers, and a deferred check makes the sums add up at
COMMIT). The date is never before the newest COD receipt of its lines. Voiding is the money receipt's void (date and
reason) and frees the parcels; the journal's Reverse refuses its entry (`journal_is_payout`), and a COD receipt a
posted payout took can't be voided (`receipt_paid_out`). The courier's payout CSV is never uploaded: the browser
POSTs its text to a match route (at most 1 MB and 5,000 rows), parsed by the shared `apps/api/src/common/csv/csv.ts`,
with a column map saved on the courier account (`payout_csv_map`). The Steadfast preset is a guess: no real payout
file was seen, and Steadfast's payments API waits for a real account.
A shop photo comes from the ERP's Storefront menu as a `storefront_image` upload; the worker's `sharp` job writes
`storefront/<id>/small.webp`, `large.webp` and `wide.webp`, and only that `storefront/` folder of the storage is
public. The original stays private, and the shop never links to it.

### Storefront color tokens

CSS variables in `apps/shop/src/styles/shop.css`, mapped with `@theme inline` like the app's tokens. Use only
the tokens, never raw hex.

| Token | Value | Figma name | Use |
|---|---|---|---|
| `canvas` | `#F6F7F7` | Off White | Page background, section header background, description sections (with `cream`), checkout line image box, promo box |
| `card` | `#FFFFFF` | White | Product cards, inputs, footer, gallery card and thumbnails, the cart drawer |
| `card-glass` | `rgb(255 255 255 / .7)` | — | Product info card, description card and checkout card (on `canvas`) |
| `cream` | `#F4F5EC` | Ivory | Radio cards, tab bar, checkout card header, secondary button, stepper buttons, alternate description sections, social circles |
| `brand` | `#005859` | Dark Teal | Header, titles, product names, labels, selected chip, active tab, `NEW` badge, apply-coupon button |
| `accent` | `#B8EF69` | Lime Green | Add to cart, Place Order, Confirm Order, search button, text on `brand` fills |
| `price` | `#A70B1E` | Crimson | Prices, totals, the discount ribbon, "Hotline:" |
| `promo` | `#CC3F29` | Coral, darkened | "Most Picked" / "Buy 1 Get 1" badges, sale countdown text, delete icon |
| `promo-soft` | `rgb(255 108 85 / .1)` | Coral 10% | Delete button background |
| `muted` | `#707070` | Gray, darkened | Placeholders, pack size ("500ml"), struck-out price, "Per Piece", footer address, separators |
| `muted-line` | `#949494` | Gray | Size chip border only (non-text, 3:1 on white) |
| `body` | `#52524F` | — | Description text, terms line |
| `rule` | `#DEE1E1` | — | Section header bottom rule, dividers in the info card and checkout |
| `field` | `#E9E9E9` | — | Input border at rest (as in Figma) |
| `on-brand-line` | `rgb(255 255 255 / .15)` | — | Header button borders |
| `overlay` | `rgb(0 25 25 / .6)` | `#001919` at 60% | Dim behind the order dialog, the cart drawer and the category drawer only |
| `hero-scrim` | `linear-gradient(to bottom, rgb(0 0 0 / 0), rgb(0 0 0 / .8))` | — | Over the photo of the phone hero, so its white text reads |

- **Contrast fixes (approved):** Figma's Gray `#949494` is 3.0:1 on white, so text uses `muted` `#707070`
  (4.95:1 on `card`, 4.61:1 on `canvas`, 4.51:1 on `cream`). White 10px text on Coral `#FF6C55` is 2.8:1, so
  `promo` is `#CC3F29` (4.87:1). Every other Figma pair passes AA (`brand` on `accent` 6.1:1, `price` on white
  7.8:1, `brand` on `cream` 7.5:1, `body` on `cream` 7.1:1).
- **Tenant theme:** only `brand` and `accent` come from the tenant's `storefront_settings` (`brand_color`, `accent_color`, `#rrggbb`); all other
  tokens are fixed. The pair must keep at least 4.5:1 between them (accent text on brand and brand text on
  accent), and `brand` at least 4.5:1 on `cream` (names and titles sit on the light fills), checked by one
  `contrastRatio()` in `@omnivo/contracts`, in the form as the tenant types and again by the API on save. The
  defaults are the Figma values. The logo (`logo_image_id`) is a `storefront_image` like a listing's photo.
- Hero and promo banner colors (`#EEE0D8`, `#E7D1B2`, `#8B471F` in the Figma hero) are part of each banner's
  data, not tokens. The hero's button and its words keep 4.5:1, and the white headline keeps 3:1 on the panel
  (large text), checked the same way.
- **What the tenant sets (ERP → Shop appearance, Shop pages):** the logo and the two colors, one hero banner, up to 6
  picture banners and 8 collections (24 listings each) as up to 12 blocks under the product grid in their order,
  and the four text pages. Everything else on the shop is fixed. A link on a banner is an address (`/c/skin-care`,
  `/p/…`, `/c/all?offer=1`, or `https://…`); a slug changed later makes it "page not found".

### Storefront typography

- **Family:** the app's stack (`"Geist Variable", "Noto Sans Bengali", "Segoe UI", system-ui, sans-serif`),
  self-hosted, in place of Figma's Roboto and Helvetica. Sizes, weights and line heights stay as in Figma. Every
  text uses `letter-spacing: -0.02em` (Figma's tracking). Prices, quantities and the countdown use
  `tabular-nums`. Order numbers use `Geist Mono` (self-hosted, `--font-mono`), as in the app.
- Scale (desktop; the phone values from `home_page_mobile` in brackets):

| Token | Size / line-height | Weight | Where |
|---|---|---|---|
| `sf-display` | 36px / 1.2 (20px / 1.2, 700) | 600 | Section titles ("All Category"), desktop hero headline |
| `sf-price-lg` | 32px / 1 (28px) | 600 | Product page price |
| `sf-title` | 24px / 30px (20px / 26px) | 600 | Product page name, checkout card title, dialog title, header wordmark (phone: 20px/700), card price (line-height 20px; phone: 18px/700) |
| `sf-subtitle` | 20px / 26px | 600 | Description section headings (30px line-height), checkout line name and line total; "Total" row at 700 |
| `sf-body` | 16px / 20px | 400–600 | Card names (600), buttons (600), labels (600), chips (400; selected 500), placeholders (500) |
| `sf-small` | 14px / 24px | 400–600 | Description text, stock and SKU lines (500), phone chips (400), "View All" (600), phone pack size (400) |
| `sf-meta` | 12px / 20px | 600 | Pack size under the card name, cart count badge, phone copyright (400) |
| `sf-tag` | 10px / 11px | 700 | Badges and the discount ribbon |

Footer wordmark is 32px/600 (phone 24px/700). The terms line is 18px/400 `body`. Confirm Order is 18px/600. The
phone hero headline is 28px/700 and its line under it 14px/400.

### Storefront shape and layout

- **Radius:** 16px for header, hero, banners, footer, gallery card, info card, checkout card and the tabbed
  description card. 12px for header buttons and the checkout card header (top corners). 8px for product cards,
  chips, inputs, radio cards, tab bar, description sections, thumbnails, Load More. 5px for stepper and delete
  buttons. 4px for the add, place-order and confirm buttons and tabs. 999px for the search bar, badges, size chip,
  promo box, apply button, arrows, social circles.
- **Container:** content is 1280px wide, centered (80px each side at 1440px). Gutters are 32px from `md` and
  16px on phones; the page never scrolls sideways. Shadows only from the three tokens (see "Storefront elevation
  and motion").
- **Vertical rhythm (home, since 2026-12-04):** header 20px from the top; 16px from header to hero; 48px from hero
  to the first section (24px on a phone); 48px between sections and banners; 20px from a section title to the
  filter row and 24px to the cards; 64px above the footer (the checkout and text-page cards no longer keep 160px
  under them).
- **Breakpoints:** Tailwind defaults. Below `md` (768px) the phone layout of `home_page_mobile` applies: 16px
  gutters, 16px from the top to the header and from the header to the hero, 16px between blocks, one product
  card per row. From `xl` (1280px) the desktop frames apply as drawn. Between them the desktop layout is fluid:
  grids show 3 cards at `md` and 4 at `lg`, and every two-column layout (product top, checkout fields and radio
  cards) stays two columns from `md` and becomes one below it.

### Storefront components

- **Header:** a 72px `brand` bar, radius 16, sticky (8px from the top on a phone, 12px from `md`, `shadow-float`,
  above the page at `z-30`), so the search and the cart stay in reach. The search box shows a 4px `accent` ring
  at 45% on focus; the menu button has a `white/10` hover. Left: `Menu01` (30px, white; opens the category drawer), then the
  logo. Center: the search bar, 420×40 `card` pill, placeholder "Search for Cosmetics, Food" 16px/500 `muted`
  at 20px from the left, and a 47×36 `accent` submit inside its right end (right corners round) with a 20px
  `brand` `Search01`. Right, 8px apart: the cart button and the account button, both 42px high, radius 12, 1px
  `on-brand-line` border, 8px padding, 24px white icons. The cart button uses `ShoppingCart01` (it replaces
  Figma's bell); its count badge sits over the top-left corner (10px left, 8px up): `brand` fill, 1px `accent`
  border, 4px padding, radius 999, 12px/600 white, "99+" above 99, hidden from screen readers (the button's
  label says "Cart, 3 items"). The account button has `User02` and the name in 16px/600 white (padding 8px 10px
  8px 8px, gap 4px); without a name it says "Account". **Only in a shop whose
  owner turned accounts on (step 35a)**, always "Account", a link to `/account`; else the cart button is the last item
  on the right. Below `md` (Figma `mobile-header`): a 64px `brand` bar,
  radius 16, padding 12px. Left a 40px `card` menu button (radius 12, 20px `brand` `Menu01`; not in Figma, it
  reaches the category drawer from every page), 8px later the logo (24px mark, wordmark 20px/700 white, 8px apart;
  a long shop name ends in "…"); right
  three 40px `card` buttons 8px apart, radius 12, with 20px `brand` icons: search (`Search01`, opens a search box
  that covers the bar), cart (`ShoppingCart01`, with the same count badge) and account (`User02`, only
  in a shop with accounts).
- **Logo:** the Omnivo mark (two offset rounded squares, see the app's Logo) in place of Figma's bag icon. In the
  header: 36px mark in `accent` on `brand` plus the wordmark 24px/600 white, 4px apart. In the footer: 48px mark
  in `brand` plus the wordmark 32px/600 `brand`, 5px apart (phone: 24px mark, 24px/700, 8px apart). When the
  tenant uploads a logo, it replaces the mark and the wordmark shows the shop's name.
- **Hero banner:** 280px high, radius 16, clipped. A slanted left panel (Figma's 600×280 shape, in the banner's
  panel color) holds the headline (`sf-display`, white, max 303px wide, 102px from the left, centered
  vertically) and a pill button 36px below it (padding 16px 24px, 16px/600, the banner's chip colors). The
  product image fills the right side. Below `md` (Figma `hero`): 220px high, radius 16, the banner's phone photo
  `object-cover` under `hero-scrim`, 20px padding; at the top an `accent` pill (padding 6px 12px, 12px/700
  `brand`, uppercase, "EXCLUSIVE OFFER"), at the bottom the headline (28px/700 white) and 8px below it one line
  (14px/400 white at 80%). No button on the phone: the whole banner is the link. A banner's data therefore has
  a desktop image, a phone photo, a headline, an optional line, an optional eyebrow, a button label and its
  colors. **Full picture (step 33, `layout = 'picture'`, `HeroPicture.astro`):** the owner's own banner with its
  words in it, in place of the panel: one link named by the headline (`aria-label`, the `<img>` `alt=""`), the
  computer picture from `md` at 1280:280 and the phone picture below at 361:220 (the box keeps the picture's shape),
  `object-cover`, radius 16, `shadow-card`, 16px under the header, a 102% zoom on hover; no panel, scrim, words or
  button. The hero keeps its words and colors (the API needs them), so the panel comes back unchanged. Guide:
  [docs/step-33-full-picture-hero.en.md](docs/step-33-full-picture-hero.en.md).
- **Image banner ("Mega Sale"):** one image, `object-cover`, radius 16: 280px high at desktop, 140px below `md`
  (the banner's phone image). Its words are part of the image: Figma's phone frame writes "MEGA SALE" in
  Pacifico on a 60% black layer, which is not done (no other font families, and the tenant's own banner has its
  own words).
- **Filter row:** chips 38px high, padding 12px, radius 8, 16px apart, each with a 14px icon 8px after the label
  (`ArrowDown01`, or `FilterHorizontal` for "All Filter"). Selected: `brand` fill, `accent` 16px/500 text and
  icon. Others: `card` fill, a 1px `rule` border and `shadow-card` (so a white chip on `canvas` reads as a
  button), `brand` 16px/400; hover `cream` with a `brand`/30% border. "Sort By" sits at the far right: 1px `brand`
  border, `brand` 16px/500, `FilterHorizontal`. The first chip, "All Categories", is a link to `/c/all` with no
  chevron (Figma draws one). Then the shop's top categories: one with sub-categories has a chevron and opens a menu
  ("All of Cosmetics", then its sub-categories, 16px more indent per level); one without is a link with no chevron.
  "Offer" (listings on sale) is a switch with no chevron (Figma draws one). "All Filter" opens a 320px panel (20px
  padding): "Price (৳)" with From and To side by side (48px inputs, whole taka), "In stock only", then Clear
  (`cream`) and Apply (`accent`), 44px, radius 4. "Sort By" opens a menu: Newest (the default), Price: low to high,
  Price: high to low, Name: A to Z. A chip whose filter is on is filled like the selected chip, and its name says
  "on" to a screen reader. The menus and the panel are native popovers under their chip (CSS anchor positioning;
  without it the browser centers them): `card`, 1px `rule`, radius 12, 8px padding, `shadow-float`; a line is 16px
  `brand`, radius 4, hover `cream`, and the current one is 600 with a 16px `Tick02`. Every choice is in the address
  (`?sort=price_asc&min=100&max=500&stock=1&offer=1`), so a link keeps it; Figma's "Review" chip is
  removed with the reviews. Below `md` (Figma `categories`): the title "All Categories" (20px/700 `brand`), 12px
  down the categories as pills that wrap, 8px apart: padding 10px 16px, radius 999, 14px; selected `brand` fill
  with `accent` 600 text (Figma draws white; `accent` keeps it the same as desktop), others `card` with a 1px
  `rule` border and `brand` 400 text. No "All Filter" or "Sort By" on the phone.
- **Phone "Featured Products":** below `md` the "All Category" grid becomes this block (Figma
  `featured-products`): a row with "Featured Products" (20px/700 `brand`) and "View All" (14px/600 `brand`, a
  link to `/c/all`), then 16px down the grid's first two cards, stacked 16px apart. The phone's home page ends,
  after the banners and collections, with "All Products" (the same title style, from three listings up): the whole
  list from its first page, which loads as the shopper scrolls (see Load More). Desktop keeps its Load More link.
- **Section header:** the title row with 20px under it and a 1px `rule` bottom border (no fixed 86px, no fill),
  the cards 24px below. The title (`sf-display`, `brand`) on the left; on the right two 40px round `card` arrow
  buttons 16px apart (`ArrowLeft01` / `ArrowRight01`, 24px `brand`, 8px padding, 1px `rule` border,
  `shadow-card`). Hover fills `accent` with `shadow-lift`; the disabled one is at 40% opacity with no shadow. The
  flame sits inline after the title's last word, so a wrapped title keeps it beside the words. "Hot & Trending Right
  Now" gets a 32px `promo` `Fire` icon 8px after the title instead of the emoji (20px on the phone). Below `md`
  (Figma `section-header`): a 40px row with no background and no rule, the title 20px/700, the arrows 8px apart,
  and the cards 16px below it.
- **Product card (since 2026-12-04):** one layout on every screen size: `card`, radius 12, padding 12px,
  `shadow-card`, left-aligned. The image box first: `canvas`, radius 8, 160px high on a phone and 6:5 from `md`,
  the photo `object-contain` with 12px padding and `mix-blend-mode: multiply`. The ribbon and the badges sit ON
  the image box (`ListingMarks`), never in a strip above it. Discount ribbon: a 30×40 `price` tag with a zigzag
  bottom (Figma's "Rectangle 3", as the `ribbon-shape` clip-path) on the box's top edge, 8px in (16px from `md`),
  with "৳10" / "OFF" (or "10%" / "OFF") in `sf-tag` white on two lines. Badges 8px in from the top right (10px
  from `md`; 7px padding, radius 999, `sf-tag`): `promo` fill with white text ("Most Picked", "Buy 1 Get 1"); a
  `NEW` badge at the top left (when there is no ribbon) is `brand` with `accent` text. 12px under the box: the
  name 16px/20px 600 `brand` (two lines, then an ellipsis), 4px under it the pack size (`sf-meta` 500 `muted`).
  The price (18px/700 on a phone, 20px/600 from `md`, `price`, with the struck `compareAtPrice` in 14px `muted`
  after it when there is a sale) is pushed down to sit 12px over the button, so a row's prices and buttons line
  up whether a name takes one line or two. The add button is full width, 44px (40px from `md`), radius 8:
  `accent` fill, `Add01` 20px plus "Add to cart" 16px/600 `brand`, 4px apart; hover inverts (`brand` fill,
  `accent` text) with `shadow-lift`. Out of stock: the button is disabled, `canvas` fill, `muted` "Out of Stock",
  no icon, and the photo is at 50% opacity in grayscale. The whole card is a link to the product (the name's
  `::after` covers it; the button sits above it at `z-10`), with one link per card for the keyboard.
- **Product rows (Refresh with Himalaya, Hot & Trending, Diabetic Corner, Related Products):** one row of
  cards that scrolls sideways with snap; the arrows move it by a page. On the phone it shows one card at a time
  (full width); the arrows and a swipe move it by one card.
- **Load More:** under the last list of a page. `card`, 40px high, padding 12px 20px, radius 8, 1px `rule`
  border, `shadow-card` (hover `cream`, `shadow-lift`), "Load More"
  16px/500 `brand`. While loading: "Loading" plus a 24px `Loading03` icon that spins (static under reduced
  motion), 10px apart, and the button is disabled. 20 cards a page. Without JavaScript it is a link to the next
  page (`?cursor=…`). With it, a script fetches the next cards from the list's partial (`/c/<slug>/more`,
  `/search/more`) and adds them under the others; the focus stays on the button and a live region says "20 more
  products". On the last page the button goes and the focus moves to the first new card. **On a phone (since
  2026-12-15, Bento too: `src/lib/auto-load.ts`)** the home page's "All Products", the category pages and the search load by themselves
  when the button is 600px from the screen, 3 times (so the footer can be reached), then the button waits for a press. A
  load that fails on scroll keeps the page and gives the button back, and a scroll never moves the focus. The Classic
  guard takes its pictures without the observer.
- **Footer:** `card`, radius 16, clipped, 64px top padding, content 440px wide and centered with 48px between the
  logo and the rest. Social links: 40px circles, `cream` fill, 15px `brand` icons (`Facebook01`, `Instagram`,
  `NewTwitter`, `Linkedin01`), 14.6px apart; hover fills `accent`. 24px below: the address, 16px/24px `muted`,
  centered. 24px below: the links (Privacy Policy, Terms & Condition, About Us, Contact Us; only the pages the
  tenant has written, from the shop's `pages`, so no link leads to "page not found") 16px/24px `brand`, separated
  by `muted` " | ". Two soft `accent` blobs sit at the bottom left and right (Figma's Vector 2 and
  Vector 3, downloaded as SVG, decorative, `aria-hidden`). Under the footer, 35px down: "©2026 All rights
  reserved by Omnivo" 16px/24px `brand`, centered, then 34px to the page end. Below `md` (Figma `footer`): `card`
  with only the top corners round (24px), 32px top and bottom padding, 24px between its parts, everything
  centered (Figma puts the logo at the left; centered matches the rest): the logo, the address 14px `muted`,
  the social circles 16px apart with 18px icons, the links 14px `brand`, and the copyright inside the footer
  at 12px `muted`. No blobs on the phone. It ends 24px above the page's bottom.
- **Product page, top:** two cards 16px apart. Gallery (524×440, `card`, radius 16): the ribbon and badge as on
  the product card, the photo centered and `object-contain`. Under it, 16px down, four 119×92 thumbnails, 16px
  apart, radius 16, with a 2px `card` border and no selected look (as in Figma; `aria-pressed` marks the one shown). Product
  names (this title and the card's) use `text-wrap: wrap`, not the headings' balance, so they break where Figma does. Info card (740×548, `card-glass`, radius
  16, padding 32px 36px): the countdown row (`Clock01` 20px plus "01 : 12 : 10 : 32" 16px/600, both `promo`,
  12px apart; only when the listing has a `sale_until`), 24px down the name (`sf-title`, `brand`), 24px down the
  size chip (`card`, 1px `muted-line` border, radius 999, padding 8px 12px, 16px/600 `brand`), 36px down the
  price (`sf-price-lg` `price`) with the old price 8px after it (16px/600 `muted`, struck through, bottom
  aligned), 16px down "Per Piece" (16px/400 `muted`; a pack "Per Box (42 Piece)"), 32px down two 195×44 buttons 16px apart: Place Order
  (`accent`, `ShoppingBag01`, 8px gap; puts the product in the cart once, never a second time, and opens checkout) and Add to cart (`cream`, `Add01`, 4px gap),
  both 16px/600 `brand`, radius 4. Then 36px down: "Available in stock" (`CheckmarkBadge01`) and 20px below "SKU:
  MD2346" (`ShoppingBag01`), 16px icons, 14px/500 `brand`, 8px gap; out of stock shows an `Alert02` with
  "Out of stock" in `promo`. A 1px `rule` line 36px below, then 26px down "Hotline:" (`price`) and the number
  (`brand`) at 16px/600 after a 24px `price` `Call02` icon, 12px apart (since 45, with a
  ticked bot, a second line 16px down: a 24px `brand` `TelegramIcon` and "Message us on Telegram"). Below `lg` the two cards stack, the gallery stays
  at most 524px wide and centered, and the buttons share the width. The page's `<title>` and
  `<meta name="description">` are the product's `seo`, which the API fills: the tenant's SEO words, or the name and
  the start of the description.
- **Product page, description:** a `card-glass` card (radius 16, 8px padding) with the tab bar (`cream`, radius
  8, 8px padding) holding one 160×48 "Overview" label in the tab's look (`brand` fill, `accent` 16px/600, radius 4).
  It is a label, not a `tablist`: Reviews is removed (there are no reviews in the data model), and a list of one
  tab would tell a screen reader there is a choice. Then the description sections 8px apart, each radius 8,
  padding 36px (20px on phones), alternating `canvas` and `cream` starting with `canvas`: heading `sf-subtitle`
  (30px line-height) `brand`, 24px down the text 14px/24px `body`, lists with discs (numbers for an `<ol>`)
  indented 21px, label words at 600. The sections come from the listing's `description_html`, styled by one prose
  class (`shop-prose`), never per-section markup. No description: no card.
- **Checkout card:** max 848px, centered, 36px below the header (128px from the page top), `card-glass`, radius
  16, 4px inset. Header: `cream`, top radius 12, padding 24px, "Shipping & Contact Details" `sf-title` `brand`
  centered. Body: 36px from the card's edge (36px under the header, and 32px inside the 4px inset at the sides and
  the bottom), 32px between blocks, except 36px before the lines and 48px around the promo box and the payment
  cards. Every gap is measured between trimmed text boxes (`trim-text`). The card ends 64px above the footer (the footer's own margin). Field: label 16px/600 `brand`, 12px gap, input 48px high,
  `card`, 1px `field` border, radius 8; focus uses a `brand` border plus a 2px `brand` outline. Full Name and
  Mobile Number side by side (16px apart), Delivery Address full width. Radio card: `cream`, radius 8, padding
  20px 30px, a 24px radio (`brand` ring, `brand` dot when checked) plus 16px/600 `brand`, 4px apart; the whole
  card is the label. Groups: "Delivery Location" (Inside Dhaka — ৳80, Outside Dhaka — ৳120; the zones come
  from the shop's settings; no location is picked at first: until one is, the Delivery Charge row says "Pick a
  location" in `muted`) and "Payment Method" (Cash on Delivery, Pay online; Figma says "Mobile Banking", but
  SSLCommerz's page takes cards and internet banking too), each two cards side by side, 16px apart. While Pay online
  is picked, a 14px `muted` line under the cards says the shopper pays on SSLCommerz's page. Free delivery is not a choice: when the order reaches the shop's threshold, the Delivery
  Charge row says "Free", and a 14px `muted` line under Delivery Location says "Free delivery on orders over
  ৳1,000". The form is `inert` until its island has run, so nothing a shopper types before then is lost. Pay online
  is offered only while the shop ticks it and its Online payment card is ready (`storefront_online_ready()`); an
  online order gets no phone code: Confirm Order says "Opening the payment page…" and the browser goes to the
  gateway's page (or to `/checkout/paid` when no page opened; the order and its stock stay). Too many orders (5 per phone or 20 per connection in an hour) is the form's error with
  the minutes to wait, in the shop's digits.
- **Checkout lines:** per line, a 155×130 `canvas` image box (radius 8), 20px gap, then the name (`sf-subtitle`,
  `brand`, max 288px) and 20px below it the stepper (the name and the stepper centered beside the image): minus and plus 40px `cream` buttons (radius 5,
  `MinusSign` / `Add01` 14px `brand`), a 60×40 quantity box between them (`card`, 1.5px `cream` border, radius 5,
  20px), 6px apart, then 16px later the delete button (40px, `promo-soft`, radius 5, `Delete02` 24px `promo`).
  The line total is at the right, `sf-subtitle` `price`. Quantity never goes below 1; delete removes the line.
  1px `rule` lines above and below the Delivery Charge row (16px/600 `brand`, amount right), the first 30px under
  the lines. While a coupon is applied, a Discount row ("Discount (WELCOME10)", the amount after a minus sign) sits
  above it inside the same rules, 24px apart. "Total" row 20px/700:
  label `brand`, amount `price`. Promo box: 60px `canvas` pill, "Add Promo" placeholder 16px/600 `muted` at
  36px in, and an "Apply Coupon" button inside it (156×52, 4px inset, `brand`, `accent` 16px/600, radius 999).
  Under it, an applied code is a 14px/500 line with `CheckmarkCircle02` ("WELCOME10 applied: 10% off, up to ৳200",
  the cap only when the coupon has one) and a "Remove the code" link; a refused one is the field's error line with
  the reason (does not exist, ended, used up, under its minimum). The coupon comes off the items only, never
  delivery. "Once per mobile number" is known only when the order is placed, so it is the form's error then.
  Terms: a 20px checkbox (`CheckmarkSquare02` `brand` when checked) and "I agree with the Terms and Conditions"
  18px `body`, the link underlined (it opens in a new tab), 12px apart. Confirm Order: full width, 64px, `accent`,
  radius 4, 18px/600 `brand`; disabled until the terms are ticked, while newer prices load, with an out-of-stock
  line, and under the shop's minimum order (a `promo` line under Total says how much more to add). Below `md` the card fills the width, its body padding is 20px,
  and every two-card row is one column.
- **Order confirmed dialog (Figma `confirmation_status`):** after the order is placed (after the phone code for
  Cash on Delivery, on `/checkout/paid` once the online payment arrived), over the checkout page with `overlay` behind it. 440px wide (the screen minus 32px on a
  phone), `card`, radius 16, padding 64px 48px 48px, centered content. A 24px close icon button (`Cancel01`,
  `muted`) 16px from the top right. The illustration: Figma's two-tone `tick-double-03` (`accent` and `brand`),
  100px, as an SVG file from Figma (a two-tone drawing is not a Stroke Rounded icon). 48px down "Order
  Confirmed" (`sf-title`, `brand`), 24px down the line (16px/24px `muted`, max 307px): "We have received your
  order. We'll send updates by SMS to **01786 120356**.", the number at 500 in `body` (Figma says a confirmation
  email; the shop takes a phone, not an email). 64px down two 44px buttons 12px apart, full width (344px),
  radius 4, 16px/500 `brand`: "View Order Details" (`cream`, opens `/order/[no]`) and "Continue shopping"
  (`accent`, goes home, has the focus). Closing it any way is "Continue shopping": the cart is already empty.
  Step 34a: in a shop whose staff call, the title is "Order Received" and the line "We'll call **…** to confirm it."; in
  one that checks nothing, "Track it any time with its number and **…**" (no SMS is promised). Bento's says the same.

### Storefront screens not in Figma

These follow the same tokens and components. Use them exactly as written here until Figma has them.

- **Category and search (`/c/[slug]`, `/search`):** the home page's "All Category" block alone, 36px under the
  header (16px on a phone): the title as the page's `h1` in the section title's style (the category's name, "All
  Products" on `/c/all`, or `Results for "neem"`), 36px down the filter row, 36px down the grid (3, 4 and 5
  columns; one card a row on a phone), Load More. A category shows the listings of its sub-categories too. Search
  looks in the name, the SKU and the category names, in English or Bangla, in any case; an empty search goes to
  `/c/all`. An empty list shows the empty state for its reason: a filter is on (`FilterRemove`, "Clear the
  filters"), a search found nothing (`Search01`, "See all products"), or the category has nothing yet
  (`ShoppingBasket01`).
- **Empty state:** a `card` (radius 16, padding 48px) with a 64px round `cream` tile holding a 28px `brand`
  icon, a `sf-title` `brand` title, a 16px `muted` line that says what to do, and an optional `accent` button
  (44px, radius 4). Used for empty cart (`ShoppingCart01`), no results (`Search01`), no listing for the filters
  (`FilterRemove`), an empty category (`ShoppingBasket01`), page not found (`FileNotFound`, "Go to the home page")
  and a tracking link that does not work (`Unlink04`, "Track with the number"). There is no closed shop: a shop is
  always open.
- **Search suggestions (every design, since 2026-12-15):** while the shopper types in the header's search (2 characters
  or more, 250ms after the last key), a panel under the box shows up to 6 products (photo, name, pack size, "Out of
  stock", price; the second name with `alt_names`), then "See all results"; with none, "No products match “…”". Links
  only, no Add to cart. Enter still opens `/search`. The first Escape shuts the panel and keeps the words; the arrows
  walk the links. The rows are HTML from the partial `/search/suggest`, in the search page's order (newest first, not
  by relevance). One script, `src/lib/search-suggest.ts`, for both headers; a new design's header must call it too. The
  box stays a `searchbox` (no combobox role). Tests: `e2e/search-suggest.e2e.ts`, `e2e/bento/search-suggest.e2e.ts`.
- **Cart drawer:** opens from the cart button, from the right, 420px wide (full width on phones), `card`, with
  `overlay` behind it and no blur. A native `<dialog>` (`showModal()`), so the focus stays inside, Escape and a
  click on the backdrop close it, and the focus goes back to the cart button. It comes 24px in from the right with a fade (see "Entrances"). The header:
  "Your Cart" `sf-title` `brand` and a close icon button, a 1px `rule` line under it. The lines are the checkout's
  at drawer size, 1px `rule` lines between them: the image box 96×80 (`canvas`, radius 8), 16px gap, the name
  16px/600 `brand` (two lines, then an ellipsis) with the line total 16px/600 `price` to its right, the pack size
  (`sf-meta` `muted`), then the checkout's stepper and delete button (same sizes and gaps). An out-of-stock line
  says "Out of stock: not in the subtotal" in `promo` with `Alert02` and keeps only its delete button. Padding
  24px (20px on phones). At the bottom, above a 1px `rule` line: "Subtotal" and the amount (`sf-subtitle`
  `price`), and "Checkout" (full width, 52px, `accent`, radius 4, 16px/600 `brand`; greyed and not a link when
  every line is out of stock). The prices come from the server's quote, asked each time the drawer opens and 250ms
  after the last change; until the answer, the amounts are `muted`. A quantity changes at once. A failed quote
  shows no prices: a `promo-soft` tile, "The prices did not load…" and "Try again" (`cream`). Empty: the empty
  state (`ShoppingCart01`, "Continue shopping" closes the drawer).
- **Category drawer:** opens from the header's menu button, from the left, 420px wide (full width on phones),
  `card`, with `overlay` behind it and no blur. A native `<dialog>` like the cart drawer: the focus stays inside,
  Escape and a click on the backdrop close it, the focus goes back to the menu button, and it closes when the page
  is left. The header: "Categories" `sf-title` `brand` and a close icon button, a 1px `rule` line under it. Then
  "All Products" and the top categories as rows at least 48px high (16px/600 `brand`, radius 8, hover `cream`, 1px
  `rule` lines between the top rows); a category with sub-categories has a 48px show/hide button (`ArrowRight01`
  shut, `ArrowDown01` open, `aria-expanded`), and its list is indented 16px. The name is a link, the button only
  shows and hides. The list on screen is marked (`cream` row, `Tick02`, `aria-current`), and its group starts open.
- **Phone verification (`/checkout/verify`):** the checkout card at 560px: header "Verify Your Phone", a 16px
  `body` line "We sent a 6-digit code to +880 17•• ••• 356", one 48px input (`tabular-nums`, centered, Bangla
  digits become ASCII), "Confirm Order" (the checkout's button), and "Resend code" as a `brand` text link (with
  "in 0:45" while it waits). A wrong code shows an `Alert02` line in `promo` under the input, with the tries left.
  After 5 wrong codes the order is dropped: the box goes and "Back to checkout" takes its place (the cart is kept).
  A code works 10 minutes and an order gets 3 codes. An expired code costs no try: the box is cleared and the line
  says to ask for a new code. After the third code "Resend code" goes, but the box and Confirm Order stay (the last
  code may still come or still work), with the error line and "Back to checkout" under them. An order that never
  gets its code is deleted after 60 minutes, with the stock it held. The page finds its order by an httpOnly cookie,
  never by the number, and with no order waiting it goes to `/checkout`. The mock shows its test code in a line under
  the sentence; on the API the code comes only by SMS.
- **Back from the payment (`/checkout/paid`):** SSLCommerz posts the shopper back to `/checkout/pay/return` (and calls
  `/api/payments/notice` on its own); the shop reads only `tran_id` and `val_id`, asks the API to settle the try, and
  always answers 303 to this GET page, where the `SameSite=Lax` checkout cookie works. It finds the order by that
  cookie (none: `/checkout`; an order that waits for its code: `/checkout/verify`). The checkout card at 560px, the
  title in its `cream` header, by state. Paid: the confirmed dialog's sentence, "View Order Details" (`cream`), the
  dialog over it, the order moved into this browser's orders cookie and the checkout cookie gone. Checking: "Checking
  your payment" (`role="status"`), a "Check again" link, and the page looks again after 4 seconds with
  `location.replace()`. Unpaid: the title and line of why ("The payment did not go through", "…was cancelled", "…did
  not open", "…is not finished"), "Your order for ৳578 is still here…", the tries left ("You can try 2 more
  times.", a try is three at most), an `Alert02` `promo` error line in a `role="alert"` block, then "Try again"
  (primary, the Confirm Order look, while tries are left) and "Pay on delivery instead" (`cream`, or primary with no
  tries left; it makes the order cash on delivery and sends the phone code) with its 14px `muted` hint; "Back to
  checkout" only when neither button is there. Both buttons are POST routes; while one waits, both are
  `aria-disabled`.
- **Test payment page (`/checkout/fake-gateway`):** the fake gateway's page, on every shop (with SSLCommerz behind
  the API, a fake `val_id` pays nothing). `noindex`, `no-store`, 404 for an address that is not a try's. The checkout
  card at 560px, "Test payment", a `canvas` notice with `InformationCircle` ("This is a test page, not SSLCommerz. No
  money moves…"), Amount (`price`) and Transaction (`Geist Mono`, `break-all`), then one form with three submit
  buttons: "Pay ৳538" (the Confirm Order look), "Fail the payment" and "Cancel the payment" (`cream`, 44px). It posts
  to the return path like SSLCommerz, with no script.
- **Order details (`/order/[no]`, from "View Order Details"):** the checkout card at 848px: header "Order
  Details", the order number in `Geist Mono` `sf-title` `brand`, the status timeline of the track page, the
  delivery details (name, phone, address, area) in 16px `body`, and the lines and totals as in checkout,
  read-only (no stepper, no delete; "150ml · 2 × ৳229" under the name), with a Subtotal row above Delivery Charge.
  Only the browser that placed the order sees it (a cookie); anyone else gets page not found.
- **Tracking link (`/t/<token>`):** the link the shop sends the buyer (by SMS from step 27). The token is 128 bits
  (22 base64url characters) and only its hash is stored, like a share link. The checkout card at 848px, header
  "Track Order", body padding 36px (20px on phones), 32px between blocks: the order number (`Geist Mono`
  `sf-title`, never broken) with "Placed on …" under it; a `canvas` box (radius 8, padding 20px) with "3 items"
  and the total in `price`, and "Keep ৳578 ready in cash for the rider." (Cash on Delivery, until delivered) or
  "Paid online."; the order's timeline: 24px dots (done: `brand` fill with an `accent` tick; current:
  2px `accent` ring on `brand`; later: 1px `rule` ring), 2px connecting line, 16px/600 `brand` status and a 14px
  `muted` date; then one section per parcel (at most 5), newest first: "Parcel" (an older one "Earlier parcel"),
  "Steadfast · SFR2611120042" in 14px `muted` `tabular-nums`, an optional "See it on the Steadfast site" link
  (`LinkSquare02`, https only, `rel="noopener noreferrer"`), and the courier's events newest first in the same
  dots and line (status, time, and the courier's own note in 14px `body`). Each courier's statuses map to the
  shop's ten. Before a courier is booked, the parcel section says so; a parcel still booking or whose booking failed
  is not shown, nor a notice the API could not read. Steps with the same courier time keep the order they arrived in. It ends with "Anyone with this link can
  see this page. It shows no address and no phone number." in 14px `muted`: the page names no person, because a
  link can be forwarded. Headers `Cache-Control: no-store`, `X-Robots-Tag: noindex` and
  `Referrer-Policy: no-referrer`. A broken or unknown link answers 404 with its own empty state.
- **Track order (`/track`):** the way back for a lost SMS. The checkout card at 560px: header "Track Order", a
  16px `body` line, Mobile Number and Order Number side by side from `md` (the checkout's fields; the number
  takes "w000123" or Bangla digits too), and "Track Order" (the Confirm Order button's look). The form POSTs to
  the same page and works with no script, so the phone never goes into the address. A match draws the tracking
  link's view in place at 848px, ending with "Track another order" (`cream`, 44px, radius 4). A wrong number or
  phone, of any kind, gets one answer above the boxes ("No order has this number and mobile number…", `Alert02`,
  `promo`, it takes the focus); a box with an error says so under it, and the first one takes the focus. After
  10 misses in 15 minutes from one address (IPv6: its /64) the page answers 429, "Too many tries. Wait 15
  minutes…" (the API counts the misses in Redis; the mock source counts them itself). It cannot send the shopper to `/t/<token>`: only the token's hash is stored. The mock shop lists
  its demo orders, their phones and their links in a `canvas` box under the line.
- **Text pages (`/pages/privacy`, `terms`, `about`, `contact`):** the
  checkout card at 848px with the footer's own word as the title in the header ("Terms & Condition"), "Last
  updated 1 Nov 2026" under it in 14px `muted` (the day in the shop's time zone) when the page has a date, and the
  tenant's HTML in the description's prose style (`shop-prose`), its sections 8px apart in the card's 4px frame.
  Only these four; any other slug, or a page the tenant has not written, is page not found. Contact is text only,
  with no form.
- **Page not found (`404`):** the full layout (header and footer) with the
  empty state 36px under the header (16px on a phone): `FileNotFound`, "Page not found", "The link may have a
  typo, or the page has moved…", and "Go to the home page". Status 404. It answers every address with no page,
  and every page that rewrites to `/404` (an unknown product, category, order or text page).
- **No shop (a host with no launched shop):** a page of its own, not the shop's layout, because there is no shop
  to take a name, colors or a menu from. The empty state 16px from the top (36px from `md`) in the default colors:
  `StoreRemove01`, "No shop has this address", "Check the address for a typo…", and no button (a link to `/` would
  land here again). English, `noindex`, status 404. `/api/*` on such a host answers `404 storefront_not_found` as
  problem JSON.
- **Design preview bar (29e, every design):** while the preview cookie is there, a `<section>` labelled "Design
  preview" at the very top of every page, above the header: `brand` fill, `accent` 14px/600 text, padding 8px 16px
  (32px from `md`), centered: a 16px `View` icon, "Preview of Bento. Only you see this." and "Leave preview"
  (underlined, a POST form with a full page load). The checkout keeps working up to Place order, which is disabled
  under the line "Orders are off in a preview. Shoppers order at the shop’s own address."
- **Toast:** bottom center, `brand` fill, `accent` 16px/600 text, radius 8, padding 12px 16px, about 3s, e.g.
  "Added to cart".

### Storefront tests

Unit tests (Vitest) sit next to the code. Browser tests are Playwright, in `apps/shop/e2e/`, against the built
server (`astro build`, then `node dist/server/entry.mjs` on 127.0.0.1:4331), in Chromium at 1440×900 and at
390px (Pixel 7). There are no screenshot diffs: a test checks what a shopper sees and does, and that the page
never scrolls sideways. CI runs them in their own step, `pnpm --filter @omnivo/shop test:e2e`, and
`pnpm --filter @omnivo/shop typecheck` checks `e2e/` too. A test that uses up `/track`'s tries sends its own
`X-Forwarded-For`, so it does not stop the other tests. They run on the mock source. The API source is tested
without a browser, against a fake `/public/v1` made of the mock (`src/data/api/api-source.spec.ts`), and the API's
answers by its own integration and tenant-leak tests (`apps/api/src/storefront/`; the orders, the phone code, the
limits and the race for the last piece in `storefront/orders/`, each test with its own phones and shopper address,
because the limits count them across tests).

## Many products into the shop at once (step 32, 2026-12-13)

Guide: [docs/step-32-bulk-add-to-shop.en.md](docs/step-32-bulk-add-to-shop.en.md) (decisions K1–K8 and, in § 14, what
was built differently).

- **Routes** in `packages/contracts/src/storefront-bulk.ts` (its own file, so the products page does not load the
  storefront's schemas), all `storefront.manage`: `GET /storefront/product-status?ids=` (the Shop column, 100 ids),
  `POST /storefront/listings/bulk-preview` (changes nothing), `POST /storefront/listings/bulk` and
  `POST /storefront/listings/publish-many` (both in `PLAN_GATED_ROUTES`). Code: `bulk.service.ts` and
  `listings.service.ts` (`insertDraft()`, `publishBlocker()` and `writePublished()` are shared with the single routes).
- **Bulk add only makes drafts**: every active goods variant not in the shop yet, at most 100 products and 500 variants a
  call (`too_many`), all or nothing. The rule "no photo or no price, not in the shop" has no way around it.
- **The shop category** it suggests: the remembered link (`storefront_categories.product_category_id`, migration `0115`),
  else the same name (any case, a top category first), else none. One product category fills one shop category and the
  other way round, so a shop category remembers only one; remembering it elsewhere moves it. The link never raises the
  category's `version`; an update that does not name it keeps it.
- **Publish many** shows the ready ones and answers why each other one stayed: `needs_photo`, `needs_price`, `archived`,
  `changed` (its version is not the one the list showed).
- **Audit:** one row per bulk add (`storefront_listing.bulk_created`, with every draft's id), one per listing shown.

## A listing follows its product (since 2026-12-17)

- **Name and price:** saving a product updates its shop listings in the same transaction (`followProductInShop()`,
  `apps/api/src/storefront/follow-product.ts`; the rule is `followProduct()` in
  `packages/contracts/src/storefront-follow.ts`). A listing name equal to the product's old one takes the new one; a
  name typed for the shop stays. A shop price equal to the product's is saved as no price of its own (`price_override`
  `NULL`), so it follows. The link (slug) never changes, the listing's `version` goes up, and it is audited as
  `storefront_listing.updated`. The editor has "Use the product's name / sale price" links for listings that differ.
- **Photos and description of a deleted listing** are kept with its variant in `storefront_kept_listings` (migration `0119`, RLS, cascades
  with the variant) and go on the new draft when the variant is added again (`insertDraft()`), which deletes the row.
  Its other fields are not kept. "Take out of the shop" deletes nothing.

## Selling a pack in the shop (step 43, 2026-12-27)

Every design, Classic too. Guide: [docs/step-43-shop-packs.en.md](docs/step-43-shop-packs.en.md) (decisions K1–K6).

- **A listing sells the base unit or one of the product's packs:** `storefront_listings.unit_id` (`NULL` = the base
  unit), one listing per variant and unit (migration `0129`). "Add to shop" has "Sell as"; the bulk add makes base unit
  listings only.
- **Price:** the listing's own, else the pack's, else the piece's × the factor: in SQL (`listing-sql.ts`) and in
  `priceOfUnit()` (`packages/contracts/src/storefront-follow.ts`). A change is a change to both.
- **`offered` is not `in_stock`:** a list in the shop (grid, rows, collections, search, chips) filters on `offered`: a
  pack only while a whole one is free (agreed 2026-11-29). Its own page, a cart line and a saved item don't: they say
  "Out of stock".
- **Stock is always in the base unit.** `shopCartStock()` counts the whole cart per variant, in the quote and again in
  the order's transaction; the hold is one row per variant.
- **Documents:** the order line copies the pack (`unit_id`, `factor`, the names). The sales order says 1 box, the challan
  42 pcs, the invoice whole boxes by the box, else the pieces kept at their share of the box's price, to the paisa
  (`orders/pack-lines.ts`). A pack in the shop can't be taken off its product (409 `product_unit_in_shop`).
- **The shop's mock has no packs** (the Classic guard's pictures stay as they are); the behaviour is tested in
  `apps/api/src/storefront/shop-packs.int.spec.ts`, the words in `apps/shop/src/lib/unit-text.spec.ts`.

## Checking Cash on Delivery orders (step 34, 34a built 2026-12-13)

Guide: [docs/step-34-cod-check.en.md](docs/step-34-cod-check.en.md) (decisions S1–S11, and what 34b and 34c are).

- **The shop picks the check** (`storefront_settings.cod_check`, `SHOP_COD_CHECKS`, migration `0116`): `sms_code` (the
  phone code, 27a), `call` (a member calls first) or `none`. An order keeps the check it was placed with
  (`storefront_orders.cod_check`, `NULL` when paid online or from before 34a). "Pay on delivery instead" follows it too.
- **`call` and `none` confirm the order inside the place-order transaction** (its number and its hold at once). With
  `call` nothing else happens until "Confirmed by phone" (`POST /storefront/orders/:id/called`,
  `storefront.order.manage`): no customer, no sales order, no SMS; packing and making the sales order are refused (409
  `storefront_order_call_first`, and the table's check `storefront_orders_call_first_check`). It is never cancelled by
  itself.
- **Ask `waitsForCall()`** (`orders/order-view.ts`), never `cod_check` alone. The ERP sees such an order as `confirmed`;
  its shopper sees it as placed ("We'll call you to confirm this order before we pack it."), and confirmed at the call.
- **`confirmByPhone` is two transactions on purpose:** the call stays written when the sales order is refused
  (`document_error`, "Needs attention"). It makes a new tracking token for the SMS: only the old one's hash exists.
- **`SHOP_SMS_LIVE`** (API; left out: `true` outside production, `false` in it): while `false`, `sms_code` can't be newly
  picked (422 `storefront_sms_code_not_ready`); a shop that has it keeps it. A new shop starts on `call`; the column's
  default stays `sms_code`, so the deploy changes nothing for the live shops. Set it `true` on production with a real SMS
  provider.
- **Tests:** API `orders/cod-check.int.spec.ts` (and cases in `shop-payments`, `storefront-admin` and the tenant leak
  spec); shop `e2e/cod-check/` in its own Playwright projects `cod-call` (Classic, port 4334) and `cod-no-check` (Bento,
  4335), by the mock's `SHOP_MOCK_COD_CHECK`; app `e2e/storefront-cod-check.e2e.ts`.

## A shopper's account in the shop (step 35a, 2026-12-15)

Guide: [docs/step-35a-shop-accounts.en.md](docs/step-35a-shop-accounts.en.md) (decisions A1–A10). Optional for the
shopper, every design; the guest checkout is unchanged.

- **Off until the owner ticks "Let shoppers make an account"** (Shop settings → Customer accounts,
  `storefront_settings.accounts_on`, `publicShop.accounts`). Off: `/account…` is page not found, no button leads to it.
- **An account belongs to one shop, never to Omnivo:** `storefront_shoppers` and its sessions, codes, addresses (at most
  5) and saved items (migrations `0117`–`0118`, RLS), never a row of `users`, never Better Auth. Only `omnivo_shop` writes
  them; `omnivo_public` sees none, and `omnivo_app` has no grant on the sessions and the codes.
- **Sign-in by a 6-digit code to the email, no password.** The answer is the same whether the email has an account.
  Session and code tokens are kept as hashes only, in the httpOnly cookies `shop_account` (90 days) and
  `shop_account_code` (10 minutes, 5 tries). 5 codes an hour per email, 20 per address (`ShopLimits`). The email goes on
  its own `shopper-mail` queue, never the outbox, with the shop's name as the sender and no code in the subject.
- **Routes** `POST /public/v1/account/…` (`packages/contracts/src/storefront-account.ts`, all `auth: 'shop'`, the session
  in the body), code `apps/api/src/storefront/accounts/`, inside `ShopDb.orders`.
- **Orders:** this browser's orders (its orders cookie) join at the sign-in, a signed-in order joins as it is placed, and
  an older one by number and phone (`shopper_added`: it shows no name, phone or address). An order in one account never
  moves to another. Joining never raises the order's `version`. A dead session at the checkout makes a guest's order,
  never an error.
- **Deleting an account** deletes the person and leaves the orders (`ON DELETE SET NULL (shopper_id)`: never a plain
  `SET NULL`, which would clear `tenant_id`).
- **Screens** (not in Figma; Classic's checkout card or Bento's sheet, `src/components/account/`, the looks in
  `look.ts`; plain forms that post to their own page and answer 303): `/account/sign-in` at 560px (the email, then the
  code, with "You can always order without an account."), `/account` at 848px (Your orders as rows that open the order,
  "Add an older order", Your details (no consent box until 35c), Saved addresses with a "Used first" pill,
  Sign out, and "Delete the account" behind a tick), `/account/orders/<no>`. "Order again" (secondary, `Refresh`; here and
  on `/order/<no>`) puts what is in stock into the cart at today's prices and names the rest. `/order/<no>` offers a guest
  "Save this order to an account". The checkout starts with the default address, and a "Saved address" select shows with
  two or more. Bento's saved items live in the account and leave the device at the sign-out (`lib/saved-account.ts`).
- **Tests:** API `accounts/shop-account.int.spec.ts` and `.tenant-leak.int.spec.ts`; shop `src/server/account.spec.ts` and
  `e2e/accounts/` in its own Playwright projects `accounts` (Classic, port 4336) and `accounts-bento-phone` (4337), by the
  mock's `SHOP_MOCK_ACCOUNTS=on` (its code is `654321`); app `e2e/storefront-accounts.e2e.ts`.
- **Before production:** the codes go through Resend with every other email, and its free plan stops at 100 a day.

## Storefront designs (agreed 2026-12-04, step 29; 29a–29f built)

One shop app, one data model, many **designs** (looks; the console calls them templates). Each workspace has one, and
only a super admin picks it (step 42); **Classic** (the section above) is the default. Guides:
[docs/step-29-storefront-designs.en.md](docs/step-29-storefront-designs.en.md) (sub-steps 29a–29f) and
[docs/step-42-shop-templates.en.md](docs/step-42-shop-templates.en.md) (who picks).

- **Clients:** nirvorshop sells on Classic in production and must never notice step 29 (no visible change, no break,
  no slowdown). Sunan Mart sells on **Bento** (below) on its own domain, in production since 2026-12-13 at the latest.
  Bento is Sunan Mart's only for now. No separate repo per client. Setting up
  another machine, and retaking the Classic guard's pictures: the guide's § 16.
- **Words:** in code it is `design` (`storefront_settings.design`, `publicShopSchema.design.id`), never `theme`:
  `publicShopSchema.theme` already means the tenant's two colors.
- **The registry** is `packages/contracts/src/storefront-designs.ts`: `SHOP_DESIGN_IDS`, `SHOP_DESIGNS` (each
  design's `features`, its settings schema and its `limits`) and `designHas()`.
  The DB checks only the id's shape (`^[a-z][a-z0-9-]{1,30}$`), so a new design needs no migration. The API maps an
  unknown id to Classic, and the shop's parse does too (`.catch`/`.default`).
- **Features, not ids:** a piece of shared data only some designs show (`variant_chips`, `alt_names`,
  `category_icons`, `extra_badges`, `tiles`, `spotlight`, `collection_subtitles`, `online_channels`,
  `delivery_slots`, `language_switch`, `wishlist`) is asked with `designHas(design, feature)`, never
  `if (design === 'bento')`. The ERP shows an editor only when the shop's design uses its feature, so a Classic shop's
  staff never see fields that do nothing for them.
- **Shared data for every design:** a new need becomes a shared feature (a column with a default, a contract field
  with a default, an ERP editor behind `designHas()`), never a column named after a client or a design. Only options
  that make sense for one design go into its **design settings** (`storefront_design_settings`, one JSON object per
  shop and design, parsed with the design's Zod schema and `.catch(defaults)` on read); settings never hold a row's id.
- **Opt-in behavior:** grouping listings by product is asked only by designs with `variant_chips`
  (`group=product`); bKash/Nagad buttons, slots and the language switch are shop settings that are off by default. A
  Classic shop gets exactly today's answers.
- **Tolerant enums:** a value the API sends the shop (a badge, a design id, an icon key) that the running shop does
  not know is dropped or replaced, never a failed answer, because one broken parse takes down every shop on that
  server.
- **In `apps/shop`:** `src/components/` stays Classic plus the shared parts (not moved). A design is
  `src/designs/<id>/`: its CSS scoped to `:root[data-design='<id>']` (it loads on every page, so nothing in it may
  apply outside the scope), its `Layout.astro`, and only the pages that differ. `src/pages/*` load the data and draw
  through dispatchers (a `switch` with a `never` check): the frame through `src/layouts/ShopLayout.astro` (Classic's is
  `src/components/layout/ClassicLayout.astro`), the bodies through `src/designs/HomeBody.astro`, `ListBody.astro` and
  `ProductBody.astro` (Classic's in `src/components/pages/` and `ListingView`), with their props in
  `src/designs/types.ts`; a part a design does not draw falls back to Classic's inside the design's frame. Logic (cart, quote, checkout hooks, phone code, payments) is
  written once in `src/lib/` and `src/islands/checkout/`; a design changes markup only.
- **Choosing (step 42, 2026-12-24):** `GET /admin/designs` and `POST /admin/workspaces/:tenantId/design` (`design`,
  `reason`; `platform.designs.manage`; `platformAudit()` `workspace.design_assigned`), code
  `apps/api/src/console/console-designs.*`. No ERP route changes a design, and the ERP and its preview know only the
  shop's own. `storefront_settings.design` is the truth once the shop is set up; `storefront_design_grants` (RLS,
  `omnivo_app` SELECT only) holds what the team gave, at most one row, none = Classic, and a new shop starts with it.
  `assign` and the first save of Shop settings take the same lock (`storefront/design-assignment.ts`). The change goes
  through migration `0128`'s `platform_set_shop_design()`: only the design and the row's version, **never the colors, the
  logo or any data**; what only the old design shows is kept for a change back.
- **A tenant never sends HTML, CSS or code.** A client's design is built by us in the repo (the guide's "Adding a
  design for another client"), with its own Playwright project and its own section in this file.
- **Safety:** migrations additive (they run with the old code); the shop's existing e2e suite stays on Classic and
  unchanged; each design has its own Playwright project (`SHOP_MOCK_DESIGN=<id>`, its own port); the local "Classic
  guard" (`pnpm --filter @omnivo/shop test:guard`: `e2e/classic-guard.guard.ts` with its own config, nine pages at
  1440 and 390px, `maxDiffPixels: 100` for Chromium's photo noise, pictures gitignored and never in CI because fonts
  render differently per OS) is run before and after every sub-step. Each sub-step goes to the demo first, and nirvorshop's shop is
  checked after each production deploy.
- **Shared data as built (29b, 2026-12-07):** migrations `0101`–`0103`. Second names (`alt_name` on categories and
  listings, searched by the shop), a category's `icon` and `tint` (keys, no DB list), the `organic` and `seasonal`
  badges, tiles (`storefront_banners.kind = 'tile'`, no pictures, at most 4, ordered by `created_at, id`, no reorder),
  the spotlight (`storefront_settings.spotlight_listing_id`, `SET NULL` when the listing goes), the hero's
  `headline_highlight` and tile picture, a collection's `subtitle`, and `storefront_design_settings` (one JSON per shop
  and design, `omnivo_public` reads a launched shop's). Admin routes: `POST`/`PUT`/`DELETE
  /storefront/appearance/tiles…`, `PUT /storefront/appearance/spotlight`, `PUT /storefront/design-settings` (`design`
  in the body); the Appearance answer carries only the current design's settings. ERP editors show through
  `useDesignHas()` (`apps/app/src/lib/storefront-design.ts`, `false` while loading), and every form sends the saved 29b
  values back, so a save from a Classic screen never wipes Bento data. `group=product` (one card per product, sizes as
  `options`) is asked only by a design with `variant_chips`, never written in the address; `?badge=` is read only with
  `extra_badges`; with `variant_chips` a size's page has a canonical to `options[0]`. The `bento` Playwright project
  (`apps/shop/e2e/bento/`, port 4332, desktop only for now) runs in the same `test:e2e`. The Appearance route's chunk is
  at 164.5 of its 165 KB budget: anything new on that page is a lazy chunk (the design cards and the tile dialog are).
- **Checkout extras as built (29d, 2026-12-08):** migrations `0104`–`0106`, guide § 10. Shop settings
  `online_channels`, `delivery_slots` (at most 8: whole hours in the workspace's time zone, zones, a cut-off, an
  optional capacity a day; ids `slot-<hex>`), `slot_days` (1–7) and `second_language_on`, each edited only in a
  design with its feature (`online_channels`, `delivery_slots`, `language_switch`), and the header's
  `delivery_area` and `wishlist` (Bento only). A hidden editor's field is left out of the save, which keeps what is
  saved (never sent back: a slot naming a deleted zone would be refused). The API asks for a slot and takes a
  channel only when the design has the feature, else ignores them (E2), so a shop back on Classic never has an order
  refused. A channel is not a payment method: the order stays `online`, the try keeps it
  (`storefront_payments.channel`, a retry too), and Cash on Delivery with a channel is refused. A slot's rules are pure
  functions in `packages/contracts/src/storefront-slots.ts` (the shop's mock uses them too); the order copies the day,
  the hours and when it closed (`delivery_slot_closes_at`), and a trigger keeps them (`storefront_orders_slot_kept`).
  A capacity is counted under an advisory lock per shop, day and hours (`lockSlot()`); the checkout's "Full" comes
  from `storefront_slot_taken()` (`SECURITY DEFINER`: `omnivo_public` can't read orders). Refusals `shop_slot_required`
  (422), `shop_slot_closed` and `shop_slot_full` (409). An order confirmed after its slot closed (a late payment)
  keeps it, `late` in `warn` on the ERP's order page (E6). The time shows on the ERP's order page, the Packed dialog,
  the parcel label, the courier CSV's Note and the Steadfast booking's `note` (English), the shop's order and tracking
  pages, never in the SMS (E4). The language is the httpOnly cookie `omnivo_shop_lang` (a year), set by the shop's
  `POST /api/language` (303 back to a same-site path), read only while the shop's `languageSwitch` is on; the switch is
  a full page load (E7). The delivery area is the cookie `omnivo_shop_zone`, written by the header's script and read by
  the server only when it names one of the shop's zones (E9). Saved items are listing ids in `localStorage`
  (`omnivo.shop.saved`, at most 50); `/saved` (404 without `wishlist`, `noindex`) gets its cards as HTML from the POST
  partial `/saved/cards`, which asks `POST /public/v1/listings/lookup`; an id the shop no longer shows leaves the
  device. Known limits: with `slotDays` 1 a zone whose times all closed today refuses the order (`shop_slot_required`),
  and a zone whose every time is full still asks for one. Tests: API `orders/checkout-extras.int.spec.ts`, shop
  `e2e/bento/header.e2e.ts` and `e2e/extras.e2e.ts` (Classic has none of it), app
  `e2e/storefront-checkout-extras.e2e.ts`. The Appearance chunk is at 164.8 KB.
- **Choosing a design as built (29e, 2026-12-09):** migrations `0107`–`0108`, guide § 11 (decisions F1–F9).
  Who chooses changed in step 42 ("Choosing" above); the rest still holds.
  - **The ERP:** Shop appearance's first card, "Design" (`storefront-design-choice.tsx`, its own lazy chunk with one
    small `.webp` picture per design; `globPatterns` covers `webp`), once the shop is set up. Routes in
    `packages/contracts/src/storefront-design-choice.ts` (its own file, kept out of the Appearance chunk):
    `GET /storefront/design` and `POST /storefront/design/preview`, `storefront.manage`. "Use the default colors" (Logo
    and colors) puts back the current design's own pair. Preview opens an empty tab inside the click, then moves it to
    the link. `CHUNK_BUDGET` is 170 KB since 29e.6.
  - **The preview:** the token is 128 bits; Redis keeps only its hash (`shop-design-preview:<sha256>`, 30 minutes,
    with the tenant and the design). The shop's middleware posts it to `POST /public/v1/design-preview` before it
    answers "No shop", sets the httpOnly cookie `shop_design_preview` and answers 303 to the same path without the
    token. While the cookie is there, the shop sends the token in `x-shop-design-preview` on its reads only (never on
    an `auth: 'shop'` route), skips its answer cache and the browser cache, and answers `no-store` and `noindex`. The
    API checks the token against the host before its transaction; for a shop not launched yet, `ShopDb.read` sets
    `app.preview_tenant` (F2: the `storefront_settings` public policy is "launched, or the previewed tenant"), and a
    shop with no warehouse yet shows every card "Out of stock". A bar on every page says "Preview of Bento. Only you
    see this." with "Leave preview" (`POST /api/design-preview/leave`). A wrong, ended or other shop's token is 404
    `shop_preview_invalid`; the shop then drops the cookie and shows the shop as it is.
  - **No orders in a preview (F3, F8, F9):** the API's `ShopKeyGuard` refuses every `auth: 'shop'` route that carries
    the preview header (403 `shop_preview_no_orders`), a RESTRICTIVE policy lets `omnivo_shop` insert an order only
    for a launched shop, the checkout says "Orders are off in a preview. Shoppers order at the shop’s own address." with
    Place order disabled, and the order's own pages (`/checkout/verify`, `/checkout/paid`, the fake gateway,
    `/order/…`, `/t/…`, `/track`) are "Page not found" in the preview's frame. The gateway's return and notice stay
    open: a payment started before the preview is real money.
  - **The console** reads one shop's design through the `SECURITY DEFINER` function `platform_workspace_design()`, never
    the settings table. The trigger `storefront_design_grants_in_use` refuses to delete the grant of the design a shop
    draws, so `assign` changes the shop first and the grants after it.
  - **Tests:** API `storefront/storefront-design.int.spec.ts`, `console/console-designs.int.spec.ts`,
    `storefront/storefront-design.tenant-leak.int.spec.ts`; shop `e2e/preview.e2e.ts` (mock tokens
    `mock-preview-classic00`, `mock-preview-bento0000`); app `e2e/storefront-design-choice.e2e.ts`; admin
    `e2e/shop-designs.e2e.ts`.
- **A shop on its own domain as built (29f, 2026-12-10):** migrations `0109`–`0110`, guide § 15 (decisions G1–G12).
  Every design, Classic too.
  - **Data:** `storefront_domains` (RLS, one row per workspace, `hostname` unique across workspaces and checked
    against `STOREFRONT_DOMAIN_PATTERN`, `pending | active | failed` with a `failure` `refused | timed_out | stopped`,
    `cf_hostname_id`, `waiting_since`; removing is a `DELETE`, no soft delete; a trigger keeps the tenant and the
    name). `omnivo_public` sees only an active domain of a launched (or previewed) shop; `omnivo_worker` lists pending
    and active rows; the host lookup is the `SECURITY DEFINER` `storefront_tenant_for_domain()` (the old
    `storefront_tenant_for_subdomain()` stays). A never-active failed row is taken over by another workspace adding
    the same name (`storefront_domain_release()`, G10); a pending one holds it at most 7 days.
  - **API:** routes in `packages/contracts/src/storefront-domain.ts`: `GET`, `POST` (201) and `DELETE
    /storefront/domain` and `POST /storefront/domain/check` (body `version`), all `storefront.manage`, no plan gate
    (G2). Refusals `storefront_domain_format`, `_ours` (an Omnivo name), `_taken`, `_exists`, `_missing`, and 503
    `storefront_domains_off`. Cloudflare is never called in a request: outbox `storefront.domain_requested` and
    `storefront.domain_removed` go to the worker (`apps/api/src/domains/`: `CloudflareSaas`, `FakeHostnames` whose
    labels `refused.`, `pending.` and `stopped.` act out each case). `DomainCheck` asks every 5 minutes about
    pending domains (7 days, then `timed_out`) and once a day about active ones (a lost one is `stopped`, G6). The bell
    `storefront.domain_active` / `_failed`; audit `storefront.domain_added` / `_removed`. A domain can be added before
    the launch (G4).
  - **Addresses:** `shopUrl(config, address)` uses the active domain everywhere (the ERP's View shop and
    links, the SMS tracking links); the payment's return goes to the host the checkout ran on, so its cookie is there. `publicShop.ownDomain`
    is the active name or `null`. A preview works on the shop's own active domain.
  - **The shop:** `src/server/own-domain.ts`, called by the middleware after the preview: on the subdomain, `GET` and
    `HEAD` answer `301` to the same address on the active domain (`private, max-age=3600`, so a failed domain's
    subdomain works again within an hour), except `/api/*`, `/checkout*`, `/order/*` and `/saved*` (G5, G11: an
    order in progress keeps its cookie's host; `/health` answers before the middleware).
  - **Tests:** API `storefront/domains/storefront-domains.int.spec.ts` and `.tenant-leak.int.spec.ts`, unit
    `own-domain.spec.ts`, `cloudflare-saas.spec.ts`, `fake-hostnames.spec.ts`; shop `src/server/own-domain.spec.ts`;
    app `e2e/storefront-domain.e2e.ts` (the mock's `www.nirvorshop.com` is taken). Cloudflare for SaaS
    runs on production: Sunan Mart's shop is on its own domain (the owner, 2026-12-13).
- **Fast navigation on Classic (step 38, 2026-12-21):** Classic has Bento's router too: `<ClientRouter fallback="swap" />`
  in `ClassicLayout.astro`, the header and the cart drawer persisted (not the category drawer: it is drawn again with
  each page, closed, with the list on screen marked), the shared prefetch (`src/lib/prefetch-intent.ts`), the gallery's
  small photo under the large one, and Back keeps Load More's cards (`src/lib/classic-list-controls.ts`, on
  `src/lib/list-memory.ts`). `fast_navigation` is in Classic's features, so its browsing pages send `private,
  max-age=10` too, and an ERP change takes up to about 70 seconds to show on Classic as well. A script that runs once per
  visit must not hold a page's elements: a per-element script is a custom element that cleans up in
  `disconnectedCallback` (`<product-row>`, `<payment-wait>`), and a button that needs its script is drawn
  `aria-disabled="true"` until the script runs (`/checkout/paid`'s buttons). Forms that end on another site keep
  `data-astro-reload`. Tests: `e2e/navigation.e2e.ts` (`desktop`, `phone`). Guide:
  [docs/step-38-classic-fast-nav.en.md](docs/step-38-classic-fast-nav.en.md).

## Steadfast phone check (step 39, 2026-12-21)

Guide: [docs/step-39-steadfast-phone-check.en.md](docs/step-39-steadfast-phone-check.en.md) (decisions P1–P9).

- **A shop order's page shows what Steadfast says about the phone** ("Steadfast: 12 parcels · 10 delivered · 2
  cancelled", a `warn` "Often cancelled" pill under 50% delivered, else `good` "83% delivered"), only after someone
  with `storefront.order.manage` presses "Check with Steadfast". Information only: nothing is refused for it.
- **Steadfast has no API for this:** the API signs in to the merchant panel (`steadfast.com.bd`) with the shop's own
  panel email and password (`apps/api/src/shipping/steadfast-panel.ts`), apart from the booking adapter so a panel
  change never breaks booking. Not checked against a real account yet.
- **The sign-in** is optional on a Steadfast courier account, sealed in its own box (`courier_accounts.panel_sealed`,
  migration `0122`, seal context `courier_accounts.panel`), write-only like the keys (`panelRemove` clears it).
- **Routes** `GET`/`POST /storefront/orders/:id/courier-history` (`packages/contracts/src/storefront-courier-history.ts`;
  the GET only reads, `storefront.order.read`). The check runs inside the request like "Test connection", the answer is
  kept 24 hours in Redis (the phone hashed in the key), 30 checks an hour per workspace. No phone, password or number
  in a log or the audit row. `COURIER_MODE=fake` uses `FakePhoneHistory` (by the phone's last three digits).

## Chat inbox (step 44a, 2026-12-27)

A customer writes to the shop's Telegram bot, a member answers from Shop → Inbox. Guide:
[docs/step-44a-chat-inbox.en.md](docs/step-44a-chat-inbox.en.md) (decisions C1–C17). The AI is 44b (below). Next:
44c WhatsApp (the official Cloud API only), 44d a product from a photo, voice and the plan's limit.

- **Two folders:** `apps/api/src/chat/` knows Telegram and not our tables (`ChatAdapter`, `TelegramAdapter`, `FakeChat`);
  `apps/api/src/storefront/chat/` knows our tables and not Telegram. `CHAT_MODE` is `fake` outside production and `live`
  in it (fake is refused in production). The demo and production need two bots: the last `setWebhook` wins.
- **Tables** `chat_channels`, `chat_conversations`, `chat_messages` (migrations `0130`–`0131`, RLS, `workspace_purge`). One
  connected bot per workspace, and one workspace per bot. The token is sealed with `CREDENTIALS_KEY`, write-only, and part
  of every Telegram address, so no address is ever logged. A disconnected bot keeps its row and chats.
- **In:** `POST /public/v1/chat/telegram/:id` checks the secret header, saves the message in the request and answers 200;
  a body is never refused for its shape. Private chats only. The order of messages is our `id`, never Telegram's time.
- **Out:** the worker's `chat` queue (`send.handler.ts`), one send at a time per chat. `later` (nothing went out) is tried
  again; `unsure` (the answer was lost) never by itself, a person presses Send again. Every message has its own job, and a
  job gives up only for its own message. A member's failed answer puts the chat back in Waiting.
- **Permissions** `storefront.chat.read` and `storefront.chat.reply` (the card: `storefront.manage`). The plan's flag closes
  only connecting a bot. Payloads, bells and audit rows never hold a customer's words.
- **App:** `/storefront/inbox` (the list) is the parent route of `/$conversationId`. Its address parameter is `chats`,
  because `view` and `show` are other lists' (`useSearch({ strict: false })` joins the names of all routes). Polled:
  3 s the open chat, 10 s the list, 30 s the menu's count.
- **A greeting that holds a bot token is refused** (`chat_greeting_token`): every new customer would get it, and the audit
  log keeps it.
- **Checked on the demo with the real Telegram (2026-12-27):** everything in the guide's § 12 but the greeting, which
  needs a customer who never wrote.

## The AI in the chat (step 44b)

Guide: [docs/step-44b-chat-ai.en.md](docs/step-44b-chat-ai.en.md) (decisions N1–N17).

- **The AI writes sentences; our code does what costs money.** The summary, the total, the order, "your order is placed", the
  hand-over and "I am the AI assistant" are written by code (`assistant-words.ts`), never by the model.
- **Two folders:** `apps/api/src/assistant/` knows the model and not our shop; `apps/api/src/storefront/chat/assistant/` the
  other way round. `ASSISTANT_MODE` is `fake` outside production and `live` in it (fake is refused in production).
  `ANTHROPIC_API_KEY` left out = no AI, nothing else changes. `ASSISTANT_MODEL` picks one of three.
- **Who answers:** `assistantTakes()` in `chat-webhooks.ts`. `assistant_due_at` = waits for the AI, `needs_reply` = waits for a
  person, never both (a check). A member who answers, takes or closes a chat sets `ASSISTANT_OUT`, and the run's answer is
  thrown away.
- **A run** is claim → think → finish on the `assistant` queue; the chat is never locked while the model thinks. `STALE_MS`,
  `RUN_MS` and `chatRetry` belong together.
- **Tools** are thin lines to the website's own code, as the shopper's database role. A new tool that shows an amount returns it
  through `factsText()`; `unknownFacts()` stops an amount or a link no tool gave.
- **An order** needs a summary that was sent, a message after it and the same total; one order per draft
  (`storefront_orders.chat_draft_id`, unique). Cash on Delivery only; `sms_code` becomes `call`.
- **The prompt holds nothing that changes by the minute** (the cache); the changing part is the `state`. Inside a run messages
  are only added.
- **Never in a log:** a customer's words, and a database error's message (`nameOf()`).
- **The AI's notes refuse a bot token** (`chat_notes_token`), like the greeting.
- **The privacy policy** is the website's `/privacy` (`apps/website/src/pages/privacy.astro`). A change to what is kept, for
  how long, or which company gets it changes that page and its `UPDATED` too. The address it gives is `CONTACT_EMAIL`
  (`src/data/contact.ts`), which "Talk to us" uses too.

## Telegram button in the shop (step 45, 2026-12-30)

Every design, Classic too. Guide: [docs/step-45-telegram-button.en.md](docs/step-45-telegram-button.en.md) (decisions
T1–T7).

- **Off until the owner ticks it** (`chat_channels.shop_button`, migrations `0134`–`0135`): then the footer and the
  product page link to the bot, as plain links with no script.
- **`publicShop.chats`** is a list (`{ provider, url }`), so 44c adds a provider, never a field. A provider the running
  shop does not know is dropped. `CHAT_PROVIDERS` is in `packages/contracts/src/chat-providers.ts`, with no schema in it.
- **The database hides a dead bot:** `omnivo_public` reads six named columns of `chat_channels` (never the token), only of
  a ticked, connected bot whose problem is not `rejected` or `webhook_taken`. Select columns by name there: `select()` is
  refused.
- **A new design** draws `shopChats()` (`apps/shop/src/lib/shop-chats.ts`) in its footer and on its product page.
- **"Check connection" saves the bot's name again** (no version change), because the link is made from the username.
- **Tests:** shop `e2e/chat-button.e2e.ts` in the Playwright projects `chat-button` (Classic, port 4338) and
  `chat-button-bento-phone` (4339), by the mock's `SHOP_MOCK_CHATS=on`. The demo's shop is a mock, so the button is first
  seen on production.

## Sharing a product (since 2026-12-13)

Every design, Classic too. The product page gives its layout `share` (`productShare()` in
`apps/shop/src/lib/product-share.ts`), and each design's layout draws `components/ShareTags.astro` in its `<head>`: a new
design's layout must too. `og:url` is the page's own address, never the canonical (with size chips that is the first
size), always https outside localhost, and keeps `add=1` only, because Facebook may open `og:url` in place of the posted
address. `/p/<slug>?add=1` (`lib/add-from-link.ts`) puts the listing in the cart once when it is in stock, then drops `add`
from the address and keeps `history.state` (Bento's router needs it). Tests: `e2e/share.e2e.ts`, `e2e/bento/share.e2e.ts`.
Still to check on a live shop: Facebook's Sharing Debugger with our WebP photos, whether a square photo cut to 1.91:1 looks
bad (then the image job adds a 1200 × 630 `share.jpg`), and that Cloudflare lets `facebookexternalhit` through. A changed
preview needs "Scrape again" in the Debugger.

## Shop and website favicons (2026-12-20)

Without a favicon Google shows a grey globe next to a result. Every design, Classic too.

- **The image job makes a square `icon.png`** (192 × 192, the whole picture fitted inside on a clear background,
  `shopIconKey()` in `apps/api/src/storefront/media.ts`) for every shop picture, beside the three WebP files.
  `publicShop.icon` is the logo's icon, or `null` without a logo (default `null`).
- **Logos older than the icons** get theirs when the worker starts (`storefront/logo-icons.ts`, run from `JobRunner`): one
  HEAD per logo, the icon made as `omnivo_app` when missing. Migration `0121` lets `omnivo_worker` read only
  `tenant_id` and `logo_image_id` of shops with a logo. Never an outbox event for this: the old worker runs during the
  migration, and its relay would mark a type it does not know as published without queuing it.
- **The shop:** each design's layout draws `components/FaviconTags.astro` (a new design's layout must too): the logo's
  icon as `/favicon.png?v=<picture id>`, else `/favicon.svg?c=<colors>` (`pages/favicon.svg.ts`, the Omnivo mark on a
  tile in the shop's own two colors, `lib/favicon.ts`). Both are on the shop's own host, never the file storage's
  (since 2026-12-21: that host answers `noindex` and a missing file there was Google's globe). `pages/favicon.png.ts`
  reads the icon (`server/favicon-file.ts`: 3 s, `image/png` only, at most 100 KB) and sends it (200, a day of cache,
  no `X-Robots-Tag`), or answers 302 to the mark for 5 minutes. `/favicon.ico` answers 302 to whichever it is. The
  no-shop page has none.
- **The website:** `apps/website/public/` (`favicon.svg`, `favicon-192.png`, `apple-touch-icon.png`, the app's mark),
  linked from every page's `<head>`; `/favicon.ico` answers 301 to the PNG.
- Google takes days to weeks to show a new favicon; "Request indexing" of the home page in Search Console speeds it up.

## New shop order emails (step 37, 2026-12-20)

Guide: [docs/step-37-shop-order-emails.en.md](docs/step-37-shop-order-emails.en.md) (decisions M1–M4).

- **One email per new order** to the people whose bell rings: the owners and every member with `storefront.order.read`
  (M1), each in their own language. It names no shopper (M4): the number, the total, the items, the zone, the payment
  and a button to the order page.
- **Sent once:** `notify()` returns whether it added the bell row, and `ring()` (`order-confirmed.handler.ts`) emits
  `storefront.order_email` (the `email` queue) only when a row was new. `ShopOrderEmailHandler`
  (`storefront/orders/order-email.handler.ts`, template `mail/shop-order-email.ts`) reads the order and the people when
  it sends, and sends nothing once the order is no longer `confirmed`.
- **Each member's own choice** (M2): `memberships.shop_order_emails` (migration `0120`, on by default), the routes
  `GET`/`PUT /storefront/order-emails` (`storefrontOrderEmailRoutes`, `storefront.order.read`, the token's own row
  only), and the checkbox on the Shop orders page. Not in `/me`: the device keeps that answer for opening offline.
- **Before production:** Resend's free plan stops at 100 emails a day for everything; move it to a paid plan first.

## Search engines (step 36a, 2026-12-17)

Every design, Classic too. Guide: [docs/step-36-shop-seo.en.md](docs/step-36-shop-seo.en.md) (decisions O1–O8).

- **Only the shop's active own domain is listed (O1).** `isListedHost()` (`apps/shop/src/lib/seo.ts`): not a preview,
  and the request's host is `publicShop.ownDomain`. Anywhere else `/robots.txt` is `Disallow: /` and `/sitemap.xml` is
  404 (the demo, every `*.omnivosoft.com` shop, the mock). A shop on a subdomain is found through an own domain
  (step 29f), never by opening the subdomain.
- **`lib/seo.ts` is the one place** for the addresses search engines see: `siteAddress()` (https outside this machine,
  shared with the share tags), `canonicalAddress()` (the path, no query), `robotsText()` and `sitemapXml()`.
- **The sitemap** asks the API's `GET /public/v1/sitemap` (`shownListings()`, so a hidden listing is never in it;
  newest change first, capped at `SHOP_SITEMAP_MAX`): the home page, `/c/all`, the categories, the shown listings
  (with `variant_chips` one per product, the size every size page names as canonical, by the variants' order) and the
  written text pages.
- **Every page has a canonical** from its layout (the path with no query); a page whose canonical is another page
  passes its own (a Bento size page).
- **A new private page** sets `X-Robots-Tag: noindex` and its path goes into `DISALLOWED` in `seo.ts`. A new browsing
  page needs nothing.
- **Structured data:** every design's layout draws `components/JsonLd.astro` from its `jsonLd` prop (a new design's
  layout must too). Product and breadcrumb on `/p/…`, breadcrumb on a category (not on a search), `OnlineStore` and
  `WebSite` on the home page, built in `lib/structured-data.ts`; the text always goes through `jsonLdText()`, which
  escapes `<`, so a name typed in the ERP never ends the script. No `brand`, no reviews.
- **Tests:** shop `src/lib/seo.spec.ts`, `src/lib/structured-data.spec.ts`, `e2e/seo.e2e.ts`; API the
  `GET /public/v1/sitemap` cases in `storefront/public-storefront.int.spec.ts` and one in
  `storefront/storefront.tenant-leak.int.spec.ts`. **36b (2026-12-23):**
  `storefront_settings.seo_description` (migration `0127`, 1–160, `NULL` = the shop's own sentence), Shop settings'
  "Description for search engines", shown by the home page only and only in the shop's main language
  (`homeDescription()` in `lib/seo.ts`). The form sends `null` for an emptied box, so its schema is `.nullable()`.
  Guide: [docs/step-36b-shop-description.en.md](docs/step-36b-shop-description.en.md).

## Shop search by sound and close words (step 40, 2026-12-22)

Every design, Classic too. Guide: [docs/step-40-shop-fuzzy-search.en.md](docs/step-40-shop-fuzzy-search.en.md)
(decisions Q1–Q9; § 11 is what was built).

- **Two passes.** Pass 1 always runs: the plain text anywhere (as before), or the word's **search key** (a short Latin
  spelling of the sound: `pushti`, `pusti` and `পুষ্টি` are all `pusti`) at the start of a word of the name's key (a key
  under 3 letters only as a whole word). Pass 2 (close words, `levenshtein_less_equal` of `fuzzystrmatch`) runs only
  when pass 1 found nothing, for at most 5 words: none under 4 letters, 1 edit up to 6, 2 from 7. The page answers
  `match: 'exact' | 'similar'`, and a pass 2 cursor carries `'similar'`. The shop then says "Nothing has “dalo”. These
  are close to it." and the suggestions "Close to “dalo”".
- **The key has two twins that must agree:** `shop_search_key()` (migration `0124`, `IMMUTABLE`) fills the stored
  generated column `storefront_listings.search_key` (name and second name; not in the Drizzle schema, like the trigram
  indexes), and `shopSearchKey()` in `packages/contracts/src/shop-search-key.ts` makes the shopper's words, the
  categories' keys and the mock's. `shop-search-key.int.spec.ts` checks every letter of both. **A change to the rules
  is a change to both**, and its migration runs `UPDATE storefront_listings SET name = name` so every stored key is
  made again.
- The ERP's product search and the POS are not changed (Q9). A Banglish word finds a Bangla name, but an English
  name ("Lentil") needs the listing's second name for "ডাল" (its box is Bento only; Q8, not built).

## Bento design (agreed 2026-12-04, built in step 29c)

Sunan Mart's design. The second storefront design, from Option C ("Bento Market") on the design canvas
`https://claude.ai/artifact/987ce282-079a-4bb1-8a5f-9256b1bbd3ca`, adapted to Omnivo's data at
`https://claude.ai/artifact/2kwzxhmYAeLZcWnE6PXcpG`. Option C draws only the home page and the checkout; Bento's list,
product, cart drawer and flow pages are specified (and agreed 2026-12-07, D1–D12 all R) in
[docs/step-29c-bento-pages.en.md](docs/step-29c-bento-pages.en.md), a Markdown spec in place of canvas pictures. The Classic rules that
still apply: HugeIcons Stroke Rounded only, no emoji, every string through `t()` (`shop.*`), money as decimal strings,
text at 4.5:1, `cursor: pointer`, visible focus, `prefers-reduced-motion` turns every animation off.

- **Tokens** (`apps/shop/src/designs/bento/bento.css`, scoped to `:root[data-design='bento']`, reusing Classic's
  variable names so reused components follow): `canvas` `#FBFCFA` (page), `card` `#FFFFFF`, `soft` `#F1F6F2`
  (promise cards, empty states, the checkout's totals), `rule` `#E6EEE8` (card borders, dividers), `field` `#E1EAE3`
  (chip and input borders), `ink` `#0F2419` (text, prices), `body` `#3E5246`, `muted` `#566A5E` (meta, struck-out
  price; Option C's `#6B7C71` is 4.4:1), `sale` `#B4430C` (the discount pill). From the tenant: `brand` (default
  `#0B3B24`: dark fills, selected chips, Add, the footer and the cart bar) and `accent` (default `#2BB24C`: the
  stepper, Checkout, Place order, the progress bar), with Classic's contrast rules. Category **tints** are fixed pairs
  (`green`, `honey`, `amber`, `clay`, `olive`, `date`, `spice`, `mint`, `walnut`, from Option C), used only as the
  rail icon's circle and a card's image box, never behind text; the icon on its tint keeps 3:1 (the proposed pairs,
  all 4.5:1 or more, are in the spec's § 2, to check against Option C's before the tokens are written). A category
  with no tint gets `SHOP_TINTS[index % 9]` by its position. Text on `accent` is always `brand`, never white (white on
  `#2BB24C` is 2.8:1).
- **Type:** `Outfit Variable` (400–900) with `Hind Siliguri` (500, 600) for Bangla, self-hosted; `Caveat` 700 only
  for a collection's subtitle, at 24px or more. Section titles 38px/800, `-1.2px`; the hero tile's headline 64px/900
  (44px on a phone); card name 18px/700 with the second name 14px/500 Hind Siliguri `muted` under it; card price
  22px/800; chips and buttons 15px/600.
- **Shape:** tiles 30px, cards 26px, image boxes 18px, the checkout sheet 28px, promise cards 24px, Add and the
  stepper 16px, chips, search and pills 999px. Content 1320px wide, gutters 32px (16px on a phone).
- **Motion (Option C's, agreed with the client):** cards lift 6px with a soft brand shadow and their photo grows to
  116% with a small turn; tiles lift 5px and their picture turns; a category chip's icon turns and grows on hover;
  the stepper, the cart count and the confirmed tick pop with a short overshoot; the cart bar slides up. All of it is
  off under `prefers-reduced-motion`.
- **Layout:** header (logo, search pill, delivery area, language, saved items, and an
  account button only in a shop with accounts, step 35a), the category rail (chips with icon and tint, second name after the name), the bento grid (4 × 230px
  rows, gap 18px: the hero as a 2 × 2 tile in its panel color with `headline_highlight`, the spotlight 1 × 2, two
  tiles; 2 columns under 1100px, 1 under 640px; a full-picture hero (step 33) is instead a full-width row above the
  grid at its own shape, radius 30px with the tile's 5px lift, and the grid's side then takes the whole width), collection rows (4 cards, arrows, subtitle), "Shop everything" (filter
  chips All, Offer, Organic, Seasonal, In stock, Sort; Load More), the promise strip (4 cards from the design settings,
  else the shop's own facts), a `brand` footer (categories, help pages, address and hotline, a ticked bot's link, payment line), and a
  fixed cart bar at the bottom (count, subtotal, free-delivery progress, Checkout) once the cart has a line.
- **Card:** the image box on the top category's tint with the photo `object-contain` and `mix-blend-mode: multiply`,
  the discount pill (`sale`) top left, badges, the wishlist heart top right (shows on hover, always on touch and when
  saved), name, second name, size chips (the product's listings; the chosen one `brand` bordered on a light fill),
  price with the struck price, then Add (`brand`) that becomes the stepper (`accent`). Out of stock: the photo greyed
  and a disabled "Out of stock".
- **Checkout:** the `/checkout` page drawn as one sheet (not a modal): lines with stepper and delete, Your details
  (name, mobile with `+880`, address), Delivery area (rows like Option C's slot rows), Delivery time (only when the
  shop has slots), Payment (Cash on Delivery, then bKash, Nagad, Card buttons when the shop shows them, else "Pay
  online"), promo pill, totals on `soft`, terms, "Place order ৳…" (`accent`). Cash on Delivery keeps the phone code;
  "We'll call to confirm" is not used.
- **Fast navigation (agreed 2026-12-07, spec § 1):** a click inside a Bento shop never loads a new page. Bento's
  `Layout.astro` has Astro's `<ClientRouter fallback="swap" />` (Classic's too since step 38); the header, the cart bar and the
  cart drawer are `transition:persist` (Bento has no category drawer: the rail takes its place). The script `src/lib/prefetch-intent.ts` (shared with Classic since step 38) prefetches a link
  after the mouse rests on it 60 ms, on `touchstart`, a card on a touch screen after 400 ms on screen (at most 6, never
  with Save-Data or 2G), and the next list page when Load More nears the screen; `astro.config.ts` has `prefetch` on
  with `prefetchAll: false`. No spinner for a page change: the old page stays, and only after 400 ms a 2px `accent`
  line grows at the top. Scripts in Bento: a module script runs once per visit, so it only adds delegated listeners on
  `document`; anything per element is a custom element that cleans up in `disconnectedCallback`; per-page work listens
  to `astro:page-load`; no `is:inline` page logic. Full loads (`data-astro-reload`) only for forms that end on another
  site (the gateway, "Try again", the fake gateway) and the language switch (29d). A size chip swaps with
  `data-astro-history="replace"`. The gallery shows the card's cached `small.webp` under `large.webp`, and the photo
  moves from the card to the gallery (`transition:name="photo-<listing id>"`, 250 ms, none under reduced motion). Back
  to a list keeps its Load More cards (`src/lib/list-memory.ts`, shared with Classic since step 38: `sessionStorage`,
  the last 5 lists, 200 cards each). The shop server's answer
  cache (`answer-cache.ts`, every design) serves a stale answer at once between 30 and 60 seconds and refreshes it in
  the background, so "within a minute" still holds.
- **Load More on a phone (since 2026-12-15):** the list, the search and the home page's "Shop everything" load by
  themselves by Classic's rule (3 times, then a press). The home grid grows in place from the home answer's
  `featuredCursor` (no duplicate cards); a computer keeps its link to `/c/all`. The prefetch skips a button the scroll
  is about to load, and cards that come after the shopper left the list are dropped.
- **The browser keeps a prefetched page (since 2026-12-08, 29c.8):** Astro's prefetch puts the page in the browser's
  HTTP cache and the router's click fetches it again, so without a `Cache-Control` the click went back to the server
  and the prefetch saved nothing. A design with the feature `fast_navigation` (Bento, and Classic since step 38) sends `Cache-Control:
  private, max-age=10` and `Vary: Cookie` on the browsing pages only (`/`, `/c/…` and `/more`, `/search` and `/more`,
  `/p/…`, `/pages/…`; never the checkout, an order, a tracking link, `/track` or a 404), from
  `apps/shop/src/server/browser-cache.ts`, called by the middleware. `max-age=0` is not enough. So an ERP change can
  take up to about 70 seconds to show on a Bento or Classic shop. Tests: the `bento-phone` Playwright project (Pixel 7, every
  Bento test at 390px) and `e2e/bento/navigation.e2e.ts` (no page load on the way, the click's answer from the
  prefetch cache, the cart bar never redrawn, no view-transition motion under reduced motion).
- **Pages (spec § 2–5):** the cart bar is the only way to the cart (no header cart button); its amount and its
  free-delivery bar come from the quote, which gets `freeDeliveryFrom` and `freeDeliveryLeft` (additive, defaults).
  The phone grid is 2 columns. Order numbers use Outfit `tabular-nums`, not Geist Mono. Flow pages sit in the sheet
  (560px forms, 848px orders and text pages) with no rail and no cart bar; the no-shop page stays the shared one.
- **Extras (29d):** the header's right side has the delivery area (from `md`: "Delivery area" or the zone's name, a
  popover of the zones with their charges; once a zone is picked the cart bar says "৳1,320 with delivery" and the
  checkout starts with it), the language button (only with the switch on, the other language named in its own script)
  and a heart link to `/saved` with a count badge. Every card's heart sits top right (`aria-pressed`, "Save …"), the
  badges under it. `/saved` is the list page's grid with an empty state ("Nothing saved yet") and a Retry. The
  checkout's Delivery time lists each day's times as radio rows (a full one disabled, "Full"); the footer says "We
  take" in words (E8). The fake gateway's page shows "Opened from".

## Website / Landing page

কখনো marketing website বা landing page তৈরির দরকার হলে, সেটা plain/static স্ক্রলের
বদলে **3D scroll animation** কেন্দ্রিক (scroll position-এর সাথে sync করা 3D/parallax
মোশন, Awwwards-ঘরানার scroll-triggered ইন্টারঅ্যাকশন) হতে হবে — এটা ডিফল্ট প্রত্যাশা।

- ইমপ্লিমেন্টেশন শুরুর আগে stack confirm করে নিতে হবে: scroll-driven animation-এর
  জন্য GSAP (ScrollTrigger) বা Framer Motion, আর আসল 3D-এর জন্য Three.js /
  React Three Fiber — এগুলোর মধ্যে কোনটা নেওয়া হবে সেটা প্রতিটা landing page শুরুর
  আগে আলাদা করে ঠিক করতে হবে (rule 1 অনুযায়ী guidance আগে, কোড পরে)।
- performance trade-off মাথায় রাখতে হবে — ভারী 3D/scroll effect মোবাইল বা লো-এন্ড
  ডিভাইসে স্লো হতে পারে, তাই lazy-load এবং reduced-motion fallback বিবেচনা করা উচিত।

### Landing page prototypes (2026-11-26)

Three directions for the marketing landing page, built as single-file HTML prototypes
(Three.js r128 from cdnjs, a hand-written scroll smoother, HugeIcons path data inlined).
None is chosen yet. The files open in any browser; the Artifact links are private to the owner.

| # | Direction | File | Artifact |
|---|---|---|---|
| 1 | Tiles: one set of rounded tiles re-forms into the logo, a device, a ledger, a stock rack and a delivery route | [docs/landing-prototypes/01-tiles.html](docs/landing-prototypes/01-tiles.html) | https://claude.ai/artifact/4uoMPcZtTN9iMDJBTzKF4B |
| 2 | Halkhata: a 3D red khata opens and turns its pages (handwriting on the left, Omnivo on the right), then closes onto an Omnivo cover | [docs/landing-prototypes/02-halkhata.html](docs/landing-prototypes/02-halkhata.html) | https://claude.ai/artifact/6ttg7cMYsRoVi8jpYPExeb |
| 3 | Layers: dark, the Overview screen comes apart into 3D layers (outbox, trial balance, POS receipt, the tenant's shop) and snaps back | [docs/landing-prototypes/03-layers.html](docs/landing-prototypes/03-layers.html) | https://claude.ai/artifact/D7BrJfix7cozVZqfvj7pxg |

Names, BIN, phone numbers and "Free for 14 days" in them are placeholders.

**Chosen (2026-11-26): #2 Halkhata**, built as `apps/website` (`@omnivo/website`, port 4341; static Astro until
step 23c, now an Astro Node server in its own image `omnivo-website`). Stack confirmed: plain `three` from npm
plus the prototype's own scroll-to-step code (no GSAP, no R3F). three.js loads with a dynamic import after the text paints, and never with Save-Data; without
WebGL the page drops the book (`html.no-stage`). The book's pages are canvases drawn at a quality the
stage picks from the device pixels a page covers (0.75–1.5 × 1024 × 1426), after the fonts load. The
marketing site alone adds the fonts Atma (handwriting) and Tiro Bangla (the khata's print).
`APP_URL` (read when the server starts, from the stack's `APP_HOST`; not a build argument) is where Sign
in, Start free trial and the workspace form go, and `API_URL` is where the prices come from.
The story has five pages (accounts, stock, dues, POS, online shop); a new one is a pair in
`TURNING_PAGES` (`src/scripts/book/pages.ts`) plus a section in `index.astro`. The pricing section
(`src/components/Pricing.astro`) comes from the API's newest plan release (see "Platform routes and plans");
`src/data/plans.ts` is gone. The prices in the console are still **placeholders**, so the site stays `noindex`
until production's `.env` says `SITE_INDEXABLE=true`. Its buttons go to `/sign-up?plan=<code>`, which the app
ignores until the plan flow (build plan step 24) is built.
