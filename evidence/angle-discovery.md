# Angle discovery (PIT offline)

> PIT pool: **38** slates with `history/<date>/odds.json`; split **25 discovery / 13 holdout** (earliest ⅔ vs latest ⅓).
> **199** angle family labels tested (**2,322,407** leg-family rows); all rungs with AU best price ≥ **$1.50**.
> **0** CANDIDATE families (ROI>0 both splits, discovery≥150, holdout≥60, not a sub-slice).
> Holdout ROI leader: **combo_context_rank+price_best_vs_consensus** (103.3% on 3 legs).
> Generated 2026-12-02T23:47:54.899Z — offline analysis only; live playbook unchanged.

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

## Time split

- **Discovery** (25): 2026-10-21 … 2026-11-15
- **Holdout** (13): 2026-11-16 … 2026-11-29

All scored slates passed `assertPointInTimeInputs`.

## Requested base family row counts

| Family | Discovery legs | Holdout legs |
|--------|----------------|--------------|
| abs_engine_R1 | 232 | 0 |
| abs_engine_R2 | 296 | 0 |
| abs_engine_R3 | 376 | 0 |
| abs_engine_R4 | 845 | 0 |
| abs_legacy_R1 | 232 | 0 |
| abs_legacy_R2 | 296 | 0 |
| abs_legacy_R3 | 376 | 0 |
| abs_legacy_R4 | 2935 | 2389 |
| opp_absence | 1805 | 0 |
| returning_fade | 32 | 139 |
| volume_absence | 3839 | 2389 |
| volume_role | 296 | 0 |
| volume_tracking | 845 | 0 |
| line_gap_model | 43237 | 23990 |
| price_disagreement | 34036 | 20087 |
| price_value_tag | 43301 | 24039 |
| price_best_vs_consensus | 22970 | 13172 |
| price_band_1p50_2 | 8157 | 4798 |
| price_band_2_3 | 9199 | 5314 |
| price_band_3_5 | 9194 | 5286 |
| price_band_5_plus | 26606 | 14368 |
| form_hit_rate | 4425 | 2952 |
| context_matchup | 1805 | 0 |
| context_pecking_block | 35935 | 20136 |
| context_pace | 53156 | 29766 |
| context_rank | 53156 | 29766 |
| context_game_total | 53156 | 29766 |
| context_spread | 53156 | 29766 |
| context_rest | 36632 | 24653 |
| context_b2b | 9127 | 4916 |
| context_home | 26475 | 15208 |
| context_away | 26681 | 14558 |

## Price-band view (selected bases)

| Base family | Band | First rung only | Disc legs | Hold legs |
|-------------|------|-----------------|-----------|-----------|
| abs_legacy_R4 | 1p50_2 | yes | 9 | 8 |
| abs_legacy_R4 | 1p50_2 | all rungs | 476 | 384 |
| abs_legacy_R4 | 2_3 | yes | 5 | 10 |
| abs_legacy_R4 | 2_3 | all rungs | 552 | 432 |
| abs_legacy_R4 | 3_5 | yes | 2 | 3 |
| abs_legacy_R4 | 3_5 | all rungs | 528 | 425 |
| abs_legacy_R4 | 5_plus | yes | 1 | 1 |
| abs_legacy_R4 | 5_plus | all rungs | 1379 | 1148 |
| abs_engine_R4 | 1p50_2 | yes | 4 | 0 |
| abs_engine_R4 | 1p50_2 | all rungs | 147 | 0 |
| abs_engine_R4 | 2_3 | all rungs | 167 | 0 |
| abs_engine_R4 | 3_5 | all rungs | 166 | 0 |
| abs_engine_R4 | 5_plus | all rungs | 365 | 0 |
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
| opp_absence | 1p50_2 | yes | 15 | 0 |
| opp_absence | 1p50_2 | all rungs | 289 | 0 |
| opp_absence | 2_3 | yes | 3 | 0 |
| opp_absence | 2_3 | all rungs | 325 | 0 |
| opp_absence | 3_5 | all rungs | 332 | 0 |
| opp_absence | 5_plus | all rungs | 859 | 0 |
| volume_absence | 1p50_2 | yes | 19 | 8 |
| volume_absence | 1p50_2 | all rungs | 612 | 384 |
| volume_absence | 2_3 | yes | 7 | 10 |
| volume_absence | 2_3 | all rungs | 698 | 432 |
| volume_absence | 3_5 | yes | 2 | 3 |
| volume_absence | 3_5 | all rungs | 683 | 425 |
| volume_absence | 5_plus | yes | 1 | 1 |
| volume_absence | 5_plus | all rungs | 1846 | 1148 |

## Families (holdout ROI sort, top 40)

| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |
|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|
| combo_context_rank+price_best_vs_consensus | 69 | 46.4% | 48.6% | 0.3% | 3 | 100.0% | 49.3% | 103.3% | 96.7%–110.0% |
| combo_context_away+returning_fade | 3 | 0.0% | 62.0% | -100.0% | 1 | 100.0% | 62.1% | 61.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_rank | 4 | 0.0% | 56.9% | -100.0% | 7 | 85.7% | 58.3% | 47.6% | 4.6%–77.9% |
| combo_context_home+volume_absence | 0 | 0.0% | 0.0% | 0.0% | 7 | 85.7% | 58.3% | 47.6% | 4.6%–77.9% |
| combo_context_rank+price_disagreement | 4109 | 19.8% | 23.6% | -23.3% | 112 | 28.6% | 21.6% | 26.7% | -12.7%–79.3% |
| combo_context_home+price_best_vs_consensus | 1610 | 25.0% | 26.5% | -12.1% | 160 | 41.9% | 36.0% | 17.9% | -3.0%–45.4% |
| combo_form_hit_rate+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 9 | 66.7% | 60.0% | 14.3% | -39.6%–58.6% |
| combo_price_best_vs_consensus+volume_absence | 37 | 45.9% | 52.1% | -11.8% | 49 | 59.2% | 52.6% | 13.0% | -8.3%–35.3% |
| combo_context_b2b+volume_absence | 13 | 23.1% | 59.1% | -62.7% | 18 | 66.7% | 58.8% | 10.7% | -19.8%–44.2% |
| combo_abs_legacy_R4+context_home | 60 | 50.0% | 57.6% | -14.3% | 103 | 58.3% | 57.0% | 1.9% | -12.1%–16.3% |
| combo_price_disagreement+volume_absence | 51 | 49.0% | 53.1% | -8.5% | 66 | 54.5% | 54.1% | 1.1% | -18.0%–17.8% |
| combo_abs_legacy_R4+price_best_vs_consensus | 76 | 44.7% | 52.5% | -14.6% | 88 | 52.3% | 52.0% | 1.0% | -13.7%–16.0% |
| combo_abs_legacy_R4+price_disagreement | 126 | 43.7% | 52.6% | -17.5% | 143 | 53.1% | 52.7% | 0.7% | -11.8%–13.7% |
| combo_context_away+line_gap_model | 1126 | 7.8% | 12.0% | -68.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| opp_absence | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| context_matchup | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+opp_absence | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+opp_absence | 514 | 28.4% | 26.5% | 5.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+context_matchup | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_spread | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+context_matchup+opp_absence | 514 | 28.4% | 26.5% | 5.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R2 | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R2 | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| volume_role | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_rest | 18 | 66.7% | 59.6% | 13.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+form_hit_rate | 6 | 66.7% | 61.7% | 10.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_pecking_block+opp_absence | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_pecking_block | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_pecking_block+opp_absence | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R4 | 845 | 26.3% | 28.8% | -7.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| volume_tracking | 845 | 26.3% | 28.8% | -7.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_rest | 79 | 60.8% | 58.1% | 3.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+price_disagreement | 7 | 57.1% | 53.6% | 6.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_away | 42 | 61.9% | 58.5% | 5.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R3 | 376 | 21.5% | 27.5% | -37.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R3 | 376 | 21.5% | 27.5% | -37.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R1 | 232 | 27.2% | 22.5% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R1 | 232 | 27.2% | 22.5% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_away | 8 | 62.5% | 58.2% | 2.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+form_hit_rate | 19 | 42.1% | 58.6% | -28.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |

## CANDIDATE angles

_No families met all CANDIDATE gates on this PIT window._

**Examples (near-miss):**
- `combo_form_hit_rate+price_best_vs_consensus` — discovery 1106 legs ROI 0.8%; holdout 641 legs ROI -8.3% (needs ROI>0 both splits)
- `combo_context_home+price_best_vs_consensus` — discovery 1610 legs ROI -12.1%; holdout 160 legs ROI 17.9% (needs ROI>0 both splits)
- `combo_abs_legacy_R4+context_home` — discovery 60 legs ROI -14.3%; holdout 103 legs ROI 1.9% (needs ROI>0 both splits, discovery≥150)
- `combo_abs_legacy_R4+price_best_vs_consensus` — discovery 76 legs ROI -14.6%; holdout 88 legs ROI 1.0% (needs ROI>0 both splits, discovery≥150)
- `combo_abs_legacy_R4+price_disagreement` — discovery 126 legs ROI -17.5%; holdout 143 legs ROI 0.7% (needs ROI>0 both splits, discovery≥150)
- `combo_context_rank+price_disagreement` — discovery 4109 legs ROI -23.3%; holdout 112 legs ROI 26.7% (needs ROI>0 both splits)



## Card check (same bookie, different games)

_No 2/3-leg same-bookie multi samples for candidates._

## Appendix — all families (holdout ROI sort)

| Family | Disc legs | Disc HR | Disc impl | Disc ROI | Hold legs | Hold HR | Hold impl | Hold ROI | Hold ROI 90% CI |
|--------|-----------|---------|-----------|----------|-----------|---------|-----------|----------|-----------------|
| combo_context_rank+price_best_vs_consensus | 69 | 46.4% | 48.6% | 0.3% | 3 | 100.0% | 49.3% | 103.3% | 96.7%–110.0% |
| combo_context_away+returning_fade | 3 | 0.0% | 62.0% | -100.0% | 1 | 100.0% | 62.1% | 61.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+context_rank | 4 | 0.0% | 56.9% | -100.0% | 7 | 85.7% | 58.3% | 47.6% | 4.6%–77.9% |
| combo_context_home+volume_absence | 0 | 0.0% | 0.0% | 0.0% | 7 | 85.7% | 58.3% | 47.6% | 4.6%–77.9% |
| combo_context_rank+price_disagreement | 4109 | 19.8% | 23.6% | -23.3% | 112 | 28.6% | 21.6% | 26.7% | -12.7%–79.3% |
| combo_context_home+price_best_vs_consensus | 1610 | 25.0% | 26.5% | -12.1% | 160 | 41.9% | 36.0% | 17.9% | -3.0%–45.4% |
| combo_form_hit_rate+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 9 | 66.7% | 60.0% | 14.3% | -39.6%–58.6% |
| combo_price_best_vs_consensus+volume_absence | 37 | 45.9% | 52.1% | -11.8% | 49 | 59.2% | 52.6% | 13.0% | -8.3%–35.3% |
| combo_context_b2b+volume_absence | 13 | 23.1% | 59.1% | -62.7% | 18 | 66.7% | 58.8% | 10.7% | -19.8%–44.2% |
| combo_abs_legacy_R4+context_home | 60 | 50.0% | 57.6% | -14.3% | 103 | 58.3% | 57.0% | 1.9% | -12.1%–16.3% |
| combo_price_disagreement+volume_absence | 51 | 49.0% | 53.1% | -8.5% | 66 | 54.5% | 54.1% | 1.1% | -18.0%–17.8% |
| combo_abs_legacy_R4+price_best_vs_consensus | 76 | 44.7% | 52.5% | -14.6% | 88 | 52.3% | 52.0% | 1.0% | -13.7%–16.0% |
| combo_abs_legacy_R4+price_disagreement | 126 | 43.7% | 52.6% | -17.5% | 143 | 53.1% | 52.7% | 0.7% | -11.8%–13.7% |
| combo_context_away+line_gap_model | 1126 | 7.8% | 12.0% | -68.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| opp_absence | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| context_matchup | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+opp_absence | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+opp_absence | 514 | 28.4% | 26.5% | 5.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+context_matchup | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_spread | 1805 | 27.0% | 27.2% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_game_total+context_matchup+opp_absence | 514 | 28.4% | 26.5% | 5.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R2 | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R2 | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| volume_role | 296 | 25.0% | 26.4% | 3.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_rest | 18 | 66.7% | 59.6% | 13.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+form_hit_rate | 6 | 66.7% | 61.7% | 10.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_pecking_block+opp_absence | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_pecking_block | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_matchup+context_pecking_block+opp_absence | 1291 | 26.4% | 27.5% | 2.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R4 | 845 | 26.3% | 28.8% | -7.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| volume_tracking | 845 | 26.3% | 28.8% | -7.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_rest | 79 | 60.8% | 58.1% | 3.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+price_disagreement | 7 | 57.1% | 53.6% | 6.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_away | 42 | 61.9% | 58.5% | 5.8% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R3 | 376 | 21.5% | 27.5% | -37.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R3 | 376 | 21.5% | 27.5% | -37.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_engine_R1 | 232 | 27.2% | 22.5% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| abs_legacy_R1 | 232 | 27.2% | 22.5% | 25.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_away | 8 | 62.5% | 58.2% | 2.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+form_hit_rate | 19 | 42.1% | 58.6% | -28.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_away | 16 | 50.0% | 58.6% | -15.4% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_rest | 20 | 45.0% | 59.6% | -27.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_b2b | 19 | 31.6% | 58.2% | -45.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+abs_legacy_R4 | 42 | 47.6% | 50.2% | -14.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+price_best_vs_consensus | 3 | 0.0% | 51.0% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_b2b | 12 | 66.7% | 59.5% | 15.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+context_b2b | 5 | 40.0% | 54.8% | -32.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+price_disagreement | 10 | 60.0% | 52.5% | 11.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_b2b | 5 | 40.0% | 60.1% | -36.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+form_hit_rate | 6 | 66.7% | 60.5% | 9.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_b2b | 3 | 33.3% | 60.3% | -49.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+abs_legacy_R3 | 17 | 41.2% | 53.5% | -29.4% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_home | 32 | 56.3% | 58.4% | -5.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_home | 10 | 50.0% | 59.1% | -13.2% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+context_home | 2 | 50.0% | 55.9% | -19.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+context_rest | 7 | 57.1% | 53.6% | 5.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_home | 9 | 55.6% | 60.4% | -4.6% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+price_disagreement | 2 | 100.0% | 52.5% | 90.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_rest | 3 | 33.3% | 64.6% | -49.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+abs_legacy_R2 | 14 | 42.9% | 48.4% | -30.1% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+context_rank | 3 | 66.7% | 56.7% | 17.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_rest | 6 | 50.0% | 60.5% | -15.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+context_away | 2 | 100.0% | 61.5% | 63.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+price_disagreement | 3 | 0.0% | 52.3% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+context_rank | 2 | 100.0% | 59.2% | 69.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_home | 1 | 100.0% | 58.8% | 70.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+context_rank | 1 | 100.0% | 48.8% | 105.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+context_home | 1 | 100.0% | 48.8% | 105.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_away | 1 | 100.0% | 59.5% | 68.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+price_value_tag | 15 | 6.7% | 19.6% | -71.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+line_gap_model | 15 | 6.7% | 19.6% | -71.7% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+line_gap_model | 4 | 0.0% | 18.2% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+volume_absence | 13 | 61.5% | 57.0% | 9.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+volume_tracking | 3 | 66.7% | 53.4% | 24.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_volume_absence+volume_tracking | 3 | 66.7% | 53.4% | 24.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+volume_absence | 4 | 0.0% | 61.1% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+volume_absence | 4 | 0.0% | 61.1% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+form_hit_rate | 2 | 50.0% | 61.6% | -13.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+price_best_vs_consensus | 1 | 100.0% | 54.1% | 85.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+price_best_vs_consensus | 1 | 100.0% | 54.1% | 85.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+abs_legacy_R1 | 5 | 40.0% | 45.4% | -26.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+price_disagreement | 2 | 50.0% | 50.8% | -7.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+volume_absence | 1 | 0.0% | 47.6% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+volume_absence | 1 | 0.0% | 47.6% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+context_b2b | 3 | 66.7% | 58.1% | 6.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+volume_absence | 4 | 75.0% | 58.2% | 22.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+volume_absence | 4 | 75.0% | 58.2% | 22.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+volume_role | 1 | 100.0% | 62.9% | 59.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_volume_absence+volume_role | 1 | 100.0% | 62.9% | 59.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+price_value_tag | 34 | 14.7% | 20.1% | -56.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R4+line_gap_model | 34 | 14.7% | 20.1% | -56.9% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+price_best_vs_consensus | 2 | 50.0% | 56.2% | -19.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_best_vs_consensus | 1 | 100.0% | 61.7% | 62.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+price_disagreement | 1 | 0.0% | 52.9% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+form_hit_rate | 1 | 0.0% | 60.2% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+form_hit_rate | 1 | 0.0% | 60.2% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R2+price_best_vs_consensus | 2 | 100.0% | 55.1% | 82.5% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+form_hit_rate | 1 | 0.0% | 59.5% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R2+price_best_vs_consensus | 1 | 100.0% | 58.8% | 70.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+price_value_tag | 7 | 0.0% | 18.5% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R3+line_gap_model | 7 | 0.0% | 18.5% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R3+line_gap_model | 3 | 0.0% | 26.6% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+price_value_tag | 6 | 16.7% | 9.3% | 183.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_engine_R1+line_gap_model | 6 | 16.7% | 9.3% | 183.3% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_abs_legacy_R1+line_gap_model | 1 | 0.0% | 11.1% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_price_value_tag+volume_absence | 1 | 100.0% | 47.2% | 112.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_away+volume_absence | 4 | 0.0% | 56.9% | -100.0% | 0 | 0.0% | 0.0% | 0.0% | 0.0%–0.0% |
| combo_context_rank+price_value_tag | 2444 | 9.0% | 12.4% | -56.3% | 50 | 16.0% | 19.7% | -1.3% | -67.7%–81.6% |
| combo_context_home+line_gap_model | 1317 | 9.9% | 12.8% | -45.7% | 50 | 16.0% | 19.7% | -1.3% | -67.7%–81.6% |
| combo_context_away+form_hit_rate | 2276 | 50.2% | 54.6% | -7.5% | 1410 | 56.2% | 56.8% | -1.5% | -5.2%–3.3% |
| combo_context_rest+returning_fade | 3 | 0.0% | 62.0% | -100.0% | 20 | 55.0% | 57.4% | -4.2% | -38.7%–28.5% |
| combo_context_rest+form_hit_rate | 3574 | 50.0% | 54.2% | -7.8% | 2433 | 53.8% | 56.8% | -5.8% | -7.3%–-3.0% |
| price_band_1p50_2 | 8157 | 54.4% | 58.6% | -7.2% | 4798 | 54.8% | 58.7% | -6.8% | -7.7%–-3.9% |
| combo_context_rank+form_hit_rate | 0 | 0.0% | 0.0% | 0.0% | 18 | 55.6% | 57.5% | -7.5% | -39.8%–23.1% |
| price_band_2_3 | 9199 | 37.5% | 41.7% | -10.3% | 5314 | 38.4% | 41.7% | -7.7% | -8.7%–-6.3% |
| combo_abs_legacy_R4+form_hit_rate | 180 | 51.1% | 59.0% | -13.6% | 165 | 56.4% | 60.7% | -7.7% | -19.4%–0.6% |
| combo_abs_legacy_R4+context_away | 56 | 51.8% | 57.5% | -9.9% | 70 | 52.9% | 57.8% | -8.1% | -25.9%–10.5% |
| combo_context_rest+volume_absence | 95 | 56.8% | 57.4% | -1.6% | 142 | 52.1% | 57.0% | -8.2% | -20.7%–3.1% |
| form_hit_rate | 4425 | 50.1% | 54.3% | -7.6% | 2952 | 52.4% | 56.8% | -8.2% | -10.0%–-5.0% |
| combo_form_hit_rate+price_best_vs_consensus | 1106 | 46.7% | 46.4% | 0.8% | 641 | 45.1% | 49.1% | -8.3% | -15.8%–-2.8% |
| price_band_3_5 | 9194 | 23.7% | 26.7% | -11.3% | 5286 | 24.4% | 26.7% | -8.6% | -10.5%–-3.7% |
| combo_abs_legacy_R4+context_rest | 272 | 55.5% | 58.2% | -4.8% | 311 | 53.4% | 58.4% | -9.0% | -18.5%–-1.9% |
| combo_abs_legacy_R4+context_b2b | 43 | 39.5% | 57.9% | -31.6% | 40 | 52.5% | 57.9% | -10.4% | -33.0%–15.2% |
| combo_form_hit_rate+price_disagreement | 1697 | 45.1% | 47.5% | -4.5% | 1005 | 44.9% | 50.1% | -10.7% | -16.1%–-9.9% |
| combo_abs_legacy_R4+volume_absence | 573 | 36.1% | 42.1% | -26.3% | 715 | 39.9% | 41.3% | -11.5% | -20.7%–-4.0% |
| price_best_vs_consensus | 22970 | 22.1% | 24.9% | -15.8% | 13172 | 23.0% | 24.9% | -11.5% | -15.1%–-12.6% |
| combo_context_b2b+price_best_vs_consensus | 3661 | 19.0% | 23.7% | -23.6% | 2014 | 21.9% | 23.6% | -11.5% | -20.9%–-6.5% |
| combo_price_best_vs_consensus+price_disagreement | 22028 | 21.6% | 24.4% | -16.3% | 12932 | 22.5% | 24.5% | -11.7% | -13.8%–-12.5% |
| combo_context_rest+price_best_vs_consensus | 14919 | 21.3% | 23.7% | -14.7% | 10511 | 22.0% | 23.9% | -12.0% | -13.2%–-12.7% |
| combo_price_best_vs_consensus+price_value_tag | 19801 | 18.8% | 21.8% | -17.9% | 11864 | 20.1% | 22.0% | -12.4% | -13.3%–-11.6% |
| combo_context_away+context_b2b | 4141 | 22.0% | 27.1% | -28.0% | 2417 | 26.1% | 27.1% | -12.6% | -17.2%–-4.2% |
| combo_form_hit_rate+volume_absence | 142 | 53.5% | 60.1% | -10.9% | 139 | 54.7% | 61.4% | -12.6% | -24.6%–-1.8% |
| combo_context_away+price_best_vs_consensus | 1439 | 20.5% | 27.0% | -30.8% | 83 | 43.4% | 47.9% | -12.8% | -33.8%–6.5% |
| combo_context_away+price_disagreement | 16359 | 19.2% | 22.4% | -21.1% | 9394 | 21.4% | 22.4% | -13.1% | -12.5%–-9.8% |
| combo_context_home+form_hit_rate | 2149 | 49.9% | 54.1% | -7.7% | 1542 | 49.0% | 56.8% | -14.4% | -18.3%–-12.0% |
| combo_line_gap_model+price_best_vs_consensus | 8400 | 18.8% | 21.5% | -16.6% | 4053 | 19.4% | 21.5% | -14.4% | -20.5%–-10.9% |
| context_away | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| combo_context_away+context_pace | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| combo_context_away+context_rank | 26681 | 22.6% | 26.3% | -24.7% | 14558 | 25.2% | 27.2% | -16.2% | -17.0%–-15.0% |
| volume_absence | 3839 | 22.6% | 27.1% | -23.1% | 2389 | 25.4% | 27.4% | -16.6% | -20.6%–-12.7% |
| abs_legacy_R4 | 2935 | 22.1% | 27.5% | -27.8% | 2389 | 25.4% | 27.4% | -16.6% | -20.6%–-12.7% |
| combo_context_away+context_rest | 19104 | 23.7% | 26.6% | -20.3% | 12141 | 25.0% | 27.2% | -16.9% | -15.8%–-13.6% |
| price_disagreement | 34036 | 20.7% | 23.8% | -19.2% | 20087 | 21.3% | 23.8% | -17.2% | -18.3%–-17.4% |
| combo_context_rest+price_disagreement | 24051 | 21.2% | 23.8% | -16.9% | 16684 | 21.3% | 23.8% | -17.3% | -17.7%–-16.3% |
| stat_3pm | 6768 | 21.2% | 23.4% | -19.6% | 4016 | 21.5% | 23.9% | -17.6% | -21.2%–-12.7% |
| combo_form_hit_rate+line_gap_model | 160 | 40.0% | 40.8% | -2.2% | 67 | 34.3% | 42.3% | -17.9% | -42.6%–3.2% |
| combo_context_b2b+price_disagreement | 5820 | 19.3% | 23.5% | -25.9% | 3286 | 21.2% | 23.9% | -18.3% | -23.1%–-16.7% |
| combo_form_hit_rate+price_value_tag | 357 | 34.2% | 40.4% | -14.9% | 163 | 35.0% | 42.8% | -18.4% | -32.9%–-1.2% |
| combo_price_disagreement+price_value_tag | 29400 | 17.1% | 20.3% | -21.8% | 18010 | 18.1% | 20.6% | -18.6% | -19.9%–-18.0% |
| stat_reb | 11224 | 22.1% | 26.5% | -29.0% | 6293 | 24.2% | 27.5% | -19.3% | -26.9%–-17.8% |
| context_pecking_block | 35935 | 22.4% | 26.2% | -25.5% | 20136 | 24.0% | 27.2% | -19.4% | -21.9%–-21.0% |
| combo_context_game_total+context_pecking_block | 35935 | 22.4% | 26.2% | -25.5% | 20136 | 24.0% | 27.2% | -19.4% | -21.9%–-21.0% |
| combo_context_pecking_block+context_spread | 34644 | 22.3% | 26.1% | -26.6% | 20136 | 24.0% | 27.2% | -19.4% | -21.9%–-21.0% |
| combo_context_game_total+context_pecking_block+context_spread | 34644 | 22.3% | 26.1% | -26.6% | 20136 | 24.0% | 27.2% | -19.4% | -21.9%–-21.0% |
| context_rest | 36632 | 23.5% | 26.7% | -20.7% | 24653 | 24.0% | 27.2% | -19.6% | -20.2%–-19.7% |
| combo_context_rank+context_rest | 36632 | 23.5% | 26.7% | -20.7% | 24653 | 24.0% | 27.2% | -19.6% | -20.2%–-19.7% |
| stat_pts | 26277 | 23.6% | 27.1% | -22.4% | 14461 | 25.0% | 28.4% | -19.8% | -22.1%–-20.3% |
| context_game_total | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_pace | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| context_rank | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_game_total+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_game_total+context_pace | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_pace+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_rank+context_spread | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_pace+context_rank | 53156 | 22.7% | 26.2% | -24.1% | 29766 | 24.0% | 27.2% | -20.0% | -21.4%–-20.8% |
| combo_context_b2b+form_hit_rate | 851 | 50.2% | 54.8% | -6.7% | 501 | 45.7% | 56.9% | -20.2% | -25.8%–-13.4% |
| combo_context_game_total+context_pace+context_spread | 16707 | 23.0% | 26.2% | -21.8% | 9630 | 23.9% | 27.3% | -21.1% | -19.4%–-17.4% |
| combo_context_home+price_disagreement | 15924 | 19.6% | 22.5% | -18.8% | 9693 | 18.8% | 22.5% | -21.9% | -23.4%–-21.5% |
| combo_context_home+context_rest | 17528 | 23.3% | 26.8% | -21.2% | 12512 | 23.0% | 27.2% | -22.1% | -21.9%–-19.7% |
| combo_line_gap_model+volume_absence | 217 | 10.6% | 17.3% | -53.2% | 294 | 17.7% | 17.9% | -22.2% | -37.6%–-0.3% |
| line_gap_model | 43237 | 15.8% | 19.2% | -27.8% | 23990 | 16.9% | 20.0% | -23.1% | -25.0%–-23.4% |
| price_value_tag | 43301 | 15.8% | 19.2% | -27.8% | 24039 | 17.0% | 20.1% | -23.1% | -26.7%–-25.4% |
| stat_ast | 8887 | 21.6% | 25.3% | -26.3% | 4996 | 22.7% | 26.1% | -23.2% | -28.1%–-22.1% |
| context_b2b | 9127 | 21.4% | 26.2% | -30.5% | 4916 | 23.6% | 27.3% | -23.4% | -25.1%–-16.9% |
| combo_context_b2b+context_rank | 9127 | 21.4% | 26.2% | -30.5% | 4916 | 23.6% | 27.3% | -23.4% | -25.1%–-16.9% |
| context_home | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_context_home+context_pace | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_context_home+context_rank | 26475 | 22.7% | 26.1% | -23.4% | 15208 | 22.7% | 27.3% | -23.6% | -26.9%–-25.1% |
| combo_abs_legacy_R4+price_value_tag | 598 | 9.4% | 17.8% | -49.9% | 772 | 17.5% | 18.5% | -24.1% | -39.9%–-11.9% |
| combo_abs_legacy_R4+line_gap_model | 605 | 9.3% | 17.7% | -50.4% | 771 | 17.4% | 18.5% | -24.3% | -37.5%–-5.0% |
| combo_line_gap_model+price_value_tag | 30054 | 14.2% | 17.8% | -32.8% | 16017 | 15.1% | 18.8% | -29.0% | -29.7%–-27.0% |
| combo_price_disagreement+returning_fade | 3 | 33.3% | 50.8% | -39.3% | 3 | 33.3% | 49.9% | -30.0% | -100.0%–40.0% |
| combo_line_gap_model+price_disagreement | 9454 | 13.6% | 17.2% | -29.8% | 6142 | 14.2% | 17.7% | -30.6% | -28.2%–-25.2% |
| combo_context_rest+price_value_tag | 14641 | 13.1% | 17.0% | -35.0% | 9888 | 13.6% | 17.8% | -32.9% | -38.5%–-37.1% |
| price_band_5_plus | 26606 | 7.4% | 10.7% | -38.4% | 14368 | 8.2% | 11.5% | -33.1% | -36.6%–-33.9% |
| combo_context_b2b+context_home | 4986 | 21.0% | 25.5% | -32.5% | 2499 | 21.0% | 27.4% | -34.0% | -42.7%–-31.1% |
| returning_fade | 32 | 3.1% | 25.5% | -94.3% | 139 | 20.9% | 27.5% | -35.3% | -54.6%–-15.7% |
| combo_context_home+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 8 | 37.5% | 56.2% | -35.5% | -81.3%–10.2% |
| combo_context_rest+line_gap_model | 7519 | 11.8% | 16.3% | -42.5% | 4729 | 12.8% | 17.7% | -35.7% | -42.9%–-34.0% |
| combo_context_away+price_value_tag | 6565 | 11.4% | 15.7% | -46.5% | 2775 | 13.1% | 17.7% | -36.5% | -45.1%–-30.4% |
| combo_context_home+price_value_tag | 6962 | 11.6% | 15.6% | -42.4% | 3021 | 12.4% | 17.7% | -38.3% | -45.9%–-31.8% |
| combo_context_b2b+price_value_tag | 3816 | 11.9% | 16.4% | -45.2% | 2033 | 13.5% | 18.1% | -40.4% | -40.4%–-31.6% |
| combo_context_b2b+line_gap_model | 2078 | 10.7% | 15.5% | -52.4% | 976 | 12.0% | 17.8% | -49.3% | -58.6%–-40.8% |
| combo_price_value_tag+returning_fade | 12 | 0.0% | 13.6% | -100.0% | 29 | 10.3% | 17.8% | -52.2% | -90.7%–1.2% |
| combo_line_gap_model+returning_fade | 12 | 0.0% | 13.6% | -100.0% | 29 | 10.3% | 17.8% | -52.2% | -90.7%–1.2% |
| combo_price_best_vs_consensus+returning_fade | 3 | 33.3% | 50.8% | -39.3% | 1 | 0.0% | 52.6% | -100.0% | 0.0%–0.0% |
| combo_abs_legacy_R4+returning_fade | 0 | 0.0% | 0.0% | 0.0% | 4 | 0.0% | 53.5% | -100.0% | -100.0%–-100.0% |
| combo_returning_fade+volume_absence | 0 | 0.0% | 0.0% | 0.0% | 4 | 0.0% | 53.5% | -100.0% | -100.0%–-100.0% |

## Angle families exercised

Absence engine R1–R4 (`abs_engine_*`) and legacy R1–R4 (`abs_legacy_*`), `opp_absence`, `returning_fade`, volume (`volume_*`), `line_gap_model`, `price_*`, `context_*`, `form_hit_rate`, `stat_*`, and `combo_*` pairs/triples.
