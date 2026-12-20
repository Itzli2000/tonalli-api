# Runbook: database backups

How Tonalli's Postgres is backed up, and how to restore it.

## Why it works this way

Railway's own volume backups (manual and scheduled) are a **Pro** feature (about 20 USD per month). Hobby has none, so the `Postgres` service has no Railway backups at all. Pro is over the project's budget.

The backup is therefore an **encrypted `pg_dump` made from the Mac**, by hand:

- **Weekly**, and always **before a risky migration**. Never less than monthly (tech spec, section 14).
- Encrypted with [age](https://age-encryption.org/) to a public key, so the file is safe anywhere (iCloud, an external drive). Only the private key, kept in 1Password, can open it.
- The database has no public access. The procedure opens a **TCP proxy** only for the dump and deletes it right after.

Most of what Tonalli stores is a copy of data that lives elsewhere (Apple Health, Hevy, Renpho), and [ADR-0005](../adr/0005-history-import-with-local-script.md) already plans a script to import history. A lost database can be rebuilt from those sources; the backup protects the rest (the user, settings, anything that exists only in Tonalli) and saves the re-import.

## One-time setup

1. Install the Postgres **18** client tools (the same major version as the server) and age:

   ```bash
   brew install postgresql@18 age
   ```

   `postgresql@18` is keg-only: its tools are not on `PATH` by default. Add this to `~/.zshrc` and open a new terminal:

   ```bash
   export PATH="/opt/homebrew/opt/postgresql@18/bin:$PATH"
   ```

   Nothing here starts a Postgres server on the Mac; only the client tools are used.

2. Create the key pair:

   ```bash
   mkdir -p ~/.config/tonalli
   age-keygen -o ~/.config/tonalli/backup-key.txt
   ```

   It prints the **public key** (`age1…`). Save the whole content of `backup-key.txt` in 1Password as well: without the private key no backup can be opened, and the Mac's copy is not enough.

3. Put the public key in `~/.zshrc` (it is not secret):

   ```bash
   export BACKUP_AGE_RECIPIENT="age1…"
   ```

4. The Railway CLI must be installed and the repo folder linked (see the README's "Creating the user").

## Making a backup

From the `tonalli-api` folder:

1. Open the TCP proxy on the `Postgres` service:

   ```bash
   railway tcp-proxy create --port 5432 --service Postgres
   railway tcp-proxy list --service Postgres
   ```

   Note the proxy's id. Wait until its status is active.

2. Load the public connection URL into this shell only, without printing it:

   ```bash
   export DATABASE_PUBLIC_URL="$(railway variable list --service Postgres --kv | sed -n 's/^DATABASE_PUBLIC_URL=//p')"
   ```

3. Make the dump (the folder must exist):

   ```bash
   mkdir -p ~/Backups/tonalli
   scripts/backup-db.sh ~/Backups/tonalli
   ```

   It writes `tonalli-YYYY-MM-DD.dump.age`. The unencrypted dump never touches the disk: `pg_dump` streams straight into `age`. If anything fails, no file is left behind.

4. Close everything, every time, even if the dump failed:

   ```bash
   unset DATABASE_PUBLIC_URL
   railway tcp-proxy delete <proxy-id> --yes
   railway tcp-proxy list --service Postgres
   ```

   The last command must list no proxies.

## Checking a backup (restore drill)

Into the local Postgres from `docker-compose.yml`, never into production:

```bash
docker compose up -d --wait db
psql postgres://tonalli:tonalli@localhost:5433/tonalli -c 'CREATE DATABASE restore_check'
age -d -i ~/.config/tonalli/backup-key.txt ~/Backups/tonalli/tonalli-YYYY-MM-DD.dump.age \
  | pg_restore --no-owner -d postgres://tonalli:tonalli@localhost:5433/restore_check
psql postgres://tonalli:tonalli@localhost:5433/restore_check -c 'SELECT count(*) FROM users'
```

Expected: one user. Clean up with `DROP DATABASE restore_check` and `docker compose down -v`.

Do this drill at least after the first backup and whenever the procedure changes.

## Restoring production

Not rehearsed yet. If the production database is lost:

1. Make sure the `Postgres` service is running and empty (or recreate it from Railway's Postgres 18 template and point `tonalli-api`'s `DATABASE_URL` at it).
2. Open the TCP proxy and load `DATABASE_PUBLIC_URL` as above.
3. Restore the latest dump:

   ```bash
   age -d -i ~/.config/tonalli/backup-key.txt ~/Backups/tonalli/tonalli-YYYY-MM-DD.dump.age \
     | pg_restore --no-owner --clean --if-exists -d "$DATABASE_PUBLIC_URL"
   ```

4. Close the proxy, redeploy `tonalli-api` and check `/health` and the login.
5. Re-import whatever arrived after the dump from its sources.

## Testing the script

`scripts/backup-db.test.sh` checks the script against the local Postgres: the file name, that it is encrypted, that it restores, that it refuses to run without its inputs, and that it leaves nothing behind when `pg_dump` fails.

```bash
docker compose up -d --wait db
pnpm backup:test
```
