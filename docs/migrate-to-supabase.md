# Move the data from Google Sheets to Supabase

The app uses Postgres whenever `DATABASE_URL` is set, and Google Sheets when it is not. Nothing else changes. Switching back = removing the variable.

## Before you start
- Merge the PR with `src/lib/db.ts`. Take a copy of the Google Sheet (File → Make a copy): this is your backup.
- Pick a quiet time. Messages that arrive between step 4 and step 6 are written to the Sheet only, so keep that gap short.

## Steps
1. **Create the project.** supabase.com → New project (region close to your Vercel region). Save the database password.
2. **Get the connection string.** Project → Connect → *Transaction pooler* (port 6543). It looks like
   `postgresql://postgres.xxxx:PASSWORD@aws-0-REGION.pooler.supabase.com:6543/postgres`.
3. **Try it on your computer first.** In `.env.local` add the `GOOGLE_*` variables you already use on Vercel plus `DATABASE_URL=...`, then run:
   ```
   npx tsx --env-file=.env.local scripts/sheets-to-db.ts
   ```
   It creates the table (`sheet_rows`, row level security on), copies every tab, and prints `OK` / `DIFF` with row counts per tab. Re-running is safe (rows that already exist are kept). Fix any `DIFF` before going on.
4. **Check the app against the copy.** Run `npm run dev` with `DATABASE_URL` set. Open Dashboard, Inbox, Comments, Settings → Pages and compare a few numbers with the live site (which still reads the Sheet).
5. **Optional, enable safe Inbox Realtime.** Run `supabase/migrations/202611300001_inbox_signal.sql` in the Supabase SQL editor. It publishes only a single opaque version counter and grants read-only access to that signal; do **not** add `sheet_rows` to the public Realtime stream because it contains customer data and channel credentials. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and redeploy. Without the migration/config, Inbox automatically falls back to polling every 30 seconds.
6. **Switch.** Do the copy once more right before (`npx tsx --env-file=.env.local scripts/sheets-to-db.ts`), then add `DATABASE_URL` in Vercel → Settings → Environment Variables (Production) and redeploy.
7. **Verify on production.** Send a test message to a connected Page: it should appear in Inbox. Open Dashboard. Check Supabase → Table editor → `sheet_rows`.
8. **Keep the Sheet read-only** (the backup) for about two weeks. Rows written after the switch are NOT copied back to the Sheet.

## Roll back
Remove `DATABASE_URL` in Vercel and redeploy. The app reads the Sheet again. Data written to Supabase after the switch stays in Supabase only.

## Gemini usage guardrails
- `GEMINI_DAILY_MAX_CALLS` caps total Gemini fallback calls per UTC day across app instances when Postgres is enabled. The default is 10; set it to a value no higher than the current quota shown for your Google AI Studio project/model. A database error fails closed and skips Gemini.
- `GEMINI_USER_PER_MINUTE` limits burst traffic per user within a server process (default 5). Keyword/report answers run before Gemini and are rechecked server-side, so direct API calls cannot use Gemini for questions the keyword engine already answers.
- The daily counter records attempted calls, including a provider error, to avoid retry storms. In Sheets/local mode, the daily guard is process-local and is not shared across server instances; use the Postgres backend for a shared cap.

## Known limits
- One generic table (`tab`, `key`, `data jsonb`), not typed tables yet. Fine for normal volume; split big tabs (`messages`, `ad_performance`) into real tables later.
- The Sheet's own formulas, charts or manual edits are not part of the app after the switch.
- The database adapter is tested against an in-memory Postgres in unit tests; run the migration and verify Realtime on a non-production Supabase project before enabling it in production.
