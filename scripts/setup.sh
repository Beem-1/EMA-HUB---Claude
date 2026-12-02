#!/usr/bin/env bash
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
