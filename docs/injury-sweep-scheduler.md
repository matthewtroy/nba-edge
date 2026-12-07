# Injury sweep scheduler (GitHub + backup)

**Primary (after official publish):** `.github/workflows/fast-injury-lane.yml` — official PDF + diff, no Odds API, no card rebuild. Dispatch via Matthew’s `pg_cron` (see project store `internal/fast-injury-lane.md`).

**Pipeline piggyback:** full pipeline ticks run **injury-sweep**; idle / tip-window ticks run **fast-injury-lane** (`pipeline.yml`).

**Backup full sweep:** `.github/workflows/injury-sweep.yml` (CLV pre-tip). All share concurrency `nba-edge-injury-sweep` and `sweep-meta.json`.

Sweeps refresh injuries, run CLV pre-tip closes (odds only in 45–75m early / 5–20m final windows), and persist `lastSweepAt` on the **data** branch.

## GitHub Actions limits

On **public** repositories, GitHub does **not** guarantee 15-minute cron fidelity. You may see only a handful of scheduled runs per day even when the cron expression is correct. Symptoms:

- Few **schedule** runs in the Actions UI
- `lastSweepAt` on the data branch older than 45 minutes while games tip within 12 hours
- Admin **Home** amber banner: *Injury sweep heartbeat older than 45 min…*

The workflow sets `concurrency.cancel-in-progress: false` so a rare scheduled run is not cancelled by the next slot.

## Backup: `workflow_dispatch` via Supabase (NBA Edge project only)

Use project ref **`dzikozvlfrvsstkhzkzj`** (NBA Edge). Do **not** run Supabase CLI from agents; configure in the Supabase Dashboard.

### 1. GitHub fine-grained PAT

1. GitHub → **Settings** → **Developer settings** → **Fine-grained tokens**
2. Repository access: `matthewtroy/nba-edge` only
3. Permissions: **Actions** → Read and write (to trigger workflows)
4. Store the token in Supabase secrets as `GITHUB_ACTIONS_PAT` (Dashboard → **Project Settings** → **Vault**)

### 2. Edge Function `injury-sweep-dispatch`

Deploy a function that POSTs to the GitHub API:

```http
POST https://api.github.com/repos/matthewtroy/nba-edge/actions/workflows/injury-sweep.yml/dispatches
Authorization: Bearer <GITHUB_ACTIONS_PAT>
Accept: application/vnd.github+json
Content-Type: application/json

{"ref":"main"}
```

Return 204 on success. Log response body on failure.

### 3. `pg_cron` (every 15 minutes)

In **SQL Editor** (enable `pg_cron` extension if needed):

```sql
select cron.schedule(
  'nba-edge-injury-sweep-dispatch',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://dzikozvlfrvsstkhzkzj.supabase.co/functions/v1/injury-sweep-dispatch',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Adjust the URL and auth header to match your Edge Function verification (service role or function secret).

### 4. Free external cron (alternative)

Services such as [cron-job.org](https://cron-job.org) can POST to the Edge Function URL every 15 minutes with a shared secret header — no Supabase `pg_cron` required.

### 5. Verify

- Actions → **NBA Edge Injury Sweep** → confirm **workflow_dispatch** runs
- Data branch: `public/data/sweep-meta.json` updates `lastSweepAt` after each run
- CI step **Sweep heartbeat watchdog** logs `::warning::` when stale before tip