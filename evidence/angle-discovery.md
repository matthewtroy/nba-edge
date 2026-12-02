# Angle discovery (PIT offline)

> PIT pool: **38** slates with `history/<date>/odds.json`; split **25 discovery / 13 holdout** (earliest ⅔ vs latest ⅓).
> **45** angle family labels tested (**183,726** leg-family rows); all rungs with AU best price ≥ **$1.50**.
> **0** CANDIDATE families (ROI>0 both splits, discovery≥150, holdout≥60, not a sub-slice).
> Holdout ROI leader: **combo_returning_fade+stat_reb** (94.0% on 1 legs).
> Generated 2026-12-02T13:09:42.800Z — offline analysis only; live playbook unchanged.

## PIT enforcement

- Logs: `lib/point-in-time-audit.ts` `filterLogsPointInTime` (L14–23), `buildPitLogsMap` (L67–76).
- Injuries: `lib/backtest-pit-injuries.ts` `pitInjurySnapshotForSlate` (official / history snapshot before tip).
- Odds: `lib/history-odds-map.ts` `readHistoryOddsMap` → `public/data/history/<date>/odds.json`; price `lib/angle-discovery-price.ts` AU book subset ≥$1.50.
- Audit: `assertPointInTimeInputs` (L28–65) per slate before scoring.
- Game logs on slate: `pitScopedGameLogCache` in offline model path (`lib/model-calibration-offline.ts` ~257–258).

## Time split

- **Discovery** (25): 2026-10-21 … 2026-11-15
- **Holdout** (13): 2026-11-16 … 2026-11-29

All scored slates passed `assertPointInTimeInputs`.

## Families (holdout ROI sort, top 40)

| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |
|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|
| combo_returning_fade+stat_reb | 8 | 0.0% | 26.9% | -100.0% | 1 | 100.0% | 51.5% | 94.0% | 0.0%–0.0% |
| combo_context_pecking_block+returning_fade+stat_reb | 0 | 0.0% | 0.0% | 0.0% | 1 | 100.0% | 51.5% | 94.0% | 0.0%–0.0% |
| combo_context_pecking_block+line_gap_model+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 17 | 23.5% | 19.5% | 26.6% | -61.8%–126.8% |
| combo_abs_legacy_R4+context_pecking_block+stat_3pm | 13 | 23.1% | 57.6% | -58.7% | 18 | 66.7% | 57.3% | 16.2% | -19.5%–47.9% |
| combo_abs_legacy_R4+line_gap_model+stat_pts | 470 | 13.4% | 21.5% | -41.7% | 571 | 24.9% | 21.3% | 12.2% | 1.6%–25.8% |
| combo_abs_legacy_R4+stat_pts | 678 | 25.4% | 32.4% | -31.4% | 803 | 33.6% | 31.6% | 7.8% | 3.4%–27.4% |
| combo_context_pecking_block+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 22 | 22.7% | 27.8% | 6.7% | -64.8%–88.4% |
| combo_line_gap_model+returning_fade+stat_pts | 10 | 0.0% | 20.0% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_line_gap_model+returning_fade+stat_reb | 6 | 0.0% | 17.4% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+line_gap_model+stat_3pm | 111 | 17.1% | 16.6% | -25.2% | 130 | 13.8% | 17.1% | -0.8% | -39.9%–39.0% |
| combo_abs_legacy_R4+stat_3pm | 144 | 26.4% | 25.8% | -18.7% | 171 | 24.0% | 26.7% | -0.9% | -33.1%–31.1% |
| combo_line_gap_model+stat_pts | 742 | 13.1% | 21.1% | -45.4% | 858 | 21.8% | 21.2% | -5.0% | -13.1%–11.2% |
| combo_abs_legacy_R4+context_pecking_block+stat_reb | 31 | 48.4% | 56.9% | -16.6% | 47 | 53.2% | 58.4% | -8.1% | -29.3%–11.3% |
| abs_legacy_R4 | 1991 | 20.2% | 27.0% | -37.9% | 2255 | 25.4% | 27.4% | -16.3% | -23.5%–-11.6% |
| combo_line_gap_model+stat_3pm | 232 | 10.3% | 17.7% | -57.5% | 257 | 16.3% | 18.2% | -16.6% | -34.9%–14.3% |
| combo_line_gap_model+returning_fade | 26 | 0.0% | 18.4% | -100.0% | 26 | 15.4% | 19.2% | -17.2% | -82.7%–51.9% |
| stat_3pm | 7294 | 21.1% | 23.4% | -19.7% | 4167 | 21.2% | 23.8% | -18.5% | -21.1%–-13.0% |
| combo_abs_legacy_R4+line_gap_model | 1609 | 12.9% | 19.9% | -44.3% | 1815 | 18.3% | 20.2% | -19.1% | -20.4%–-7.1% |
| stat_pts | 28206 | 23.5% | 27.1% | -22.8% | 15072 | 24.7% | 28.4% | -20.8% | -23.1%–-21.4% |
| stat_reb | 12055 | 22.1% | 26.5% | -29.3% | 6585 | 23.8% | 27.5% | -21.7% | -23.4%–-19.1% |
| combo_abs_legacy_R4+stat_ast | 327 | 18.3% | 26.1% | -44.9% | 391 | 24.8% | 27.0% | -22.2% | -39.0%–-9.5% |
| stat_ast | 9626 | 21.5% | 25.2% | -27.4% | 5245 | 23.0% | 26.1% | -22.2% | -20.5%–-17.5% |
| line_gap_model | 46532 | 15.7% | 19.1% | -28.4% | 25039 | 16.7% | 20.0% | -24.3% | -24.6%–-23.6% |
| combo_context_pecking_block+stat_3pm | 130 | 6.2% | 22.6% | -83.9% | 141 | 25.5% | 24.2% | -24.6% | -47.9%–-2.9% |
| combo_abs_legacy_R4+stat_reb | 255 | 22.0% | 30.7% | -37.3% | 243 | 28.0% | 33.9% | -26.0% | -42.0%–-13.5% |
| returning_fade | 32 | 3.1% | 25.5% | -94.3% | 32 | 15.6% | 26.3% | -26.7% | -79.7%–25.9% |
| combo_abs_legacy_R4+line_gap_model+stat_ast | 261 | 11.1% | 18.4% | -51.8% | 311 | 17.0% | 19.2% | -26.8% | -45.9%–-10.5% |
| combo_abs_legacy_R4+context_pecking_block+stat_ast | 12 | 50.0% | 57.2% | -12.2% | 12 | 41.7% | 56.4% | -28.0% | -69.2%–13.7% |
| combo_line_gap_model+stat_ast | 327 | 10.4% | 18.5% | -57.1% | 374 | 16.3% | 19.1% | -31.7% | -49.3%–-20.7% |
| combo_abs_legacy_R4+line_gap_model+stat_reb | 180 | 11.7% | 19.8% | -45.4% | 156 | 15.4% | 20.6% | -33.6% | -58.1%–-10.5% |
| combo_abs_legacy_R4+context_pecking_block+stat_pts | 68 | 39.7% | 56.5% | -28.9% | 70 | 37.1% | 56.7% | -35.8% | -52.9%–-20.0% |
| context_pecking_block | 711 | 17.9% | 26.4% | -43.0% | 816 | 20.7% | 27.1% | -37.6% | -45.3%–-28.9% |
| combo_abs_legacy_R4+context_pecking_block | 711 | 17.9% | 26.4% | -43.0% | 794 | 20.7% | 27.1% | -38.8% | -48.6%–-32.7% |
| combo_context_pecking_block+stat_pts | 330 | 18.5% | 27.8% | -45.6% | 361 | 19.7% | 28.3% | -39.3% | -49.8%–-28.9% |
| combo_context_pecking_block+stat_reb | 179 | 26.3% | 27.0% | 0.1% | 244 | 20.1% | 27.5% | -39.4% | -57.6%–-21.8% |
| combo_context_pecking_block+line_gap_model | 587 | 12.9% | 20.0% | -46.4% | 664 | 15.1% | 20.2% | -41.3% | -50.3%–-35.1% |
| combo_line_gap_model+stat_reb | 334 | 15.9% | 20.2% | -24.6% | 352 | 13.4% | 20.3% | -41.4% | -59.7%–-24.8% |
| combo_abs_legacy_R4+context_pecking_block+line_gap_model | 587 | 12.9% | 20.0% | -46.4% | 647 | 14.8% | 20.2% | -43.1% | -53.0%–-31.9% |
| combo_context_pecking_block+stat_ast | 72 | 15.3% | 25.5% | -65.1% | 70 | 18.6% | 25.3% | -48.2% | -71.4%–-23.5% |
| combo_returning_fade+stat_ast | 7 | 14.3% | 21.6% | -74.0% | 6 | 0.0% | 24.3% | -100.0% | -100.0%–-100.0% |

## CANDIDATE angles

_No families met all CANDIDATE gates on this PIT window._

**Examples (near-miss):**
- `combo_abs_legacy_R4+stat_pts` — discovery 678 legs ROI -31.4%; holdout 803 legs ROI 7.8% (needs ROI>0 both splits)
- `combo_context_pecking_block+stat_reb` — discovery 179 legs ROI 0.1%; holdout 244 legs ROI -39.4% (needs ROI>0 both splits)
- `combo_abs_legacy_R4+line_gap_model+stat_pts` — discovery 470 legs ROI -41.7%; holdout 571 legs ROI 12.2% (needs ROI>0 both splits)

## Card check (same bookie, different games)

_No 2/3-leg same-bookie multi samples for candidates._

## Angle families exercised

Absence engine R1–R4 (`abs_engine_*`) and legacy R2–R4 (`abs_legacy_*`), `opp_absence`, `returning_fade`, volume (`volume_*`), `line_gap_model`, `price_*`, `context_*`, `form_hit_rate`, `stat_*`, and `combo_*` pairs/triples.
