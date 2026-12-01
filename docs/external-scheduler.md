# External pipeline scheduler (15-minute)

**Why Supabase `pg_cron` + Edge Function (not GitHub cron alone):** On a **public** repo, GitHub scheduled workflows are best-effort and often miss 15-minute slots; Supabase `pg_cron` hitting `workflow_dispatch` on **NBA Edge Pipeline** every 15 minutes is the simplest reliable clock you control.

**NBA Edge Supabase only:** project ref `dzikozvlfrvsstkhzkzj`. Do **not** run Supabase CLI from agents; configure in Dashboard only.

## What runs

Every **15 minutes**, dispatch **NBA Edge Pipeline** with **no workflow inputs**. `scripts/ci-run-mode.ts` reads Sydney/UTC wall clock plus `public/data` (after data-branch restore) and sets publish / scout / settle / sweep-idle flags. Dispatched runs in the **9:50pm** evening publish band count as **scheduled publish** (`scheduled_950`). Concurrency group `nba-edge-injury-sweep` prevents overlapping runs.

## 1. GitHub fine-grained PAT (Matthew)

1. GitHub → **Settings** → **Developer settings** → **Fine-grained personal access tokens**
2. Repository: `matthewtroy/nba-edge` only
3. Permissions: **Actions** → Read and write
4. Store as `GITHUB_ACTIONS_PAT` (never commit; see storage below)

## 2. Trigger target

```http
POST https://api.github.com/repos/matthewtroy/nba-edge/actions/workflows/pipeline.yml/dispatches
Authorization: Bearer <GITHUB_ACTIONS_PAT>
Accept: application/vnd.github+json
Content-Type: application/json

{"ref":"main"}
```

Empty body — `ci-run-mode` decides mode from clock + data branch.

## 3. Supabase Edge Function `pipeline-dispatch`

Deploy on NBA Edge project:

- Read `GITHUB_ACTIONS_PAT` from Vault
- POST to the URL above; log non-204 responses

## 4. `pg_cron` (SQL Editor)

Enable `pg_cron` and `pg_net` if needed:

```sql
select cron.schedule(
  'nba-edge-pipeline-dispatch',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://dzikozvlfrvsstkhzkzj.supabase.co/functions/v1/pipeline-dispatch',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Match Edge Function URL and auth to your deployment verification.

## 5. Secret storage

| Secret | Where |
|--------|--------|
| `GITHUB_ACTIONS_PAT` | Supabase Vault **or** cron service secret header |
| Odds / VAPID / Supabase keys | GitHub repo **Actions secrets** only (already wired in `pipeline.yml`) |

## 6. Free cron alternative (b)

[cron-job.org](https://cron-job.org) (or similar) POSTs every 15 minutes to the Edge Function URL with a shared secret header — no `pg_cron`. Same PAT-backed dispatch.

## 7. Missed publish safety

After **9:50pm Sydney**, any tick where the **next slate** folder has no `official-card.json` sets `missed_publish_safety` + `publish_now` and pulls odds under **odds-ready** rules (same probe as manual publish).

## 8. Admin watchdog

**Home** admin banner also shows **slate not published by 10:15pm Sydney** when the next slate is still building.

## 9. Early odds scout (summary)

- Window: **4:00pm Sydney** (or earlier when current slate last game is final) until **9:50pm** publish; AU bookies only (**bet365 is not in the Odds API** — scout Sportsbet / TAB / PointsBet / etc.).
- Draft output: `public/data/<slate>/draft-card.json` + `draft-playbook.json` on the **data** branch; visible only with `?admin=1` (**Draft · not published · as of HH:MM**).
- Budget: ~**13k** December credits × **20%** buffer; logs **credits/pull** and monthly total in `scout-meta.json`; stops when cap hit.

See also `docs/injury-sweep-scheduler.md` for sweep piggyback behaviour.