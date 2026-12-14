# Omnivo on the home VPS

The home VPS runs **two separate copies** of Omnivo:

- **Production** (`app.omnivosoft.com`): what the users use. It changes only when a pull request
  is merged into `main`.
- **Demo** (`demo.omnivosoft.com`): the staging copy. Every push to `dev` lands here, so the team
  can check a change before the users get it.

Each copy is its own Docker Compose stack with its **own database**, job queue, file storage,
Mailpit and Cloudflare Tunnel. Nothing is shared between them except the machine. Testing on the
demo can never change a user's data.

Both stacks use the files in [`infra/staging/`](../infra/staging/) (the folder kept its old
name), which are explained line by line in [staging-deploy.en.md](staging-deploy.en.md). This page
says what is different on this server and how to run it day to day. All the addresses are listed
in [domains.en.md](domains.en.md).

This repository is public, so the server's IP address, SSH port and user names are not written
here. They are in the VPS access sheet and in the `myvps` entry of `~/.ssh/config` on your Mac.

## The addresses

| Production (from `main`) | Demo (from `dev`) | What it is |
| --- | --- | --- |
| `https://app.omnivosoft.com` | `https://demo.omnivosoft.com` | The ERP app |
| `https://api.omnivosoft.com` | `https://demo-api.omnivosoft.com` | The API (`/health` answers `{"status":"ok"}`) |
| `https://files.omnivosoft.com` | `https://demo-files.omnivosoft.com` | File storage (MinIO). The browser uploads and downloads here with signed links. Only the shop's photos (`/omnivo/storefront/…`) are public |
| `https://mail.omnivosoft.com` | `https://demo-mail.omnivosoft.com` | Mailpit: every email that stack sends lands here. User `tester`, each stack has its own password |
| `https://<subdomain>.omnivosoft.com` | (none) | Production: each workspace's real shop (the `shop` service with `SHOP_SOURCE=api`), such as `nirvorshop.omnivosoft.com`, through the wildcard DNS record `*`. See [Workspace shops](#workspace-shops) |
| `https://shop.omnivosoft.com` | `https://demo-shop.omnivosoft.com` | Production: no shop of its own (`shop` is reserved); the deploy checks `/health` here. Demo: the mock shop (`SHOP_SOURCE=mock`), so nothing in it is real, and a deploy forgets its orders |
| A workspace's own domain (`https://www.sunanshop.com`) | (none) | Production, since step 29f: a launched shop on its workspace's own domain, through Cloudflare for SaaS. Its `CNAME` points at `shop.omnivosoft.com`. See [Shops on their own domains](#shops-on-their-own-domains) |
| `https://omnivosoft.com` | `https://demo-site.omnivosoft.com` | The marketing website (`apps/website`). Since step 23c a small server of its own (the `website` container), which draws the pricing section from the newest release of the plans. Cloudflare keeps the home page for 5 minutes. On production `www.omnivosoft.com` redirects to it. Search engines are told not to list it until `.env` says `SITE_INDEXABLE=true` (production only, once the prices are real) |
| `https://admin.omnivosoft.com` | `https://demo-admin.omnivosoft.com` | The Admin console (`apps/admin`): the Omnivo team's plans, releases and people. Files inside the `web` image. Cloudflare Access lets only the team reach it, then the console's own sign-in (password and a code from an authenticator app) follows. See [The website and the Admin console](#the-website-and-the-admin-console) |

The website's host is `SITE_HOST` in each stack's `.env` (`omnivosoft.com` in `/srv/omnivo/.env`,
`demo-site.omnivosoft.com` in `/srv/omnivo-demo/.env`), and the console's is `ADMIN_HOST`
(`admin.omnivosoft.com`, `demo-admin.omnivosoft.com`). Both must be there before the first deploy
that has them, or `compose.yml` and `deploy.sh` refuse to start. Production's two DNS records (`@` and
`www`) are made by hand, as in "A new address on a tunnel" below. The demo's one is made by
`cf tunnel route dns`, with its other names.

The names are one level below the domain (`demo-api.omnivosoft.com`, not
`api.demo.omnivosoft.com`). Cloudflare's free HTTPS certificate covers only one level, so a deeper
name would show a certificate error.

## How the code moves

```text
feature work ──push──> dev ──CI passes──> demo.omnivosoft.com   (demo database)
                        │
                        └──pull request dev → main, merged──> main ──CI passes──> app.omnivosoft.com   (production database)
```

1. Push to `dev`. CI runs the checks, then deploys the demo. Check the change on
   `demo.omnivosoft.com`.
2. When the demo looks right, open a pull request from `dev` to `main` and merge it. CI runs the
   checks again on `main`, then deploys production.
3. A user with Omnivo open sees the update notice ("A new version of Omnivo is ready…") and gets
   the new version on reload. The app never reloads by itself.

A push to `dev` never touches production. A pull request never deploys anything.

**Migrations run on production when `main` is deployed.** A migration that worked on the demo
database runs again, on real data, at that moment. Keep every migration safe for the old code too
(the old API keeps running while it runs).

## How a request reaches the server

```text
browser ──HTTPS──> Cloudflare ──tunnel "omnivo"──────> cloudflared ──> Caddy ──> production's app / api / storage / mail
                              └─tunnel "omnivo-demo"─> cloudflared ──> Caddy ──> demo's app / api / storage / mail
                                                       (each stack has its own two containers)
```

The VPS runs on a home connection. Only SSH is open from outside, and the IP address can
change. So the server opens no web port at all:

- **cloudflared** (the `tunnel` service in `compose.yml`) opens an outgoing connection to
  Cloudflare and keeps it open. Cloudflare sends each visitor's request down this connection. When
  the home IP changes, cloudflared simply connects again, and the site keeps working. Each stack
  runs its own cloudflared with its own tunnel, so each tunnel's requests can only reach its own
  stack.
- **HTTPS ends at Cloudflare.** Caddy only gets plain HTTP from cloudflared, inside Docker's own
  network, so the Caddyfile has `auto_https off` and no Let's Encrypt.
- **The visitor's IP:** Cloudflare puts it in the `CF-Connecting-IP` header. Caddy reads it from
  there and writes it into `X-Forwarded-For` for the API, so the audit log shows the person's real
  address.

The tunnels are called `omnivo` (production) and `omnivo-demo` in Cloudflare (**Zero Trust →
Networks → Tunnels**). Their DNS records are `CNAME`s to the tunnel, made by
`cloudflared tunnel route dns` or by hand. Do not point a demo name at the production tunnel, or
the other way round.

## The server

| | |
| --- | --- |
| Login | `ssh myvps` (the entry in `~/.ssh/config` on the Mac) |
| Machine | 2 vCPU, 3 GB RAM, 30 GB disk, x86-64, Ubuntu 24.04 |
| Swap | 2 GB, in `/swapfile` |
| Docker | Docker Engine and the Compose plugin, from Docker's own apt repository |
| App user | `deploy` (in the `docker` group) |
| Production stack | `/srv/omnivo`, Compose project `omnivo-production` |
| Demo stack | `/srv/omnivo-demo`, Compose project `omnivo-demo` |
| Settings and secrets | `.env` in each folder, mode `600`, made on the server with `openssl rand`. The two have different secrets |

Docker names a stack's volumes after its project (`omnivo-production_db-data` holds production's
database). The name is set in `.env` (`COMPOSE_PROJECT_NAME`); `compose.yml` refuses to start
without it, so a stack never falls back to the folder's name and never picks up the other stack's
containers. Never change it on a running stack: a new name starts an empty database next to the
old one.

The VPS owner says: the host may reboot around 22:00 UTC for updates, and there are **no
backups** of the VM. Every container has `restart: unless-stopped`, and Docker starts at boot, so
both stacks come back by themselves after a reboot.

To run a command as the app user:

```bash
ssh myvps
sudo -iu deploy
cd /srv/omnivo          # production
# cd /srv/omnivo-demo   # demo
docker compose ps
```

`docker compose` always acts on the stack of the folder you are in. Check the folder before a
`down`, a `restore.sh` or anything else that changes data.

## Deploys

When CI's checks pass, GitHub Actions ([`deploy.yml`](../.github/workflows/deploy.yml)) builds five
images (`api`, `migrate`, `web`, `shop`, `website`), pushes them to GHCR, logs in to the server as `deploy`
over SSH, copies the stack files into that target's folder and runs
`./deploy.sh <commit> <target>`. Nothing has to be done by hand.

- `api`, `migrate`, `shop` and `website` are tagged with the commit and are the same for both
  targets. The website reads the app's address when it starts (`APP_URL` in `compose.yml`).
- `web` has the API's address built into the app's JavaScript, and the console's own address and
  the website's built into the console's, so it is tagged `<commit>-demo` or `<commit>-production`.
- `deploy.sh` refuses a build whose target is not the folder's `DEPLOY_TARGET`.
- A production deploy refuses a commit that is not on `main`, also from the **Run workflow**
  button.

GitHub settings it uses:

| Where | Name | Value |
| --- | --- | --- |
| Repository secret | `VPS_SSH_HOST` | The VPS's IP address |
| Repository secret | `VPS_SSH_PORT` | The VPS's SSH port (not 22) |
| Repository secret | `VPS_SSH_USER` | `deploy` |
| Repository secret | `VPS_SSH_KEY` | The private half of the deploy key. Only GitHub has it |
| Repository secret | `VPS_KNOWN_HOSTS` | The server's SSH fingerprints |
| Repository variable | `DEMO_API_URL` | `https://demo-api.omnivosoft.com` (built into the demo app) |
| Repository variable | `DEMO_APP_URL` | `https://demo.omnivosoft.com` (the `demo` environment's link) |
| Repository variable | `DEMO_ADMIN_URL` | `https://demo-admin.omnivosoft.com` (built into the demo console: it calls the API there) |
| Repository variable | `DEMO_SITE_URL` | `https://demo-site.omnivosoft.com` (built into the demo console, for the preview link) |
| Repository variable | `PRODUCTION_API_URL` | `https://api.omnivosoft.com` (built into the production app) |
| Repository variable | `PRODUCTION_APP_URL` | `https://app.omnivosoft.com` |
| Repository variable | `PRODUCTION_ADMIN_URL` | `https://admin.omnivosoft.com` |
| Repository variable | `PRODUCTION_SITE_URL` | `https://omnivosoft.com` |
| Environments | `demo`, `production` | The deploy history of each. `production` allows only the `main` branch |

The secrets are **repository** secrets, because both stacks are on the same server. The variables
must be **repository** variables too: the build job has no environment, so it cannot see
environment variables, and the app would be built without the API's address. A deploy stops at
"Check the target" while one of its target's four variables is missing.

To deploy an older build again, run on the server, in that stack's folder:
`./deploy.sh <full commit hash>`. Every deploy is listed in `deploys.log` in the folder. Or use
**Actions → Deploy → Run workflow**, pick the target and type the commit.

## Real email (production)

Production sends real email through Resend when its `.env` has `SMTP_URL`; the demo has none and sends
everything to Mailpit. The SMS stay in Mailpit on both stacks (`SMS_SMTP_URL` in `compose.yml`). Setup,
checks and fixes: [email-resend.en.md](email-resend.en.md).

## The website and the Admin console

Since step 23c the website and the Admin console work like this, on both stacks:

- **The website is a server.** The `website` container draws each page when it is asked. The home
  page asks the API (inside Docker's network, `http://api:3000`) for the newest release of the plans
  and draws the pricing section from it. With no release yet, the section and its menu links are
  left out. When the API does not answer, the website uses the last answer it got.
- **Cloudflare keeps the home page for 5 minutes.** The page says so itself
  (`Cache-Control: public, max-age=0, s-maxage=300`; 30 seconds when the pricing section is missing).
  So a busy day costs the server almost nothing. The preview page (`/pricing/preview`) is never
  kept (`no-store`): it shows a draft.
- **Publish clears that copy.** After a release is published (or an old one is put back), the
  worker asks Cloudflare to clear `https://<SITE_HOST>/`, and the new price shows within seconds.
  This needs the purge token below. Without it, nothing is cleared, and the new price shows within
  5 minutes.
- **The console is a set of files in the `web` image**, at `ADMIN_HOST`. That host also passes
  `/staff-auth/*` and `/admin/*` to the API, so the console talks to the API on its own address.
  The API's own host answers 404 to those paths. So every staff request goes through Cloudflare
  Access first.
- **Cloudflare Access stands in front of the console.** Only the team's email addresses get in,
  with a code Cloudflare sends by email. Then the console asks for its own sign-in (password, then
  a code from an authenticator app).

### Setting them up (once, step 23c)

Do these steps for the demo, push to `dev`, check the demo, and only then do them for production
and merge into `main`. The order matters: a deploy stops, and changes nothing, while one of the
first four steps is missing.

**1. `.env`: the console's host name.** In both files, before the first deploy that has the
console:

```bash
deploy$ cd /srv/omnivo-demo && echo 'ADMIN_HOST=demo-admin.omnivosoft.com' >>.env   # demo
deploy$ cd /srv/omnivo && echo 'ADMIN_HOST=admin.omnivosoft.com' >>.env             # production
```

Without it, `compose.yml` and `deploy.sh` refuse to start. Leave `SITE_INDEXABLE` out for now
(see step 8).

**2. GitHub: four repository variables.** The `web` image builds the console with its own address
(it calls the API there) and the website's (for the preview link):

```bash
$ gh variable set DEMO_ADMIN_URL --body https://demo-admin.omnivosoft.com
$ gh variable set DEMO_SITE_URL --body https://demo-site.omnivosoft.com
$ gh variable set PRODUCTION_ADMIN_URL --body https://admin.omnivosoft.com
$ gh variable set PRODUCTION_SITE_URL --body https://omnivosoft.com
```

The old variables `DEMO_APP_URL` and `PRODUCTION_APP_URL` stay: they are the environments' links.

**3. Cloudflare Access: one application per console.** This must exist before the console answers
on the internet, so do it before the tunnel name (step 4) and, for production, before the merge
into `main`.

In the Cloudflare dashboard → **Zero Trust → Access → Applications** → **Add an application** →
**Self-hosted**:

- **Application name:** `Omnivo admin (demo)` or `Omnivo admin (production)`.
- **Session duration:** 12 hours (the console's own sign-in also lasts at most 12 hours).
- **Public hostname:** subdomain `demo-admin` (or `admin`), domain `omnivosoft.com`, path empty
  (the whole host).
- **Policy:** name `Omnivo team`, action **Allow**, **Include → Emails**: the email address of
  each team member, the same one they sign in to the console with.
- **Login methods:** **One-time PIN** (Cloudflare emails a code; nothing else to set up).

Why before anything else: on production, the `*` DNS record already sends `admin.omnivosoft.com`
to the production tunnel. So the console answers the moment the new build runs, even before
step 4. Without Access, anyone could open its sign-in page. (They would still need a team
member's password and code, and the wrong tries are counted and limited, but the page should not
be public at all.) `deploy.sh` checks it twice: before it pulls the images and again after the
new build is up, it asks `https://<ADMIN_HOST>/`. Any `2xx` answer means the console is open to
anyone, and the deploy stops with "the Admin console is open to anyone". The check after `up`
is the one that counts: if it fails, the new build is already running, so make the Access
application at once and run the deploy again.

The team is two lists: this Access policy (who may reach the page) and the console's Team page
(who may sign in, filled by the `staff` command below). Add a new person to both. When someone
leaves, remove them from both: the Team page ends their console sign-ins at once, and their
Access session ends after at most 12 hours (or revoke it in **Zero Trust → Users**).

**4. The console's DNS record.** Only the demo needs a new one (`demo-admin` would otherwise go to
production through `*`, where the name is reserved and answers 404). Production can keep using the
`*` record, or get its own `admin` record for clarity; both reach the same tunnel.

```bash
deploy$ cf tunnel login
deploy$ cf tunnel route dns omnivo-demo demo-admin.omnivosoft.com
deploy$ cf tunnel route dns omnivo admin.omnivosoft.com            # optional, production
deploy$ rm /home/deploy/.cloudflared/cert.pem
```

(`cf` is the function from [A new address on a tunnel](#a-new-address-on-a-tunnel), where the
by-hand way is too.)

**5. Cloudflare: two rules for the website's cache.** Both rules are for the zone, so each is made
once and covers both websites. In the dashboard → `omnivosoft.com`:

- **Caching → Cache Rules → Create rule.** Name `Website pages`. **Custom filter expression:**
  Hostname **is in** `omnivosoft.com` and `demo-site.omnivosoft.com`. **Cache eligibility:**
  Eligible for cache. **Edge TTL:** "Use cache-control header if present, bypass cache if not".
  **Browser TTL:** Respect origin. Leave the cache key as it is.

  Cloudflare keeps no HTML page by itself. This rule lets it keep the website's pages, for as
  long as each page says (`s-maxage`), and nothing that says nothing (`/health`).
- **Rules → Transform Rules → URL Rewrite → Create rule.** Name `Website home without query`.
  **Custom filter expression:** Hostname **is in** `omnivosoft.com` and `demo-site.omnivosoft.com`,
  **and** URI Path **equals** `/`. **Then:** Path **Preserve**; Query **Rewrite to… Static**, with
  the value **empty**.

  The purge clears the address `https://<SITE_HOST>/`. A link from an advert
  (`/?utm_source=facebook`) would be a copy of its own at Cloudflare, and the purge would not clear
  it: its visitors could see the old price for up to 5 minutes. The rewrite takes the query away
  before the cache, so every `/?…` is the same copy. The browser's address keeps the query, so a
  script on the page still sees it. (Decision 4 of step 23c planned the cache rule's "Ignore query
  string" for this. Cloudflare offers that one only on paid plans; this rewrite works on the Free
  plan. On a paid plan either is fine.)

**6. The purge token (optional, recommended).** Without it, a new price shows within 5 minutes
instead of seconds.

- The zone id: `omnivosoft.com` → **Overview** → **API** (bottom right) → **Zone ID** (32 hex
  digits). The same for both stacks.
- The token: **My Profile → API Tokens → Create Token → Create Custom Token**. Name
  `omnivo-demo website purge` (one token per stack, so one can be revoked alone). **Permissions:**
  Zone · Cache Purge · Purge. **Zone Resources:** Include · Specific zone · `omnivosoft.com`. No IP
  filter (the home IP changes). Cloudflare shows the token once.
- Put both in that stack's `.env` with `nano .env`, not with `echo`, so the token stays out of
  the shell's history:

  ```text
  CLOUDFLARE_ZONE_ID=<the zone id>
  CLOUDFLARE_PURGE_TOKEN=<the token>
  ```

  Both or neither: with only one, the worker refuses to start and its log names the missing one.
  The next deploy uses them, or at once: `docker compose up -d worker`.

**7. Deploy.** Push to `dev` (the demo), check it (step 9), then do steps 1–6 for production and
merge into `main`. The new `website` container starts with the deploy. On a new stack the website
shows no pricing section until the first release is published in the console.

**8. Search engines (production only, later).** The website tells search engines not to list it
while the prices are placeholders. Once the plans and prices in the console are real and
published, add `SITE_INDEXABLE=true` to `/srv/omnivo/.env` and run `docker compose up -d web`
(Caddy reads the name when it starts). The demo never sets it.

**9. Checks.** From any computer:

```bash
$ curl -sI https://demo-site.omnivosoft.com/ | grep -iE '^(cache-control|cf-cache-status|x-robots-tag)'
```

The first time: `cache-control: public, max-age=0, s-maxage=300`, `cf-cache-status: MISS` (or
`EXPIRED`), and `x-robots-tag: noindex, nofollow`. Run it again: `HIT`. Then:

- `curl -sI 'https://demo-site.omnivosoft.com/?utm_source=test'` also says `HIT` (the rewrite).
- `curl -sI https://demo-site.omnivosoft.com/pricing/preview` says `cache-control: no-store`, and
  `cf-cache-status` is `DYNAMIC` or `BYPASS`, never `HIT`.
- `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://demo-admin.omnivosoft.com/`
  prints `302` and an address on `cloudflareaccess.com`.
- In a browser, `https://demo-admin.omnivosoft.com` asks for your email, then for Cloudflare's code,
  then shows the console's own sign-in.
- Publish a release in the console. Within a few seconds the worker's log says so, and the next
  `curl -sI` of the home page says `MISS` and shows the new price:

  ```bash
  deploy$ docker compose logs --since 5m worker | grep -i 'pricing page'
  ```

  "the website's pricing page cleared from the CDN" means it worked. "no CDN purge set up" means
  step 6 is not done. "website purge … failed" names Cloudflare's answer: a `403` is a token
  without the Cache Purge right or for another zone.

### When something goes wrong

- **The deploy stops with "the Admin console is open to anyone":** the Access application is
  missing, or its host name is not exactly `ADMIN_HOST`. Fix it in Zero Trust, then run the deploy
  again (**Actions → Deploy → Run workflow**, or `./deploy.sh <commit>` on the server).
- **The deploy stops at "Check the target":** one of the four repository variables of step 2 is
  missing for that target.
- **The website has no pricing section:** no release is published yet, or the API is down and the
  website has never got an answer since it started (`docker compose logs website`).
- **The console's calls fail after some hours, and a reload fixes it:** the Access session ended
  (12 hours). The reload signs in to Access again.
- **The console's sign-in cannot reach the API:** the repository variable `<TARGET>_ADMIN_URL`
  must be the console's own address (`https://demo-admin.omnivosoft.com`), not the API's. The
  console calls the API on that address, and the API's own host answers 404 to the staff's paths
  on purpose. Fix the variable, then deploy again (it is built into the `web` image).

## The Omnivo team (the `staff` command)

People join the console's team only by a command on the server (step 23b). It runs in a one-off
container of the API's image, with the running API's settings, as the `deploy` user in the
stack's folder:

```bash
deploy$ cd /srv/omnivo                    # or /srv/omnivo-demo
deploy$ export MIGRATOR_DATABASE_URL="postgres://omnivo_migrator:$(grep '^MIGRATOR_DB_PASSWORD=' .env | cut -d= -f2-)@db:5432/omnivo"
deploy$ read -rs PW                       # type the new person's password, then Enter (nothing shows)
deploy$ printf '%s' "$PW" | docker compose run --rm -T --no-deps -e MIGRATOR_DATABASE_URL api \
          node dist/staff-cli.js add --email nusrat@example.com --role super_admin --name "Nusrat Jahan" --password-stdin
deploy$ unset PW MIGRATOR_DATABASE_URL
```

- `run --rm` starts a new container from the `api` service (the same image and settings as the
  running API) and removes it after. `--no-deps` leaves the other containers alone: the database
  is already running.
- `-T` gives the command no terminal, so the password can come through the pipe.
  `--password-stdin` reads it from there, so it never appears in the command line, where `ps`
  and the shell's history would show it.
- `-e MIGRATOR_DATABASE_URL` with no value passes the shell's own value. Only the migrator role may
  add someone to the team. The password in `.env` is hex (`openssl rand -hex`), so it needs no
  escaping in the address.
- Someone who already has an Omnivo account (the same email in the ERP) keeps their password: leave
  out `--name`, `--password-stdin` and the pipe.
- Roles: `super_admin`, `catalog_manager`, `support`, `finance`. The first person must be a
  `super_admin`; after that, a super admin changes roles on the Team page.
- The other commands, with the same `export` first: `node dist/staff-cli.js list`, and
  `node dist/staff-cli.js reset-two-step --email …` for a super admin who lost both the
  authenticator app and the recovery codes, when no other super admin can reset them.

Then add the same email to the Access policy (step 3 above). The person's first sign-in to the
console sets up the authenticator app and shows the 10 recovery codes once.

## Setting up the two stacks (once, 25 Nov 2026)

The full checklist, with checks after each step and the setup of a new computer, is
[demo-production-rollout.en.md](demo-production-rollout.en.md). This section is the short form.

Until 25 Nov 2026, every push to `dev` went to `app.omnivosoft.com`, and it held only test data
(no users, no testers kept). So production starts **empty**: the old stack (Compose project
`omnivo-staging`) and all its data are deleted, and the first deploy from `main` makes a new,
empty database. Do the steps in this order: a deploy fails, but changes nothing, when a step
before it is missing.

### 1. Production starts empty

Do this just before step 5.2 (the merge into `main`). From here until the production deploy ends,
`app.omnivosoft.com` does not answer.

```bash
ssh myvps
sudo -iu deploy
cd /srv/omnivo
./backup.sh                              # one last copy of the test data, just in case
cp .env backups/.env.before-split
docker compose down -v --remove-orphans  # deletes the old stack's containers and every volume
# The old .env has no COMPOSE_PROJECT_NAME yet, so the down above still used the old name
# (omnivo-staging, from the old compose.yml still in this folder). Check that nothing is left:
docker volume ls | grep omnivo-staging   # must print nothing
cat >>.env <<'EOF'
DEPLOY_TARGET=production
COMPOSE_PROJECT_NAME=omnivo-production
MAIL_FROM_NAME=Omnivo
EOF
sed -i "s/^MAIL_UI_PASSWORD=.*/MAIL_UI_PASSWORD=$(openssl rand -hex 8)/" .env   # testers had the old one
```

The database passwords may stay: the new database's roles are made from `.env` on its first
start. Production's backup cron keeps working (same folder).

### 2. The demo's tunnel and addresses

```bash
ssh myvps
sudo -iu deploy
cf() { docker run --rm --user "$(id -u):$(id -g)" -e HOME=/cf -v /home/deploy/.cloudflared:/cf/.cloudflared cloudflare/cloudflared:2026.10.6 "$@"; }
cf tunnel login            # prints a link: open it, pick omnivosoft.com, click Authorize (10 minutes)
cf tunnel create omnivo-demo
for h in demo demo-api demo-files demo-mail demo-shop demo-site; do cf tunnel route dns omnivo-demo "$h.omnivosoft.com"; done
cf tunnel token omnivo-demo   # the demo's CLOUDFLARE_TUNNEL_TOKEN, for step 3
rm /home/deploy/.cloudflared/cert.pem   # delete the login again
```

### 3. The demo's folder and `.env`

```bash
sudo install -d -o deploy -g deploy -m 750 /srv/omnivo-demo
sudo -iu deploy
cd /srv/omnivo-demo
# .env.example comes from the repo: copy infra/staging/.env.example here first (scp from the Mac)
cp .env.example .env && chmod 600 .env
for k in POSTGRES_PASSWORD MIGRATOR_DB_PASSWORD APP_DB_PASSWORD WORKER_DB_PASSWORD \
  BETTER_AUTH_SECRET JWT_SECRET MINIO_ROOT_PASSWORD S3_APP_SECRET; do
  sed -i "s/^$k=\$/$k=$(openssl rand -hex 32)/" .env
done
sed -i "s/^MAIL_UI_PASSWORD=\$/MAIL_UI_PASSWORD=$(openssl rand -hex 8)/" .env
nano .env
```

In `nano`, set the host names to `demo`, `demo-api`, `demo-files`, `demo-mail`, `demo-shop` and
`demo-site` `.omnivosoft.com` (`SITE_HOST=demo-site.omnivosoft.com`), `MAIL_FROM_DOMAIN=omnivosoft.com`, `REGISTRY` (the same as production's),
and `CLOUDFLARE_TUNNEL_TOKEN` (from step 2). Keep `DEPLOY_TARGET=demo` and
`COMPOSE_PROJECT_NAME=omnivo-demo`. Then check that only `IMAGE_TAG` is empty:

```bash
grep -E '^[A-Z_]+=$' .env      # must print only IMAGE_TAG=
```

Every secret is new: the demo shares no password with production. Keep a copy of this `.env` in
the password manager too.

### 4. GitHub

A new deploy key (the old one was only in the `staging` environment, whose secrets cannot be read
back):

```bash
ssh-keygen -t ed25519 -N '' -C omnivo-deploy -f ./omnivo-deploy
ssh myvps 'sudo tee -a /home/deploy/.ssh/authorized_keys' < omnivo-deploy.pub
gh secret set VPS_SSH_KEY < omnivo-deploy
gh secret set VPS_SSH_HOST --body <the VPS IP>
gh secret set VPS_SSH_PORT --body <the SSH port>
gh secret set VPS_SSH_USER --body deploy
ssh-keyscan -p <the SSH port> -t ed25519,ecdsa,rsa <the VPS IP> 2>/dev/null | gh secret set VPS_KNOWN_HOSTS
rm omnivo-deploy omnivo-deploy.pub

gh variable set DEMO_API_URL --body https://demo-api.omnivosoft.com
gh variable set DEMO_APP_URL --body https://demo.omnivosoft.com
gh variable set PRODUCTION_API_URL --body https://api.omnivosoft.com
gh variable set PRODUCTION_APP_URL --body https://app.omnivosoft.com

gh api -X PUT repos/{owner}/{repo}/environments/demo
gh api -X PUT repos/{owner}/{repo}/environments/production \
  --input - <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
gh api -X POST repos/{owner}/{repo}/environments/production/deployment-branch-policies -f name=main -f type=branch
```

### 5. Push to `dev`, then merge into `main`

Production's database is empty, so its first deploy runs every migration of `main` from the start.

1. Push the split to `dev`. CI deploys the demo. Check `https://demo-api.omnivosoft.com/health`,
   sign up on `https://demo.omnivosoft.com` and find the welcome email on
   `https://demo-mail.omnivosoft.com`.
2. Do step 1 (production starts empty). Then open a pull request from `dev` to `main` and merge
   it. CI deploys production. Check `https://api.omnivosoft.com/health`, and sign up on
   `https://app.omnivosoft.com` as the first real workspace.

### 6. Clean up

When both deploys worked: delete the `staging` environment (**Settings → Environments**), the
repository variables `STAGING_API_URL` and `STAGING_APP_URL`, and the old deploy key's line in
`/home/deploy/.ssh/authorized_keys` (the one that is not `omnivo-deploy`).

## When the home IP changes

The websites keep working (the tunnels do not care about the IP). Only SSH, and so the
automatic deploys, stop working, because they use the old IP. Ask the VPS owner for the new IP,
then:

```bash
# 1. GitHub Actions
gh secret set VPS_SSH_HOST --body <new IP>
ssh-keyscan -p <SSH port> -t ed25519,ecdsa,rsa <new IP> 2>/dev/null | gh secret set VPS_KNOWN_HOSTS
# 2. Your Mac: change HostName in the "Host myvps" entry of ~/.ssh/config
```

Then re-run the failed deploy in **Actions**.

## A new address on a tunnel

The tunnels were made from the server with `cloudflared` commands, so their routes are managed
there, not in the Cloudflare dashboard. The Cloudflare login that allows this is deleted after each
use, because it can change every DNS record of the domain. To add an address:

```bash
ssh myvps
sudo -iu deploy
cf() { docker run --rm --user "$(id -u):$(id -g)" -e HOME=/cf -v /home/deploy/.cloudflared:/cf/.cloudflared cloudflare/cloudflared:2026.10.6 "$@"; }
cf tunnel login            # prints a link: open it, pick omnivosoft.com, click Authorize
cf tunnel route dns omnivo new.omnivosoft.com             # production
cf tunnel route dns omnivo-demo demo-new.omnivosoft.com   # demo
rm /home/deploy/.cloudflared/cert.pem   # delete the login again
```

Then add the site to the Caddyfile. The link works for about 10 minutes.

There is a shorter way that needs no login on the server. `route dns` only makes one DNS record,
so you can make the same record by hand: in the Cloudflare dashboard → `omnivosoft.com` → **DNS**
→ **Add record**, type `CNAME`, the name, target `<tunnel id>.cfargotunnel.com`, **Proxied** on.
Each tunnel's id is the name of its `.json` file in `/home/deploy/.cloudflared/` on the server
(`cf tunnel list` shows which is which). The tunnel sends every name to its stack's Caddy, so
nothing changes in the tunnel itself.

A new site in the Caddyfile that reads a new `.env` name (like `SHOP_HOST`) needs that line in
**both** `.env` files **before** the deploy. `compose.yml` refuses to start without it, and the
demo's deploy comes first.

## Workspace shops

In production every workspace that opens its shop gets `https://<subdomain>.omnivosoft.com`. Four
things make that work:

1. **DNS.** One proxied `CNAME` record named `*` (the whole name is `*.omnivosoft.com`), target
   `<production tunnel id>.cfargotunnel.com`. It covers every name that has no record of its own.
   The named records (`app`, `api`, every `demo-*` name) still win, so nothing else moves. The
   free certificate covers `*.omnivosoft.com`.
2. **Caddy.** The shop's site is `http://{$SHOP_HOST}, http://*.{$SHOP_BASE_DOMAIN}`. Caddy matches
   exact names first, so `app.`, `api.` and the others keep their own sites. The Host header goes
   to the shop unchanged, and the shop's name is taken from it.
3. **`.env`.** These lines are in both files:

   | Name | Production | Demo |
   | --- | --- | --- |
   | `SHOP_SOURCE` | `api` | `mock` |
   | `SHOP_BASE_DOMAIN` | `omnivosoft.com` | `demo-shop.omnivosoft.com` |
   | `STOREFRONT_SHOP_KEY` | `openssl rand -hex 32` | its own `openssl rand -hex 32` |
   | `CREDENTIALS_KEY` | `openssl rand -base64 32` | its own `openssl rand -base64 32` |

   `compose.yml` gives `STOREFRONT_SHOP_KEY` to the API and, as `SHOP_API_KEY`, to the shop, so the
   two always match. `CREDENTIALS_KEY` seals the workspaces' SSLCommerz passwords and courier keys.
   Keep it in the password manager: if it is lost or changed, every saved password and key must be
   typed again. Do not set `SHOP_PUBLIC_PORT`: in production a shop's address has no port.

   One more line is optional, `SHOP_SMS_LIVE` (step 34a). Leave it `false` on production until a real
   SMS provider sends the SMS: while it is `false`, a shop owner can't newly pick "SMS code" as the
   check of Cash on Delivery orders, because the code would only reach Mailpit and the order would be
   deleted after an hour. A shop that already uses the code keeps it. The demo can set `true`.
4. **Health check.** The shop's container and `deploy.sh` check `/health`. It answers on any host
   without asking the API. With the API source, `/` on `127.0.0.1` or on `shop.omnivosoft.com` is
   no shop and answers 404.

A shopper sees a workspace's shop only after the workspace opens it (Storefront → Shop settings →
"Open the shop"). A product shows only after "Show in the shop" in its listing. Until a shop opens,
its address shows "No shop has this address". That is also the quickest check that DNS, the tunnel,
Caddy, the shop and the API are all connected.

## Shops on their own domains

Since step 29f a workspace can open its shop on its own domain, such as `www.sunanshop.com`
(guide: [step-29-storefront-designs.en.md](step-29-storefront-designs.en.md), section 15). The
workspace does it itself: **Shop settings → Your own domain**. Production only: the demo has no
token, so its card says own domains are not available there (decision G8).

### How a request reaches the shop

```text
shopper ──HTTPS──> www.sunanshop.com ──CNAME──> shop.omnivosoft.com (the fallback origin)
        ──> Cloudflare (custom hostname, its own certificate) ──tunnel "omnivo"──> Caddy's catch-all ──> shop
```

- **The workspace adds one DNS record** at its own DNS provider: a `CNAME` from `www` to
  `shop.omnivosoft.com`. The card shows it, with a Copy button. No `TXT` record: Cloudflare checks
  the certificate over HTTP through that same `CNAME` (decision G3).
- **Cloudflare for SaaS** knows the name as a *custom hostname* of our zone. The worker makes it
  when the workspace adds the domain, and asks Cloudflare every 5 minutes until the name and its
  certificate are active. Then the card says Active and the bell rings. A name that waits 7 days
  is "timed out"; the card's "Check again" starts the week again.
- **The fallback origin** is where Cloudflare sends every custom hostname: `shop.omnivosoft.com`,
  the record that already goes to the production tunnel. Cloudflare keeps the shop's own name in
  the `Host` header.
- **The tunnel** sends every name it gets to Caddy (`compose.yml` runs cloudflared with
  `--url http://web:80`, so the tunnel has no list of names). Nothing changes in the tunnel: the
  `*` record's shops reach Caddy the same way.
- **Caddy** has a catch-all site (`http://` with no host name) after its named sites. A custom
  hostname matches no other site, so it lands there and goes to the shop. The catch-all does not
  send `noindex` (decision G7): this is the address search engines should list.
- **The shop** asks the API which launched shop has that name as its active domain. The
  subdomain (`sunanmart.omnivosoft.com`) then answers `301` to the same page on the domain, except
  `/api/*`, the checkout, an order's page and the saved items (decision G5): those read something
  the browser keeps for the old host.

The bare domain (`sunanshop.com`, no `www`) can't have a `CNAME` at most DNS providers, so the
shop lives on `www`. The workspace sets a redirect from the bare domain to `www` at its own DNS
provider or registrar; the card says so.

### Setting it up (once, production)

**1. Check the plan.** Cloudflare → `omnivosoft.com` → **SSL/TLS → Custom Hostnames**. Cloudflare
for SaaS is on the Free plan, and the first 100 custom hostnames cost nothing; each one after that
is billed per month. Check the price on that page before the first real shop, and that the
account has a payment method (Cloudflare asks for one to turn it on, even within the free 100).

**2. Turn it on and set the fallback origin.** On the same page: **Enable Cloudflare for SaaS**,
then **Fallback Origin** → `shop.omnivosoft.com` → **Add Fallback Origin**. The page shows it as
**Active** within a minute. `shop.omnivosoft.com` must stay a proxied (orange cloud) `CNAME` to the
production tunnel, as it is today ([Workspace shops](#workspace-shops)). Never point the fallback
origin at a demo name: every own domain would show the demo's mock shop.

**3. The token.** **My Profile → API Tokens → Create Token → Create Custom Token**. Name
`omnivo custom hostnames`. **Permissions:** Zone · SSL and Certificates · Edit. **Zone
Resources:** Include · Specific zone · `omnivosoft.com`. No IP filter (the home IP changes). One
token for production only; it is not the purge token, so a leaked purge token can't add a name to
the zone, and the other way round. Cloudflare shows the token once.

**4. `.env`.** In `/srv/omnivo/.env`, with `nano .env` (so the token stays out of the shell's
history):

```text
CLOUDFLARE_ZONE_ID=<the zone id, already there if the website purge is set up>
CLOUDFLARE_SAAS_TOKEN=<the token>
SHOP_FALLBACK_ORIGIN=shop.omnivosoft.com
```

All three or none. With one or two, the API and the worker refuse to start, and their logs name
what is missing (`docker compose logs api | tail`). Never add them to the demo's `.env`. The next
deploy uses them, or at once: `docker compose up -d api worker`.

**5. Caddy.** The catch-all comes with the `Caddyfile` of the deploy that has step 29f (the deploy
copies it into the stack's folder). Check that this stack's Caddy has it, from the server:

```bash
deploy$ cd /srv/omnivo
deploy$ docker compose exec -T web wget -qSO- --header 'Host: no-shop.example' http://localhost/health 2>&1
```

It ends with `ok`, the shop's `/health`, reached by a name no site in the `Caddyfile` names, and
the headers above it have no `X-Robots-Tag` line. Without `ok` (the old `Caddyfile` answers such a
name with an empty `200`), the new `Caddyfile` is not running: check that the deploy copied it, then
`docker compose up -d --force-recreate web`.

### The first real run (decision G8)

Before Sunan Mart's domain, try one of your own: a name on a domain you control, such as
`shoptest.<your domain>`, on a test workspace whose shop is launched on production.

1. At your domain's DNS: `CNAME` `shoptest` → `shop.omnivosoft.com`. If that domain is on
   Cloudflare too (another account), make it **DNS only** (grey cloud) for this test.
2. In the app, on the test workspace: **Shop settings → Your own domain**, type
   `shoptest.<your domain>`, **Add domain**. The card says "Waiting for the DNS record".
3. Within 5 to 15 minutes (the worker's check, then Cloudflare's certificate) the card says
   **Active** and the bell rings. The worker's log tells the steps:

   ```bash
   deploy$ docker compose logs --since 30m worker | grep -iE 'domain|custom hostname'
   ```

   Cloudflare's page (**SSL/TLS → Custom Hostnames**) lists the name, with its status and its
   certificate's status.
4. From any computer:

   ```bash
   $ curl -sI https://shoptest.<your domain>/ | grep -iE '^(HTTP|x-robots-tag)'
   $ curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://<subdomain>.omnivosoft.com/c/all
   $ curl -s -o /dev/null -w '%{http_code}\n' https://<subdomain>.omnivosoft.com/checkout
   ```

   The first prints `HTTP/2 200` and no `x-robots-tag`. The second prints `301
   https://shoptest.<your domain>/c/all`. The third prints `200`: the checkout stays where it is.
   Then in a browser: the shop on the domain, a product, the cart, the checkout up to the phone
   code; "View shop" in the app opens the domain.
5. **Remove domain** on the card. Within a minute the subdomain answers `200` again (a browser that
   followed the `301` keeps it for up to an hour), and the name leaves Cloudflare's list. Delete
   the `CNAME`.

Only after this works, tell Sunan Mart to add its record.

### When something goes wrong

- **The card waits for days.** The record is wrong or missing. `dig +short CNAME www.sunanshop.com`
  must print `shop.omnivosoft.com.`. A record that is "proxied" at another Cloudflare account works
  too, but a typo, an `A` record or a record on the bare domain does not. Once it is right, "Check
  again".
- **"Refused" on the card.** Cloudflare would not take the name (Cloudflare's own words are on
  the card). Usually the name belongs to a domain Cloudflare blocks, or a test name was used twice.
  Remove it and add it again once the reason is gone.
- **The certificate stays pending, the name is active.** The domain has a `CAA` record that does
  not allow Cloudflare's certificate authorities. The workspace adds `letsencrypt.org`,
  `pki.goog` and `ssl.com` to it, or removes the `CAA` record.
- **Cloudflare's "Error 1014: CNAME Cross-User Banned"** (or "Error 1001") on the domain.
  Cloudflare has no custom hostname for it: the domain was removed in the app, or the worker has not made it yet (its log says why; with
  no token in `.env`, it makes nothing).
- **"No shop has this address"** on an active domain. The shop is not launched (a domain can be
  added before the launch, decision G4, but it shows the shop only after "Open the shop"), or the
  card is not Active yet in our database (the next 5-minute check).
- **The domain stopped working** (the workspace changed its DNS). Once a day the worker checks
  active domains; one Cloudflare stops serving goes back to "failed": the bell rings, the card shows
  the problem in `warn`, and the subdomain works again by itself (decision G6).
- **The zone's rules.** The website's Cache Rule and URL rewrite name the website's hosts only, so
  they never touch a shop's domain. A future rate limit or WAF rule on the zone applies to every
  custom hostname too, unless it names its hosts.

## Plan payments (Omnivo's own store)

Since step 24b a workspace pays for its plan on Omnivo's own SSLCommerz store. This is not a
workspace's shop store: those are typed in the app and sealed with `CREDENTIALS_KEY`. Omnivo's store
is three names in `.env`, read by the API and the worker (the `x-billing-env` anchor in
`compose.yml`):

| Name | Production | Demo |
| --- | --- | --- |
| `BILLING_STORE_ID` | Omnivo's live store ID | the sandbox store ID |
| `BILLING_STORE_PASSWORD` | the live store password | the sandbox store password |
| `BILLING_STORE_MODE` | `live` | `sandbox` |

- **All three or none.** With none, nothing breaks: the pay routes answer `503
  billing_payments_off`, and the rest of the app works. With only one or two, the API and the worker
  stop at start and name the missing one, so a deploy fails its health check. That is on purpose.
- **Today (no SSLCommerz account yet):** leave all three out of both `.env` files. Nobody can pay
  yet. When the team gets a sandbox store, put it in the demo's `.env` first, pay one plan there, and
  check that the receipt email arrives in the demo's Mailpit. Only then put the live store into
  production's `.env`.
- **Before the first live payment,** fill in Omnivo's name, address and phone in
  `apps/api/src/billing/receipt-seller.ts` (`OMNIVO_SELLER`). A receipt keeps what it was drawn with.
- **The gateway's addresses.** SSLCommerz posts back to the API's own host:
  `https://api.omnivosoft.com/public/v1/billing/sslcommerz/return` and `…/notice` (demo:
  `demo-api.omnivosoft.com`). The API sends these addresses with every payment, so nothing has to be
  typed in the SSLCommerz panel. The return then sends the browser to the app's `/billing` page.
- **Keep the password in the password manager.** Changing it later only needs a new `.env` and
  `docker compose up -d api worker`; nothing is sealed with it.
- **Migrations:** 24b adds 0096–0097 (the payments, add-ons, coupons and receipt counter). They work
  with the old code too, and run at the deploy like every other migration.

## Mailpit

No email leaves the server, on either stack. Every email (welcome, invitations, password resets)
lands in that stack's Mailpit. To see a password:

```bash
ssh myvps 'sudo grep MAIL_UI_PASSWORD /srv/omnivo/.env'        # production
ssh myvps 'sudo grep MAIL_UI_PASSWORD /srv/omnivo-demo/.env'   # demo
```

To invite a customer on production: create the invitation in the app, open the email in
production's Mailpit, copy the link and send it to the customer yourself.

## Backups

`backup.sh` saves a copy of its own stack's database in `backups/` of that folder and keeps 7 days.
Production's runs every night at 03:00 UTC from the `deploy` user's crontab:

```text
0 3 * * * /srv/omnivo/backup.sh >> /srv/omnivo/backups/backup.log 2>&1
```

The demo has no nightly backup: its data is test data. To keep a copy before a risky test, run
`/srv/omnivo-demo/backup.sh` by hand (make `/srv/omnivo-demo/backups` first).

## Cleaning the demo

"Clean the database" always means the **demo**, never production. Production's data belongs to the
users: it is only backed up and, after a mistake, restored.

```bash
ssh myvps
sudo -iu deploy
cd /srv/omnivo-demo
./reset-demo.sh
```

`reset-demo.sh` deletes the demo's database, files, job queue and mail, then starts the same build
on an empty database. It refuses to run unless the folder's `.env` says `DEPLOY_TARGET=demo` and
`COMPOSE_PROJECT_NAME=omnivo-demo`, so it cannot empty production even when run from the wrong
folder. Everyone on the demo has to sign up again afterwards.

These copies are on the same VM, and the VM has no backup. So also copy production's to your Mac
now and then:

```bash
mkdir -p ~/omnivo-backups
scp 'myvps:/srv/omnivo/backups/*.dump' ~/omnivo-backups/
```

Uploaded files (logos, the shop's photos) live in the `storage-data` Docker volume and are not in
the dump. For real customers, plan off-site backups first (see
[home-server-requirements.en.md](home-server-requirements.en.md), Part 3.7).

To restore a dump: `./restore.sh backups/<file>.dump` (as `deploy`, in that stack's folder).

**Keep a copy of both `.env` files in your password manager.** The database passwords and the auth
secrets are only there. If a `.env` is lost, its database cannot be opened and everyone on it is
signed out.

## Memory

3 GB is small for two stacks. One stack used about 1.3 GB after its first deploy, so the two use
most of the RAM, with the 2 GB swap as a safety net. The demo's job queue is capped at 128 MB
(`VALKEY_MAXMEMORY`), production's at 256 MB. Step 23c added one more Node server per stack (the
`website` container), next to the shop's. Check it now and then:

```bash
ssh myvps 'free -h; sudo docker stats --no-stream'
```

If swap is in use most of the time, ask for more RAM, or stop the demo while nobody tests
(`cd /srv/omnivo-demo && docker compose stop`; the next push to `dev` starts it again). A busy demo
can slow production down, because they share the CPU and the disk. Move production to its own
server before many real customers depend on it.

## Disk full

The disk is 30 GB, and most of it goes to Docker images. Every push to `dev` and every merge into
`main` brings five new images. `deploy.sh` removes old ones itself:

- Before the pull, it removes the images that no container uses and that were built more than 48
  hours ago. The images a stack runs are never removed.
- If less than 4 GB is still free, it also removes every unused image built more than 2 hours ago.
  It keeps the newest ones, because the other stack may be in the middle of its own deploy.
- If less than 4 GB is still free after that, it stops before it changes anything, with a message
  that points here. The old build keeps running.
- After a good deploy, it removes the 48-hour-old images again.

An older build that was removed is not lost. `./deploy.sh <commit>` pulls it from GHCR again.

The disk filled up once (3 Dec 2026), when the old `deploy.sh` kept images for 7 days and removed
them only after a good deploy. The pull then failed with `no space left on device`.

To see what uses the disk:

```bash
ssh myvps 'df -h /; sudo docker system df; sudo du -sh /var/lib/containerd /var/lib/docker /var/log /srv/omnivo*/backups'
```

To free space by hand:

```bash
ssh myvps 'sudo docker image prune -af'   # every image no container uses
ssh myvps 'sudo journalctl --vacuum-size=200M'   # old system logs
```

**Never run `docker volume prune` or `docker system prune --volumes`.** Both stacks' databases
and files live in Docker volumes on this server, and these commands can delete them. That
includes production's data. Container logs are not the problem: `compose.yml` caps each one at
10 MB.

After freeing space, run the failed deploy again: `gh run rerun <run id> --failed`, or
**Re-run failed jobs** on the run's page.

## Not on this server yet

- **Real email on production.** Production's emails go to Mailpit, so a user never gets an
  invitation or a password reset by themselves. Before real users sign up on their own, add a
  sending service (Amazon SES, Resend or similar) to production only: the demo keeps Mailpit.
- Real shops on the demo. The demo keeps the mock shop on purpose. Its workspaces' "View shop"
  links go to `<subdomain>.demo-shop.omnivosoft.com`, which has no DNS record (and a two-level
  name would get no free certificate anyway).
- A rate limit for the public shop API. `https://api.omnivosoft.com/public/v1/*` answers anyone, with no
  sign-in. Before a real shop opens, add a Cloudflare rate limiting rule for that path (**Security → WAF → Rate
  limiting rules**). The shop's server calls the API inside Docker's network, so the rule never slows the shop.
- Off-site backups and uptime monitoring.
- A production server of its own, apart from the demo.
- A check of Cloudflare Access's token at Caddy. Access lets only the team reach the console's host,
  but Caddy does not check the `Cf-Access-Jwt-Assertion` header itself. Today that is safe,
  because the tunnel is the only way in to the server. It would matter if the server ever got an
  open web port.
