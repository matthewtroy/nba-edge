# Angle discovery (PIT offline)

> PIT pool: **38** slates with `history/<date>/odds.json`; split **25 discovery / 13 holdout** (earliest ⅔ vs latest ⅓).
> **206** angle family labels tested (**2,703,230** leg-family rows); all rungs with AU best price ≥ **$1.50**.
> **0** CANDIDATE families (ROI>0 both splits, discovery≥150, holdout≥60, not a sub-slice).
> Holdout ROI leader: **combo_abs_engine_R4+price_best_vs_consensus** (429.5% on 13 legs).
> Generated 2026-12-03T10:51:18.522Z — offline analysis only; live playbook unchanged.

## PIT enforcement

- Logs: `lib/point-in-time-audit.ts` `filterLogsPointInTime` (L14–23), `buildPitLogsMap` (L67–76).
- Injuries: `lib/backtest-pit-injuries.ts` `pitInjurySnapshotForSlate` (official / history snapshot before tip).
- Odds: `lib/history-odds-map.ts` `readHistoryOddsMap` → `public/data/history/<date>/odds.json`; price `lib/angle-discovery-price.ts` AU book subset ≥$1.50.
- Audit: `assertPointInTimeInputs` (L28–65) per slate before scoring.
- Game logs on slate: `pitScopedGameLogCache` in offline model path (`lib/model-calibration-offline.ts` ~257–258).
- Playbook situations: `lib/playbook/detect.ts` `detectPlaybookSituations` + `situationPlaysByPlayer` in `lib/angle-discovery-families.ts` for `abs_engine_*` / `opp_absence` on offline pool.

## Prior missing families (root causes)

- **abs_engine_*:** `lib/angle-discovery-analysis.ts` (~L192): families used `playbookPlayFromLeg` only; engine pass (`setAbsenceAngleEngineOverride(true)`) runs `detectEngineAbsenceSituations` in `lib/playbook/detect.ts` L87–104 without legacy tags — zero `playbook:R*` on stems so `abs_engine_*` never emitted.
- **opp_absence:** `lib/playbook/detect.ts` L103–105 returns before R7 (`opp_absence`) when engine on; labeling required `playbook:R7` via `angleFamiliesForLeg` (`lib/angle-discovery-families.ts` L9–16) from tagged stems only.
- **volume_* / form_hit_rate / most context_*:** `lib/angle-discovery-analysis.ts` (~L192–199): non-playbook legs skipped `angleFamiliesForLeg`; history odds legs have empty `reasons` so regex tags in `lib/angle-discovery-families.ts` L56–63 never fired; `classifyLegAngleFirst` only ran on playbook-tagged legs.
- **price_disagreement / price_best_vs_consensus:** `lib/angle-discovery-families.ts` L64–67: tags required `Bookie disagreement` from live leg rules (`lib/leg-rules/bookie-disagreement.ts`) — not applied in offline history odds pool.
- **price_band_*:** Price-band families were not implemented (only ≥$1.50 pool gate in `lib/angle-discovery-price.ts`).
- **context game lines (total, spread, rest, B2B, home/away):** Slate game context families were not implemented in `angleFamiliesForLeg` (only pecking/matchup from angle-first).
- **holdout abs_engine_* / opp_absence = 0:** `pitInjuriesFast` in `lib/angle-discovery-analysis.ts` (prior L80–85) preferred `history/<date>/injuries.json` when `length>0` but those rows lack `teamName`; `teamOut` / `opponentAbsenceFamily` in `lib/angle-discovery-families.ts` L118–122 compared `inj.teamName===leg.team` so holdout never labeled. Discovery slates without history injuries used PIT snapshot (named teams) → skewed splits.

## Time split

- **Discovery** (25): 2026-10-21 … 2026-11-15
- **Holdout** (13): 2026-11-16 … 2026-11-29

All scored slates passed `assertPointInTimeInputs`.

## Requested base family row counts

| Family | Discovery legs | Holdout legs |
|--------|----------------|--------------|
| abs_engine_R1 | 5636 | 14907 |
| abs_engine_R2 | 6114 | 15436 |
| abs_engine_R3 | 7047 | 16202 |
| abs_engine_R4 | 9515 | 12705 |
| abs_legacy_R1 | 2469 | 3549 |
| abs_legacy_R2 | 3317 | 5897 |
| abs_legacy_R3 | 4436 | 7426 |
| abs_legacy_R4 | 11378 | 16026 |
| opp_absence | 18239 | 25988 |
| returning_fade | 32 | 139 |
| volume_absence | 19290 | 26272 |
| volume_role | 6147 | 15518 |
| volume_tracking | 9515 | 12705 |
| line_gap_model | 43237 | 23990 |
| price_disagreement | 34036 | 20087 |
| price_value_tag | 43301 | 24039 |
| price_best_vs_consensus | 22970 | 13172 |
| price_band_1p50_2 | 8157 | 4798 |
| price_band_2_3 | 9199 | 5314 |
| price_band_3_5 | 9194 | 5286 |
| price_band_5_plus | 26606 | 14368 |
| form_hit_rate | 9297 | 5292 |
| context_matchup | 18239 | 25988 |
| context_pecking_block | 37603 | 21190 |
| context_pace | 53156 | 29766 |
| context_rank | 53156 | 29766 |
| context_game_total | 53156 | 29766 |
| context_spread | 53156 | 29766 |
| context_rest | 36632 | 24653 |
| context_b2b | 9127 | 4916 |
| context_home | 26475 | 15208 |
| context_away | 26681 | 14558 |

## Holdout split parity (fix)

Holdout `abs_engine_*` / `opp_absence` were 0 because history injuries lacked `teamName` while discovery slates without history JSON used PIT snapshots with names. `injuriesForAngleDiscovery` (`lib/angle-discovery-injuries.ts`) merges history+PIT and resolves teams via `injuryTeamName` (same as `lib/playbook/detect.ts` L67–74).

## Price-band view (selected bases)

| Base family | Band | First rung only | Disc legs | Hold legs |
|-------------|------|-----------------|-----------|-----------|
| abs_legacy_R4 | 1p50_2 | yes | 36 | 46 |
| abs_legacy_R4 | 1p50_2 | all rungs | 1852 | 2701 |
| abs_legacy_R4 | 2_3 | yes | 10 | 17 |
| abs_legacy_R4 | 2_3 | all rungs | 2095 | 2962 |
| abs_legacy_R4 | 3_5 | yes | 8 | 4 |
| abs_legacy_R4 | 3_5 | all rungs | 2043 | 2940 |
| abs_legacy_R4 | 5_plus | yes | 3 | 6 |
| abs_legacy_R4 | 5_plus | all rungs | 5388 | 7423 |
| abs_engine_R4 | 1p50_2 | yes | 30 | 29 |
| abs_engine_R4 | 1p50_2 | all rungs | 1596 | 2214 |
| abs_engine_R4 | 2_3 | yes | 0 | 3 |
| abs_engine_R4 | 2_3 | all rungs | 1771 | 2403 |
| abs_engine_R4 | 3_5 | all rungs | 1743 | 2389 |
| abs_engine_R4 | 5_plus | yes | 0 | 1 |
| abs_engine_R4 | 5_plus | all rungs | 4405 | 5699 |
| line_gap_model | 2_3 | yes | 79 | 39 |
| line_gap_model | 2_3 | all rungs | 7437 | 4336 |
| line_gap_model | 3_5 | yes | 59 | 20 |
| line_gap_model | 3_5 | all rungs | 9194 | 5286 |
| line_gap_model | 5_plus | yes | 19 | 12 |
| line_gap_model | 5_plus | all rungs | 26606 | 14368 |
| stat_pts | 1p50_2 | yes | 51 | 33 |
| stat_pts | 1p50_2 | all rungs | 4341 | 2521 |
| stat_pts | 2_3 | yes | 2 | 4 |
| stat_pts | 2_3 | all rungs | 4786 | 2737 |
| stat_pts | 3_5 | yes | 1 | 0 |
| stat_pts | 3_5 | all rungs | 4783 | 2714 |
| stat_pts | 5_plus | yes | 0 | 1 |
| stat_pts | 5_plus | all rungs | 12367 | 6489 |
| opp_absence | 1p50_2 | yes | 140 | 200 |
| opp_absence | 1p50_2 | all rungs | 2817 | 4193 |
| opp_absence | 2_3 | yes | 38 | 47 |
| opp_absence | 2_3 | all rungs | 3208 | 4634 |
| opp_absence | 3_5 | yes | 28 | 17 |
| opp_absence | 3_5 | all rungs | 3169 | 4606 |
| opp_absence | 5_plus | yes | 4 | 11 |
| opp_absence | 5_plus | all rungs | 9045 | 12555 |
| volume_absence | 1p50_2 | yes | 136 | 204 |
| volume_absence | 1p50_2 | all rungs | 2978 | 4236 |
| volume_absence | 2_3 | yes | 36 | 49 |
| volume_absence | 2_3 | all rungs | 3405 | 4689 |
| volume_absence | 3_5 | yes | 22 | 20 |
| volume_absence | 3_5 | all rungs | 3351 | 4666 |
| volume_absence | 5_plus | yes | 12 | 10 |
| volume_absence | 5_plus | all rungs | 9556 | 12681 |

## Families (holdout ROI sort, top 40)

| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |
|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|
| combo_abs_engine_R4+price_best_vs_consensus | 280 | 23.9% | 26.6% | -22.9% | 13 | 100.0% | 28.7% | 429.5% | 268.9%–605.0% |
| combo_abs_legacy_R4+context_b2b | 162 | 24.7% | 27.4% | -32.2% | 39 | 51.3% | 27.7% | 137.4% | 55.1%–222.9% |
| combo_abs_legacy_R1+price_disagreement | 99 | 17.2% | 24.8% | -54.9% | 16 | 25.0% | 23.8% | 83.8% | -75.6%–259.4% |
| combo_abs_engine_R4+price_disagreement | 574 | 20.2% | 26.6% | -32.5% | 76 | 39.5% | 28.2% | 76.3% | 20.1%–133.3% |
| combo_price_best_vs_consensus+volume_absence | 58 | 10.3% | 27.0% | -66.1% | 30 | 43.3% | 26.7% | 68.6% | -4.3%–136.2% |
| combo_volume_absence+volume_role | 80 | 47.5% | 28.0% | 118.4% | 19 | 47.4% | 26.4% | 59.7% | -17.4%–154.1% |
| combo_context_home+price_best_vs_consensus | 2056 | 22.8% | 24.0% | -16.4% | 145 | 40.0% | 27.9% | 59.0% | 20.2%–109.5% |
| combo_context_b2b+volume_role | 0 | 0.0% | 0.0% | 0.0% | 8 | 50.0% | 26.1% | 33.6% | -51.2%–128.8% |
| combo_context_b2b+volume_absence | 76 | 31.6% | 28.6% | -1.3% | 58 | 44.8% | 27.6% | 28.5% | -14.1%–63.6% |
| combo_context_rank+price_disagreement | 4685 | 20.6% | 23.7% | -26.9% | 148 | 33.8% | 27.3% | 24.6% | -7.9%–63.5% |
| combo_context_rank+form_hit_rate | 0 | 0.0% | 0.0% | 0.0% | 30 | 26.7% | 28.8% | 21.2% | -66.0%–142.0% |
| combo_abs_engine_R4+context_home | 683 | 21.4% | 27.2% | -36.2% | 294 | 33.3% | 28.0% | 12.9% | -16.4%–41.1% |
| combo_abs_engine_R1+context_b2b | 310 | 23.2% | 28.2% | -15.8% | 358 | 33.0% | 28.3% | 7.1% | -7.5%–22.7% |
| combo_context_away+line_gap_model | 698 | 18.8% | 23.1% | -44.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+line_gap_model | 72 | 25.0% | 23.3% | -8.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_rank | 195 | 9.7% | 24.0% | -82.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_home | 152 | 7.2% | 24.3% | -87.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+volume_tracking | 187 | 22.5% | 26.0% | -31.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_volume_absence+volume_tracking | 187 | 22.5% | 26.0% | -31.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+price_best_vs_consensus | 21 | 33.3% | 24.8% | 73.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_rank+price_best_vs_consensus | 67 | 22.4% | 22.5% | -40.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+line_gap_model | 205 | 25.9% | 24.3% | -2.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_rank | 42 | 7.1% | 25.6% | -87.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_away | 24 | 8.3% | 25.5% | -85.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_best_vs_consensus | 35 | 37.1% | 23.9% | 67.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+context_away | 15 | 0.0% | 28.3% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+price_disagreement | 145 | 9.0% | 27.3% | -76.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+line_gap_model | 14 | 57.1% | 23.4% | 473.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_home | 18 | 5.6% | 25.8% | -88.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+price_disagreement | 44 | 15.9% | 24.8% | -49.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_home | 10 | 30.0% | 32.4% | -48.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+volume_role | 14 | 14.3% | 27.4% | -77.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_away | 18 | 22.2% | 23.6% | -49.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_away | 43 | 18.6% | 22.9% | -64.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+context_home | 6 | 0.0% | 25.6% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+price_best_vs_consensus | 45 | 24.4% | 21.9% | -15.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+price_best_vs_consensus | 21 | 0.0% | 26.5% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_form_hit_rate+line_gap_model | 21 | 38.1% | 28.9% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+abs_legacy_R4 | 6 | 0.0% | 26.3% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_value_tag | 11 | 45.5% | 27.4% | 13.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |

## CANDIDATE angles

_No families met all CANDIDATE gates on this PIT window._

**Examples (near-miss):**
- `combo_context_b2b+volume_absence` — discovery 76 legs ROI -1.3%; holdout 58 legs ROI 28.5% (needs ROI>0 both splits, discovery≥150, holdout≥60)
- `combo_abs_engine_R1+price_value_tag` — discovery 280 legs ROI 44.6%; holdout 112 legs ROI -10.8% (needs ROI>0 both splits)
- `combo_abs_engine_R1+line_gap_model` — discovery 276 legs ROI 46.7%; holdout 112 legs ROI -10.8% (needs ROI>0 both splits)
- `combo_abs_engine_R1+context_home` — discovery 352 legs ROI 31.4%; holdout 611 legs ROI -14.1% (needs ROI>0 both splits)
- `combo_abs_engine_R4+price_value_tag` — discovery 704 legs ROI 23.0%; holdout 72 legs ROI -14.3% (needs ROI>0 both splits)
- `combo_abs_engine_R4+line_gap_model` — discovery 704 legs ROI 23.0%; holdout 72 legs ROI -14.3% (needs ROI>0 both splits)
- `combo_abs_engine_R1+context_b2b` — discovery 310 legs ROI -15.8%; holdout 358 legs ROI 7.1% (needs ROI>0 both splits)
- `combo_context_home+price_best_vs_consensus` — discovery 2056 legs ROI -16.4%; holdout 145 legs ROI 59.0% (needs ROI>0 both splits)



# Focus families

## Focus: `abs_engine_R1`

| Slice | Disc legs | Disc ROI | Hold legs | Hold ROI |
|-------|-----------|----------|-----------|----------|
| All rungs | 5636 | -16.6% | 14907 | -19.3% |
| First rung only | 141 | -8.5% | 213 | -12.1% |
| Band $1.50–2 | 824 | -7.1% | 2363 | -7.6% |
| Band $2–3 | 966 | -12.3% | 2604 | -6.3% |
| Band $3–5 | 964 | -10.3% | 2589 | -7.1% |
| Band $5+ | 2882 | -23.0% | 7351 | -32.0% |
| stat pts | 1795 | -8.0% | 6348 | -16.9% |
| stat reb | 767 | -33.8% | 2760 | -23.1% |
| stat ast | 605 | -12.7% | 2250 | -25.7% |
| stat 3pm | 2469 | -18.6% | 3549 | -16.8% |
| Starter absent | 909 | -19.5% | 6796 | -19.1% |
| No starter absent | 4727 | -16.1% | 8111 | -19.6% |
| Absence NEW | 5636 | -16.6% | 14907 | -19.3% |
| Absence ESTABLISHED | 0 | 0.0% | 0 | 0.0% |

**Per-slate ROI**

| Slate | Split | Legs | ROI |
|-------|-------|------|-----|
| 2026-10-22 | discovery | 30 | -84.5% |
| 2026-10-24 | discovery | 32 | -15.5% |
| 2026-10-25 | discovery | 89 | 4.4% |
| 2026-10-27 | discovery | 54 | -47.8% |
| 2026-10-28 | discovery | 155 | 34.7% |
| 2026-10-29 | discovery | 126 | -54.8% |
| 2026-10-30 | discovery | 21 | -18.4% |
| 2026-10-31 | discovery | 232 | 25.5% |
| 2026-11-01 | discovery | 19 | -26.1% |
| 2026-11-03 | discovery | 134 | -40.4% |
| 2026-11-05 | discovery | 240 | -56.1% |
| 2026-11-07 | discovery | 182 | -22.5% |
| 2026-11-08 | discovery | 26 | -70.6% |
| 2026-11-09 | discovery | 29 | 57.7% |
| 2026-11-10 | discovery | 74 | -29.8% |
| 2026-11-11 | discovery | 77 | -20.2% |
| 2026-11-12 | discovery | 1413 | -23.2% |
| 2026-11-13 | discovery | 739 | -16.5% |
| 2026-11-14 | discovery | 1106 | 2.9% |
| 2026-11-15 | discovery | 858 | -27.4% |
| 2026-11-16 | holdout | 675 | -51.6% |
| 2026-11-17 | holdout | 1318 | -34.4% |
| 2026-11-18 | holdout | 694 | -6.6% |
| 2026-11-19 | holdout | 2304 | -22.2% |
| 2026-11-20 | holdout | 121 | 21.6% |
| 2026-11-21 | holdout | 1895 | -11.1% |
| 2026-11-22 | holdout | 513 | -17.0% |
| 2026-11-23 | holdout | 794 | 13.3% |
| 2026-11-24 | holdout | 1481 | -7.8% |
| 2026-11-25 | holdout | 941 | -10.9% |
| 2026-11-26 | holdout | 1492 | -13.7% |
| 2026-11-28 | holdout | 1995 | -38.9% |
| 2026-11-29 | holdout | 684 | -22.9% |

## Focus: `abs_engine_R2`

| Slice | Disc legs | Disc ROI | Hold legs | Hold ROI |
|-------|-----------|----------|-----------|----------|
| All rungs | 6114 | -22.8% | 15436 | -19.6% |
| First rung only | 69 | 2.2% | 161 | -13.9% |
| Band $1.50–2 | 936 | -9.2% | 2475 | -5.8% |
| Band $2–3 | 1089 | -16.8% | 2741 | -5.9% |
| Band $3–5 | 1012 | -14.5% | 2678 | -5.3% |
| Band $5+ | 3077 | -31.8% | 7542 | -34.3% |
| stat pts | 1713 | -10.9% | 6385 | -16.4% |
| stat reb | 766 | -38.6% | 2819 | -21.4% |
| stat ast | 3175 | -27.2% | 4438 | -22.6% |
| stat 3pm | 460 | -10.6% | 1794 | -20.6% |
| Starter absent | 945 | -33.6% | 7217 | -19.4% |
| No starter absent | 5169 | -20.8% | 8219 | -19.8% |
| Absence NEW | 6114 | -22.8% | 15436 | -19.6% |
| Absence ESTABLISHED | 0 | 0.0% | 0 | 0.0% |

**Per-slate ROI**

| Slate | Split | Legs | ROI |
|-------|-------|------|-----|
| 2026-10-22 | discovery | 34 | -40.4% |
| 2026-10-24 | discovery | 44 | -10.3% |
| 2026-10-25 | discovery | 133 | -8.2% |
| 2026-10-27 | discovery | 75 | -25.9% |
| 2026-10-28 | discovery | 214 | -41.6% |
| 2026-10-29 | discovery | 188 | -51.9% |
| 2026-10-30 | discovery | 37 | 51.8% |
| 2026-10-31 | discovery | 296 | 3.0% |
| 2026-11-01 | discovery | 27 | -67.9% |
| 2026-11-03 | discovery | 176 | -46.0% |
| 2026-11-05 | discovery | 298 | -46.5% |
| 2026-11-07 | discovery | 230 | -38.0% |
| 2026-11-08 | discovery | 33 | 1.4% |
| 2026-11-09 | discovery | 38 | -27.1% |
| 2026-11-10 | discovery | 87 | -39.1% |
| 2026-11-11 | discovery | 102 | -60.7% |
| 2026-11-12 | discovery | 1437 | -29.8% |
| 2026-11-13 | discovery | 747 | -11.0% |
| 2026-11-14 | discovery | 1111 | -3.7% |
| 2026-11-15 | discovery | 807 | -25.3% |
| 2026-11-16 | holdout | 679 | -52.0% |
| 2026-11-17 | holdout | 1314 | -26.8% |
| 2026-11-18 | holdout | 680 | -18.7% |
| 2026-11-19 | holdout | 2380 | -26.9% |
| 2026-11-20 | holdout | 130 | -7.7% |
| 2026-11-21 | holdout | 1952 | -7.9% |
| 2026-11-22 | holdout | 582 | -30.7% |
| 2026-11-23 | holdout | 859 | 5.8% |
| 2026-11-24 | holdout | 1571 | -10.9% |
| 2026-11-25 | holdout | 966 | -8.0% |
| 2026-11-26 | holdout | 1529 | -11.7% |
| 2026-11-28 | holdout | 2093 | -33.5% |
| 2026-11-29 | holdout | 701 | -18.7% |

## Focus: `opp_absence`

| Slice | Disc legs | Disc ROI | Hold legs | Hold ROI |
|-------|-----------|----------|-----------|----------|
| All rungs | 18239 | -20.5% | 25988 | -20.1% |
| First rung only | 210 | 3.8% | 275 | -23.0% |
| Band $1.50–2 | 2817 | -2.4% | 4193 | -6.7% |
| Band $2–3 | 3208 | -8.0% | 4634 | -7.7% |
| Band $3–5 | 3169 | -8.1% | 4606 | -7.3% |
| Band $5+ | 9045 | -34.9% | 12555 | -33.9% |
| stat pts | 9020 | -17.9% | 12602 | -20.8% |
| stat reb | 3815 | -31.1% | 5493 | -18.3% |
| stat ast | 3025 | -24.6% | 4383 | -20.7% |
| stat 3pm | 2379 | -8.5% | 3510 | -19.9% |
| Starter absent | 1921 | -24.9% | 13314 | -20.0% |
| No starter absent | 16318 | -20.0% | 12674 | -20.3% |
| Absence NEW | 9846 | -22.0% | 23376 | -19.7% |
| Absence ESTABLISHED | 0 | 0.0% | 0 | 0.0% |

**Per-slate ROI**

| Slate | Split | Legs | ROI |
|-------|-------|------|-----|
| 2026-10-24 | discovery | 416 | -15.8% |
| 2026-10-25 | discovery | 385 | -57.7% |
| 2026-10-27 | discovery | 501 | -24.9% |
| 2026-10-28 | discovery | 1365 | -22.3% |
| 2026-10-29 | discovery | 1039 | -27.2% |
| 2026-10-30 | discovery | 177 | 87.8% |
| 2026-10-31 | discovery | 1805 | 3.0% |
| 2026-11-03 | discovery | 986 | -30.2% |
| 2026-11-05 | discovery | 1742 | -22.3% |
| 2026-11-07 | discovery | 1354 | -36.1% |
| 2026-11-08 | discovery | 152 | -25.2% |
| 2026-11-09 | discovery | 176 | -40.6% |
| 2026-11-10 | discovery | 625 | -41.7% |
| 2026-11-11 | discovery | 639 | -39.3% |
| 2026-11-12 | discovery | 2227 | -25.7% |
| 2026-11-13 | discovery | 1302 | -17.6% |
| 2026-11-14 | discovery | 2484 | -8.0% |
| 2026-11-15 | discovery | 864 | -17.7% |
| 2026-11-16 | holdout | 852 | -52.6% |
| 2026-11-17 | holdout | 2228 | -13.9% |
| 2026-11-18 | holdout | 1007 | -12.9% |
| 2026-11-19 | holdout | 3806 | -15.8% |
| 2026-11-20 | holdout | 370 | -44.5% |
| 2026-11-21 | holdout | 3314 | -19.8% |
| 2026-11-22 | holdout | 1130 | -15.4% |
| 2026-11-23 | holdout | 1587 | 1.0% |
| 2026-11-24 | holdout | 2887 | -18.4% |
| 2026-11-25 | holdout | 963 | -19.7% |
| 2026-11-26 | holdout | 2586 | -17.6% |
| 2026-11-28 | holdout | 3923 | -34.4% |
| 2026-11-29 | holdout | 1335 | -17.7% |


## Card check (same bookie, different games)

_No 2/3-leg same-bookie multi samples for candidates._

## Appendix — all families (holdout ROI sort)

| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |
|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|
| combo_abs_engine_R4+price_best_vs_consensus | 280 | 23.9% | 26.6% | -22.9% | 13 | 100.0% | 28.7% | 429.5% | 268.9%–605.0% |
| combo_abs_legacy_R4+context_b2b | 162 | 24.7% | 27.4% | -32.2% | 39 | 51.3% | 27.7% | 137.4% | 55.1%–222.9% |
| combo_abs_legacy_R1+price_disagreement | 99 | 17.2% | 24.8% | -54.9% | 16 | 25.0% | 23.8% | 83.8% | -75.6%–259.4% |
| combo_abs_engine_R4+price_disagreement | 574 | 20.2% | 26.6% | -32.5% | 76 | 39.5% | 28.2% | 76.3% | 20.1%–133.3% |
| combo_price_best_vs_consensus+volume_absence | 58 | 10.3% | 27.0% | -66.1% | 30 | 43.3% | 26.7% | 68.6% | -4.3%–136.2% |
| combo_volume_absence+volume_role | 80 | 47.5% | 28.0% | 118.4% | 19 | 47.4% | 26.4% | 59.7% | -17.4%–154.1% |
| combo_context_home+price_best_vs_consensus | 2056 | 22.8% | 24.0% | -16.4% | 145 | 40.0% | 27.9% | 59.0% | 20.2%–109.5% |
| combo_context_b2b+volume_role | 0 | 0.0% | 0.0% | 0.0% | 8 | 50.0% | 26.1% | 33.6% | -51.2%–128.8% |
| combo_context_b2b+volume_absence | 76 | 31.6% | 28.6% | -1.3% | 58 | 44.8% | 27.6% | 28.5% | -14.1%–63.6% |
| combo_context_rank+price_disagreement | 4685 | 20.6% | 23.7% | -26.9% | 148 | 33.8% | 27.3% | 24.6% | -7.9%–63.5% |
| combo_context_rank+form_hit_rate | 0 | 0.0% | 0.0% | 0.0% | 30 | 26.7% | 28.8% | 21.2% | -66.0%–142.0% |
| combo_abs_engine_R4+context_home | 683 | 21.4% | 27.2% | -36.2% | 294 | 33.3% | 28.0% | 12.9% | -16.4%–41.1% |
| combo_abs_engine_R1+context_b2b | 310 | 23.2% | 28.2% | -15.8% | 358 | 33.0% | 28.3% | 7.1% | -7.5%–22.7% |
| combo_context_away+line_gap_model | 698 | 18.8% | 23.1% | -44.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+line_gap_model | 72 | 25.0% | 23.3% | -8.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_rank | 195 | 9.7% | 24.0% | -82.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_home | 152 | 7.2% | 24.3% | -87.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+volume_tracking | 187 | 22.5% | 26.0% | -31.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_volume_absence+volume_tracking | 187 | 22.5% | 26.0% | -31.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+price_best_vs_consensus | 21 | 33.3% | 24.8% | 73.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_rank+price_best_vs_consensus | 67 | 22.4% | 22.5% | -40.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+line_gap_model | 205 | 25.9% | 24.3% | -2.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_rank | 42 | 7.1% | 25.6% | -87.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_away | 24 | 8.3% | 25.5% | -85.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_best_vs_consensus | 35 | 37.1% | 23.9% | 67.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+context_away | 15 | 0.0% | 28.3% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+price_disagreement | 145 | 9.0% | 27.3% | -76.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+line_gap_model | 14 | 57.1% | 23.4% | 473.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_home | 18 | 5.6% | 25.8% | -88.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+price_disagreement | 44 | 15.9% | 24.8% | -49.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_home | 10 | 30.0% | 32.4% | -48.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+volume_role | 14 | 14.3% | 27.4% | -77.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_away | 18 | 22.2% | 23.6% | -49.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_away | 43 | 18.6% | 22.9% | -64.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+context_home | 6 | 0.0% | 25.6% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+price_best_vs_consensus | 45 | 24.4% | 21.9% | -15.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+price_best_vs_consensus | 21 | 0.0% | 26.5% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_form_hit_rate+line_gap_model | 21 | 38.1% | 28.9% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+abs_legacy_R4 | 6 | 0.0% | 26.3% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_value_tag | 11 | 45.5% | 27.4% | 13.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+abs_legacy_R4 | 6 | 33.3% | 24.0% | -29.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_away+returning_fade | 21 | 0.0% | 28.0% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_rest+returning_fade | 21 | 0.0% | 28.0% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+price_disagreement | 375 | 15.7% | 25.7% | -55.2% | 440 | 27.7% | 26.9% | -0.6% | -16.7%–15.6% |
| combo_abs_engine_R4+volume_absence | 758 | 18.5% | 27.4% | -48.8% | 99 | 23.2% | 28.1% | -1.8% | -41.1%–35.2% |
| combo_abs_legacy_R4+volume_absence | 770 | 18.4% | 27.3% | -49.1% | 99 | 23.2% | 28.1% | -1.8% | -41.1%–35.2% |
| combo_abs_engine_R4+context_b2b | 417 | 24.5% | 27.8% | -25.9% | 215 | 29.3% | 28.6% | -6.7% | -29.5%–17.3% |
| price_band_1p50_2 | 8157 | 54.4% | 58.6% | -7.2% | 4798 | 54.8% | 58.7% | -6.8% | -7.7%–-3.9% |
| price_band_2_3 | 9199 | 37.5% | 41.7% | -10.3% | 5314 | 38.4% | 41.7% | -7.7% | -8.7%–-6.3% |
| combo_abs_engine_R1+price_best_vs_consensus | 151 | 14.6% | 25.7% | -49.1% | 78 | 24.4% | 26.2% | -8.3% | -43.4%–24.8% |
| combo_context_away+form_hit_rate | 5254 | 22.1% | 27.8% | -30.5% | 2492 | 28.9% | 27.6% | -8.3% | -10.0%–-1.8% |
| price_band_3_5 | 9194 | 23.7% | 26.7% | -11.3% | 5286 | 24.4% | 26.7% | -8.6% | -10.5%–-3.7% |
| combo_form_hit_rate+price_best_vs_consensus | 1561 | 20.6% | 26.5% | -33.8% | 172 | 20.9% | 27.7% | -8.9% | -39.7%–38.1% |
| combo_abs_engine_R1+price_value_tag | 280 | 29.6% | 25.1% | 44.6% | 112 | 22.3% | 25.6% | -10.8% | -40.7%–24.9% |
| combo_abs_engine_R1+line_gap_model | 276 | 30.1% | 25.1% | 46.7% | 112 | 22.3% | 25.6% | -10.8% | -40.7%–24.9% |
| combo_line_gap_model+price_disagreement | 4457 | 25.2% | 25.9% | -11.4% | 545 | 26.4% | 26.9% | -11.4% | -22.8%–5.0% |
| price_best_vs_consensus | 22970 | 22.1% | 24.9% | -15.8% | 13172 | 23.0% | 24.9% | -11.5% | -15.1%–-12.6% |
| combo_context_away+context_b2b | 4141 | 22.0% | 27.1% | -28.0% | 2417 | 26.1% | 27.1% | -12.6% | -17.2%–-4.2% |
| combo_context_away+price_disagreement | 16533 | 22.4% | 25.8% | -23.3% | 10203 | 25.1% | 26.9% | -13.7% | -15.0%–-13.9% |
| combo_abs_engine_R1+context_home | 352 | 32.4% | 27.7% | 31.4% | 611 | 28.6% | 28.5% | -14.1% | -27.2%–1.3% |
| combo_abs_engine_R4+price_value_tag | 704 | 31.7% | 26.0% | 23.0% | 72 | 30.6% | 28.6% | -14.3% | -48.5%–20.8% |
| combo_abs_engine_R4+line_gap_model | 704 | 31.7% | 26.0% | 23.0% | 72 | 30.6% | 28.6% | -14.3% | -48.5%–20.8% |
| combo_price_disagreement+price_value_tag | 19589 | 22.8% | 25.8% | -21.9% | 3303 | 24.5% | 27.1% | -15.5% | -19.7%–-13.9% |
| combo_abs_engine_R1+form_hit_rate | 523 | 21.0% | 27.9% | -29.7% | 1065 | 26.3% | 28.3% | -15.8% | -27.6%–-5.3% |
| abs_legacy_R2 | 3317 | 21.1% | 25.5% | -28.7% | 5897 | 24.7% | 26.5% | -16.0% | -16.0%–-10.8% |
| context_away | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| combo_context_away+context_pace | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| combo_context_away+context_rank | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| combo_abs_engine_R1+abs_legacy_R1 | 334 | 21.6% | 26.4% | -11.7% | 49 | 20.4% | 26.9% | -16.3% | -69.3%–45.5% |
| combo_abs_engine_R3+context_away | 140 | 20.0% | 28.2% | -38.0% | 72 | 20.8% | 29.1% | -16.8% | -55.5%–25.5% |
| abs_legacy_R1 | 2469 | 21.1% | 23.4% | -18.6% | 3549 | 21.5% | 23.9% | -16.8% | -25.0%–-10.1% |
| combo_context_away+context_rest | 19104 | 23.7% | 26.6% | -20.3% | 12141 | 25.0% | 27.2% | -16.9% | -15.8%–-13.6% |
| combo_price_best_vs_consensus+price_value_tag | 14403 | 22.3% | 25.7% | -23.8% | 1861 | 23.2% | 27.1% | -17.0% | -24.7%–-11.7% |
| combo_context_rest+form_hit_rate | 7340 | 23.2% | 27.7% | -24.5% | 4430 | 25.5% | 27.7% | -17.2% | -19.0%–-15.4% |
| price_disagreement | 34036 | 20.7% | 23.8% | -19.2% | 20087 | 21.3% | 23.8% | -17.2% | -18.3%–-17.4% |
| combo_context_rest+price_disagreement | 25613 | 23.1% | 26.3% | -21.5% | 17706 | 23.8% | 26.9% | -17.4% | -17.9%–-16.6% |
| stat_3pm | 6768 | 21.2% | 23.4% | -19.6% | 4016 | 21.5% | 23.9% | -17.6% | -21.2%–-12.7% |
| combo_context_pecking_block+context_spread | 24625 | 21.6% | 26.0% | -28.8% | 2661 | 23.8% | 27.3% | -18.0% | -25.6%–-14.2% |
| combo_context_game_total+context_pecking_block+context_spread | 24625 | 21.6% | 26.0% | -28.8% | 2661 | 23.8% | 27.3% | -18.0% | -25.6%–-14.2% |
| combo_abs_engine_R4+context_rest | 1359 | 24.1% | 28.5% | -23.7% | 593 | 25.8% | 28.5% | -18.1% | -27.2%–-5.7% |
| combo_context_b2b+price_best_vs_consensus | 2710 | 20.8% | 25.2% | -31.2% | 1127 | 23.5% | 26.8% | -18.3% | -24.4%–-7.0% |
| context_pecking_block | 37603 | 22.4% | 26.2% | -25.8% | 21190 | 24.1% | 27.2% | -19.0% | -16.6%–-16.1% |
| combo_context_game_total+context_pecking_block | 37603 | 22.4% | 26.2% | -25.8% | 21190 | 24.1% | 27.2% | -19.0% | -16.6%–-16.1% |
| combo_context_pecking_block+opp_absence | 12978 | 23.7% | 26.4% | -20.1% | 18529 | 24.2% | 27.2% | -19.1% | -21.7%–-19.9% |
| combo_context_matchup+context_pecking_block | 12978 | 23.7% | 26.4% | -20.1% | 18529 | 24.2% | 27.2% | -19.1% | -21.7%–-19.9% |
| combo_context_matchup+context_pecking_block+opp_absence | 12978 | 23.7% | 26.4% | -20.1% | 18529 | 24.2% | 27.2% | -19.1% | -21.7%–-19.9% |
| stat_reb | 11224 | 22.1% | 26.5% | -29.0% | 6293 | 24.2% | 27.5% | -19.3% | -26.9%–-17.8% |
| abs_engine_R1 | 5636 | 22.7% | 25.9% | -16.6% | 14907 | 23.8% | 26.9% | -19.3% | -17.5%–-15.5% |
| abs_engine_R4 | 9515 | 23.9% | 27.5% | -19.8% | 12705 | 25.0% | 28.5% | -19.4% | -18.2%–-16.9% |
| volume_tracking | 9515 | 23.9% | 27.5% | -19.8% | 12705 | 25.0% | 28.5% | -19.4% | -18.2%–-16.9% |
| combo_line_gap_model+price_value_tag | 13656 | 22.9% | 25.2% | -20.2% | 1450 | 24.6% | 27.2% | -19.4% | -27.9%–-15.0% |
| form_hit_rate | 9297 | 22.9% | 27.7% | -25.7% | 5292 | 25.1% | 27.8% | -19.5% | -23.2%–-17.7% |
| context_rest | 36632 | 23.5% | 26.7% | -20.7% | 24653 | 24.0% | 27.2% | -19.6% | -20.2%–-19.7% |
| combo_context_rank+context_rest | 36632 | 23.5% | 26.7% | -20.7% | 24653 | 24.0% | 27.2% | -19.6% | -20.2%–-19.7% |
| abs_engine_R2 | 6114 | 22.1% | 26.5% | -22.8% | 15436 | 24.3% | 27.1% | -19.6% | -22.6%–-20.9% |
| stat_pts | 26277 | 23.6% | 27.1% | -22.4% | 14461 | 25.0% | 28.4% | -19.8% | -22.1%–-20.3% |
| combo_line_gap_model+price_best_vs_consensus | 5901 | 22.5% | 25.2% | -19.5% | 516 | 23.4% | 27.4% | -19.8% | -35.6%–9.2% |
| volume_role | 6147 | 22.2% | 26.5% | -22.7% | 15518 | 24.2% | 27.2% | -20.0% | -20.1%–-18.4% |
| context_game_total | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_pace | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_rank | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_game_total+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_game_total+context_pace | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_pace+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_rank+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_pace+context_rank | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| volume_absence | 19290 | 22.4% | 26.5% | -24.7% | 26272 | 23.9% | 27.2% | -20.0% | -20.7%–-18.8% |
| abs_engine_R3 | 7047 | 21.9% | 26.9% | -27.0% | 16202 | 24.2% | 27.3% | -20.1% | -21.5%–-20.4% |
| opp_absence | 18239 | 23.8% | 26.5% | -20.5% | 25988 | 24.0% | 27.2% | -20.1% | -20.0%–-18.1% |
| context_matchup | 18239 | 23.8% | 26.5% | -20.5% | 25988 | 24.0% | 27.2% | -20.1% | -20.0%–-18.1% |
| combo_context_matchup+opp_absence | 18239 | 23.8% | 26.5% | -20.5% | 25988 | 24.0% | 27.2% | -20.1% | -20.0%–-18.1% |
| combo_context_game_total+context_matchup | 18239 | 23.8% | 26.5% | -20.5% | 25988 | 24.0% | 27.2% | -20.1% | -20.0%–-18.1% |
| combo_context_matchup+context_spread | 18239 | 23.8% | 26.5% | -20.5% | 25988 | 24.0% | 27.2% | -20.1% | -20.0%–-18.1% |
| combo_context_game_total+context_pace+context_spread | 10292 | 23.0% | 26.1% | -19.1% | 1117 | 23.8% | 27.3% | -20.8% | -35.2%–-14.2% |
| combo_price_best_vs_consensus+price_disagreement | 20379 | 22.0% | 25.7% | -24.8% | 6077 | 22.5% | 27.0% | -21.0% | -25.3%–-17.2% |
| combo_context_home+price_disagreement | 16728 | 22.7% | 25.8% | -23.0% | 10538 | 22.8% | 26.9% | -21.4% | -24.8%–-24.3% |
| abs_legacy_R4 | 11378 | 23.2% | 27.2% | -22.4% | 16026 | 24.3% | 27.9% | -21.4% | -22.6%–-21.0% |
| combo_abs_legacy_R4+form_hit_rate | 528 | 17.2% | 28.5% | -56.9% | 78 | 28.2% | 28.1% | -22.0% | -47.5%–4.0% |
| combo_context_home+context_rest | 17528 | 23.3% | 26.8% | -21.2% | 12512 | 23.0% | 27.2% | -22.1% | -21.9%–-19.7% |
| combo_context_rest+price_best_vs_consensus | 13132 | 22.4% | 26.3% | -24.4% | 4863 | 22.3% | 27.1% | -22.5% | -27.1%–-20.4% |
| combo_context_game_total+opp_absence | 5261 | 24.1% | 26.5% | -21.5% | 7459 | 23.5% | 27.3% | -22.6% | -22.6%–-20.3% |
| combo_context_game_total+context_matchup+opp_absence | 5261 | 24.1% | 26.5% | -21.5% | 7459 | 23.5% | 27.3% | -22.6% | -22.6%–-20.3% |
| combo_context_b2b+price_value_tag | 1515 | 20.6% | 25.2% | -30.7% | 467 | 22.7% | 27.2% | -22.8% | -33.3%–-10.2% |
| combo_abs_engine_R3+context_b2b | 119 | 18.5% | 27.5% | -41.5% | 77 | 23.4% | 28.4% | -22.8% | -51.1%–11.0% |
| abs_legacy_R3 | 4436 | 20.8% | 26.8% | -37.6% | 7426 | 23.2% | 27.4% | -23.1% | -25.1%–-19.9% |
| line_gap_model | 43237 | 15.8% | 19.2% | -27.8% | 23990 | 16.9% | 20.0% | -23.1% | -25.0%–-23.4% |
| price_value_tag | 43301 | 15.8% | 19.2% | -27.8% | 24039 | 17.0% | 20.1% | -23.1% | -26.7%–-25.4% |
| stat_ast | 8887 | 21.6% | 25.3% | -26.3% | 4996 | 22.7% | 26.1% | -23.2% | -28.1%–-22.1% |
| context_b2b | 9127 | 21.4% | 26.2% | -30.5% | 4916 | 23.6% | 27.3% | -23.4% | -25.1%–-16.9% |
| combo_context_b2b+context_rank | 9127 | 21.4% | 26.2% | -30.5% | 4916 | 23.6% | 27.3% | -23.4% | -25.1%–-16.9% |
| combo_context_b2b+price_disagreement | 5756 | 20.6% | 25.7% | -34.1% | 3637 | 22.9% | 26.9% | -23.6% | -29.6%–-21.9% |
| context_home | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_context_home+context_pace | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_context_home+context_rank | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_context_rest+line_gap_model | 1348 | 18.9% | 25.6% | -42.1% | 264 | 26.1% | 26.9% | -24.4% | -37.9%–-7.4% |
| combo_abs_engine_R4+abs_legacy_R4 | 1617 | 19.7% | 27.1% | -41.1% | 287 | 24.7% | 28.1% | -25.1% | -40.9%–-8.2% |
| combo_abs_engine_R1+context_rest | 877 | 27.9% | 27.8% | 3.8% | 2104 | 24.9% | 28.2% | -25.5% | -32.0%–-23.4% |
| combo_abs_engine_R1+abs_engine_R2 | 183 | 35.5% | 28.4% | 37.3% | 310 | 28.1% | 28.4% | -26.4% | -39.3%–-14.1% |
| combo_abs_engine_R3+price_best_vs_consensus | 124 | 20.2% | 25.7% | -28.7% | 6 | 33.3% | 26.5% | -27.2% | -100.0%–56.2% |
| combo_form_hit_rate+price_disagreement | 2793 | 20.5% | 26.5% | -36.6% | 772 | 19.3% | 26.5% | -27.4% | -39.2%–-13.1% |
| combo_abs_engine_R2+volume_absence | 329 | 27.4% | 28.1% | -6.8% | 320 | 27.2% | 28.4% | -28.7% | -41.9%–-16.7% |
| combo_abs_engine_R2+volume_role | 74 | 51.4% | 28.4% | 135.9% | 62 | 24.2% | 27.4% | -28.7% | -61.0%–2.5% |
| combo_context_home+form_hit_rate | 4043 | 24.0% | 27.7% | -19.4% | 2800 | 21.6% | 27.9% | -29.4% | -34.7%–-27.5% |
| combo_abs_engine_R4+context_away | 460 | 29.3% | 27.9% | -3.4% | 299 | 22.7% | 28.9% | -29.8% | -48.9%–-18.4% |
| combo_abs_engine_R1+volume_absence | 672 | 25.6% | 28.1% | -1.3% | 827 | 25.4% | 28.3% | -31.3% | -43.2%–-21.2% |
| combo_context_rest+price_value_tag | 5661 | 23.6% | 26.0% | -19.8% | 2231 | 22.5% | 27.5% | -31.4% | -36.0%–-23.5% |
| combo_abs_engine_R2+form_hit_rate | 130 | 18.5% | 28.1% | -25.2% | 48 | 27.1% | 28.0% | -32.3% | -63.3%–3.0% |
| combo_context_b2b+form_hit_rate | 1957 | 22.0% | 27.8% | -29.9% | 832 | 22.7% | 28.2% | -33.0% | -43.3%–-27.8% |
| price_band_5_plus | 26606 | 7.4% | 10.7% | -38.4% | 14368 | 8.2% | 11.5% | -33.1% | -36.6%–-33.9% |
| combo_context_b2b+context_home | 4986 | 21.0% | 25.5% | -32.5% | 2499 | 21.0% | 27.4% | -34.0% | -42.7%–-31.1% |
| combo_abs_engine_R4+form_hit_rate | 860 | 18.4% | 28.5% | -50.2% | 174 | 25.9% | 28.7% | -34.4% | -50.1%–-21.2% |
| returning_fade | 32 | 3.1% | 25.5% | -94.3% | 139 | 20.9% | 27.5% | -35.3% | -54.6%–-15.7% |
| combo_abs_engine_R1+context_rank | 21 | 0.0% | 27.5% | -100.0% | 3 | 33.3% | 29.4% | -36.0% | -100.0%–28.0% |
| combo_context_home+volume_absence | 0 | 0.0% | 0.0% | 0.0% | 3 | 33.3% | 29.4% | -36.0% | -100.0%–28.0% |
| combo_form_hit_rate+volume_absence | 105 | 15.2% | 28.5% | -61.3% | 203 | 22.2% | 28.6% | -37.5% | -53.3%–-21.6% |
| combo_abs_engine_R2+context_home | 125 | 30.4% | 28.6% | 8.8% | 103 | 23.3% | 29.6% | -38.1% | -57.0%–-19.8% |
| combo_context_rest+volume_absence | 251 | 33.5% | 28.6% | 39.6% | 363 | 24.0% | 28.3% | -38.4% | -50.2%–-23.7% |
| combo_context_away+price_value_tag | 2291 | 21.6% | 24.0% | -29.9% | 694 | 21.3% | 27.7% | -39.4% | -47.7%–-33.6% |
| combo_abs_engine_R2+context_b2b | 113 | 22.1% | 28.7% | -39.2% | 51 | 27.5% | 30.5% | -39.8% | -62.3%–-13.3% |
| combo_abs_engine_R3+price_disagreement | 223 | 22.4% | 26.2% | -26.3% | 60 | 25.0% | 26.8% | -40.9% | -61.8%–-15.3% |
| combo_context_b2b+line_gap_model | 519 | 19.8% | 24.6% | -30.6% | 115 | 18.3% | 27.9% | -41.3% | -62.5%–-24.4% |
| combo_abs_engine_R3+context_rest | 297 | 19.9% | 28.7% | -50.8% | 198 | 19.2% | 28.6% | -42.2% | -60.0%–-23.9% |
| combo_abs_engine_R2+price_best_vs_consensus | 101 | 20.8% | 23.6% | -19.3% | 36 | 22.2% | 23.5% | -42.6% | -73.8%–-10.4% |
| combo_abs_engine_R3+form_hit_rate | 173 | 21.4% | 28.6% | -45.3% | 68 | 19.1% | 28.4% | -42.8% | -70.5%–-10.5% |
| combo_price_disagreement+volume_absence | 30 | 0.0% | 28.0% | -100.0% | 156 | 23.7% | 28.4% | -43.3% | -58.7%–-30.5% |
| combo_abs_legacy_R1+context_rest | 66 | 22.7% | 27.1% | -49.3% | 15 | 26.7% | 29.0% | -43.7% | -89.2%–1.6% |
| combo_abs_engine_R2+context_rest | 239 | 25.5% | 28.4% | -3.0% | 202 | 20.8% | 28.5% | -44.6% | -57.4%–-29.8% |
| combo_context_rank+price_value_tag | 1410 | 21.8% | 23.1% | -26.9% | 10 | 20.0% | 23.6% | -49.5% | -100.0%–4.5% |
| combo_context_home+line_gap_model | 712 | 24.9% | 23.2% | -9.6% | 10 | 20.0% | 23.6% | -49.5% | -100.0%–4.5% |
| combo_context_home+price_value_tag | 2835 | 21.0% | 24.5% | -28.0% | 691 | 17.7% | 27.8% | -52.3% | -57.4%–-45.6% |
| combo_abs_engine_R1+context_away | 269 | 29.7% | 29.0% | 10.8% | 513 | 19.9% | 28.2% | -52.4% | -60.7%–-45.7% |
| combo_abs_engine_R2+context_away | 101 | 17.8% | 29.0% | -63.6% | 90 | 18.9% | 30.1% | -54.4% | -71.4%–-36.8% |
| combo_abs_engine_R2+price_disagreement | 187 | 21.4% | 24.0% | -25.6% | 34 | 17.6% | 25.4% | -54.7% | -82.9%–-19.4% |
| combo_abs_engine_R3+context_home | 179 | 18.4% | 27.0% | -51.7% | 105 | 16.2% | 28.5% | -55.0% | -71.9%–-35.0% |
| combo_abs_legacy_R3+price_disagreement | 42 | 16.7% | 25.0% | -58.6% | 19 | 21.1% | 27.5% | -55.6% | -88.2%–-22.1% |
| combo_abs_engine_R2+price_value_tag | 213 | 22.5% | 25.4% | -34.6% | 32 | 15.6% | 26.8% | -57.0% | -86.4%–-27.0% |
| combo_abs_engine_R2+line_gap_model | 213 | 22.5% | 25.4% | -34.6% | 32 | 15.6% | 26.8% | -57.0% | -86.4%–-27.0% |
| combo_abs_legacy_R4+context_rest | 361 | 28.3% | 27.9% | -4.0% | 170 | 17.1% | 28.3% | -63.7% | -75.8%–-56.6% |
| combo_abs_legacy_R3+context_b2b | 46 | 23.9% | 27.0% | -2.3% | 11 | 18.2% | 32.0% | -68.3% | -100.0%–-34.1% |
| combo_abs_legacy_R2+form_hit_rate | 79 | 13.9% | 29.5% | -42.1% | 13 | 15.4% | 28.4% | -68.5% | -100.0%–-29.3% |
| combo_abs_legacy_R3+context_rest | 113 | 16.8% | 29.1% | -63.3% | 21 | 14.3% | 28.8% | -69.0% | -92.5%–-43.6% |
| combo_abs_engine_R3+abs_legacy_R3 | 479 | 17.7% | 27.0% | -50.2% | 72 | 13.9% | 28.4% | -72.0% | -85.1%–-57.8% |
| combo_abs_engine_R3+price_value_tag | 230 | 16.1% | 25.2% | -53.6% | 19 | 10.5% | 29.0% | -72.0% | -100.0%–-34.1% |
| combo_abs_engine_R3+line_gap_model | 219 | 14.6% | 25.1% | -56.9% | 19 | 10.5% | 29.0% | -72.0% | -100.0%–-34.1% |
| combo_context_away+price_best_vs_consensus | 1589 | 17.9% | 23.6% | -38.8% | 26 | 11.5% | 25.3% | -72.3% | -92.5%–-44.6% |
| combo_abs_legacy_R1+volume_absence | 132 | 25.8% | 26.5% | 17.3% | 7 | 14.3% | 29.8% | -72.6% | -100.0%–-17.7% |
| combo_abs_legacy_R3+line_gap_model | 68 | 2.9% | 23.7% | -94.4% | 9 | 11.1% | 27.8% | -80.9% | -100.0%–-42.7% |
| combo_abs_legacy_R1+form_hit_rate | 94 | 24.5% | 28.2% | 1.8% | 8 | 12.5% | 28.9% | -81.1% | -100.0%–-43.4% |
| combo_abs_engine_R2+abs_legacy_R2 | 358 | 22.3% | 26.4% | -19.1% | 24 | 8.3% | 29.6% | -83.0% | -100.0%–-59.5% |
| combo_abs_legacy_R1+context_b2b | 19 | 10.5% | 26.1% | -77.1% | 10 | 10.0% | 27.0% | -83.6% | -100.0%–-50.8% |
| combo_abs_legacy_R3+volume_absence | 230 | 13.9% | 27.6% | -60.8% | 22 | 9.1% | 30.5% | -84.1% | -100.0%–-65.8% |
| combo_abs_engine_R2+abs_engine_R3 | 4 | 25.0% | 32.2% | -61.3% | 22 | 9.1% | 27.7% | -85.6% | -100.0%–-71.3% |
| combo_abs_engine_R3+volume_role | 4 | 25.0% | 32.2% | -61.3% | 22 | 9.1% | 27.7% | -85.6% | -100.0%–-71.3% |
| combo_form_hit_rate+price_value_tag | 116 | 27.6% | 26.0% | -12.9% | 11 | 9.1% | 24.1% | -85.7% | -100.0%–-57.2% |
| combo_abs_engine_R3+volume_absence | 230 | 13.9% | 27.6% | -60.8% | 26 | 7.7% | 29.7% | -86.6% | -100.0%–-72.1% |
| combo_context_rest+volume_role | 4 | 25.0% | 32.2% | -61.3% | 26 | 7.7% | 28.0% | -87.8% | -100.0%–-69.6% |
| combo_abs_legacy_R2+volume_absence | 146 | 17.1% | 27.8% | -62.1% | 10 | 0.0% | 29.2% | -100.0% | -100.0%–-100.0% |
| combo_abs_engine_R2+context_rank | 28 | 25.0% | 26.7% | -49.4% | 6 | 0.0% | 27.5% | -100.0% | -100.0%–-100.0% |
| combo_abs_legacy_R2+context_b2b | 39 | 25.6% | 28.6% | -25.7% | 2 | 0.0% | 33.6% | -100.0% | -100.0%–-100.0% |
| combo_abs_legacy_R2+context_rest | 51 | 31.4% | 29.3% | 46.9% | 9 | 0.0% | 30.5% | -100.0% | -100.0%–-100.0% |
| combo_abs_legacy_R3+form_hit_rate | 122 | 20.5% | 28.8% | -55.5% | 12 | 0.0% | 26.4% | -100.0% | -100.0%–-100.0% |
| combo_line_gap_model+volume_absence | 20 | 40.0% | 30.8% | 12.7% | 7 | 0.0% | 26.6% | -100.0% | -100.0%–-100.0% |
| combo_form_hit_rate+volume_role | 4 | 25.0% | 28.8% | -62.5% | 3 | 0.0% | 31.1% | -100.0% | -100.0%–-100.0% |
| combo_abs_engine_R1+abs_engine_R3 | 0 | 0.0% | 0.0% | 0.0% | 4 | 0.0% | 25.5% | -100.0% | -100.0%–-100.0% |
| combo_context_home+volume_role | 0 | 0.0% | 0.0% | 0.0% | 6 | 0.0% | 27.5% | -100.0% | -100.0%–-100.0% |

## Angle families exercised

Absence engine R1–R4 (`abs_engine_*`) and legacy R1–R4 (`abs_legacy_*`), `opp_absence`, `returning_fade`, volume (`volume_*`), `line_gap_model`, `price_*`, `context_*`, `form_hit_rate`, `stat_*`, and `combo_*` pairs/triples.
