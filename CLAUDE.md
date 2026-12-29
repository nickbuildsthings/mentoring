# Mentoring Workspace

React 19 + Vite SPA on Vercel, with Supabase (Postgres, Auth, RLS) as the only back end. See `README.md` for the design, `docs/SETUP.md` for setup and `docs/BACKUP.md` for restore.

## Commands
- `npm run typecheck`, `npm test`, `npm run build`
- `npm run test:db`: applies every migration to a throwaway local Postgres and runs the RLS tests. Needs bash and Postgres server binaries, so on Windows rely on CI.
- `npm run test:access`: live API check against a **staging** project only.

CI runs everything except `test:access` on pushes to `main` and on pull requests.

## Rules
- The owner works on Windows. Write any commands for them in PowerShell, one per line.
- Vercel builds the front end from this repository, but nothing here applies database migrations. A change that needs a new migration must say so in the pull request, and the migration must be applied to Supabase before the front end that depends on it goes live.
- Never edit a migration that is already on `main`. Add a new file to `supabase/migrations/`.
- RLS is the security boundary: the browser talks to Supabase directly with the anon key. Every new table needs forced RLS, a `partnership_id` scope, explicit grants, no DELETE for content, and assertions in `supabase/tests/access.sql`.
- A new content table must also be added to: `src/lib/types.ts`, `src/data/api.ts` and `src/data/hooks.ts` (scoping sets), `src/lib/export.ts`, `scripts/restore-backup.sql`, `scripts/test-access.mjs` and `docs/BACKUP.md`.
- Updates go through optimistic concurrency (`version`) using `useEditor`. Do not bypass it.
- Dates are Europe/London; use the helpers in `src/lib/format.ts`.
- The repository is public. Never commit real mentoring content, credentials or details of unpatched vulnerabilities. Use synthetic data only.

## History
v1 was built with Claude, and v2 and the out-of-depth moments with Antigravity. The review and plan behind v2 (`REC-001` to `REC-021`) are in `docs/reviews/`.
