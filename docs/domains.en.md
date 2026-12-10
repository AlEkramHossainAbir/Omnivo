# Domains and addresses

Every web address that Omnivo uses, in one place. Nothing on this page is a secret, so it is safe
in this public repository. The server's IP address, its SSH port and its users are left out on
purpose. They are in the VPS access sheet and in the `myvps` entry of `~/.ssh/config` on your Mac.

## The domain

| | |
| --- | --- |
| Domain | `omnivosoft.com` |
| Bought | 12 Nov 2026, at Cloudflare (Cloudflare Registrar) |
| Paid until | **12 Nov 2027**. Cloudflare renews it by itself if auto-renew is on and the card works. Check in the Cloudflare dashboard → **Domain Registration** |
| DNS | Cloudflare (name servers `drake.ns.cloudflare.com` and `tara.ns.cloudflare.com`) |
| Email on the domain | None yet: no `MX` record, so nobody can send email *to* `@omnivosoft.com` |

## Live addresses

The home VPS runs two separate stacks, each with its own database, files and mail (see
[vps-deploy.en.md](vps-deploy.en.md)). Production reaches the server through the Cloudflare Tunnel
named `omnivo`, the demo through `omnivo-demo`. Each address is a proxied `CNAME` to its tunnel
(`<tunnel id>.cfargotunnel.com`), made by `cloudflared tunnel route dns` or by hand in Cloudflare's
DNS page.

### Production (deployed from `main`)

| Address | What it is | Who uses it |
| --- | --- | --- |
| `https://app.omnivosoft.com` | The ERP app (the PWA) | Customers |
| `https://api.omnivosoft.com` | The API. `https://api.omnivosoft.com/health` answers `{"status":"ok"}` | The app (built into it) |
| `https://files.omnivosoft.com` | File storage (MinIO): logos, imports, PDFs, through signed links | The browser, by itself |
| `https://mail.omnivosoft.com` | Mailpit: every email production sends lands here; nothing is really sent yet | You (user `tester`) |
| `https://<subdomain>.omnivosoft.com` | Each workspace's own online shop (`apps/shop` with `SHOP_SOURCE=api`), for example `https://nirvorshop.omnivosoft.com`. One wildcard DNS record (`*`) sends every name that has no record of its own to the production tunnel. A name with no launched shop shows "No shop has this address" | The workspaces' shoppers |
| `https://shop.omnivosoft.com` | The same shop server with no shop of its own (`shop` is reserved). The deploy's check uses its `/health`. Since step 29f it is also the fallback origin of Cloudflare for SaaS: the name every shop's own domain points its `CNAME` at | The deploy, and the workspaces' own domains |
| A workspace's own domain (`https://www.sunanshop.com`) | Since step 29f, a launched shop on the workspace's own domain, added on the app's "Your own domain" card. A Cloudflare for SaaS custom hostname of our zone, made and checked by the worker; its `CNAME` points at `shop.omnivosoft.com`. Once it is active, the shop's subdomain answers `301` to it. Setup: "Shops on their own domains" in [vps-deploy.en.md](vps-deploy.en.md) | The workspaces' shoppers |
| `https://omnivosoft.com` | The marketing website (`apps/website`), its own server (the `website` container) since step 23c. Its pricing section comes from the newest release of the plans; Cloudflare keeps the home page for 5 minutes, and Publish clears it. Not listed by search engines until production's `.env` says `SITE_INDEXABLE=true` | Visitors |
| `https://www.omnivosoft.com` | Redirects to `https://omnivosoft.com` | Visitors who type `www` |
| `https://admin.omnivosoft.com` | The Admin console (`apps/admin`): the plans, releases and team. Behind Cloudflare Access (the team's emails only), then the console's own sign-in. Its `/staff-auth/*` and `/admin/*` go to the API; the API's own host answers 404 to them. It reaches the production tunnel through the `*` record (or its own `admin` record) | The Omnivo team |

### Demo (deployed from `dev`)

| Address | What it is | Who uses it |
| --- | --- | --- |
| `https://demo.omnivosoft.com` | The ERP app, with every change pushed to `dev`, on its own test database | You and testers |
| `https://demo-api.omnivosoft.com` | The demo's API | The demo app (built into it) |
| `https://demo-files.omnivosoft.com` | The demo's file storage | The browser, by itself |
| `https://demo-mail.omnivosoft.com` | The demo's Mailpit | You and testers (user `tester`) |
| `https://demo-shop.omnivosoft.com` | The mock shop of the `dev` code (`SHOP_SOURCE=mock`): made-up products, orders kept in memory only. The demo's workspaces get no real shop: their "View shop" link goes to `<subdomain>.demo-shop.omnivosoft.com`, which does not answer | You, testers and the designer |
| `https://demo-site.omnivosoft.com` | The marketing website of the `dev` code, with the demo's plans. Its "Sign in" and "Start free trial" go to the demo app | You and the designer |
| `https://demo-admin.omnivosoft.com` | The demo's Admin console, behind its own Cloudflare Access application. Publishing here changes only the demo website's prices | The Omnivo team |

The names are one level below the domain. Cloudflare's free HTTPS certificate covers
`*.omnivosoft.com` only, so `api.demo.omnivosoft.com` (two levels) would show a certificate
error. That is why the demo's names are `demo-api`, `demo-files` and so on.

The demo's names have their own DNS records, and a record with a name always wins over the
wildcard. So the wildcard never takes a demo address. For the same reason a production shop may not
be called `demo`, `demo-shop` or any other demo name (`STOREFRONT_RESERVED_SUBDOMAINS` in
`packages/contracts/src/storefront-admin.ts`): its address would lead to the demo.

The API addresses are also built into the apps and the server settings:

- `https://api.omnivosoft.com` is the GitHub repository variable `PRODUCTION_API_URL`, and
  `https://demo-api.omnivosoft.com` is `DEMO_API_URL`. Each is built into its app's JavaScript, so
  changing one needs a new build.
- `https://app.omnivosoft.com` is `PRODUCTION_APP_URL`, and `https://demo.omnivosoft.com` is
  `DEMO_APP_URL`: the GitHub environments' links. The website reads its stack's app address when
  it starts (`APP_URL`, made from `APP_HOST` in `compose.yml`), for "Sign in", "Start free trial"
  and the plans' buttons. Since step 23c nothing is built into the website.
- `https://admin.omnivosoft.com` is `PRODUCTION_ADMIN_URL`, and `https://omnivosoft.com` is
  `PRODUCTION_SITE_URL` (the demo's: `DEMO_ADMIN_URL`, `DEMO_SITE_URL`). Both are built into the
  console in the `web` image: it calls the API on its own address, and the website's is the start
  of its preview link.
- Each stack's `.env` (`/srv/omnivo/.env`, `/srv/omnivo-demo/.env`) has `APP_HOST`, `API_HOST`,
  `FILES_HOST`, `MAIL_HOST`, `SHOP_HOST`, `SITE_HOST` and `ADMIN_HOST`, and `SHOP_BASE_DOMAIN`, the
  end of every workspace's shop address (`omnivosoft.com` in production, `demo-shop.omnivosoft.com`
  in the demo).
- Renaming an address means: a new tunnel route in Cloudflare, the `.env` line, the GitHub
  variable, and a new deploy. Do all of them together. Renaming the console's host also means its
  Access application; renaming the website's host, the two website rules (the Cache Rule and the
  URL rewrite).

## Free for later

| Address | Planned use |
| --- | --- |
| New server for production | Production on a server of its own, apart from the demo, when many real customers keep their books here |

## Accounts behind the addresses

| Service | Where | What it holds |
| --- | --- | --- |
| Cloudflare | `dash.cloudflare.com` | The domain, its DNS records, HTTPS, and the tunnels (**Zero Trust → Networks → Tunnels → omnivo** and **omnivo-demo**). Since step 23c also: the two Access applications for the consoles (**Zero Trust → Access → Applications**), the website's Cache Rule and URL rewrite rule, and one API token per stack that may only clear the cache (**My Profile → API Tokens**). Since step 29f: Cloudflare for SaaS (**SSL/TLS → Custom Hostnames**: the fallback origin and every workspace's own domain) and production's own token that may only edit custom hostnames |
| GitHub | `github.com/AlEkramHossainAbir/Omnivo` | The code, CI and the deploys (**Actions**), the deploy secrets (repository secrets `VPS_*`), the `demo` and `production` environments |
| GitHub Container Registry | `ghcr.io/alekramhossainabir/omnivo-api`, `omnivo-migrate`, `omnivo-web`, `omnivo-shop`, `omnivo-website` | The built images the server runs |
| The VPS | The VPS access sheet (not in the repo) | The server itself. Only SSH is open |

## When something changes

- **The home IP changes:** the addresses above keep working, because the tunnels connect out by
  themselves. Only the automatic deploys stop. See "When the home IP changes" in
  [vps-deploy.en.md](vps-deploy.en.md).
- **A new address is needed:** the tunnels' routes are managed from the server, not the Cloudflare
  dashboard. See "A new address on the tunnel" in [vps-deploy.en.md](vps-deploy.en.md).
- **Real email:** add the sending service's `SPF`, `DKIM` and `DMARC` records in Cloudflare's DNS.
