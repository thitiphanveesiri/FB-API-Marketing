# BEQ

Facebook Ads performance, chat-quality analytics, Inbox, Kanban lead board, data import, quality control and settings — one multi-page Next.js app. It supports Demo Data for local exploration and can use configured PostgreSQL/Supabase or Google Sheets backends and connected messaging channels.

## Run it
```bash
npm install
npm run dev            # http://localhost:3000   (redirects to /dashboard/ads)
npm run build && npm start   # production check
```
Node 20+ recommended. Copy `.env.example` to `.env.local` and configure only the integrations you intend to use.
Try the import wizard with `public/sample-ads-export.csv` (also downloadable from the Upload page): it intentionally contains a duplicate row, a missing Ad ID, a bad date, a bad number and an inconsistent campaign name.

**Roles:** managed user records define access. Sales Reps see only their leads; Agency users only their campaigns (no customer data); Viewer is read-only. Enforced on the server.

## Data sources
- **PostgreSQL** — set `DATABASE_URL`; when configured, the server stores the same tab-shaped records in `sheet_rows` and tracks Gemini daily usage in Postgres.
- **Google Sheets** — fallback when `DATABASE_URL` is unset; set `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY`. If no backend is configured, the app can use Demo Data. The `/api/data` route maps the tabs to the app's `Dataset` (`src/lib/sheetMapper.ts`; layout in `src/lib/sheetSchema.ts`). The service account needs Editor access. Template: `public/google-sheet-template.xlsx`; setup: `docs/DEPLOY.md`.
- **Supabase Realtime** — optional Inbox change signal. Apply `supabase/migrations/202611300001_inbox_signal.sql`, then set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Only an opaque counter is published; without configuration the Inbox falls back to 30-second polling.

## Comfort & display (palette icon in the header)
- **Theme:** Soft (default, low-glare), Light, Dark, Auto (follows the device). Colours are CSS tokens in `src/app/globals.css`; a tiny pre-paint script (`src/lib/prePaint.ts`) applies the saved choice before first paint so there is no flash.
- **Text size** Normal/Large and **table density** Comfortable/Compact. Saved per device in localStorage. Animations are disabled when the OS requests reduced motion.
- **Extras:** *Export CSV* on every table (respects search and sort), and a *Needs attention* strip on Ads Performance (high cost per message, Poor chat quality, un-responded leads, overdue follow-ups) that links to the relevant view.

## Stack
Next.js (App Router) · TypeScript · Tailwind CSS v4 · Recharts · @dnd-kit (Kanban) · Papaparse + SheetJS (CSV/XLSX in-browser) · Lucide.
Deviations from the brief: shadcn/ui and TanStack Table are **not** used — a small in-house component kit (`src/components/ui.tsx`, including a sortable/searchable/paginated `DataTable`) keeps the app dependency-light. Swapping in either later is straightforward because pages only depend on the `Column` interface.

## Folder structure
```
src/
  app/                    one folder per page (dashboard/{ads,ads-chat,sales,trend,dropped}, inbox, board, upload, quality, settings, account)
  components/             ui.tsx (kit), AppShell, FilterBar, LeadDrawer, charts
  lib/
    types.ts              domain model and Google Sheets row contracts
    seed.ts               DEMO data generator — the only place sample data lives
    queries.ts            filter + role-scope logic (pure)
    metrics.ts            all KPI formulas (pure)
    transitions.ts        Board stage rules (pure)
    importer.ts           column mapping + validation + dedupe (pure)
    store.tsx             in-memory state + actions (swap for API/DB)
    useDash.ts, useLeadActions.ts
public/sample-ads-export.csv
```
Separation: **UI** (`app/`, `components/`) → **hooks/store** → **pure business logic** (`metrics`, `queries`, `transitions`, `importer`) → **data adapters** (Demo Data, Google Sheets or PostgreSQL via the server API).

## Pages
| Page | What it does |
|---|---|
| Dashboard › Ads Performance | 3 KPI boxes with period-over-period change and sparklines; click a KPI to chart it with the previous period overlaid; campaign table (sort, search, filter, pagination, cost/quality highlights, detail drawer) |
| Ads & Chat | Per-ad lead quality and sales funnel counts; click an Ad ID or count to list the customers and open their chat |
| Sales Performance | Team KPIs, ranked salesperson table (score = conversion, quality, speed, follow-up, workload — never volume alone), comparison chart, rep drawer |
| Trend | 8 interactive charts, Daily/Weekly/Monthly, previous-period comparison |
| Dropped | Dropped-lead KPIs and table; view chat, reassign, recover into a pipeline stage |
| Inbox | 3-column CRM inbox for connected channel conversations, replies, internal notes, attachments, status/quality/assignee/follow-up; Demo Data remains available for local exploration |
| Board | 10-column Kanban, drag & drop, guarded transitions with confirmation + reason, status history |
| Upload | 8-step CSV/XLSX import (page → type → file → preview → map → validate → confirm → summary), incremental vs replace, error report download, history, re-import |
| Quality | Distribution and breakdown by campaign/ad/agency/rep, shared category definitions, conversation review with criteria, reviewer, timestamp, downgrade reason |
| Setting | CRUD for pages, agencies (assign campaigns, performance), users; role/permission matrix |

## Metric definitions (`src/lib/metrics.ts`)
CTR = clicks ÷ impressions × 100 · CPC = spend ÷ clicks · CPM = spend ÷ impressions × 1000 · Cost/Message = spend ÷ messaging conversations started · Qualified Lead Rate = qualified ÷ valid leads × 100 · CQC = spend ÷ qualified leads · Conversion Rate = converted ÷ qualified × 100 · Cost/Purchase = spend ÷ purchases.
- **Qualified** = quality Qualified, Appointment Booked or Connection Created. Invalid/spam leads are excluded everywhere.
- Division by zero returns *unavailable* (shown “—”), never 0. Zero and “no data” are different.
- **Meta-reported purchases** (ads side) and **CRM-confirmed conversions** (lead side) are always labelled separately and never added together.
- Each lead has at most one source Ad ID, so a lead is counted under one ad only.
- Reach is summed over days (approximation; Meta de-duplicates only inside one reporting window) and flagged in its tooltip.

## Data flow
Filters (store) → `useDash` → `queries.ts` selects ads/performance/leads for the range and the equal-length previous range → `metrics.ts` aggregates → page renders. Lead actions go through `useLeadActions` (permission check → confirmation → store action → toast → history entry). Imports: file → `importer.validate` → confirm → `store.commitImport`, which only touches ad+date keys present in the file.

## Current data and integration limits
- The app uses PostgreSQL when `DATABASE_URL` is set, Google Sheets otherwise, and `SHEETS_LOCAL_JSON` for local testing. Supabase Realtime is optional and publishes only an opaque Inbox invalidation signal; without its migration/config, the Inbox falls back to 30-second polling.
- Sign-in uses the configured application accounts and server-side role scoping. Do not connect real customer data without authentication.
- Inbox replies are simulated only in demo mode; connected channels send through their provider APIs. Creative thumbnails may be placeholders.
- The chat helper answers known questions with deterministic keyword/report logic. Gemini is only an optional rewrite fallback, protected by a daily Postgres quota; it does not summarize conversation transcripts.
- The Board shows up to 40 cards per column (search/filter to narrow); no virtualisation yet.

## Integration notes
1. **Data storage:** preserve the `RawTabs` boundary across Google Sheets and PostgreSQL so business logic can use either backend.
2. **Auth & RBAC:** maintain Google OAuth, the sheet allow-list and the server-enforced permission matrix together.
3. **Ads data:** the existing CSV/XLSX import writes to `ad_performance`; Meta sync adds ad-level daily insights with attribution fields stored per row.
4. **Facebook Messenger and Instagram Messaging:** connect Instagram Professional accounts through their linked Facebook Page using the existing Page authorization flow. Facebook Page webhook fields are subscribed through `/{page-id}/subscribed_apps`; subscribe the Meta App to the `Instagram` webhook object's `messages` field separately in the App Dashboard. Incoming Instagram leads are stored with channel `instagram` and Instagram-scoped IDs separate from Facebook PSIDs. The app needs `instagram_basic`, `instagram_manage_messages`, and `pages_manage_metadata`; Advanced Access/App Review and a published app are required for messages from customers without an app role. Respect Meta's messaging window when sending.
5. **CRM:** a webhook/import sets `Converted` and CRM purchase values, kept in separate columns from Meta-reported purchases.

## Sign-in
Google sign-in with a sheet-based allow-list and server-side role scoping. Setup: docs/DEPLOY.md §5.
