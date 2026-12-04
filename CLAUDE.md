# EMA Hub — Project Guide for Claude

Open-source ecological momentary assessment (EMA) platform for research studies (AGPL-3.0).

## Repository Structure

| Directory | Stack | Role |
|---|---|---|
| `mobile-app/` | Expo 54, React Native 0.81, React 19, TypeScript | Participant PWA (FI & EN, anonymous clinic-code join, web push) |
| `web-dashboard/` | Next.js 16.2.4, React 19, TypeScript | Researcher dashboard (studies, surveys, schedules, chat, CSV + codebook export) |
| `website/` | Next.js 16.2.4, React 19, TypeScript (port 3001) | Public marketing / product website |
| `supabase/` | Postgres + RLS, Deno Edge Functions | 9 SQL migrations (`migrations/`), `push-scheduler` function, `seed.sql`, `tests/smoke.sql` + `tests/scheduling.sql` |
| `scripts/` | Node.js ESM & Bash | Local dev/testing tools (`test-db.sh`, `mock-supabase.mjs`, `simulate-users.mjs`, `sim-reports/`) |

## Important Engineering Rules

0. **Design System**: Before building or changing UI, read [DESIGN.md](./DESIGN.md).
1. **Next.js 16 (`web-dashboard/`, `website/`)**: Both apps use Next.js 16.2.4, which has breaking changes relative to older Next.js versions. Check `node_modules/next/dist/docs/` before writing or refactoring Next.js APIs (see `web-dashboard/AGENTS.md`).
2. **Supabase & RLS Security**:
   - Multi-tenant isolation is enforced via Postgres Row Level Security (RLS). Never weaken RLS policies.
   - The database intentionally blocks deleting surveys/questions/participants that have answers, and blocks deleting studies. Deactivate instead of deleting.
   - Verify any schema or policy change against real Postgres with `scripts/test-db.sh <postgres-url>`.
3. **Participant Anonymity & Privacy**:
   - Participants join anonymously via clinic code and receive a participant code. Never collect name, email, or phone number from participants.
   - Never commit patient data, `.env` files, Supabase secret keys (`sb_secret_*`), JWTs, or VAPID private keys.
4. **Questionnaire Licensing**:
   - Only public-domain instruments (e.g., PHQ-8, GAD-7 in `seed.sql`) may be committed to the repository. Never commit licensed/copyrighted questionnaire wording.
5. **Production vs. Local Simulation Code**:
   - `scripts/mock-supabase.mjs`, `scripts/simulate-users.mjs`, and `scripts/simulation/` are local testing/simulation utilities only — keep them separate from production runtime code.

## Common Commands

```bash
# Install dependencies (run once after cloning/copying)
cd mobile-app && npm ci
cd web-dashboard && npm ci
cd website && npm ci

# Design tokens: edit design-tokens/tokens.json, then regenerate (--check fails if stale)
node scripts/build-tokens.mjs
# Token lint: no hardcoded hex colors, no undeclared var(--x), generated files fresh (runs in CI)
node scripts/lint-tokens.mjs

# Type-check all apps
(cd mobile-app && npx tsc --noEmit)
(cd web-dashboard && npx tsc --noEmit)
(cd website && npx tsc --noEmit)

# Production builds
(cd mobile-app && npx expo export --platform web)
(cd web-dashboard && npm run build)
(cd website && npm run build)

# Unit tests for push retries and export dates (Node 22.18+)
node --test scripts/tests/*.test.ts

# Database RLS, integrity & scheduling tests (requires plain Postgres 16)
scripts/test-db.sh postgresql://postgres@localhost:5432/empty_db
```

## Official Version Roadmap

See [CLAUDE_HANDOFF.md](./CLAUDE_HANDOFF.md) for the current prototype status, UX findings from user simulations, and the step-by-step checklist for shipping the official production version.
