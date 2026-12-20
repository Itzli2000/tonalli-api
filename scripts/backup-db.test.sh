#!/usr/bin/env bash
# Tests for scripts/backup-db.sh against the local Postgres from docker-compose.yml.
# Needs: `docker compose up -d --wait db`, the Postgres 18 client tools and age on PATH.
# Run: bash scripts/backup-db.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/backup-db.sh"
admin_url="postgres://tonalli:tonalli@localhost:5433/tonalli"
src_url="postgres://tonalli:tonalli@localhost:5433/backup_test_src"
dst_url="postgres://tonalli:tonalli@localhost:5433/backup_test_dst"

work="$(mktemp -d)"
failures=0

cleanup() {
  psql -q "$admin_url" -c 'DROP DATABASE IF EXISTS backup_test_src' -c 'DROP DATABASE IF EXISTS backup_test_dst' >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; failures=$((failures + 1)); }

# A throwaway key pair, used only by this test.
age-keygen -o "$work/key.txt" 2>/dev/null
recipient="$(age-keygen -y "$work/key.txt")"

# A source database with one known row.
psql -q "$admin_url" -c 'DROP DATABASE IF EXISTS backup_test_src' -c 'CREATE DATABASE backup_test_src' >/dev/null
psql -q "$src_url" -c "CREATE TABLE marker (note text); INSERT INTO marker VALUES ('restored-ok');" >/dev/null

# 1. A dump is written, encrypted, with the expected name, and nothing else.
out="$work/out"
mkdir "$out"
if DATABASE_PUBLIC_URL="$src_url" BACKUP_AGE_RECIPIENT="$recipient" bash "$script" "$out" >/dev/null 2>&1; then
  file="$out/tonalli-$(date -u +%Y-%m-%d).dump.age"
  if [ -f "$file" ] && [ "$(find "$out" -mindepth 1 | wc -l | tr -d ' ')" = 1 ]; then
    pass "writes one file named tonalli-YYYY-MM-DD.dump.age"
  else
    fail "writes one file named tonalli-YYYY-MM-DD.dump.age (found: $(ls "$out"))"
  fi
  if head -c 21 "$file" | grep -q 'age-encryption.org/v1'; then
    pass "the file is age-encrypted"
  else
    fail "the file is age-encrypted"
  fi

  # 2. The decrypted dump restores into an empty database with the same data.
  psql -q "$admin_url" -c 'DROP DATABASE IF EXISTS backup_test_dst' -c 'CREATE DATABASE backup_test_dst' >/dev/null
  if age -d -i "$work/key.txt" "$file" | pg_restore --no-owner -d "$dst_url" \
    && [ "$(psql -tA "$dst_url" -c 'SELECT note FROM marker')" = restored-ok ]; then
    pass "the decrypted dump restores the data"
  else
    fail "the decrypted dump restores the data"
  fi
else
  fail "runs with a valid database and recipient"
fi

# 3. It refuses to run without the database URL, the recipient or the output folder.
if BACKUP_AGE_RECIPIENT="$recipient" bash "$script" "$work" >/dev/null 2>&1; then
  fail "fails without DATABASE_PUBLIC_URL"
else
  pass "fails without DATABASE_PUBLIC_URL"
fi
if DATABASE_PUBLIC_URL="$src_url" bash "$script" "$work" >/dev/null 2>&1; then
  fail "fails without BACKUP_AGE_RECIPIENT"
else
  pass "fails without BACKUP_AGE_RECIPIENT"
fi
if DATABASE_PUBLIC_URL="$src_url" BACKUP_AGE_RECIPIENT="$recipient" bash "$script" >/dev/null 2>&1; then
  fail "fails without an output folder"
else
  pass "fails without an output folder"
fi

# 4. When pg_dump fails, no partial file is left behind.
broken="$work/broken"
mkdir "$broken"
if DATABASE_PUBLIC_URL="postgres://tonalli:wrong@localhost:5433/backup_test_src" BACKUP_AGE_RECIPIENT="$recipient" \
  bash "$script" "$broken" >/dev/null 2>&1; then
  fail "fails when pg_dump fails"
else
  pass "fails when pg_dump fails"
fi
if [ -z "$(ls -A "$broken")" ]; then
  pass "leaves no file when pg_dump fails"
else
  fail "leaves no file when pg_dump fails (found: $(ls -A "$broken"))"
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures failed"
  exit 1
fi
echo "all passed"
