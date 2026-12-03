#!/usr/bin/env bash
<<<<<<< origin/main
# Links this repo to a Supabase project, pushes supabase/migrations, and
# optionally seeds the example study (supabase/seed.sql).
#
# Usage:
#   scripts/setup.sh [project-ref] [connection-string]
#
# Environment variables (optional):
#   SUPABASE_PROJECT_REF  Supabase project reference ID
#   DATABASE_URL          Postgres connection string for optional seeding
#   SUPABASE_DB_PASSWORD  Database password (passed through to Supabase CLI)
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v supabase >/dev/null 2>&1; then
  SUPABASE=(supabase)
elif command -v npx >/dev/null 2>&1; then
  echo "supabase CLI not found on PATH; using 'npx supabase'."
  SUPABASE=(npx --yes supabase)
else
  echo "Error: neither 'supabase' nor 'npx' is installed." >&2
  echo "Install the Supabase CLI: https://supabase.com/docs/guides/cli" >&2
  exit 1
fi

PROJECT_REF="${1:-${SUPABASE_PROJECT_REF:-}}"
if [[ -z "$PROJECT_REF" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "Supabase project ref: " PROJECT_REF
  fi
fi

if [[ -z "$PROJECT_REF" ]]; then
  echo "Usage: scripts/setup.sh <project-ref> [connection-string]" >&2
  exit 1
fi

echo "==> Linking Supabase project ($PROJECT_REF)..."
"${SUPABASE[@]}" link --project-ref "$PROJECT_REF"

echo "==> Pushing migrations (supabase/migrations)..."
"${SUPABASE[@]}" db push

DB_URL="${2:-${DATABASE_URL:-}}"
if [[ -z "$DB_URL" && -t 0 ]]; then
  read -r -p "Seed the optional example study (supabase/seed.sql)? [y/N] " SEED_CHOICE
  if [[ "$SEED_CHOICE" =~ ^[Yy]$ ]]; then
    read -r -s -p "Postgres connection string: " DB_URL
    echo ""
  fi
fi

if [[ -n "$DB_URL" ]]; then
  if ! command -v psql >/dev/null 2>&1; then
    echo "Error: 'psql' is not installed, so supabase/seed.sql could not be applied automatically." >&2
    echo "Install psql (e.g. 'brew install libpq') or run supabase/seed.sql in the Supabase SQL Editor." >&2
    exit 1
  fi
  echo "==> Seeding example study (supabase/seed.sql)..."
  psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed.sql
fi

echo "Database setup complete."
=======
# Sets up a new EMA Hub installation on a Supabase project, step by step.
#
# You need: the Supabase CLI (logged in: `supabase login`), psql, Node.js, and
# from the Supabase dashboard of a new, empty project:
#   SUPABASE_PROJECT_REF      the project's reference id (Settings → General)
#   DATABASE_URL              Settings → Database → Connection string (URI)
#   SUPABASE_PUBLISHABLE_KEY  Settings → API Keys → Publishable key
#   VAPID_SUBJECT             mailto:you@your-institution.org (contact for push services)
# Optional:
#   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY   an existing web push key pair (else one is generated)
#   WITH_EXAMPLE=1            also load the example study
#   DRY_RUN=1                 print the commands instead of running them
#
# Before running: Authentication → enable anonymous sign-ins; Database →
# Extensions → enable pg_cron and pg_net.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${SUPABASE_PROJECT_REF:?set SUPABASE_PROJECT_REF}"
: "${DATABASE_URL:?set DATABASE_URL}"
: "${SUPABASE_PUBLISHABLE_KEY:?set SUPABASE_PUBLISHABLE_KEY}"
: "${VAPID_SUBJECT:?set VAPID_SUBJECT, e.g. mailto:you@your-institution.org}"

run() {
  if [ "${DRY_RUN:-}" = 1 ]; then printf '+ %s\n' "$*"; else "$@"; fi
}
sql() {
  if [ "${DRY_RUN:-}" = 1 ]; then printf '+ psql <<SQL\n%s\nSQL\n' "$1"; else psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "$1"; fi
}

echo "1/6 Linking the project"
run supabase link --project-ref "$SUPABASE_PROJECT_REF"

echo "2/6 Database schema"
run supabase db push --db-url "$DATABASE_URL"
if [ "${WITH_EXAMPLE:-}" = 1 ]; then
  run psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/seed.sql
fi

echo "3/6 Web push keys"
if [ -z "${VAPID_PUBLIC_KEY:-}" ] || [ -z "${VAPID_PRIVATE_KEY:-}" ]; then
  if [ "${DRY_RUN:-}" = 1 ]; then
    VAPID_PUBLIC_KEY=generated-public-key; VAPID_PRIVATE_KEY=generated-private-key
  else
    keys=$(npx -y web-push generate-vapid-keys --json)
    VAPID_PUBLIC_KEY=$(node -e 'console.log(JSON.parse(process.argv[1]).publicKey)' "$keys")
    VAPID_PRIVATE_KEY=$(node -e 'console.log(JSON.parse(process.argv[1]).privateKey)' "$keys")
  fi
  echo "   Generated a new key pair. Store the private key safely (a password manager):"
  echo "   changing it later stops existing participants' notifications."
fi
run supabase secrets set --project-ref "$SUPABASE_PROJECT_REF" \
  "VAPID_PUBLIC_KEY=$VAPID_PUBLIC_KEY" "VAPID_PRIVATE_KEY=$VAPID_PRIVATE_KEY" "VAPID_SUBJECT=$VAPID_SUBJECT"

echo "4/6 Push scheduler"
run supabase functions deploy push-scheduler --project-ref "$SUPABASE_PROJECT_REF" --no-verify-jwt

echo "5/6 Scheduled jobs (every 5 minutes: notifications; daily: data of closed studies)"
url="https://${SUPABASE_PROJECT_REF}.supabase.co/functions/v1/push-scheduler"
sql "select cron.unschedule(jobname) from cron.job where jobname in ('invoke-push-scheduler', 'purge-closed-studies');
select cron.schedule('invoke-push-scheduler', '*/5 * * * *', \$job\$
  select net.http_post(
    url := '${url}',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', '${SUPABASE_PUBLISHABLE_KEY}'),
    body := '{}'::jsonb)
\$job\$);
select cron.schedule('purge-closed-studies', '17 3 * * *', \$job\$ select public.purge_closed_studies() \$job\$);"

echo "6/6 Done. Set these in your two Netlify sites (Site configuration → Environment variables):"
cat <<OUT

  Participant app (base directory mobile-app):
    EXPO_PUBLIC_SUPABASE_URL=https://${SUPABASE_PROJECT_REF}.supabase.co
    EXPO_PUBLIC_SUPABASE_ANON_KEY=${SUPABASE_PUBLISHABLE_KEY}
    EXPO_PUBLIC_VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY}

  Dashboard (base directory web-dashboard):
    NEXT_PUBLIC_SUPABASE_URL=https://${SUPABASE_PROJECT_REF}.supabase.co
    NEXT_PUBLIC_SUPABASE_ANON_KEY=${SUPABASE_PUBLISHABLE_KEY}
    NEXT_PUBLIC_STUDY_TIMEZONE=Europe/Helsinki

Then: Authentication → URL Configuration → add the dashboard's address; create
your account on the dashboard and allow it to create studies:

  psql "\$DATABASE_URL" -c "insert into public.researchers (user_id) select id from auth.users where email = 'you@your-institution.org'"
OUT
>>>>>>> b8ee0eb
