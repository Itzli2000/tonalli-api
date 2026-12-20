#!/usr/bin/env bash
# Tests for scripts/backup-prod.sh with a fake `railway` CLI that points the "proxy" at
# the local Postgres from docker-compose.yml. Nothing here touches Railway.
# Needs: `docker compose up -d --wait db`, the Postgres 18 client tools and age on PATH.
# Run: bash scripts/backup-prod.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/backup-prod.sh"
admin_url="postgres://tonalli:tonalli@localhost:5433/tonalli"
src_url="postgres://tonalli:tonalli@localhost:5433/backup_prod_src"

work="$(mktemp -d)"
failures=0

cleanup() {
  psql -q "$admin_url" -c 'DROP DATABASE IF EXISTS backup_prod_src' >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; failures=$((failures + 1)); }

# A fake `railway` that prints what CLI 5.91 prints: the proxy is a file, and its
# "public" address is the local Postgres.
mkdir "$work/bin"
cat >"$work/bin/railway" <<'FAKE'
#!/usr/bin/env bash
state="$FAKE_STATE/proxy"
case "$1 $2" in
  "tcp-proxy create")
    [ -n "${FAKE_CREATE_FAILS:-}" ] && { echo "create failed" >&2; exit 1; }
    proxy='{"id":"tp-fake","domain":"localhost","proxyPort":5433,"applicationPort":5432,"syncStatus":"CREATING"}'
    echo "$proxy" >"$state"
    echo "{\"applicationPort\":5432,\"staged\":false,\"committed\":true,\"proxy\":$proxy}" ;;
  "tcp-proxy list")
    if [ -f "$state" ]; then echo "{\"proxies\":[$(cat "$state")]}"; else echo '{"proxies":[]}'; fi ;;
  "tcp-proxy delete")
    [ "$3" = tp-fake ] && rm -f "$state" ;;
  "variable list")
    printf 'PGUSER=tonalli\nPGPASSWORD=tonalli\nPGDATABASE=%s\n' "$FAKE_DB" ;;
  *) echo "unexpected: $*" >&2; exit 2 ;;
esac
FAKE
chmod +x "$work/bin/railway"
mkdir "$work/state"

age-keygen -o "$work/key.txt" 2>/dev/null

psql -q "$admin_url" -c 'DROP DATABASE IF EXISTS backup_prod_src' -c 'CREATE DATABASE backup_prod_src' >/dev/null
psql -q "$src_url" -c "CREATE TABLE marker (note text); INSERT INTO marker VALUES ('prod-ok');" >/dev/null

run() {
  PATH="$work/bin:$PATH" FAKE_STATE="$work/state" BACKUP_AGE_KEY_FILE="$work/key.txt" \
    PGSSLMODE=disable "$@" bash "$script" "$out"
}

# 1. Opens the proxy, writes an encrypted dump of that database and closes the proxy.
out="$work/ok" && mkdir "$out"
if run env FAKE_DB=backup_prod_src >/dev/null 2>&1; then
  file="$out/tonalli-$(date -u +%Y-%m-%d).dump.age"
  if [ -f "$file" ] && age -d -i "$work/key.txt" "$file" | pg_restore -f - | grep -q 'prod-ok'; then
    pass "writes an encrypted dump of the proxied database"
  else
    fail "writes an encrypted dump of the proxied database"
  fi
else
  fail "succeeds when the proxy and the database answer"
fi
[ ! -f "$work/state/proxy" ] && pass "deletes the proxy after a backup" || fail "deletes the proxy after a backup"

# 2. When the dump fails, the proxy is still deleted and no file is left.
out="$work/dump-fails" && mkdir "$out"
if run env FAKE_DB=does_not_exist >/dev/null 2>&1; then
  fail "fails when the dump fails"
else
  pass "fails when the dump fails"
fi
[ ! -f "$work/state/proxy" ] && pass "deletes the proxy when the dump fails" || fail "deletes the proxy when the dump fails"
[ -z "$(ls -A "$out")" ] && pass "leaves no file when the dump fails" || fail "leaves no file when the dump fails"

# 3. When the proxy cannot be created, it stops before dumping.
out="$work/create-fails" && mkdir "$out"
if run env FAKE_DB=backup_prod_src FAKE_CREATE_FAILS=1 >/dev/null 2>&1; then
  fail "fails when the proxy cannot be created"
else
  pass "fails when the proxy cannot be created"
fi

# 4. The password stays out of the URL that pg_dump gets as an argument (visible in `ps`).
out="$work/argv" && mkdir "$out"
cat >"$work/bin/pg_dump" <<'SPY'
#!/usr/bin/env bash
printf '%s\n' "$@" >"$FAKE_STATE/pg_dump-args"
exec "$REAL_PG_DUMP" "$@"
SPY
chmod +x "$work/bin/pg_dump"
run env FAKE_DB=backup_prod_src REAL_PG_DUMP="$(command -v pg_dump)" >/dev/null 2>&1 || true
rm -f "$work/bin/pg_dump"
if [ -f "$work/state/pg_dump-args" ] && ! grep -q 'tonalli:tonalli@' "$work/state/pg_dump-args"; then
  pass "keeps the password out of pg_dump's arguments"
else
  fail "keeps the password out of pg_dump's arguments"
fi

# 5. It never prints the database password.
out="$work/quiet" && mkdir "$out"
if run env FAKE_DB=backup_prod_src 2>&1 | grep -q 'tonalli@'; then
  fail "never prints the connection URL"
else
  pass "never prints the connection URL"
fi

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures failed"
  exit 1
fi
echo "all passed"
