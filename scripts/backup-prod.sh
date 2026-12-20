#!/usr/bin/env bash
# Backs up production: opens a TCP proxy on Railway's Postgres, runs backup-db.sh
# through it, and deletes the proxy afterwards, also when anything fails.
# See docs/runbooks/backups.md.
#
# Usage, from the tonalli-api folder (linked with `railway link`):
#   scripts/backup-prod.sh [output-dir]      default: ~/Backups/tonalli
#
# Encrypts to the public key of BACKUP_AGE_RECIPIENT, or to the one derived from
# BACKUP_AGE_KEY_FILE (default ~/.config/tonalli/backup-key.txt). Nothing secret is
# printed: the connection URL is built in memory and handed over in the environment.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
out_dir="${1:-$HOME/Backups/tonalli}"
service="${BACKUP_DB_SERVICE:-Postgres}"
key_file="${BACKUP_AGE_KEY_FILE:-$HOME/.config/tonalli/backup-key.txt}"

mkdir -p "$out_dir"
if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
  [ -f "$key_file" ] || { echo "no BACKUP_AGE_RECIPIENT and no key file at $key_file" >&2; exit 1; }
  BACKUP_AGE_RECIPIENT="$(age-keygen -y "$key_file")"
fi
export BACKUP_AGE_RECIPIENT

# Reads one field of the proxy from `railway tcp-proxy create|list --json`.
proxy_field() {
  python3 -c '
import json, sys
data = json.load(sys.stdin)
# `create --json` answers {"proxy": {...}}; `list --json` answers {"proxies": [...]}.
proxy = data["proxy"] if "proxy" in data else data["proxies"][0]
print(proxy[sys.argv[1]])
' "$1"
}

# Deletes every proxy on the service: only one is allowed, and this also catches one
# left over by an earlier failed run.
close_proxy() {
  local ids
  ids="$(railway tcp-proxy list --service "$service" --json \
    | python3 -c 'import json,sys; print(" ".join(p["id"] for p in json.load(sys.stdin)["proxies"]))')"
  for id in $ids; do
    railway tcp-proxy delete "$id" --service "$service" --yes >/dev/null
  done
  echo "proxy closed"
}
trap close_proxy EXIT

echo "opening the proxy on $service"
proxy="$(railway tcp-proxy create --port 5432 --service "$service" --json)"
host="$(proxy_field domain <<<"$proxy")"
port="$(proxy_field proxyPort <<<"$proxy")"

# Credentials go into this process only, never to the screen. The password travels in
# PGPASSWORD, which libpq reads from the environment: a password inside the URL would be
# part of pg_dump's arguments, visible to anyone on the Mac running `ps`.
vars="$(railway variable list --service "$service" --kv)"
read_var() { sed -n "s/^$1=//p" <<<"$vars"; }
PGPASSWORD="$(read_var PGPASSWORD)"
export PGPASSWORD
DATABASE_PUBLIC_URL="$(
  PGU="$(read_var PGUSER)" PGD="$(read_var PGDATABASE)" H="$host" P="$port" \
    python3 -c '
import os
from urllib.parse import quote
e = os.environ
q = lambda name: quote(e[name], safe="")
print("postgresql://%s@%s:%s/%s" % (q("PGU"), e["H"], e["P"], q("PGD")))
'
)"
export DATABASE_PUBLIC_URL
# Railway's Postgres serves TLS; the tests turn it off for the local container.
export PGSSLMODE="${PGSSLMODE:-require}"

# A new proxy can take a minute to route.
echo "waiting for the proxy at $host:$port"
for _ in $(seq 1 60); do
  pg_isready -q -d "$DATABASE_PUBLIC_URL" && break
  sleep 2
done

"$here/backup-db.sh" "$out_dir"
