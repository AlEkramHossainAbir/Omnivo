#!/usr/bin/env bash
# Deploys one build to this folder's stack: ./deploy.sh <image-tag> [demo|production]
# The tag is the git commit that CI built. GitHub Actions runs this over SSH with the target; you
# can run it by hand on the server too, for example to go back to an earlier build. By hand, the
# target may be left out: it is read from .env.
set -euo pipefail
cd "$(dirname "$0")"

TAG="${1:?usage: ./deploy.sh <image-tag> [demo|production]}"
WANT_TARGET="${2:-}"

# The host names, for the checks at the end (they go through Cloudflare, like a visitor). Read
# before IMAGE_TAG is set below: .env holds the tag of the last deploy, and it must not win over
# the new one.
set -a
# shellcheck source=/dev/null
. ./.env
set +a
export IMAGE_TAG="$TAG"

# Two stacks live on this server. These checks stop a deploy that would land in the wrong one:
# a build for demo copied into the production folder, or a .env without its own project name
# (Compose would then reuse another stack's containers and volumes).
: "${COMPOSE_PROJECT_NAME:?COMPOSE_PROJECT_NAME is missing in .env}"
: "${DEPLOY_TARGET:?DEPLOY_TARGET is missing in .env}"
case "$DEPLOY_TARGET" in
demo | production) ;;
*)
  echo "DEPLOY_TARGET in .env must be demo or production, not '$DEPLOY_TARGET'" >&2
  exit 1
  ;;
esac
if [ -n "$WANT_TARGET" ] && [ "$WANT_TARGET" != "$DEPLOY_TARGET" ]; then
  echo "This folder is the $DEPLOY_TARGET stack, but the build is for $WANT_TARGET. Nothing was changed." >&2
  exit 1
fi

: "${ADMIN_HOST:?ADMIN_HOST is missing in .env}"

# Step 23c (decision 10): the Admin console must sit behind Cloudflare Access. Without Access, its
# host answers its page with 200 to anyone. With Access, Cloudflare answers first: a redirect to the
# team's sign-in. So a 2xx from the console's address means Access is missing. A host that does not
# answer at all (its tunnel name is not added yet) is no danger: nobody reaches the console. Another
# answer is not the console either: on production the `*` DNS record already sends admin.<domain> to
# this stack, where the old build's shop answers 404 until the new Caddyfile runs. So the check
# before the pull cannot prove that Access is there; the check after `up` can.
console_is_guarded() {
  local code
  code=$(curl -sS -o /dev/null --max-time 15 -w '%{http_code}' "https://$ADMIN_HOST/") || code=none
  case "$code" in
  2??)
    echo "https://$ADMIN_HOST/ answered $code: the Admin console is open to anyone." >&2
    echo "Make the Cloudflare Access application for $ADMIN_HOST first (docs/vps-deploy.en.md)." >&2
    return 1
    ;;
  none) echo "    $ADMIN_HOST does not answer yet (no tunnel name?), so nobody reaches it" ;;
  *) echo "    $ADMIN_HOST answered $code, not the console's page (Access, or no console yet)" ;;
  esac
}

# Old builds are removed before the pull and again after a deploy. The images either stack runs
# stay, because an image a container uses is never pruned. 48 hours keeps the last few builds for
# a quick `./deploy.sh <older commit>`; an older one is pulled from GHCR again.
prune_old_images() {
  docker image prune -af --filter "until=48h" >/dev/null
}

echo "==> Deploying $TAG to $DEPLOY_TARGET ($COMPOSE_PROJECT_NAME)"

# Before anything changes, so a missing Access application stops the deploy while the old build
# still runs (and the old build has no console to open)
echo "==> Checking that Cloudflare Access guards the console"
console_is_guarded

# The pull needs room for five new images, and a full disk fails it half way ("no space left on
# device", 3 Dec 2026). Pruning only at the end is not enough: a deploy that fails never gets there,
# so each failed one leaves the next with less room. Every `dev` push brings five new images, so
# old builds pile up fast on the 30 GB disk.
echo "==> Making room for the images"
MIN_FREE_GB=4
free_gb() {
  # The images are under /var/lib (containerd's store, or Docker's own on an older setup)
  df -Pk /var/lib | awk 'NR == 2 { print int($4 / 1048576) }'
}
prune_old_images
if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  # Every image no container uses, except those built in the last 2 hours: the other stack may be
  # deploying at the same moment, with its new images pulled but not started yet
  echo "    Less than $MIN_FREE_GB GB free, so removing every unused image older than 2 hours"
  docker image prune -af --filter "until=2h" >/dev/null
fi
if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  echo "Only $(free_gb) GB is free on the server's disk; the pull needs about $MIN_FREE_GB GB." >&2
  echo "Nothing was changed. See \"Disk full\" in docs/vps-deploy.en.md." >&2
  exit 1
fi

echo "==> Pulling images"
docker compose --profile tools pull --quiet migrate api worker web shop website

echo "==> Applying migrations"
# The old API keeps running meanwhile, so every migration must work with the old code too
docker compose run --rm migrate

# Written into .env, so every later `docker compose` command (logs, the nightly backup, a restore)
# knows which build is running, without anyone typing the tag
grep -v '^IMAGE_TAG=' .env >.env.next
echo "IMAGE_TAG=$TAG" >>.env.next
chmod 600 .env.next
mv .env.next .env

echo "==> Starting the new build"
docker compose up -d --remove-orphans --wait

echo "==> Checking it answers"
curl -fsS --retry 10 --retry-delay 3 --retry-all-errors "https://$API_HOST/health" >/dev/null
curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$APP_HOST/" | grep -q '<div id="root">'
# /health, not /: with the API source SHOP_HOST is no tenant's shop ("shop" is reserved), so / is 404
curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$SHOP_HOST/health" >/dev/null
# The site's form must point at the app. The website reads APP_URL when it starts (compose.yml);
# without it, it would point at localhost. The page is read whole first: `curl | grep -q` would
# fail now and then, because grep -q stops at the match and curl then writes into a closed pipe
# (pipefail). The website's page is a server's now and larger than the old one.
site_page=$(curl -fsS --retry 5 --retry-delay 2 --retry-all-errors "https://$SITE_HOST/")
grep -qF "$APP_HOST/sign-up" <<<"$site_page"
# The preview page shows a draft: Cloudflare must never keep it, whatever its Cache Rule says
preview_headers=$(curl -fsS --retry 5 --retry-delay 2 --retry-all-errors -D - -o /dev/null \
  "https://$SITE_HOST/pricing/preview")
grep -qi '^cache-control: no-store' <<<"$preview_headers"
# The staff's routes answer only on the console's host (decision 9): 404 on the API's
staff_code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "https://$API_HOST/staff-auth/refresh")
if [ "$staff_code" != 404 ]; then
  echo "https://$API_HOST/staff-auth/refresh answered $staff_code, not 404." >&2
  echo "The staff's routes must answer only on $ADMIN_HOST: is the new Caddyfile running?" >&2
  exit 1
fi
# And the new build did not open the console either
console_is_guarded

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $TAG" >>deploys.log

# The build this one replaced is not in use any more; it goes once it is 48 hours old
prune_old_images

echo "==> $DEPLOY_TARGET is on $TAG"
