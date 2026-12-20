#!/usr/bin/env bash
# Dumps the database and encrypts the dump with age, without ever writing an
# unencrypted copy to disk. See docs/runbooks/backups.md.
#
# Usage: DATABASE_PUBLIC_URL=... BACKUP_AGE_RECIPIENT=age1... scripts/backup-db.sh <output-dir>
#
# The URL comes from the environment, never from an argument, so it does not end up
# in the shell history. pg_dump does receive it as an argument, visible in `ps`: keep
# the password out of it and set PGPASSWORD instead, as backup-prod.sh does.
set -euo pipefail

out_dir="${1:-}"
if [ -z "$out_dir" ] || [ ! -d "$out_dir" ]; then
  echo "usage: scripts/backup-db.sh <existing-output-dir>" >&2
  exit 1
fi
if [ -z "${DATABASE_PUBLIC_URL:-}" ]; then
  echo "DATABASE_PUBLIC_URL is not set" >&2
  exit 1
fi
if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
  echo "BACKUP_AGE_RECIPIENT (an age public key, age1...) is not set" >&2
  exit 1
fi

# Only the owner can read what this script creates.
umask 077

target="$out_dir/tonalli-$(date -u +%Y-%m-%d).dump.age"
partial="$target.partial"

# If anything fails, remove the half-written file.
trap 'rm -f "$partial"' EXIT

# --format=custom is compressed and lets pg_restore pick what to restore.
# pipefail makes the pipeline fail when pg_dump fails, not only when age does.
pg_dump --format=custom --dbname="$DATABASE_PUBLIC_URL" \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$partial"

mv "$partial" "$target"
trap - EXIT
echo "wrote $target ($(wc -c <"$target" | tr -d ' ') bytes)"
