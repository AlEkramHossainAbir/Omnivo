# Omnivo — ধাপে ধাপে বিল্ড প্ল্যান (ERP + E-commerce)

> এই ডকুমেন্ট **কী বানাব, কোন ক্রমে** সেটার উত্তর দেয়।
> **কেন এই আর্কিটেকচার** তার উত্তর আছে [system-design.bn.md](system-design.bn.md)-এ।
> সিদ্ধান্তের রেকর্ড আছে [adr/](adr/)-এ।

---

## ভূমিকা

`docs/system-design.bn.md`-এ পুরো আর্কিটেকচার চূড়ান্ত। এই ডকুমেন্ট সেই ডিজাইনকে একটা এক্সিকিউটেবল ক্রমে সাজায়।

তিনটা বাধ্যবাধকতা যা পুরো প্ল্যানের আকার ঠিক করেছে:

1. **ফ্রন্টএন্ড আর ব্যাকএন্ড সমান্তরালে** — প্রতিটা ফিচার DB → API → UI একসাথে শেষ হবে (উল্লম্ব স্লাইস / vertical slice), লেয়ার-বাই-লেয়ার নয়। তাই প্রতি ধাপ শেষে ব্রাউজারে কিছু একটা **দেখা ও ছোঁয়া যাবে**।
2. **শেখা একটা লক্ষ্য** — তাই প্রতিটা ধাপে "এই ধাপে কী শিখছেন" আলাদা করে লেখা, আর ম্যাজিক কমিয়ে (কম abstraction, বেশি স্পষ্ট কোড) এগোনো হবে।
3. **একজন ডেভেলপার, পার্টটাইম (সপ্তাহে ১৫–২০ ঘণ্টা)** — তাই টাইমলাইন "সপ্তাহ" নয়, **"ধাপ"** ভিত্তিক। প্রতিটা ধাপের পাশে পার্টটাইম হিসাবে আনুমানিক সময় দেওয়া।

**ফলাফল:** ধাপ ০–২১ শেষে একটা বিক্রিযোগ্য MVP ERP (~১০–১২ মাস), ধাপ ২২–২৫-এ বিলিং ও বেটা লঞ্চ (~১৫ মাস), ধাপ ২৬–২৮-এ Storefront + কুরিয়ার (~১৮ মাস)।

---

## ০. আগে তিনটা সিদ্ধান্ত পাকা করা

### ০.১ Auth: **Better Auth (অ্যাপের ভেতরে)** ✅

| | Better Auth (in-app) | Zitadel / Keycloak (আলাদা IdP) |
|---|---|---|
| ইন্ডাস্ট্রি স্ট্যান্ডার্ড? | **প্রোটোকল** স্ট্যান্ডার্ড (JWT, OIDC claim, refresh rotation) নিজে মানতে হবে | **ডিপ্লয়মেন্ট** স্ট্যান্ডার্ড — Enterprise/SOC2-তে এটাই চায় |
| Debug | ✅ সবই নিজের DB, নিজের টেবিল, নিজের লগ | ❌ আরেকটা সিস্টেমের ভেতরে ঢুকে খুঁজতে হয় |
| UX নিয়ন্ত্রণ | ✅ নিজের React লগইন পেজ, বাংলায়, নিজের onboarding flow | ❌ hosted login page, কাস্টমাইজ সীমিত, redirect-ভারী |
| Dev গতি (একা, পার্টটাইম) | ✅ দিনে চালু | ❌ OIDC flow + আরেকটা কন্টেইনার + শেখার খরচ |
| Enterprise SAML SSO | ❌ নেই | ✅ আছে |

**সিদ্ধান্ত: এখন Better Auth, কিন্তু পরে বদলানো যায় এভাবে ডিজাইন করে।** বদলানোর পথ খোলা রাখার তিনটা নিয়ম (এগুলোই আসল কাজ):

- `packages/auth`-এ একটা **facade** থাকবে। অ্যাপের কোনো মডিউল কখনো সরাসরি Better Auth-এর API চিনবে না, শুধু `getSession()`, `getPrincipal()`, `issueTokens()` চিনবে।
- টোকেন হবে **OIDC-সঙ্গতিপূর্ণ JWT**: `sub`, `iss`, `aud`, `exp`, `iat`, `jti` + কাস্টম `tenant_id`, `membership_id`, `roles[]`। ভবিষ্যতে Zitadel একই আকারের টোকেন দিলে API কোড এক লাইনও বদলাবে না।
- **Authorization কখনো IdP-তে রাখা হবে না।** Role, permission, membership থাকবে Omnivo-র নিজের টেবিলে। IdP শুধু "এই মানুষটা কে" বলবে, "সে কী করতে পারে" বলবে না। এটাই সবচেয়ে গুরুত্বপূর্ণ নিয়ম — এটা মানলে IdP বদলানো ২–৩ দিনের কাজ।

**কখন Zitadel-এ যাবেন:** প্রথম Enterprise ক্লায়েন্ট SAML/SCIM চাইলে, অথবা SOC2/ISO অডিটে গেলে। তার আগে না।

### ০.২ লোকাল DB: Docker Compose (Postgres 17) ✅

RLS, আলাদা DB role, PgBouncer, extension — সব নিজে কনফিগার করে শেখা হবে, আর Testcontainers দিয়ে আসল Postgres-এ integration test চলবে। Neon/Supabase-এ superuser না থাকায় RLS role নিয়ে পরীক্ষা সীমিত হয়ে যেত।

### ০.৩ ইন্ডাস্ট্রি: রিটেইল + ফার্মেসি একসাথে ✅

Inventory-র স্কিমায় **শুরু থেকেই** batch/lot/expiry আর serial ধরা থাকবে, কিন্তু প্রতি প্রোডাক্টে একটা ফিল্ড `tracking: 'none' | 'batch' | 'serial'` দিয়ে UI লুকানো থাকবে। রিটেইল টেন্যান্ট `none` দেখবে, ফার্মেসি `batch`।

> ⚠️ এটা ধাপ ১২-তেই যোগ করতে হবে। পরে `stock_movements`-এ batch যোগ করা মানে পুরো ভ্যালুয়েশন লজিক আবার লেখা।

---

## ১. কাজের মূল ছন্দ: উল্লম্ব স্লাইস

প্রতিটা ফিচার (যেমন "প্রোডাক্ট তৈরি") ঠিক এই ৭ ধাপে শেষ হবে:

```
১. packages/contracts-এ Zod schema লিখুন      → CreateProductInput, ProductDto
২. packages/db-এ migration + Drizzle schema   → টেবিল, index (tenant_id দিয়ে শুরু), RLS policy
৩. apps/api-তে repository + service           → business rule, ট্রানজ্যাকশন, outbox
৪. apps/api-তে controller + permission guard  → REST endpoint, OpenAPI auto-doc
৫. `pnpm gen:openapi` চালান                   → openapi.json হালনাগাদ (client-এর টাইপ চুক্তি থেকে নিজেই আসে)
৬. apps/app-এ পেজ + form + list                → TanStack Query + RHF + packages/ui
৭. টেস্ট: unit (rule) + integration (endpoint) + tenant-leak + Playwright (UI)
```

**"রিয়েল-টাইমে দেখা" কীভাবে কাজ করবে:**

- `pnpm dev` একসাথে চালাবে: API (watch mode), ERP app (Vite HMR), worker, Drizzle Studio। এক টার্মিনাল, সব লাইভ।
- ধাপ ৫-এর codegen-এর কারণে ব্যাকএন্ডে ফিল্ড বদলালে **ফ্রন্টএন্ডে সাথে সাথে TypeScript error** দেখাবে। এটাই সমান্তরাল ডেভেলপমেন্টের আসল সেফটি নেট।
- API এখনো না লিখে UI আগে বানাতে চাইলে: **MSW (Mock Service Worker)** + একই Zod schema দিয়ে fake data। পরে আসল API এলে শুধু MSW বন্ধ হবে, UI কোড বদলাবে না।

**প্রতিটা ফিচারের Definition of Done:**

- [ ] `tenant_id` কলাম + RLS policy আছে, index `tenant_id` দিয়ে শুরু
- [ ] টাকা `NUMERIC(19,4)`, কোডে `decimal.js`
- [ ] Permission guard লাগানো
- [ ] `audit()` একই transaction-এ লিখছে, শুধু বদলানো ঘর
- [ ] Tenant-leak টেস্ট পাস (টেন্যান্ট A, টেন্যান্ট B-র ID দিয়ে 404 পায়)
- [ ] মোবাইল viewport-এ কাজ করে (টেবিল → কার্ড)
- [ ] বাংলা + ইংরেজি দুই ভাষায় লেবেল আছে

---

## ২. ধাপে ধাপে রোডম্যাপ

### পর্ব ০ — ভিত্তি (ধাপ ০–৩) · আনুমানিক ৬–৮ সপ্তাহ

#### ধাপ ০: Monorepo ও লোকাল এনভায়রনমেন্ট · ~১ সপ্তাহ

**তৈরি হবে:** `pnpm-workspace.yaml`, `turbo.json`, `packages/config/` (eslint, tsconfig, prettier preset), `apps/api/` (NestJS + Fastify adapter, শুধু `/health`), `apps/app/` (Vite + React, শুধু "Hello"), `infra/docker/docker-compose.yml` (postgres:17, valkey, mailpit, minio)।

**যা দেখবেন:** `pnpm dev` → `localhost:5173`-এ React পেজ, `localhost:3000/health` → `{"status":"ok"}`।
**শিখবেন:** pnpm workspace, Turborepo pipeline, NestJS bootstrap, Docker Compose।

> `dependency-cruiser` বা `eslint-plugin-boundaries` **এখনই** যোগ করুন, পরে না। শুরুতে নিয়ম ফাঁকা থাকুক, কিন্তু কাঠামোটা থাকুক।

#### ধাপ ১: ডাটাবেসের ভিত্তি ও RLS · ~১.৫ সপ্তাহ

**তৈরি হবে:** `packages/db/` — Drizzle config, migration folder, `schema/` (tenants, users, memberships, roles, permissions, role_permissions, audit_logs), একটা `baseColumns()` helper (`id uuidv7, tenant_id, created_at, created_by, updated_at, updated_by, version, deleted_at`), seed script।

**সবচেয়ে গুরুত্বপূর্ণ কাজ:** দুইটা DB role তৈরি —

- `omnivo_app` → NOSUPERUSER, **NOBYPASSRLS** (অ্যাপ এটা দিয়ে কানেক্ট করবে)
- `omnivo_migrator` → migration চালাবে

আর প্রতিটা টেন্যান্ট-টেবিলে `ENABLE` + **`FORCE` ROW LEVEL SECURITY** + policy।

**যা দেখবেন:** `psql`-এ `omnivo_app` হয়ে বসে `SELECT * FROM products;` → শূন্য রো। তারপর `set_config('app.tenant_id', '...', false)` দিলে রো দেখা যাবে। **নিজের চোখে RLS কাজ করতে দেখা** — এই মুহূর্তটা পুরো প্রজেক্টের সবচেয়ে গুরুত্বপূর্ণ শিক্ষা।
**শিখবেন:** Drizzle migration, Postgres RLS, DB role, UUIDv7।

#### ধাপ ২: Tenant context middleware + leak test · ~১ সপ্তাহ

**তৈরি হবে:** `apps/api/src/common/tenant/` — AsyncLocalStorage-ভিত্তিক request context, একটা `withTenant(fn)` helper যা প্রতিটা DB কাজ transaction-এ মুড়ে `set_config('app.tenant_id', $1, true)` চালায় (`true` = transaction-local, PgBouncer-নিরাপদ), আর একটা `TenantGuard`।

**যা দেখবেন:** Testcontainers দিয়ে আসল Postgres তুলে একটা টেস্ট: টেন্যান্ট A-র context-এ টেন্যান্ট B-র রো পড়ার চেষ্টা → শূন্য। **এই টেস্ট ফাইলটাই পরে পুরো `tenant-leak.spec.ts` স্যুটের বীজ।**
**শিখবেন:** AsyncLocalStorage, Nest interceptor/guard, Testcontainers।

> ⚠️ এখানে ভুল করলে পরে সব জায়গায় ছড়াবে। `SET` কখনো ব্যবহার করবেন না, সবসময় `set_config(..., true)`।

#### ধাপ ৩: Auth + RBAC + প্রথম দৃশ্যমান স্ক্রিন · ~২ সপ্তাহ

**ব্যাকএন্ড:** `packages/auth/` facade + Better Auth (email/password, session, refresh rotation)। Signup → tenant তৈরি + membership। `POST /auth/login` টোকেনে `tenant_id` দেবে। `@RequirePermission('core.user.invite')` decorator + Redis-এ permission cache।
**ফ্রন্টএন্ড:** লগইন পেজ, TanStack Router-এ protected route, auth store (Zustand), টোকেন refresh interceptor, tenant switcher (একজন ইউজার একাধিক টেন্যান্টে থাকতে পারে)।

**যা দেখবেন:** 🎉 **সাইনআপ → লগইন → নিজের টেন্যান্টের খালি ড্যাশবোর্ড।** এখান থেকেই অ্যাপটা "আসল" মনে হবে।
**শিখবেন:** JWT lifecycle, refresh rotation, RBAC, httpOnly cookie, CORS।

---

### পর্ব ১ — ডিজাইন সিস্টেম ও কন্ট্র্যাক্ট (ধাপ ৪–৫) · ~৩–৪ সপ্তাহ

> এই দুই ধাপ বিরক্তিকর মনে হবে, কিন্তু **বাকি ২৩টা ধাপের গতি এখানেই ঠিক হবে**। তাড়াহুড়ো করবেন না।

#### ধাপ ৪: `packages/ui` — শেয়ার্ড ডিজাইন সিস্টেম · ~২ সপ্তাহ

Tailwind preset + design token, shadcn/ui বেস কম্পোনেন্ট, বাংলা ফন্ট (Hind Siliguri, subset করা), `packages/i18n` (bn/en), `AppShell` (ডেস্কটপে সাইডবার / মোবাইলে বটম ট্যাব), **`DataTable`** (TanStack Table + Virtual, মোবাইলে অটো কার্ড-ভিউ), **`FormField`** (RHF + Zod), `MoneyInput` (decimal.js), `DatePicker`, `PageHeader`, `EmptyState`।

**যা দেখবেন:** একটা `/kitchen-sink` রুটে সব কম্পোনেন্ট, ডেস্কটপ ও মোবাইল দুই সাইজে।
**শিখবেন:** ডিজাইন টোকেন, virtualization, responsive টেবিল প্যাটার্ন, i18n।

> ERP মানে ৮০% ফর্ম আর টেবিল। এই দুটো এখানে ভালো বানালে পরের প্রতিটা স্ক্রিন কয়েক ঘণ্টার কাজ হয়ে যাবে।

#### ধাপ ৫: কন্ট্র্যাক্ট ও codegen পাইপলাইন · ~১ সপ্তাহ

`packages/contracts/` — Zod schema (একই schema সার্ভারে validation, ক্লায়েন্টে form validation)। Zod route রেজিস্ট্রি (টাইপ সরাসরি Zod থেকে, codegen নেই) + রেজিস্ট্রি থেকে OpenAPI 3.1 + TanStack Query hooks। সাথে ঠিক হবে: error envelope ফরম্যাট, **keyset pagination** কনভেনশন, MSW mock setup।

**যা দেখবেন:** contracts-এ একটা ফিল্ডের নাম বদলান → সাথে সাথে API আর ফ্রন্টএন্ডে লাল দাগ; `pnpm gen:openapi` → স্পেকের diff। **এটাই parallel dev-এর ইঞ্জিন।**
**শিখবেন:** OpenAPI, code generation, contract-first ডেভেলপমেন্ট।

---

### পর্ব ২ — Core Platform (ধাপ ৬–৮) · ~৫–৬ সপ্তাহ

| ধাপ | কাজ | ব্যাকএন্ড | ফ্রন্টএন্ড | সময় |
|---|---|---|---|---|
| **৬** | সেটিংস ও ভিত্তি | tenant settings (currency, fiscal year, timezone, ভাষা), **numbering series** (`INV-2026-0001`), branches/locations, **audit()** (বদলের সাথে একই transaction-এ, request-এর id/IP নিজে থেকে), attachments (MinIO presigned URL) | Settings পেজ, ব্রাঞ্চ CRUD, Audit log viewer (কে কখন কী বদলাল), ইউজারের ভাষা/থিম, Playwright e2e (MSW) | ~২ সপ্তাহ |
| **৭** | ইউজার ও রোল | invite flow (ইমেইল, Mailpit), কাস্টম রোল, permission matrix API, owner = system role, escalation বন্ধ, বাদ পড়া সদস্য সাথে সাথে 401 | টিমের পেজ, ইনভাইট মডাল, join পেজ, **permission matrix গ্রিড** (চেকবক্সের ছক) | ~১.৫ সপ্তাহ |
| **৮** | Queue, Worker, Outbox | apps/api-র দ্বিতীয় entrypoint (`worker.ts`), BullMQ (`email`, `jobs`), transactional outbox + relay (SKIP LOCKED, `omnivo_worker`), idempotent provisioning job (industry template), welcome ও invitation ইমেইল worker থেকে, notifications | Onboarding wizard (ব্যবসার ধরন → কোম্পানির তথ্য → টিম), notification bell, job status (sending/provisioning) | ~২ সপ্তাহ |

**ধাপ ৮-এ যা দেখবেন:** সাইনআপ করলে background-এ chart of accounts + রোল + সেটিংস seed হয়ে যাবে, Mailpit-এ welcome ইমেইল আসবে। **প্রথম async আর্কিটেকচার চোখে দেখা।**
**শিখবেন:** BullMQ, transactional outbox, idempotency, background worker।

---

### পর্ব ৩ — Accounting Core (ধাপ ৯–১১) · ~৬–৭ সপ্তাহ · **ERP-এর হৃদয়**

> ⚠️ এই পর্ব শুরুর আগে একজন **অ্যাকাউন্ট্যান্টের সাথে ২–৩টা সেশন করুন**। সিস্টেম ডিজাইনের ১৮ নম্বর ভুলের তালিকায় এটাই ১০ নম্বর। নিজে যা বুঝেছেন তা দিয়ে journal লিখলে ৬ মাস পরে সব ভাঙবে।

#### ধাপ ৯: Chart of Accounts · ~১.৫ সপ্তাহ

`ledger_accounts` টেবিল (tree, type: asset/liability/equity/income/expense, parent FK-এ type — DB নিজেই টাইপ মেলায়), ছয় ইন্ডাস্ট্রির **template** (একটা standard chart + ইন্ডাস্ট্রির অংশ), ১০টা system account (`purpose`), পুরনো workspace-এর জন্য migration থেকে outbox job। Opening balance ধাপ ১০-এ, প্রথম journal entry হিসেবে।
**দেখবেন:** গাছের মতো অ্যাকাউন্ট ট্রি UI, নতুন অ্যাকাউন্ট যোগ করা।

#### ধাপ ১০: Double-Entry Journal · ~৩ সপ্তাহ · **সবচেয়ে সতর্ক ধাপ**

`journal_entries` + `journal_lines`, draft → posted (`accounting.journal.create` / `.post`, আলাদা রোল = maker-checker), DB-তে deferred constraint trigger দিয়ে `SUM(debit) = SUM(credit)`, posted entry ও তার লাইন trigger দিয়ে frozen — শুধু reversal, lock date (একটা তারিখ পর্যন্ত বই বন্ধ), ওপেনিং ব্যালান্সের পাতা, লাইনে ঐচ্ছিক ব্রাঞ্চ, `PostingService.postNew()` পরের সব মডিউলের জন্য।

`postJournal()` একটা internal service হবে যেটা পরে Sales/Inventory/Purchase সবাই ডাকবে — **এটাই সব মডিউলের মিলনস্থল**, তাই API ডিজাইনে সময় দিন।

**দেখবেন:** ম্যানুয়াল journal entry ফর্ম (লাইন যোগ, debit/credit না মিললে সেভ বন্ধ), ledger ভিউ, reversal বাটন।

#### ধাপ ১১: Financial Statements · ~২ সপ্তাহ

Trial Balance, P&L, Balance Sheet (কাঁচা SQL-এ, API আর worker একই query), ধাপ ১০-এর `postNew()` দিয়ে বছর শেষের ক্লোজিং এন্ট্রি + lock date (ক্রমে ক্লোজ, উল্টো ক্রমে reopen), Excel/PDF এক্সপোর্ট worker-এ (S3 + বেল), আলাদা permission `accounting.report.read`। Cash flow পরে।
**দেখবেন:** আসল ট্রায়াল ব্যালেন্স যেখানে দুই পাশ মেলে। 🎉
**শিখবেন:** ডাবল-এন্ট্রি হিসাব, immutable document, state machine, আর্থিক রিপোর্টের SQL।

---

### পর্ব ৪ — Inventory (ধাপ ১২–১৪) · ~৫–৬ সপ্তাহ

#### ধাপ ১২: প্রোডাক্ট · ~২ সপ্তাহ

`products`, `product_variants` (সাইজ/রং), `uoms` + কনভার্শন (কার্টন→পিস), ক্যাটাগরি, বারকোড, `custom_fields JSONB`, **`tracking: none | batch | serial`** (ধাপ ০.৩-এর সিদ্ধান্ত), `batches` টেবিল (lot no, expiry) ও `serials` টেবিল — স্কিমা এখনই, UI পরে।
**দেখবেন:** প্রোডাক্ট লিস্ট (virtualized, ১০,০০০ রো মসৃণ), ভ্যারিয়েন্ট সহ ফর্ম, CSV import।

#### ধাপ ১৩: স্টক লেজার · ~২ সপ্তাহ

`warehouses` (ব্রাঞ্চের অধীনে), **`stock_movements` (append-only — trigger UPDATE/DELETE আটকায়)**,
`stock_balances` (trigger দিয়ে রাখা, কোড লেখে না), adjustment (opening stock সহ, draft → posted, `ADJ-…`),
দুই ধাপের transfer (in transit, ঘাটতি থাকে), batch + expiry + FEFO, serial number, reorder level + বেলের alert,
workspace সেটিং "negative stock" (ডিফল্ট বন্ধ)। `StockPostingService.post()` — স্টকে ঢোকার একমাত্র পথ।

> ⚠️ সিস্টেম ডিজাইনের ৬ নম্বর ভুল: **কখনো `products.quantity` কলাম রাখবেন না।** স্টক = সব মুভমেন্টের যোগফল। এটা অফলাইন sync-এর জন্যও অপরিহার্য।

**দেখবেন:** স্টক রিপোর্ট; stock adjustment করলে লেজারে নতুন লাইন যোগ হয়, পুরনো লাইন অপরিবর্তিত থাকে।

#### ধাপ ১৪: Valuation + প্রথম মডিউল-ইন্টিগ্রেশন · ~২ সপ্তাহ

Weighted Average (পুরো কোম্পানিতে প্রতি আইটেমের একটা গড় খরচ; FIFO পরে), প্রতিটা স্টক মুভমেন্টের মূল্য
(`stock_movements.value`, `stock_values` trigger দিয়ে রাখা), আর প্রতিটা স্টক ডকুমেন্টের **নিজের journal entry**
(`StockBooksService` → ধাপ ১০-এর `PostingService.postNew()`, একই transaction-এ)। Settings → Inventory-তে
স্টকের অ্যাকাউন্ট, দুই ব্রাঞ্চের মধ্যে transfer "Goods in transit" দিয়ে, "Revalue stock" ডকুমেন্ট (`REV-…`),
`inventory.stock.value` / `inventory.stock.revalue` permission।
**দেখবেন:** স্টক রিসিভ করলেন → Balance Sheet-এ Inventory-র অঙ্ক নিজে থেকে বাড়ল। **প্রথমবার দুই মডিউল একসাথে কথা বলল।** 🎉
**শিখবেন:** append-only ledger, inventory valuation, মডিউল-বাউন্ডারি পেরিয়ে service call।

---

### পর্ব ৫ — Sales ও Purchase (ধাপ ১৫–১৭) · ~৭–৮ সপ্তাহ

| ধাপ | কাজ | মূল বিষয় | সময় |
|---|---|---|---|
| **১৫** | Sales | customers, price list, **Quotation → Sales Order → Delivery → Invoice → Payment**, credit limit, return/credit note। লাইন আইটেমে প্রোডাক্টের নাম-দাম-ট্যাক্স **snapshot** করে রাখা | ~৩.৫ সপ্তাহ |
| **১৬** | ডকুমেন্ট আউটপুট | Invoice PDF (worker-এ, বাংলা ফন্ট সহ), R2/MinIO-তে সেভ, ইমেইল, WhatsApp শেয়ার লিংক, "কথায় টাকা" (বাংলা + ইংরেজি) | ~১.৫ সপ্তাহ |
| **১৭** | Purchase | suppliers, **Requisition → PO → Goods Receipt → Bill → Payment**, purchase return/debit note, কনফিগারযোগ্য approval workflow | ~৩ সপ্তাহ |

#### ধাপ ১৫: Sales — চারটা গাইডে

**১৫a (customers, price lists, VAT):** একটা `parties` টেবিল (`is_customer` / `is_supplier`), কাস্টমার গ্রুপ, একাধিক
ঠিকানা, payment terms, credit limit (চেক ১৫c-তে); AR একটাই control account, প্রতিটা AR লাইনে `party_id` — কাস্টমারের
balance ও statement সেখান থেকে; opening balances পেজে AR কাস্টমার ধরে ভাগ; VAT rates টেবিল (standard, reduced,
zero-rated, exempt; একটা default), workspace সেটিং "prices include VAT"; নামসহ price list (variant + unit ধরে দাম)।
**১৫b (quotation → order → delivery):** quotation (QT, save করলেই নম্বর; open/accepted/declined, মেয়াদ পেরোলে
"Expired" — পেজ নিজে হিসাব করে), sales order (confirm করলে SO নম্বর; delivered/closed/cancelled), delivery challan
(DC, post করলে স্টক বের হয়, একটা order কয়েক challan-এ; batch/serial, FEFO)। Delivery post করলেই moving average
cost-এ Dr Cost of goods sold / Cr Inventory; স্টক hold হয় না, স্টক পেজে "On order"। লাইনের হিসাব (discount, তারপর
VAT, লাইন ধরে paisa-তে round) contracts-এ, form-API-mock একই function; price lookup: কাস্টমারের price list → প্রোডাক্টের
দাম। প্রিন্ট নেই (১৫c বা পরে)।
**১৫c (invoice → money receipt → credit limit):** invoice (post করলে INV নম্বর; এক কাস্টমারের এক বা একাধিক posted
challan বিল করে — challan-এর প্রতিটা লাইন পুরোটা, একবারই; order-এর service লাইন সরাসরি; নিজের goods লাইন থাকলে
invoice নিজেই একটা challan post করে, তাই COGS একবারই)। Post করলে Dr AR (কাস্টমার) / Cr Sales / Cr VAT payable।
Unpaid / Partly paid / Paid, due date পেরোলে Overdue। Money receipt (MR, save করলেই নম্বর ও entry; Dr টাকার
account / Cr AR), পুরনো invoice আগে (FIFO) ধরা হয়, বাকিটা advance; ভুল বা চেক ফেরত হলে বাতিল (reversal)।
Credit limit order confirm ও invoice post-এ চেক, `sales.credit.override` থাকলে এগিয়ে যাওয়া যায় (audit log)।
Chart of accounts-এ "Holds money"। কোটেশন, order, challan, invoice, receipt — এক A4 প্রিন্ট লেআউট (ব্রাউজারের
Print / Save as PDF, offline)। Mushak 6.3 পরে।
**১৫d (return → credit note → refund):** sales return (post করলে SR নম্বর; posted challan-এর লাইন থেকে — একই batch
ও serial, challan যে cost-এ বেরিয়েছিল সেই cost-এ — অথবা Omnivo-র আগের বিক্রির জন্য আলাদা লাইন, সেদিনের average
cost-এ; সব মাল এক warehouse-এ ফেরে, যেমন "Damage and expiry")। Post করলে Dr Inventory / Cr COGS। Bill হওয়ার
আগে ফেরত এলে order-এর delivered কমে, invoice বাকিটুকু bill করে। Credit note (CN, সবসময় একটা posted invoice-এর;
সেই invoice-এর VAT rate-এ): Dr Sales returns (setting; না থাকলে Sales) / Dr VAT payable / Cr AR (কাস্টমার);
আগে নিজের invoice-এ বসে, বাকিটা advance। "Credit whole invoice" এক ক্লিকে draft। Invoice-এ Credited / Partly
credited। ৬ মাসের পুরনো invoice-এ শুধু সতর্কবার্তা। Refund (RF, receipt বা credit note-এর বাকি টাকা থেকে; Dr AR /
Cr টাকার account; ভুল হলে void)। Settings → Sales accounts। Return, credit note, refund প্রিন্ট। Mushak 6.7 পরে।

#### ধাপ ১৬: ডকুমেন্ট আউটপুট

চারটা ডকুমেন্ট বাইরে যায় — quotation, invoice, money receipt, credit note (order, challan, return, refund শুধু
browser print)। **PDF:** worker-এ pdfkit; API পেজের model (সব শব্দ ও সংখ্যা, ভাষাসহ) বানায়, worker শুধু আঁকে।
বাংলা ফন্ট Hind Siliguri (fontkit Noto-র ন্দ্র ভাঙে)। প্রথম দরকারে বানায়, MinIO/R2-তে রাখে; ডকুমেন্ট বদলালে
(যেমন invoice paid হলে) নতুন fingerprint, নতুন ফাইল। **ইমেইল:** dialog (To, CC ≤৫, subject, message), PDF
attachment, From "Company via Omnivo", reply-to কোম্পানির ইমেইল; ডকুমেন্টে ইমেইলের ইতিহাস; ব্যর্থ হলে bell।
**WhatsApp:** token লিংক `/d/<token>` (login ছাড়া, ৩০ দিন, বন্ধ করা যায়, DB-তে শুধু hash), `wa.me` মেসেজ
সহ; public পেজে নম্বর, তারিখ, মোট, বাকি, PDF ডাউনলোড। **কাস্টমারের document language** (English/বাংলা),
পাঠানোর সময় বদলানো যায়। **কথায় টাকা** (লাখ/কোটি, বাংলা ও ইংরেজি) invoice, receipt, credit note, refund-এ — PDF
ও প্রিন্টে। পাঠাতে ডকুমেন্টের manage permission, ডাউনলোডে কিছু লাগে না। Mushak 6.3/6.7 পরে।

#### ধাপ ১৭: Purchase — চারটা গাইডে

**১৭a (suppliers, payable, requisition, approval):** supplier একই `parties` টেবিলে (`is_supplier`), নিজের কোড
সিরিজ (`S-00001`), supplier group, নিজের payment terms, সর্বোচ্চ ৫টা bank account (bank, branch, account name,
number, routing number)। একই party দুই দিকেই হতে পারে ("Make supplier too" / "Make customer too"); এক দিক
delete করলে শুধু সেই দিক যায়। AP-ও per party: প্রতিটা payable লাইনে supplier, balance ও statement সেখান থেকে
(`purchase.supplier.balance` থাকলে); opening balances-এ AP supplier ধরে ভাগ। Requisition (PR, save করলেই নম্বর;
warehouse, needed-by, লাইনে estimated cost — average cost থেকে, বদলানো যায়; draft → pending → approved,
cancelled)। **Approval:** প্রতি ডকুমেন্ট ধরনের জন্য সর্বোচ্চ ৫টা level (amount থেকে, একটা role); submit করলে
যে level-গুলো লাগে সেগুলো ডকুমেন্টে কপি হয়, একটার পর একটা; নিজের ডকুমেন্ট নিজে approve নয় (Owner-এর নিজেরটা
সাথে সাথে approved, Owner যেকোনো level approve করতে পারে); reject-এ comment লাগে, draft-এ ফেরে; approved
ডকুমেন্ট lock, Reopen করলে নতুন round; ইতিহাস কখনো মোছে না। Bell, audit log, "Approvals" পেজে আমার জন্য
অপেক্ষমাণ তালিকা ও count।
**১৭b (purchase order, goods receipt):** approved requisition-এর লাইন থেকে PO, লাইন ধরে (এক requisition কয়েক
supplier-এর PO-তে ভাগ হয়, কয়েকটা requisition এক PO-তে; requisition-এ Partly ordered / Ordered, আর Close)। PO-র
লাইন sales লাইনের মতো (price, discount % বা ৳, VAT rate, "prices include VAT"); শুরুর দাম শেষ কেনা দাম (এই
supplier-এর, না হলে যেকারো, না হলে average cost); শুধু BDT। প্রথম submit-এ নম্বর (PO), approval ১৭a-র engine-এ,
VAT-সহ total ধরে; approved হলে lock, goods আসার আগে Reopen, পরে শুধু Close। PDF (দুই ভাষা), email, WhatsApp link।
**Goods receipt (GRN)** শুধু approved PO থেকে: লাইনে accepted ও rejected (কারণসহ), lot/expiry/serial, supplier
challan, vehicle; "Receive over the order" % (company setting, default 0) পর্যন্ত বেশি নেওয়া যায়। Post করলে
accepted মাল PO-র VAT ছাড়া net দামে stock-এ (moving average), entry Dr Inventory / Cr Goods received not billed
(2115, stock account `received_not_billed`, warehouse-এর branch-এ)। PO: Partly received → Received, বা Close; Late
pill; stock ও reorder-এ Incoming।
**১৭c (supplier bill, supplier payment):** bill supplier-এর নিজের bill থেকে টাইপ করা: তাদের bill নম্বর (দরকারি,
একই supplier-এ একবারই), Mushak 6.3 নম্বর ও তারিখ (ঐচ্ছিক), due date PO-র বা supplier-এর terms থেকে। bill-এর লাইন
চার রকম: posted goods receipt-এর পুরো লাইন (শুরুর দাম PO-র), PO-র service লাইন (expense account, Settings-এর
"Purchased services" থেকে শুরু), PO ছাড়া নিজের লাইন (direct bill: নিজের goods receipt বানায়), আর product ছাড়া
expense (ভাড়া, বিদ্যুৎ, মেরামত)। প্রথম submit-এ নম্বর (BILL), ১৭a-র approval; শেষ approval-ই post করে, level না
থাকলে "Post" সাথে সাথে। Post করলে Dr Goods received not billed (receipt-এর branch-এ) / Dr expense / Dr VAT input
/ Cr Accounts payable; PO-র দামের সাথে পার্থক্য "Purchase price difference"-এ (5180, না থাকলে COGS), লাইন ধরে
দেখানো। **Supplier payment (PV):** cheque, transfer, bKash বা cash, supplier-এর bank account-এ; bill-এ লাগানো
(পুরনোটা আগে), বাকিটা advance (PO-র নাম দেওয়া যায়); approval, শেষটা post করে; posted payment আবার apply বা void
করা যায়; browser-এ voucher print। Goods receipt-এ Not billed / Partly billed / Billed; PO-তে billed পরিমাণ,
bill আর advance।
**১৭d (purchase return, debit note, supplier refund):** **Purchase return (PRN)** — goods receipt থেকে (একই lot ও
serial, receipt-এর দামে) বা নিজের লাইন (Omnivo-র আগের মাল, সেদিনের average cost-এ); Dr Goods received not billed
/ Cr Inventory। bill-এর আগে ফেরত দিলে bill শুধু রাখা মালের bill করে, আর PO-র received কমে (Received → Partly
received), supplier একই PO-তে আবার পাঠাতে পারে। **Debit note (DN)** — একটা posted bill থেকে টাকা কমায় (ফেরত মাল বা
দামের ছাড়), bill-এর VAT rate-এ: Dr Accounts payable / Cr Goods received not billed / Cr Purchase price difference /
Cr VAT input; আগে নিজের bill-এ লাগে, বাকিটা supplier-এর কাছে পাওনা, পরের bill-এ লাগানো যায়। "Debit whole bill" এক
ক্লিকে পুরো draft; bill ছাড়া debit note Omnivo-র আগের মালের জন্য; supplier-এর credit note (Mushak 6.7) নম্বর ও
তারিখ ঐচ্ছিক। approval নেই, Draft → Post। **Supplier refund (SRF)** — debit note-এর বা payment-এর advance-এর টাকা
supplier ফেরত দিলে: Dr Cash/Bank / Cr Accounts payable; ভুল হলে void। তিনটাই browser-এ print। Goods receipt-এ
Partly returned / Returned, bill-এ Partly debited / Debited।

**দেখবেন:** একটা ইনভয়েস কাটলেন → স্টক কমল → AR বাড়ল → P&L-এ বিক্রি দেখাল → PDF ডাউনলোড হলো। **এখানেই ERP-টা সত্যিকারের ERP হয়ে গেল।** 🎉

---

### পর্ব ৬ — POS + অফলাইন (ধাপ ১৮–২০) · ~৮–১০ সপ্তাহ · **সবচেয়ে কঠিন পর্ব**

> এটা একদম আলাদা করে নিন। একইসাথে নতুন ফিচার আর sync engine — দুটো করবেন না।

#### ধাপ ১৮: `packages/sync` — সিঙ্ক ইঞ্জিন · ~৪ সপ্তাহ

**তিনটা গাইডে:** ১৮a pull, ১৮b push + conflict + sync status, ১৮c device list + revoke + সময়ের সীমা।

- **Pull (১৮a):** `sync_changes` change log (trigger) + `xid8` watermark cursor, `GET /sync/pull` (পুরো বা শুধু
  পরিবর্তন, পাতায় পাতায়), `POST /sync/devices` (ব্রাউজার = device, একটা ব্রাঞ্চে)। "POS-ready" ডেটা Dexie-তে;
  products ও customers পাতা, customer box আর "Add items" সবসময় device থেকে পড়ে, অনলাইন বা অফলাইন। balance
  সার্ভার থেকে, শুধু স্ক্রিনের সারিগুলোর।
- **Push (১৮b):** Dexie-তে `outbox`, তিনটা command: কাস্টমার তৈরি, কাস্টমার বদল (field-level merge, ঠিকানা id
  ধরে, ক্রেডিট লিমিট/terms/price list/group = server-wins + নোটিস), sales order draft। `POST /sync/push`,
  `sync_commands`-এ উত্তর রেখে idempotent। অনলাইনে ফর্ম আগের মতো API-তে যায়; অফলাইনে "Save on this device"।
  সাইডবারে online/offline + অপেক্ষায় থাকা পরিবর্তনের সংখ্যা, Sync পাতা (retry, discard, edit, Sync now)।
- **Devices (১৮c):** My devices (account menu, সবার) আর Workspace → Devices (`core.device.manage`): নাম বদল,
  revoke (সিঙ্ক বন্ধ + sign-in শেষ + কপি মুছে ফেলা; আবার sign-in = নতুন device), ব্রাঞ্চ বদল শুধু ওই ডিভাইস থেকে,
  outbox খালি থাকলে। সদস্য সরালে তার device revoke; device থাকা ব্রাঞ্চ archive হয় না। ২৪ ঘণ্টা পরে সতর্কবার্তা,
  ৭ দিন পরে অফলাইনে নতুন কাজ বন্ধ।

**দেখবেন:** DevTools-এ নেটওয়ার্ক "Offline" করে প্রোডাক্ট লিস্ট দেখা, একটা কাজ করা, তারপর অনলাইন করলে সার্ভারে পৌঁছানো।

#### ধাপ ১৯: PWA শেল · ~১.৫ সপ্তাহ

**দুটো গাইডে:** ১৯a service worker + অফলাইনে খোলা, ১৯b এনক্রিপশন + PIN।

- **Service worker (১৯a):** `vite-plugin-pwa` (injectManifest) + নিজের `sw/sw.ts` (Workbox), সব JS/CSS/woff2
  precache, manifest আর আইকন, update notice (ক্লিকে reload), Install app (Chrome-এর prompt, Safari-তে নির্দেশনা),
  `persist()` + Sync পাতায় স্টোরেজ কার্ড, আইকনে অপেক্ষার সংখ্যা। নেট ছাড়া reload শেষ ব্যবহারকারীর কপি খোলে;
  অফলাইনে sign-out সঙ্গে সঙ্গে, সার্ভার পরে জানে। worker-এর নিজের e2e (`pnpm test:e2e:pwa`)।
- **এনক্রিপশন + PIN (১৯b):** ডিভাইসের কপির প্রতিটা সারি AES-GCM-এ (Web Crypto), data key সার্ভারের device key
  (`devices.secret`, `GET /sync/devices/:id/key`) আর PIN (PBKDF2) দুটো দিয়েই খোলে। ডিভাইস সেট-আপের পরে PIN চাওয়া
  ("Not now" সহ), Sync পাতায় Device PIN কার্ড, অফলাইন reload-এ আর "Lock now"-এর পরে lock screen, ৫ বার ভুল হলে
  অফলাইনে খোলা বন্ধ, "Forgot PIN?" = password দিয়ে sign-in। Dexie version 3: পুরনো কপি মুছে আবার pull, outbox
  থেকে যায়।

#### ধাপ ২০: POS স্ক্রিন · ~৩ সপ্তাহ

দ্রুত বিক্রি স্ক্রিন (বারকোড স্ক্যান, কীবোর্ড শর্টকাট — মাউস ছাড়া পুরো বিক্রি), split payment (ক্যাশ/কার্ড/bKash/Nagad), hold/resume বিল, রিটার্ন, শিফট open/close ও ক্যাশ কাউন্ট, **থার্মাল প্রিন্ট (৫৮/৮০mm)**, **ডিভাইস-ভিত্তিক নম্বর সিরিজ** (`POS1-000123`), negative stock সেটিং।

- **বিক্রি (২০a):** register (কাউন্টার: warehouse, প্রতি পেমেন্ট মেথডের account, সর্বোচ্চ ছাড় %, কাগজ ৫৮/৮০ mm,
  footer); একটা ডিভাইস একটা register ধরে রাখে আর নিজেই নম্বর দেয় (`POS1-000123`), sign-out-এ ছেড়ে দেয়। `/pos`
  স্ক্রিন (shell ছাড়া, বারকোড, শর্টকাট), walk-in বা কাস্টমার, পুরো টাকা তখনই (ক্যাশ/কার্ড/bKash/Nagad, split,
  ভাংতি), `pos_sale.create` সবসময় outbox দিয়ে; সার্ভারে নিজস্ব `pos_sales` ডকুমেন্ট, একটা journal entry আর স্টক,
  স্টকের জন্য কখনো refuse না ("Sold short" + bell)। ব্রাউজার প্রিন্টে থার্মাল রিসিট। POS sales তালিকা, Settings →
  POS registers।
- **শিফট (২০b):** শিফট খোলা থাকলেই বিক্রি; open আর close দুটোতেই drawer গোনা (নোট বা মোট, blind), পার্থক্য
  register-এর over/short account-এ নিজে থেকে post, সীমার বেশি হলে managers-কে bell। কারণসহ pay in/out (Settings
  → POS cash reasons, কারণের account-এ), hold/resume বিল (F8/F9, শুধু ডিভাইসে), register-এর idle lock (PIN), sign-out
  আগে শিফট close। Sales → POS shifts (তালিকা, শিফটের পাতা, close without a count)।
- **রিটার্ন (২০c):** রিসিট নম্বর দিয়ে ফেরত (F6), অফলাইনেও; যতটা বিক্রি হয়েছিল তার বেশি না, বিক্রির দামে (লাইনের
  ছাড় আর VAT-এর ভাগ সহ)। নিজস্ব `pos_returns` ডকুমেন্ট (`POS1-R000012`), মাল register-এর warehouse-এ ফেরত, টাকা
  ক্যাশে বা যেভাবে দিয়েছিল, বা এক্সচেঞ্জ (register-এর exchange account দিয়ে নতুন বিক্রির পেমেন্ট, একসাথে save)।
  register-এর return window (ডিফল্ট ৭ দিন; স্ক্রিন থামায়, সার্ভার audit করে)। X রিপোর্ট (blind, শিফটের মাঝে) আর Z
  রিপোর্ট (close-এর পরে) থার্মাল কাগজে। Sales → POS returns (তালিকা, রিটার্নের পাতা)।

**দেখবেন:** ওয়াইফাই বন্ধ করে ট্যাবলেটে ১০টা বিক্রি করে, রিসিট প্রিন্ট করে, তারপর ওয়াইফাই চালু করলে সব সার্ভারে গিয়ে হিসাবে বসল। 🎉 **এটাই Omnivo-র সবচেয়ে বড় প্রতিযোগিতামূলক সুবিধা।**
**শিখবেন:** offline-first আর্কিটেকচার, conflict কৌশল, service worker, idempotency, Web Crypto।

---

### পর্ব ৭ — Reports ও Dashboard (ধাপ ২১) · ~২.৫ সপ্তাহ

রিয়েল-টাইম KPI (আজকের বিক্রি, ক্যাশ পজিশন, বকেয়া, লো স্টক), স্ট্যান্ডার্ড রিপোর্ট (Sales, Stock, AR/AP Aging, Tax, P&L) + ফিল্টার + Excel/PDF export, শিডিউল করা রিপোর্ট ইমেইল, জার্নালের trigger-এ রাখা দিনভিত্তিক যোগফল (`account_day_totals`)।

- **ড্যাশবোর্ড (২১a):** হোম পেজে আজকের ও মাসের বিক্রি (বইয়ের হিসাবে, ফেরত বাদে, VAT ছাড়া), গ্রস মার্জিন, ক্যাশ ও
  ব্যাংক, ৩০ দিনের চার্ট, সেরা ৫ প্রোডাক্ট, কাস্টমার ও সাপ্লায়ারের বকেয়া (overdue সহ), লো স্টক। প্রতিটা কার্ড নিজের
  permission-এ (নতুন `sales.report.read`, `purchase.report.read`, `inventory.report.read`); ব্রাঞ্চ বাছলে শুধু
  বিক্রি, মার্জিন আর সেরা প্রোডাক্ট বদলায়। যোগফল `account_day_totals` থেকে (জার্নালের trigger, COMMIT-এ)। প্রতি
  মিনিটে নতুন; অফলাইনে ডিভাইসে sealed শেষ উত্তর, "As of …" সহ। নিজেদের SVG `LineChart`, কোনো chart library নেই।
- **বিক্রি, কেনাকাটা আর aging (২১b):** Reports-এ চারটা নতুন পেজ। বিক্রির রিপোর্ট কাস্টমার, প্রোডাক্ট, ক্যাটাগরি, ব্রাঞ্চ বা মাস ধরে
  (ইনভয়েস আর POS বিক্রি, ক্রেডিট নোট আর POS রিটার্ন বাদে, VAT ছাড়া; পাশে বইয়ের সংখ্যা; `inventory.stock.value` থাকলে
  খরচ আর মার্জিন); কেনাকাটার রিপোর্ট সাপ্লায়ার, প্রোডাক্ট, খরচের অ্যাকাউন্ট বা মাস ধরে। AR ও AP aging যেকোনো দিনের হিসাবে, due
  date থেকে পাঁচ ভাগে, অগ্রিম আলাদা, পাশে বইয়ের ব্যালান্স; সারিতে ক্লিক করলে সেই পার্টির খোলা ডকুমেন্ট। চার allocation
  টেবিলে নতুন `applied_on` তারিখ (migration 0059, 0060)। তালিকা সার্ভারে sort ও page হয়, যোগফল সার্ভার থেকে; Excel/PDF worker-এ।
  permission: `sales.report.read`, `purchase.report.read`। অনলাইনে ছাড়া চলে না।
- **VAT, স্টক মুভমেন্ট আর ইমেইলে রিপোর্ট (২১c):** Reports-এ তিনটা নতুন পেজ। VAT রিপোর্ট রেট ধরে (output, input, net; পয়সা
  পর্যন্ত; পাশে বইয়ের সংখ্যা; Mushak 6.3 ছাড়া বিলের VAT আলাদা; পেছনের ডকুমেন্টের তালিকা)। স্টক মুভমেন্ট প্রতিটা variant-এর
  opening থেকে closing (`stock_movements`-এ নতুন তারিখের index; মূল্য শুধু `inventory.stock.value` থাকলে)। যেকোনো রিপোর্টের
  Export মেনু থেকে "Email on a schedule": নতুন টেবিল `report_schedules` ও `report_schedule_recipients` (migration 0061,
  0062), worker-এর ৫ মিনিটের sweep, প্রতি প্রাপকের নিজের `report_exports` সারি। নতুন permission `core.report.schedule`।
  অনলাইনে ছাড়া চলে না।

**দেখবেন:** হোম পেজে আসল সংখ্যা সহ ড্যাশবোর্ড।

> 🏁 **এখানে MVP শেষ।** ধাপ ০–২১ = পার্টটাইমে আনুমানিক **১০–১২ মাস**। এই পর্যায়ে ২–৩টা আসল দোকানে বিনামূল্যে বসিয়ে দিন — কোড লেখার চেয়ে এই ফিডব্যাক বেশি দামি।

---

### পর্ব ৮ — Website, Admin ও Billing (ধাপ ২২–২৪) · ~৭–৮ সপ্তাহ

| ধাপ | কাজ | বিস্তারিত | সময় |
|---|---|---|---|
| **২২** | `apps/web` (Astro) | ল্যান্ডিং, ফিচার, ব্লগ/ডক্স (Content Collections), স্ট্যাটিক, Lighthouse ৯৫+, `packages/ui` রিইউজ | ~২ সপ্তাহ |
| **২৩** | Plan catalog + `apps/admin` | `plans` মডিউল (products, **immutable versioned prices**, entitlements, পুরো draft একসাথে publish হওয়া release), Admin Panel (Super Admin / Catalog Manager / Support / Finance রোল, MFA), pricing পেজ SSR + CDN cache + publish-এ purge | ~৩ সপ্তাহ |
| **২৪** | Billing | **Entitlements service** (`can(tenant,'feature.x')`, `limit(tenant,'users')` — কোডে কখনো `if(plan==='growth')` নয়), subscriptions, প্ল্যাটফর্মের কুপন আর workspace-এর তালিকা (ধাপ ২৩ থেকে সরানো), SSLCommerz/bKash (Stripe পরে), idempotent webhook, dunning (৭ দিন grace → read-only, কখনো ডেটা মুছবেন না)। ২৪a–২৪d হয়েছে | ~৩ সপ্তাহ |

ধাপ ২৩ তিন ভাগে (প্রতিটার নিজের guide)। টেবিল আর route-এর নাম "plan", "catalog" নয়: "catalog" আগে থেকেই
workspace-এর unit/category আর শপের Catalog মেনু বোঝায়।

- **২৩a (হয়েছে):** DB আর API। ৭টা টেবিল (`plan_products`, `plan_prices`, `plan_entitlements`, `plan_releases`,
  `plan_preview_tokens`, `platform_staff`, `platform_audit_logs`), নিজের DB role `omnivo_platform` (`omnivo_app` এই
  টেবিলগুলো পড়তেই পারে না); দাম কখনো এডিট হয় না (নতুন রো, trigger দিয়ে আটকানো), প্রোডাক্ট শুধু নিজের দামের দিকে
  pointer রাখে; একটাই draft, Publish পুরো draft-কে একটা immutable snapshot release বানায়, পুরনো release ফেরানো =
  একই snapshot-এর নতুন release; feature key কোডে স্থির (`feature.pos`, `limit.users` …), মান DB-তে, gating ধাপ ২৪-এ;
  staff token (একই `JWT_SECRET`, audience `omnivo-admin`), `StaffGuard` প্রতিটা request-এ role পড়ে; `/admin/plans`,
  `/admin/plan-draft`, `/admin/plan-releases` route, ওয়েবসাইটের জন্য `GET /public/v1/plans` আর ১৫ মিনিটের preview
  link (`POST /public/v1/plans/preview`)। Guide: [step-23a-plans.en.md](step-23a-plans.en.md)।
- **২৩b (হয়েছে):** `apps/admin` (Admin console, dev-এ port 5174, শুধু ইংরেজি, service worker নেই)। দুই ধাপের
  staff sign-in (`/staff-auth/*`): password-এর পর authenticator app-এর ৬ অঙ্কের code (নিজের TOTP, Better Auth-এর
  plugin নয়), প্রথমবার QR দিয়ে app সেট করা আর ১০টা recovery code একবার দেখানো; sign-in সর্বোচ্চ ১২ ঘণ্টা, refresh
  cookie `omnivo_admin_rt`, নিজের টেবিলে; শুধু `ADMIN_ORIGIN` থেকে, ভুল চেষ্টা Redis-এ গোনা। টিমে মানুষ যোগ হয় শুধু
  সার্ভারের `staff add` কমান্ডে (প্রথম super admin-ও); Team পেজে রোল বদলানো, সরানো আর দ্বিতীয় ধাপ reset (শেষ
  super admin সরানো যায় না)। স্ক্রিন: Plans (তালিকা, নতুন, এডিট, দামের ইতিহাস), Publish (পরিবর্তনের তালিকা,
  preview link), Releases (পুরনোটা ফেরানো), Team, Audit log। MSW mock আর Playwright টেস্ট, CI-তে নিজের ধাপ। Deploy
  এখনো নেই (২৩c)। Guide: [step-23b-admin-console.en.md](step-23b-admin-console.en.md)।
- **২৩c (হয়েছে):** ওয়েবসাইট এখন সার্ভার (`output: 'server'`, Node adapter, নিজের image `omnivo-website`, port 4341,
  প্রতি commit-এ একটা image দুই stack-এর জন্য: `APP_URL` আর `API_URL` চালুর সময় পড়ে)। pricing অংশ প্রতিটা পেজে
  `/public/v1/plans`-এর সবশেষ release থেকে আঁকা (plan কার্ড, নিচে module আর add-on-এর তালিকা); CDN-এ ৫ মিনিট
  (`s-maxage=300`), API না পেলে শেষ ভালো উত্তর, কিছু না থাকলে pricing লুকানো আর ৩০ সেকেন্ড। Publish-এর পর API
  BullMQ-এর `website` queue-তে purge job দেয় (outbox নয়: release কোনো workspace-এর নয়), worker Cloudflare-কে পেজটা
  মুছতে বলে (token শুধু worker-এ, না থাকলে কিছু মোছে না)। Preview পেজ `/pricing/preview#<token>` (বই ছাড়া, token
  `#`-এ থাকে, সাইটের সার্ভার API-কে জিজ্ঞেস করে, `no-store`)। Console `web` (Caddy) image-এ, `admin.` আর
  `demo-admin.omnivosoft.com`-এ Cloudflare Access-এর পেছনে; console-এর host `/staff-auth/*` আর `/admin/*` API-তে
  পাঠায়, API-এর host এগুলোতে 404। `SITE_INDEXABLE` না হলে সাইট `noindex`। Website-এর Playwright টেস্ট, CI-তে নিজের
  ধাপ; runbook-এ সেটআপ আর `staff` কমান্ড। `apps/website/src/data/plans.ts` আর `PUBLIC_APP_URL` বাদ। Guide:
  [step-23c-website-and-deploy.en.md](step-23c-website-and-deploy.en.md)।

ধাপ ২৪ চার ভাগে (প্রতিটার নিজের guide): ২৪a নিয়ম, ২৪b পেমেন্ট, ২৪c app-এর স্ক্রিন, ২৪d console আর রিমাইন্ডার
ইমেইল। আগে থেকে দাম দেওয়া মাস বা বছর, কার্ড রাখা বা নিজে থেকে কাটা নেই; শুধু SSLCommerz (bKash তার পেজের ভেতরে),
Stripe, সরাসরি bKash আর storage metering পরে। Omnivo-র এখনো BIN নেই (রসিদে VAT নেই) আর SSLCommerz account নেই
(২৪b fake gateway আর sandbox-এ)।

- **২৪a (হয়েছে):** প্রতিটা workspace-এর একটা `tenant_subscriptions` রো (RLS; `trial | paid | free`; plan যা দিয়েছিল
  তার কপি, release-এর pointer নয়)। `omnivo_app` শুধু পড়ে, লেখে শুধু `omnivo_platform`। অবস্থা (trial, চালু, grace,
  read only) প্রতিবার তারিখ থেকে হিসাব, কলামে রাখা হয় না। নতুন workspace-এ `tenants`-এর trigger ১৪ দিনের ট্রায়াল
  বানায় (সব ফিচার), sign-up-এর `?plan=` শুধু পছন্দটা রাখে; পুরনো সব workspace migration-এ ৩০ দিনের ট্রায়াল পায়।
  Gating contracts-এ (`PLAN_GATED_ROUTES`, `READ_ONLY_ALLOWED_ROUTES`), একটা global `EntitlementGuard`: flag শুধু নতুন
  কাজ শুরুর route বন্ধ করে (403 `plan_feature_missing`), পড়া আর চলতি কাজ শেষ করা খোলা; POS-এর sale, shift আর return
  কখনো আটকায় না। Limit (users, branches, registers, মাসে invoice) রো বানানোর transaction-এর ভেতরে advisory lock দিয়ে
  (403 `plan_limit_reached`)। Grace-এর ৭ দিন পরে read only: শুধু তালিকার write চলে (export, PDF, মানুষ বা device সরানো,
  sync push), বাকি 423 `workspace_read_only`; শপ নতুন অর্ডার নেয় না (422 `shop_not_taking_orders`), কুরিয়ার, IPN আর
  COD চলে, scheduled report পাঠানো থামে, কিছুই মোছে না। Approvals flag না থাকলে submit সাথে সাথে approve। ট্রায়াল শেষে
  ঘণ্টায় একবারের worker job সবশেষ release-এর ৳০ plan-এ সরায় (থাকলে)। Route: `GET /billing/plan`, `GET
  /billing/usage`; নতুন permission `core.billing.manage`। Migration 0094–0095। Guide:
  [step-24a-entitlements.en.md](step-24a-entitlements.en.md)।
- **২৪b (হয়েছে):** Omnivo-র নিজের SSLCommerz store-এ পেমেন্ট (`BILLING_STORE_*`, তিনটাই বা একটাও না; না থাকলে
  503 `billing_payments_off`)। Route: `POST /billing/quote`, `POST /billing/checkout`, পেমেন্টের তালিকা, একটা পেমেন্ট
  আর তার `check` (`core.billing.manage`, read only-তেও চলে); gateway-এর return আর notice পাবলিক form route, API
  gateway-কে জিজ্ঞেস করে, রো lock করে একই transaction-এ একবারই লাগায়। বড় plan (মাসিক হিসাবে দামি, বা মাস থেকে বছর)
  সাথে সাথে, বাকি দিনের দাম ছাড়; ছোট plan বা কম add-on মেয়াদ শেষে; সামনে একটাই অপেক্ষার period; ট্রায়ালে টাকা দিলে
  plan ট্রায়াল শেষে শুরু; add-on plan-এর সাথে শেষ, মাঝপথে বাকি দিনের ভাগ; ৳১০-এর কম হলে ৳১০, ৳০ হলে gateway ছাড়াই।
  প্ল্যাটফর্মের কুপন (প্রথম পেমেন্ট বা প্রথম N মাস), use গোনা paid-এর সময়। প্রতি ৫ মিনিটের sweep অপেক্ষার period
  শুরু করে আর ৩০ মিনিট পুরনো try নিয়ে gateway-কে জিজ্ঞেস করে। VAT ছাড়া রসিদ (`OMN-2026-27-00001`, fiscal year প্রতি
  ফাঁক ছাড়া), worker PDF আঁকে আর payer ও owner-দের ইমেইল করে। refund নেই। Migration 0096–0097। sandbox-এ আসল পেমেন্ট
  আর রসিদে Omnivo-র ঠিকানা (`OMNIVO_SELLER`) এখনো বাকি। Guide:
  [step-24b-payments.en.md](step-24b-payments.en.md)।
- **২৪c (হয়েছে):** Setup → Workspace → Plan and billing (`/billing`: বর্তমান plan, usage, পেমেন্টের তালিকা আর রসিদ;
  gateway থেকে ফিরলে `?payment=<id>`-এর notice, started হলে একবার `check` তারপর ১ মিনিট ৪ সেকেন্ড পরপর) আর
  `/billing/plans` (ওয়েবসাইটের release থেকে plan-এর কার্ড, Month/Year, add-on, কুপন, ৩০০ms পরে quote, "Pay ৳x" →
  SSLCommerz-এর পেজ; `409 billing_quote_changed` হলে নতুন দাম দেখায়, `503 billing_payments_off` হলে Pay নেই), দুটোই
  `core.billing.manage` আর শুধু online। fake gateway-এর জন্য `/billing/test-payment` (shell আর sign-in ছাড়া, সব build-এ;
  production-এ fake `val_id` কিছুই দেয় না)। প্রতিটা পেজের উপরে plan banner: শেষ হতে ৭ দিন বা কম আর পরে কিছু paid নেই
  (৩ দিন থেকে `warn`), past due `warn`, read only `crit`, বন্ধ করা যায় না। বন্ধ ফিচারের লিংক মেনুতে থাকে তালা সহ; পেজ
  পড়া আর চলতি কাজ শেষ করা চালু রাখে, "New …" লুকায় আর notice দেখায়; শুধু সেটআপের পেজ (Approval levels, POS-এর
  register আর "Open a shift") locked empty state। Team, Branches আর POS registers-এ "4 of 5 users" লাইন, limit-এ
  বোতাম disabled। খোলা shift চলে, read only POS থামায় না; approvals বন্ধ থাকলে submit-ই approve। Device-এর sealed
  কপিতে plan (`plan` টেবিল, Dexie version 9, সার্ভারের ঘড়ি সহ), offline-এ অবস্থা আবার হিসাব; কিছু রাখা না থাকলে সব
  খোলা। Sign-up `?plan=` পাঠায়। API-র একমাত্র বদল: `GET /billing/plan`-এ `interval` আর `nextPeriod`। Migration নেই,
  `.env`-এ নতুন নাম নেই। first load-এর budget ২৬৫ KB, lazy chunk-এর ১৬৫ KB। Guide:
  [step-24c-billing-screens.en.md](step-24c-billing-screens.en.md)।
- **২৪d (হয়েছে):** Admin console-এর Workspaces (প্রতিটা workspace, owner, plan, দিন কবে শেষ; খোঁজা আর অবস্থার filter
  address-এ), একটা workspace-এর পেজ (plan, usage, owner, পেমেন্ট, টিম কী করেছে), Payments (সব workspace-এর পেমেন্ট,
  KPI strip, পেমেন্টের পেজে gateway-এর তথ্য, রসিদ, note, "Check with SSLCommerz") আর Coupons (তালিকা, add/edit,
  archive/restore; কোনো পেমেন্ট নাম নিলে কী ছাড় দেয় তা আটকে যায়)। ছয়টা নতুন staff key। Support বা Finance ১–৩০ দিন
  বাড়তি ট্রায়াল বা grace দেয় (কারণ সহ; অপেক্ষার paid period থাকলে ট্রায়াল না)। Finance bank transfer লেখে: checkout-এর
  নিয়মে দাম, "Talk to us" plan-এ লেখা দাম, সাথে সাথে paid, একই রসিদ owner-দের ইমেইলে। void বা refund নেই, ফেরত টাকা
  পেমেন্টের note হিসেবে। Console workspace-এর ভেতরের কিছু পড়ে না: owner একটা view থেকে, usage একটা function থেকে
  (শুধু সংখ্যা)। প্রতিটা কাজ platform-এর audit log-এ, workspace-এর নাম সহ। রিমাইন্ডার ইমেইল: দিন শেষের ৭/৩/১ দিন আগে
  আর grace শেষের ৭/৪/১ দিন আগে, owner আর `core.billing.manage` থাকা সদস্যদের নিজের ভাষায়, workspace-এর সময়ে ০৯:০০-র
  পরে, একটা টেবিল দিয়ে কখনো দুবার নয়। Migration 0099–0100, `.env`-এ নতুন নাম নেই। Guide:
  [step-24d-console-reminders.en.md](step-24d-console-reminders.en.md)।

**দেখবেন:** Admin Panel-এ দাম বদলে Publish চাপলে কয়েক সেকেন্ডে ওয়েবসাইটের pricing পেজে নতুন দাম। কেউ প্ল্যান কিনলে অটো টেন্যান্ট তৈরি হয়ে ওয়েলকাম ইমেইল যায়। 🎉

---

### পর্ব ৯ — বেটা লঞ্চের প্রস্তুতি (ধাপ ২৫) · ~৪ সপ্তাহ

- **Observability:** OpenTelemetry trace, Prometheus + Grafana, Loki (structured JSON log, প্রতি লাইনে `tenant_id`/`request_id`), Sentry (front + back)। **SLO-ভিত্তিক alert** ("৫ মিনিট ধরে error rate > 1%"), CPU-ভিত্তিক নয়।
- **ব্যাকআপ:** PITR চালু, অন্য রিজিয়নে কপি, **একবার আসল restore করে দেখা**, per-tenant restore স্ক্রিপ্ট।
- **Infra:** staging environment, GitHub Actions ফুল পাইপলাইন, Hetzner/DO-তে Docker Compose বা k3s ডিপ্লয়, সামনে Cloudflare।
- **সিকিউরিটি:** secrets manager (Infisical/Doppler), MFA, rate limiting, security headers, dependency scanning, এবং **থার্ড-পার্টি pen-test**।
- **ক্লোজড বেটা:** ১০–২০টা আসল ব্যবসা।

---

### পর্ব ১০ — Storefront + কুরিয়ার (ধাপ ২৬–২৮) · ~৯–১১ সপ্তাহ

> Sales + Inventory + Accounting শক্ত হওয়ার **আগে এটা শুরু করবেন না**। Storefront ঐ তিনটার উপর দাঁড়ানো। বিস্তারিত ডিজাইন [system-design.bn.md §১৪](system-design.bn.md#১৪-storefront-টেন্যান্টের-পাবলিক-অনলাইন-শপ-ও-কুরিয়ার-ডেলিভারি)-এ।

#### ধাপ ২৬: শপের ভিত্তি · ~৩.৫ সপ্তাহ

`storefront` মডিউল (ধাপ ২৬f): `storefront_settings` (subdomain + `launched_at`), `storefront_categories` (শপের নিজের ট্রি), **`storefront_listings`** (Inventory-র প্রোডাক্টকে "প্রকাশ" করা — নতুন প্রোডাক্ট টেবিল **নয়**; দাম, অফার, ছবি, বর্ণনা, SEO), banners, collections, হোমপেজের ক্রম, টেক্সট পেজ। নিজের কেনা ডোমেইনের `storefront_domains` পরের একটা ধাপে; কার্ট আপাতত ব্রাউজারে।
`apps/shop` (Astro, on-demand render + CDN cache) — **একটাই ডিপ্লয়মেন্ট সব টেন্যান্টের শপ সার্ভ করবে**, `Host` হেডার দিয়ে টেন্যান্ট চেনা।
পাবলিক API `/public/v1/*` — JWT নেই, তাই আলাদা **read-only DB role** (`omnivo_public`) + rate limit + WAF (ধাপ ২৬f; rate limit এখন edge-এ, API-তে ধাপ ২৭-এর অর্ডার আর OTP-র সাথে)।
ERP অ্যাপে Storefront মেনু, পারমিশন `storefront.manage` (ধাপ ২৬g): Shop settings (ঠিকানা, যোগাযোগ, warehouse, delivery zone, ফ্রি ডেলিভারি, ন্যূনতম অর্ডার, পেমেন্ট) আর চেকলিস্ট পূরণ হলে "Open the shop", Shop categories, Catalog আর লিস্টিং এডিটর (ছবি, দাম ও অফার, বর্ণনা, SEO, Show in the shop)। ছবি presigned PUT-এ private ফোল্ডারে, তারপর outbox → worker-এর sharp জব পাবলিক `storefront/`-এ তিনটা WebP বানায়।
Shop appearance আর Shop pages (ধাপ ২৬h): লোগো আর দুটো রং (কনট্রাস্ট যাচাই ফর্মে আর API-তে), hero নিজের পেজে লাইভ প্রিভিউ সহ, সর্বোচ্চ ৬টা picture banner আর ৮টা কালেকশন (২৪টা করে লিস্টিং) হোমপেজে ১২টা ব্লক পর্যন্ত, Move up/down; চারটা টেক্সট পেজ লিস্টিং-এর section এডিটরে, আর শপের ফুটার শুধু লেখা পেজের লিংক দেয়। `pnpm seed:shop` চালু dev stack-এ API দিয়ে ছবি সহ একটা পুরো demo শপ বানায়।
**দেখবেন:** `acme.localhost:4321`-এ আসল শপ, ERP-র প্রোডাক্ট দেখাচ্ছে।

#### ধাপ ২৭: চেকআউট ও অর্ডার · ~২.৫ সপ্তাহ

কার্ট → চেকআউট (**দাম, ডিসকাউন্ট, ডেলিভারি চার্জ সব সার্ভারে হিসাব — ব্রাউজার শুধু `listing_id`, পরিমাণ, এলাকা আর কুপন কোড পাঠাবে**), **স্টক রিজার্ভেশন TTL সহ**, COD + **ফোন OTP বাধ্যতামূলক**, অনলাইন পেমেন্ট (টেন্যান্টের নিজের গেটওয়ে, এনক্রিপ্টেড credentials), `storefront_orders`, অর্ডারের সাথে ট্র্যাকিং লিংকের token (শুধু hash রাখা) আর ক্রেতাকে SMS-এ লিংক (`/t/<token>`, পেজটা ধাপ ২৬e-তে তৈরি), অর্ডার বোর্ড UI, confirm হলে outbox → worker → Sales Order + স্টক মুভমেন্ট + জার্নাল।

চার ভাগে (প্রতিটার নিজের guide):

- **২৭a (হয়েছে):** `storefront_orders` + লাইন + স্টক hold (pending-এ ৬০ মিনিট, confirm-এ challan পর্যন্ত; শপ দেখায় on hand − held) + শপ-প্রতি counter (`W-000123`, confirm-এ); ফোন কোড SMS-এ (HMAC hash, ১০ মিনিট, ৫ বার ভুল, ৩টা কোড), ঠিক কোডে নিজেই confirm, ট্র্যাকিং token আর দ্বিতীয় SMS-এ লিংক; `SmsSender` (dev-এ Mailpit, আসল provider পরে); শপের সার্ভারের key দিয়ে ৭টা `auth: 'shop'` রুট, নতুন role `omnivo_shop`; Redis-এ limit (ফোন-প্রতি ৫, connection-প্রতি ২০, ঘণ্টায়); bell `storefront.order_confirmed`; পারমিশন `storefront.order.read` / `.manage`; শপের `api` source মক order book ছাড়া। Guide: [step-27a-shop-orders.en.md](step-27a-shop-orders.en.md)।
- **২৭b (হয়েছে):** ERP-র Storefront → Shop orders (New / Packed / Shipped / Delivered / Cancelled / All tab, search, নতুন অর্ডারের সংখ্যা সাইডবারে) আর অর্ডারের পেজ (পরের ধাপের একটা বাটন, Items, Timeline, Deliver to, Documents); confirm-এ worker ফোন দিয়ে customer খোঁজে (না পেলে বানায়) আর VAT সহ দামে confirmed Sales Order বানায়, না পারলে error code অর্ডারেই থাকে ("Needs attention", আবার চেষ্টার বাটন); Packed = posted challan (batch first-expiry-first, serial টাইপ বা স্ক্যান) আর hold শেষ, একই transaction-এ; Shipped শুধু status; Delivered = posted invoice (challan-এর লাইন + ডেলিভারি চার্জ), unpaid, টাকা সাধারণ money receipt-এ; Cancel: New-এ SO বাতিল আর hold শেষ, Packed-এ পুরো challan-এর sales return তারপর SO বাতিল, ক্রেতাকে SMS; ডেলিভারি চার্জ একটা service product ("Delivery charge", প্রথম চার্জওয়ালা অর্ডার বানায়, Shop settings-এ বদলানো যায়); শুধু `storefront.order.manage` দিয়েই ডকুমেন্ট হয়, প্রতিটা মুভ audit log-এ; bell অর্ডারের পেজ খোলে। Guide: [step-27b-shop-orders-erp.en.md](step-27b-shop-orders-erp.en.md)।
- **২৭c (হয়েছে):** কুপন: `storefront_coupons` (percent ঐচ্ছিক "up to" সহ বা টাকা, ন্যূনতম অর্ডার, শুরু-শেষ দিন workspace-এর time zone-এ, মোট ব্যবহার, এক মোবাইল নম্বরে একবার, archive, মোছা না); ব্যবহার গোনা অর্ডার দেওয়া থেকে (pending hold-এর ভেতরে, বাতিল ফেরত দেয়), কুপনের রো lock করে, শেষ ব্যবহার একবারই; প্রথম অর্ডারের পরে কোড আর বদলায় না; একটাই নিয়ম `judgeShopCoupon()` API আর মক শপে; ছাড় আইটেমের লাইনে line discount হিসেবে ভাগ (`spreadMoney()`, পয়সা পর্যন্ত, ডেলিভারিতে না), তাই SO আর invoice শপের মোটে মেলে; ERP-র Storefront → Shop coupons (Current / Archived, ডায়ালগ ফর্ম, audit log)। Guide: [step-27c-coupons.en.md](step-27c-coupons.en.md)।
- **২৭d (হয়েছে):** অনলাইন পেমেন্ট: Shop settings-এ Online payment কার্ড (টেন্যান্টের নিজের SSLCommerz store, sandbox বা live, পাসওয়ার্ড `CREDENTIALS_KEY` দিয়ে AES-256-GCM-এ sealed আর write-only, টাকার অ্যাকাউন্ট আর ফির অ্যাকাউন্ট, "Test connection"), কার্ড ঠিক থাকলেই "Pay online" টিক দেওয়া যায়; online অর্ডার ফোন কোড ছাড়া pending হয়ে গেটওয়ের পেজে যায়, ফিরে এলে API গেটওয়েকে নিজে জিজ্ঞেস করে try lock করে confirm করে (শপের middleware নিজে origin check করে, শুধু return আর IPN পথ ছাড়া); না হলে "Try again" (মোট ৩ বার) বা "Pay on delivery"; দেরিতে আসা টাকাও confirm করে, sweep মোছার আগে গেটওয়েকে জিজ্ঞেস করে; paid try-এ worker posted money receipt (advance) বানায়, SSLCommerz-এর ফি নিজের লাইনে, Delivered-এ invoice সেটা নেয়; ERP-র অর্ডারের পেজে Payments কার্ড আর টাকা ফেরতের notice ("Record refund"); `PAYMENT_GATEWAY=fake|sslcommerz`, fake gateway-এর নিজের পেজ শপে। sandbox account নেই, তাই আসল SSLCommerz দিয়ে চালানো এখনো বাকি। Guide: [step-27d-online-payment.en.md](step-27d-online-payment.en.md)।

#### ধাপ ২৮: কুরিয়ার অটোমেশন · ~৩.৫ সপ্তাহ

`shipping` মডিউল + `packages/contracts`-এ **`CourierAdapter` ইন্টারফেস**। **প্রথমে `manual` অ্যাডাপ্টার** (শুধু CSV export + লেবেল), তারপর Steadfast, তারপর Pathao।

- কনসাইনমেন্ট **সবসময় worker-এ**, কখনো HTTP রিকোয়েস্টের ভেতরে নয়
- **idempotency key = `order_id`** + DB-তে `UNIQUE (tenant_id, order_id, courier_account_id)` — দুটোই লাগবে, একটা যথেষ্ট না
- Retry: exponential backoff ৫ বার → তারপর `needs_attention` + নোটিফিকেশন + Retry বাটন (**কখনো নীরবে ব্যর্থ নয়**)
- স্ট্যাটাস: webhook (signature + timestamp যাচাই) + polling fallback, `shipment_events` append-only; ERP-র অ্যাডমিনে কুরিয়ারের API key, আর কুরিয়ারের ইভেন্টগুলো ট্র্যাকিং পেজে (ধাপ ২৬e-র মক ইভেন্টের জায়গায়)
- **কুরিয়ারপ্রতি COD Receivable control account**, remittance CSV/API auto-matching, return ও partial delivery

চার ভাগে (প্রতিটার নিজের guide):

- **২৮a (হয়েছে):** Storefront → Shop couriers পেজ (Steadfast অ্যাকাউন্ট API দিয়ে, বা যেকোনো কুরিয়ার হাতে; keys
  `CREDENTIALS_KEY` দিয়ে sealed আর write-only, "Test connection", অ্যাকাউন্টপ্রতি webhook ঠিকানা আর একবার দেখানো
  Bearer token, "Book at Packed" ডিফল্ট); Packed dialog-এ "Send with", worker-এ `couriers` queue-তে বুকিং (অর্ডার
  নম্বর কুরিয়ারের invoice, `UNIQUE`, টাইমআউটের পরে আগে খোঁজা), ৫ বার ব্যর্থ হলে Needs attention + bell + "Book
  again"; webhook আর ১৫ মিনিটের poll, append-only ইভেন্ট, picked up → Shipped + SMS, delivered → Delivered
  (ইনভয়েস); অর্ডারের পেজে Parcel কার্ড, Book courier, A6 লেবেল, Shop orders-এ "Export for courier" CSV; শপের
  ট্র্যাকিং পেজে কুরিয়ারের আসল ইভেন্ট; `COURIER_MODE=fake|live`। আসল Steadfast account দিয়ে চালানো বাকি। Guide:
  [step-28a-couriers.en.md](step-28a-couriers.en.md)।
- **২৮b (হয়েছে):** কুরিয়ারের COD টাকা: কুরিয়ার অ্যাকাউন্টে COD account (টাকা রাখার account) আর Courier
  charges account; Delivered-এ (কুরিয়ারের খবরে বা "Mark delivered"-এ) ইনভয়েসের পরে COD account-এ posted money
  receipt (method `courier`), কুরিয়ারের `cod_amount` আর `delivery_charge` পার্সেলে, savepoint-এ ব্যর্থ হলে Needs
  attention + bell + "Make the receipt"; "Record what came back" (ইনভয়েসের আগে sales return, বাকিটার ইনভয়েস) আর
  "Receive the return" (পুরো sales return, Returned, SMS), কুরিয়ারের কথায় স্টক ফেরে না; Shop couriers-এ Holds
  কলাম, Shop orders-এ Returned ট্যাব। Guide: [step-28b-cod-money.en.md](step-28b-cod-money.en.md)।
- **২৮c (হয়েছে):** Storefront → Shop payouts: কুরিয়ারের payout ডকুমেন্ট (`CPO-…`, save করলেই posted, void করা
  যায়; Dr Bank + Dr Courier charges / Cr COD account, পার্সেলপ্রতি লাইন, চার্জ বদলানো যায়, রিটার্ন বা cancel হওয়া
  পার্সেলের চার্জ নিজের লাইনে), `storefront.payout.manage`; payout-এর CSV matching (ফাইলের text POST, কলাম mapping
  কুরিয়ার অ্যাকাউন্টে রাখা, Steadfast preset অনুমান: আসল payout ফাইল দেখা হয়নি); ছাপার voucher, Shop couriers-এ
  "Record payout", পার্সেল কার্ডে "Paid out on"। Steadfast-এর payments API আসল account পেলে। Guide:
  [step-28c-courier-payouts.en.md](step-28c-courier-payouts.en.md)।
- **২৮d (পরে, কোনো লক্ষ্য তারিখ নেই):** Pathao (ঠিকানা city, zone, area আলাদা করে)। এখন release-এ মনোযোগ, তাই
  Pathao যোগ করার কোনো পরিকল্পিত সময় নেই। ততদিন Pathao manual অ্যাকাউন্ট দিয়ে চলে (হাতে বুকিং, COD receipt আর
  payout একই ভাবে)।

**দেখবেন:** শপে অর্ডার → OTP → কনফার্ম → Sales Order + ইনভয়েস + কনসাইনমেন্ট অটো তৈরি → ট্র্যাকিং SMS → রেমিট্যান্স এলে ব্যাংকে টাকা বসল। 🎉 **এটাই বাংলাদেশের বাজারে Omnivo-র সবচেয়ে বড় অস্ত্র।**

---

### পর্ব ১১ — এরপরে (ধাপ ২৯+)

HR + Payroll → CRM → Expense → **VAT/মূসক কমপ্লায়েন্স (Mushak-6.3, 9.1)** → Capacitor মোবাইল অ্যাপ → Public API + Webhooks → Manufacturing (BOM) → ClickHouse analytics → Meilisearch → AI সহকারী।

---

## ৩. টাইমলাইন সারাংশ (পার্টটাইম, ১৫–২০ ঘণ্টা/সপ্তাহ)

| পর্ব | ধাপ | আনুমানিক | ক্রমযোগ |
|---|---|---|---|
| ভিত্তি | ০–৩ | ৬–৮ সপ্তাহ | ~২ মাস |
| ডিজাইন সিস্টেম + কন্ট্র্যাক্ট | ৪–৫ | ৩–৪ সপ্তাহ | ~৩ মাস |
| Core Platform | ৬–৮ | ৫–৬ সপ্তাহ | ~৪.৫ মাস |
| Accounting | ৯–১১ | ৬–৭ সপ্তাহ | ~৬ মাস |
| Inventory | ১২–১৪ | ৫–৬ সপ্তাহ | ~৭.৫ মাস |
| Sales + Purchase | ১৫–১৭ | ৭–৮ সপ্তাহ | ~৯.৫ মাস |
| POS + অফলাইন | ১৮–২০ | ৮–১০ সপ্তাহ | ~১১.৫ মাস |
| Reports | ২১ | ২.৫ সপ্তাহ | **~১২ মাস — MVP** 🏁 |
| Website + Billing | ২২–২৪ | ৭–৮ সপ্তাহ | ~১৪ মাস |
| লঞ্চ প্রস্তুতি | ২৫ | ৪ সপ্তাহ | **~১৫ মাস — পাবলিক লঞ্চ** 🚀 |
| Storefront + কুরিয়ার | ২৬–২৮ | ৯–১১ সপ্তাহ | ~১৮ মাস |

> এই সংখ্যাগুলো সৎ অনুমান, প্রতিশ্রুতি নয়। প্রথম ৩টা ধাপ শেষ করে নিজের আসল গতি মেপে নিন, তারপর বাকিটা সমন্বয় করুন।

---

## ৪. শুরু থেকেই যা enforce করা হবে (CI gate)

এগুলো ধাপ ০-তেই পাইপলাইনে বসবে, পরে যোগ করা কষ্টকর:

```
lint → typecheck → unit test → integration test (Testcontainers)
  → tenant-leak test  → bundle size (initial < 210 KB gz)
  → module boundary check (dependency-cruiser)
```

---

## ৫. যা এখন করা হবে না (ইচ্ছাকৃতভাবে)

| জিনিস | কখন |
|---|---|
| Kubernetes | ধাপ ২৫-এও না; Docker Compose বা k3s যথেষ্ট |
| ClickHouse, Meilisearch, Citus, read replica | যখন মেপে দেখা যাবে দরকার (আগে Postgres FTS + materialized view) |
| মাইক্রোসার্ভিস | কখনো না, যতক্ষণ না টিম ৩০+ |
| Multi-currency লজিক | Phase 2; স্কিমায় `currency`/`exchange_rate` কলাম শুরু থেকেই থাকবে |
| GraphQL, Kafka/NATS, Zitadel | দরকার প্রমাণিত না হওয়া পর্যন্ত |
| ১৫+ কুরিয়ার অ্যাডাপ্টার | প্রথমে `manual` + Steadfast, চাহিদা দেখে বাড়ানো হবে |

---

## ৬. যেখানে আটকে যাওয়ার ঝুঁকি বেশি

| ঝুঁকি | প্রশমন |
|---|---|
| **অ্যাকাউন্টিং ভুল বোঝা** — সবচেয়ে বড় ঝুঁকি | ধাপ ৯-এর আগে অ্যাকাউন্ট্যান্টের সাথে বসুন; journal-এর টেস্ট কেস তাঁকে দিয়ে যাচাই করান |
| **Sync engine গিলে ফেলা** (ধাপ ১৮) | টাইমবক্স করুন। ৬ সপ্তাহ পেরোলে PowerSync/ElectricSQL-এ read-sync অফলোড করুন; write outbox নিজের রাখুন |
| **পার্টটাইমে গতি হারানো** | প্রতি ধাপ শেষে **একটা দৃশ্যমান জিনিস** — প্রতিটা ধাপের "যা দেখবেন" অংশটাই জ্বালানি |
| **Scope creep** (নতুন মডিউলের লোভ) | ধাপ ২১-এর আগে কোনো Phase 2 মডিউল ছোঁবেন না |
| **নতুন টেবিলে RLS ভুলে যাওয়া** | rls-coverage টেস্ট (tenant-leak স্যুট): tenant_id-ওয়ালা প্রতিটা টেবিলে FORCE RLS না থাকলে CI fail |
| **PgBouncer + `SET` বাগ** | ধাপ ২-এ `set_config(..., true)` ছাড়া কিছু লেখা হবে না; PgBouncer transaction mode-এ টেস্ট |

---

## ৭. যাচাই (কীভাবে বোঝা যাবে ধাপটা সত্যিই শেষ)

প্রতিটা ধাপ শেষে:

```bash
pnpm lint && pnpm typecheck          # কোড স্বাস্থ্য
pnpm test                            # unit + integration (Testcontainers)
pnpm test:tenant-leak                # টেন্যান্ট A কি B-র ডেটা দেখতে পায়?
pnpm test:e2e                        # Playwright, ডেস্কটপ + মোবাইল viewport
```

আর হাতে-কলমে, প্রতিটা ধাপের "যা দেখবেন" অংশটা **ব্রাউজারে সত্যিই করে দেখা** — ডেস্কটপে একবার, মোবাইল viewport-এ একবার।

পর্ব ৬ (POS) থেকে অতিরিক্ত: **DevTools → Network → Offline** করে পুরো ফ্লো চালিয়ে, তারপর অনলাইন করে ডেটা মিলিয়ে দেখা।

---

## ৮. প্রথম যে ফাইলগুলো তৈরি হবে (ধাপ ০)

```
pnpm-workspace.yaml, turbo.json, .nvmrc, .editorconfig
packages/config/{eslint,tsconfig,prettier,tailwind}/
apps/api/          NestJS + Fastify, /health
apps/app/          Vite + React, "Hello"
infra/docker/docker-compose.yml   postgres:17, valkey, mailpit, minio
.github/workflows/ci.yml
docs/adr/0002-better-auth-over-external-idp.md   ← ধাপ ০.১-এর সিদ্ধান্ত লিখে রাখা
```

---

## ৯. অগ্রগতি

- [x] **ধাপ ০** — Monorepo, Docker Compose, CI কঙ্কাল
- [x] **ধাপ ১** — DB ভিত্তি + RLS
- [x] **ধাপ ২** — Tenant context + leak test
- [x] **ধাপ ৩** — Auth + RBAC + প্রথম ড্যাশবোর্ড
- [x] **ধাপ ৪–৫** — ডিজাইন সিস্টেম + API কন্ট্র্যাক্ট
- [x] **ধাপ ৬–৮** — Core Platform
- [x] **ধাপ ৯–১১** — Accounting
- [x] **ধাপ ১২–১৪** — Inventory
- [x] **ধাপ ১৫–১৭** — Sales + Purchase
- [x] **ধাপ ১৮–১৯** — সিঙ্ক ইঞ্জিন + PWA শেল (অফলাইন, এনক্রিপশন, PIN)
- [x] **ধাপ ২০** — POS স্ক্রিন
- [x] **ধাপ ২১** — Reports 🏁 MVP
- [ ] **ধাপ ২২** — Website (ল্যান্ডিং পেজ হয়েছে: `apps/website`, হালখাতার 3D বই আর API থেকে pricing; ব্লগ/ডক্স আর Lighthouse বাকি)
- [x] **ধাপ ২৩–২৪** — Admin + Billing (২৩a–২৩c: plan টেবিল আর API, `apps/admin`, staff sign-in আর TOTP, plan-এর স্ক্রিন, Publish, Team, Audit log, API থেকে ওয়েবসাইটের pricing, Cloudflare Access-এর পেছনে console; ২৪a–২৪d: workspace-এর subscription, ১৪ দিনের ট্রায়াল, contracts থেকে gating আর limit, read only, SSLCommerz-এ পেমেন্ট আর রসিদ, app-এর Plan and billing আর plan banner, console-এর Workspaces, Payments আর Coupons, bank transfer, বাড়তি দিন, রিমাইন্ডার ইমেইল; সার্ভারে runbook-এর একবারের সেটআপ, SSLCommerz sandbox-এ আসল পেমেন্ট আর রসিদে `OMNIVO_SELLER` বাকি)
- [ ] **ধাপ ২৫** — বেটা লঞ্চের প্রস্তুতি 🚀
- [x] **ধাপ ২৬** — শপের ভিত্তি (২৬a–২৬h: শপের সব স্ক্রিন, পাবলিক API, ERP-র Storefront মেনু, Appearance, Pages, seed; স্টেজিং এখনো মক শপে, wildcard হোস্ট বাকি)
- [x] **ধাপ ২৭** — চেকআউট ও অর্ডার (২৭a–২৭d: অর্ডার DB-তে, স্টক hold, ফোন কোড SMS-এ, ট্র্যাকিং লিংক, limit; ERP-র Shop orders স্ক্রিন, Sales Order, challan, invoice আর sales return; কুপন; SSLCommerz দিয়ে অনলাইন পেমেন্ট, money receipt আর ফি; আসল SMS provider আর SSLCommerz sandbox দিয়ে যাচাই বাকি)
- [x] **ধাপ ২৮** — কুরিয়ার অটোমেশন (২৮a–২৮c: Shop couriers, Packed-এ Steadfast বুকিং, webhook + poll, ট্র্যাকিং; COD account-এ Delivered-এ money receipt, আংশিক ডেলিভারি আর return; Shop payouts আর payout CSV matching; আসল Steadfast দিয়ে যাচাই বাকি)
- [ ] **ধাপ ২৮d** — Pathao (পরে, কোনো লক্ষ্য তারিখ নেই: এখন release-এ মনোযোগ; ততদিন manual অ্যাকাউন্ট)
- [x] **ধাপ ২৯** — শপের ডিজাইন (Classic আর Bento; গাইড `docs/step-29-storefront-designs.en.md`): ২৯a–২৯f হয়েছে (ভিত্তি আর registry, shared data, Bento-র সব পেজ আর fast navigation, checkout extras, ডিজাইন বাছাই, preview আর grants, শপের নিজের ডোমেইন); Sunan Mart production-এ নিজের ডোমেইনে চলছে; SSLCommerz sandbox-এ `multi_card_name` যাচাই বাকি
- [x] **ধাপ ৩০** — পাসওয়ার্ড ভুলে গেলে (গাইড `docs/step-30-forgot-password.en.md`: sign-in পেজে "Forgot password?", ৬০ মিনিটের একবারের লিংক ইমেইলে, নতুন পাসওয়ার্ড দিলে ব্যক্তির সব sign-in শেষ, "Your password was changed" ইমেইল; production-এ Resend দিয়ে আসল ইমেইল যাচাই বাকি)
- [x] **ধাপ ৩২** — একসাথে অনেক প্রোডাক্ট শপে (গাইড `docs/step-32-bulk-add-to-shop.en.md`: Products তালিকায় টিক আর Shop কলাম, এক dialog-এ শপের ক্যাটাগরি মিলিয়ে ড্রাফট, Drafts ট্যাবে কী বাকি, সারি থেকেই ছবি, একসাথে অনেক ড্রাফট শপে দেখানো)
- [x] **ধাপ ৩৫ক** — শপে ক্রেতার অ্যাকাউন্ট (গাইড `docs/step-35a-shop-accounts.en.md`: ইমেইলে ৬ সংখ্যার কোড দিয়ে sign in, পাসওয়ার্ড নেই, আগের অর্ডার, Order again, সেভ করা ঠিকানা, owner চালু না করা পর্যন্ত বন্ধ)। ৩৫খ পয়েন্ট আর ৩৫গ ক্যাম্পেইন আপাতত করা হবে না (২০২৬-১২-১৫, বিবরণ `CLAUDE.md`-তে)
