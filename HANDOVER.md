# Top 5 Web App — Engineer Handover

**Repository:** `ainc/top-5-web-app`  
**Production URL:** https://top5.awesomeinc.org (hosted on Netlify; custom domain over `top-5-web-app.netlify.app`)  
**Companion Repo:** `ainc/top5-slack-app` (Python `slack-bolt` client talking to `supabase/functions/top5-ingest`)  
**Updated:** 2026-12-01

---

## 1. Purpose & Core Rules

Top 5 is Awesome Inc's weekday habit & priority tracker. Each roster member plans up to **5 tasks per weekday (Monday–Friday)**, checks them off, and earns daily bonuses (**Top 5 complete**, **Exercise**, **Reading**, plus any admin-defined custom bonuses) and consecutive-weekday **streak milestones**.

- **Public read, authenticated write:** Signed-out visitors can read the current board, Dashboard, and Leaderboard.
- **Member writes:** Signed-in members can edit their own tasks, notes, and bonuses on the open season (including past days of the open season) and set their own nickname on `/profile`.
- **Staff writes:** **Commissioners** and **Admins** can edit anyone's rows, import CSVs, create blank future weeks (`New week`, capped 4 weeks ahead), manage seasons/bonuses/roster/teams, restore edits, and read `/notifications`. Only **Admins** can assign roles (`RolesCard`), resolve waiting Google account collisions (`RosterLinksCard`), and lock/unlock notification switches (`NotificationSettings`).
- **Closed seasons are immutable:** Database triggers (`reject_closed_season_write`) reject writes to closed seasons across all roles.

---

## 2. Tech Stack & Hosting

- **Frontend:** Vite 8, React 19, TypeScript, React Router 7, AG Grid Community 36, Quill 2 (`quill`), `canvas-confetti`, Lucide React icons.
- **Hosting (Netlify):** `netlify.toml` runs `npm run build` (`tsc --noEmit && vite build`) with `NODE_VERSION = "22"`, publishes `dist/`, and rewrites `/* -> /index.html` (`200`) for client-side routing. Deploys automatically on push to GitHub `main`.
- **Backend (Supabase):** Managed Postgres, Google OAuth, Realtime subscriptions, RPCs, Row Level Security (RLS), and the `top5-ingest` Edge Function (`supabase/functions/top5-ingest/index.ts`). Both local dev and production point to the same Supabase project configured in `.env`.

### Bundle & Route Architecture

- `src/App.tsx` lazy-loads all route pages (`MyWeek`, `Dashboard`, `LeaderboardPage`, `ProfilePage`, `NotificationsPage`, `Admin`, `ForbiddenPage`, `NotFoundPage`) and `StaffInbox` (`src/pages/StaffInbox.tsx`) behind `<Suspense>`.
- `src/ScoreGrid.tsx` owns `ScoreGrid`, `toGridRows`, and `ModuleRegistry.registerModules([AllCommunityModule])`, keeping AG Grid out of `src/main.tsx` and `src/board.tsx` (`BoardProvider`).
- `src/useDraftText.ts` isolates the text-draft hook from `src/cells.tsx`, so `MyWeek` (`WeekBoard`) loads Quill (`src/taskRich.tsx`) without pulling AG Grid.
- *Working tree note as of 2026-12-01:* The route-splitting and `ScoreGrid` extraction changes are in the local working tree and pending commit/push.

---

## 3. Environments, Secrets & Access

| File / Service | What lives there | Commit / Share Rules |
| --- | --- | --- |
| `.env` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_GOOGLE_WORKSPACE_DOMAIN` | Safe to commit; bundled into the browser build. |
| `.env.local` | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | **Never commit** and **never add to Netlify**. Used only by local `/dev/sign-in-as`, `npm run db:apply`, and `npm run import:workbook`. |
| Netlify Env Vars | Same public `VITE_*` keys as `.env` (if overridden in UI) | Never place service-role or DB URLs in Netlify. |
| Supabase Auth | Google OAuth provider + redirect URLs | Redirect URLs must include `http://localhost:5173` and `https://top5.awesomeinc.org`. |
| Supabase Edge Secrets | `TOP5_INGEST_SECRET`, plus built-in `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` | Required by `top5-ingest` for `top5-slack-app`. |

---

## 4. Database, Migrations & Edge Function

### Migrations (`supabase/migrations/`)

17 ordered SQL migrations are tracked in `public.schema_migrations` and applied via `npm run db:apply` (`scripts/apply-schema.mjs`):

- **Core tables:** `seasons`, `scoring_rules`, `teams`, `bonus_definitions`, `streak_milestones`, `profiles`, `user_roles`, `season_members`, `team_members`, `day_entries`, `tasks`, `bonus_checks`, `week_meta`.
- **Views & audit:** `day_scores`, `edit_log` (capped at newest 1,000 rows by trigger) + `restore_edit(target)`.
- **Notifications & holds:** `notifications`, `notification_settings`, `notification_reads`, `roster_link_requests`.
- **RPCs:** `create_season_draft`, `activate_season`, `hold_roster_link`, `attach_roster_link`, `open_roster_link`, `refresh_season_reminder`.
- **Slack ingest support:** `20261117150000_top5_ingest_tokens.sql` (`top5_ingest_tokens` table) and `20261119160000_grant_service_role_task_helpers.sql` (grants `service_role` usage/execute on `app_private` helpers used by task triggers).

**Migration rules:**
- Never edit an already-applied migration file; create a new timestamped `.sql` file in `supabase/migrations/` and run `npm run db:apply`.
- Never enable `FORCE ROW LEVEL SECURITY` without verifying `SECURITY DEFINER` helpers in `app_private` (`search_path = ''`).
- Keep `SLOT_COUNT = 5` in `src/taskSlots.ts` aligned with `app_private.task_slot_count()` and `app_private.task_write_columns()`.

### Edge Function (`supabase/functions/top5-ingest/index.ts`)

- Configured in `supabase/config.toml` with `verify_jwt = false` so requests authenticate via `X-Top5-Ingest-Secret` (constant-time SHA-256 comparison against `TOP5_INGEST_SECRET`) or a bearer token in `public.top5_ingest_tokens`.
- Actions supported (`POST` JSON): `add_task`, `get_week`, `toggle_task`.
- Deploy updates with the Supabase CLI (`supabase functions deploy top5-ingest`).

---

## 5. Key App Mechanics to Know

- **Google Sign-in & Roster Linking (`src/auth.tsx`, `src/remoteBoard.ts`):**
  1. `auth.tsx` dynamically imports `remoteBoard.ts` and runs `enrollSignedInUser` before reading the profile/role so task permissions resolve cleanly.
  2. `linkRosterAccount` checks: existing `auth_user_id` -> `ROSTER_BY_EMAIL` hardcoded map (including allowed personal Gmail exceptions) -> exact `display_name` match -> first-name collision hold (`hold_roster_link`, which posts to `/admin#roster-links` and signs the session out) -> new profile creation.
- **Queued Saves & Reload Guard (`src/board.tsx`, `src/reloadBoard.ts`, `src/remoteBoard.ts`):**
  - Task, note, and bonus edits update React state optimistically and serialize through `saveDays` (`chain`) so rapid multi-day clicks cannot reorder writes.
  - Admin cards, `/profile`, and `EditLog` call `reload()`. `BoardProvider` merges `reload()` and Supabase Realtime (`subscribeToBoard`) behind `writesInFlight()`, `isTextEditing()`, `editEpoch`, and `generation` guards so stale fetches never revert active edits.
- **Active Roster Filtering (`src/board.tsx`, `src/streaks.ts`, `src/pages/admin/RosterCard.tsx`):**
  - Removing someone in Admin deletes their `season_members` and `team_members` rows (with an option to sync future drafts) while keeping `day_entries`, `tasks`, `bonus_checks`, and `edit_log` intact.
  - On the open season and future weeks, `BoardProvider`, `seasonBoard`, and `weekWinners` filter to the active roster.
- **Scoring & Streaks (`src/points.ts`, `src/streaks.ts`):**
  - `bonus_checks.points_awarded` snapshots the bonus value at check time; changing bonus values in Admin does not rewrite historical scores.
  - Streaks count consecutive **weekdays** (Mon–Fri) with `points > 0` within the season bounds; today stays open until scored.

---

## 6. Local Commands & Verification

```powershell
npm install
npm run dev       # Vite dev server on http://localhost:5173 (includes POST /dev/sign-in-as)
npm test          # Vitest unit suites (src/*.test.ts)
npm run build     # TypeScript check (tsc --noEmit) + Vite production bundle into dist/
npm run preview   # Serve dist/ locally
npm run db:apply  # Apply pending supabase/migrations/*.sql using .env.local
```

Historical workbook import (when needed):
```powershell
npm run import:workbook -- path\to\workbook.xlsx --dry-run
```

### Current Test Notes

- `npm test` runs 8 test suites (`points`, `claimRules`, `reloadBoard`, `rosterFilter`, `weekLayout`, `weekCue`, `streaks`, `exportCsv`).
- *Known test quirk:* `src/rosterFilter.test.ts` calls `weekWinners` with a `"2026-11-16"` fixture week that has 0 points; because `weekWinners` hides 0-point weeks once `weekId !== currentMonday()`, that assertion fails once the calendar passes `"2026-11-16"`.

---

## 7. Common Operational Runbooks

1. **Start the next season:** Go to `/admin` → **Season** → **Plan next season** (copies roster, teams, bonuses, and streak milestones into a `draft`, framed by caution stripes). Edit while in draft, then click **Activate** to close the live season and open the draft.
2. **Resolve a held Google account:** Open `/admin#roster-links` (linked from the staff inbox `/notifications`), then attach the Google login to the matching unsigned roster row or open a new profile.
3. **Add a Gmail exception for workspace-domain login:** Add the email → `display_name` entry to `ROSTER_BY_EMAIL` in `src/remoteBoard.ts` (note: non-workspace domains must be listed there to pass the domain check).
4. **Update production site:** Push to `main` on GitHub (`ainc/top-5-web-app`); Netlify builds and deploys automatically.

---

## 8. Remaining Known Debt

- **`top5-board-v1` localStorage migration (`src/remoteBoard.ts`):** Browser load still checks `LEGACY_KEY = "top5-board-v1"` and upgrades leftover prototype data into `top5-board-v2`. Safe to remove once no active browsers hold unmigrated prototype state.
- **Real Google OAuth integration test:** `src/claimRules.test.ts` covers `linkRosterAccount` with a mock client; end-to-end Google OAuth testing requires Google Cloud Console access (owned by Kyle).
- **Separate menu wrappers:** `PersonPicker` and `TeamMenu` share `StepMenu.tsx` but keep slightly different wrapper markup/classes.
