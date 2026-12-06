# External pipeline scheduler (15-minute)

**Why Supabase `pg_cron` (not GitHub cron alone):** On a **public** repo, GitHub scheduled workflows are best-effort and often miss 15-minute slots; Supabase `pg_cron` dispatching **NBA Edge Pipeline** every 15 minutes is the simplest reliable clock you control.

**NBA Edge Supabase only:** project ref `dzikozvlfrvsstkhzkzj`. Do **not** run Supabase CLI from agents; configure in SQL Editor / Dashboard only.

## What runs

Every **15 minutes**, dispatch **NBA Edge Pipeline** with **no workflow inputs**. `scripts/ci-run-mode.ts` reads Sydney/UTC wall clock plus `public/data` (after data-branch restore) and sets publish / scout / settle / sweep-idle flags. Dispatched runs in the **7:00pm** evening publish band count as **scheduled publish** (`scheduled_950`). Concurrency group `nba-edge-injury-sweep` prevents overlapping runs.

## 1. GitHub fine-grained PAT (Matthew)

1. GitHub → **Settings** → **Developer settings** → **Fine-grained personal access tokens**
2. Repository: `matthewtroy/nba-edge` only
3. Permissions: **Actions** → Read and write
4. Store in Supabase Vault as secret name **`github_actions_pat`** (never commit)

## 2. Trigger target

```http
POST https://api.github.com/repos/matthewtroy/nba-edge/actions/workflows/pipeline.yml/dispatches
Authorization: Bearer <from vault github_actions_pat>
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: nba-edge-pg-cron
Content-Type: application/json

{"ref":"main"}
```

Empty workflow inputs — `ci-run-mode` decides mode from clock + data branch.

## 3. `pg_cron` → `pg_net` (SQL Editor)

Enable extensions **`pg_cron`** and **`pg_net`** if needed. Schedule a job that calls the GitHub dispatch API directly and checks the HTTP response:

```sql
select cron.schedule(
  'nba-edge-pipeline-dispatch',
  '*/15 * * * *',
  $$
  with posted as (
    select net.http_post(
      url := 'https://api.github.com/repos/matthewtroy/nba-edge/actions/workflows/pipeline.yml/dispatches',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'github_actions_pat'
          limit 1
        ),
        'Accept', 'application/vnd.github+json',
        'X-GitHub-Api-Version', '2022-11-28',
        'User-Agent', 'nba-edge-pg-cron',
        'Content-Type', 'application/json'
      ),
      body := '{"ref":"main"}'::jsonb
    ) as request_id
  )
  select status_code
  from net._http_response r
  join posted p on r.id = p.request_id;
  -- Expect status_code = 204; alert if not (Dashboard logs / custom check).
  $$
);
```

- PAT value lives only in Vault (`github_actions_pat`); the cron SQL never embeds a token literal.
- Expect **HTTP 204** from GitHub on success; inspect `net._http_response` when debugging.

## 4. GitHub Actions secrets (pipeline)

Odds / VAPID / Supabase keys remain in GitHub repo **Actions secrets** (wired in `pipeline.yml`). The Vault PAT is **only** for `pg_cron` → GitHub dispatch.

## 5. Free cron alternative

[cron-job.org](https://cron-job.org) can POST every 15 minutes to a small relay that forwards to the same GitHub dispatch — still keep the PAT off-repo.

## 6. Missed publish safety

After **7:00pm Sydney** (`PUBLISH_TIME_SYDNEY`), any tick where the **next slate** folder has no `official-card.json` sets `missed_publish_safety` + `publish_now` and pulls odds under **odds-ready** rules (same probe as manual publish).

## 7. Admin watchdog

**Home** admin banner also shows **slate not published by 10:15pm Sydney** when the next slate is still building.

## 8. Early odds scout (summary)

- Window: first pipeline tick after **all games on the prior slate are final** (ESPN live board; fallback **last tip + 3h**) until official **7:00pm** Sydney publish; AU bookies only (**bet365 is not in the Odds API** — scout Sportsbet / TAB / PointsBet / etc.).
- Draft output: `public/data/<slate>/draft-card.json` + `draft-playbook.json` on the **data** branch; visible only with `?admin=1` (**Draft · not published · as of HH:MM**).
- Spacing: ~**80 credits/pull**; cheap **props probe** (events + one `player_points`) before each full pull; **first pull when props are posted** after the previous slate's last game is final, then **one** follow-up **~10min before the 7:00pm Sydney publish**; **never more than 2** full pulls per **target slate date**.
- Budget: **4,800** scout credits per calendar month (`SCOUT_MONTHLY_CAP_CREDITS` in `lib/scout-budget.ts`); stop for the day if Odds API **`x-requests-remaining`** (last `odds-cache.json`) is **&lt; 3,000** regardless of scout cap.
- Admin banner + `scout-meta.json`: scout used/cap and API credits remaining.

See also `docs/injury-sweep-scheduler.md` for sweep piggyback behaviour.