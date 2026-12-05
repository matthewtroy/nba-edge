# Reasoning inventory (user-facing copy)

Templates the app shows on legs, cards, the leg sheet, Injuries beneficiaries, and multi **not built** rows. Examples from **`2026-12-06`** pipeline JSON (`public/data/2026-12-06/` on the data branch).

| # | Rule / source | When | Template | Examples (2026-12-06) |
|---|----------------|------|----------|------------------------|
| **Angle** |
| 1 | `lib/absence-angle-engine.ts` `applyRankedAbsenceHeadlines` | Playbook R1–R4 leg; measured without-sample | `{Absent last name} out: {Ben} {stat}, {min} min in {n} games without him (season {season})` | `Cunningham out: Jenkins 5.3 ast, 34 min in 6 games without him (season 4.1)` |
| 2 | `lib/leg-reason-builder.ts` matchup | Defense rank ≤10 vs position/market | `{Opp} rank #{rank} in allowing {stat} to {pos}s (avg. {perGame})` | `Celtics rank #4 in allowing reb to guards (avg. 5.2)` |
| 3 | `lib/leg-reason-minimum.ts` form / L10 | Default reason pool | `Avg {stat} last 10 (season {season})` · `8/10 at this line · …` | `Avg 14.2 pts last 10 (season 14.3)` |
| 4 | `lib/playbook/` + `lib/named-angle-reason.ts` | Tagged playbook leg | Same absence headline as #1 when tag kept | `Ronald Holland II` R3 pts legs with Cunningham-out line |
| 5 | `lib/dd-td-angle.ts` | DD/TD angle legs | Stat-specific evidence sentence on `reasonLine` | (none on 6 Dec card sample) |
| **Risk** |
| 6 | `lib/leg-display.ts` `legSheetRiskLines` | Leg sheet + row “risk” reasons | Supportive / role / pecking-order lines from `reasons[]` | Filtered from `reasons` with `isSupportiveReason` false |
| 7 | `lib/leg-rules/starter-replaced.ts` | Starter slot change | `{Name} steps in …` appended to `reasonLine` | (pipeline-dependent) |
| 8 | `lib/injury-rise-cause.ts` | Beneficiary panel | `Risks: {riskLine}` under beneficiary | Shown on Injuries tab beneficiary rows |
| 9 | `lib/pricing.ts` + `lib/injury-leg-tags.ts` | Q/D teammate on card | Tag **`Check news`**; blocks some multis | Q/D on rotation teammate → tag on all team legs |
| **Price** |
| 10 | `lib/leg-rules/bookie-disagreement.ts` | Model vs book gap | `Bookie disagreement: model {higher\|lower} by {n}pp` | `Bookie disagreement: model higher by 10pp` |
| 11 | `lib/price-vs-fair.ts` | Picks / multi rows (price slot) | Edge vs fair badge (`+n% vs fair`) | See leg-sheet / row UI |
| 12 | `lib/pricing.ts` `CHECK_NEWS_PP` | Price >> implied | Tag **`Check news`** | Tag only on leg rows |
| 13 | `lib/slate-odds-ui.ts` | Slate awaiting odds | **`Prices pending`** on picks | When slate has no AU props yet |
| **Card** |
| 14 | `lib/multis.ts` `LABELS` + built multis | Home / Picks multi headers | `{Main Play\|Booster\|…}` + leg `reasonLine` on rows | Main Play legs use absence/form lines above |
| 15 | `lib/slate-publication.ts` | Date tab / meta | `Draft · updates until 9:50pm` / `Official · published {time}` | 6 Dec official; 7 Dec draft after repair |
| 16 | `lib/today-text.ts` | Admin / today meta | Publish + republish stamps | Official publish 9:50pm Sydney copy |
| 17 | `lib/breaking-angles.ts` | Admin Breaking panel | `{beneficiary} {rung} · {bookie} $price` | `BreakingAnglesPanel.tsx` |
| **Injury / beneficiary** |
| 18 | `lib/absence-angle-engine.ts` `plainCountingLiftLine` | Injuries tab measured lift | `{Ben} averages +{pts} pts with more minutes while {Absent} sits ({n} games).` | Injuries beneficiaries |
| 19 | `lib/injury-beneficiaries.ts` `formatTeammateInjuryEffectLine` | Pipeline `teammateEffects` | `{Last} +{delta} {stat}` joined list | `Melton +3.1 pts` (tests / pipeline) |
| 20 | `lib/injuries-tab-seen.ts` | Injuries tab NEW rows | **`NEW`** pill + viewer time | Status/beneficiary unseen since last open |
| 21 | `lib/injury-display.ts` | Leg row injury chip | Status badge **Out / Q / …** | `InjuryStatusBadge` on picks/multis |
| **notBuilt** |
| 22 | `lib/multis.ts` `buildMainPlay` | Main missing | `Main Play: {reason}` from shape/gates | (6 Dec main built) |
| 23 | `lib/multis.ts` `buildBooster` | Booster missing | `Booster: need ≥1 stepped legs (…)` | `Booster: need ≥1 stepped legs … Deni Avdija Over 6.5 reb @ Sportsbet: no higher rung…` |
| 24 | `lib/multis.ts` cross-game | Cross SGM missing | `No cross-game SGM (fewer than 2 games @ one bookie; …)` | `No cross-game SGM … missing @ Ladbrokes: BOS @ DET` |
| 25 | `lib/multis.ts` longshot | Longshot missing | `No longshot @ one bookie (combo ≥$8, …)` | `No longshot @ one bookie (combo ≥$8, $4.01–$5 per leg, angle legs)` |
| 26 | `lib/multi-gate.ts` | Best SGM gated | `Gate: {player} edge miss at {bookie}; bookie total …` | `Gate: Toumani Camara edge miss at Sportsbet; bookie total 1.90 below $2 …` |
| 27 | `lib/multis.ts` `buildQ1Multi` | Q1 multi missing | `Only {n} games with Q1 fair ≥1.30 (…)` | `Only 0 games with Q1 fair ≥1.30 …` |

## WHERE TO LOOK

- Leg copy build: `lib/leg-reason-builder.ts`, `lib/leg-display.ts`, `lib/leg-reason-types.ts` `topReasonLines`
- Card / not built: `lib/multis.ts`, `lib/multi-gate.ts`, `public/data/<date>/multis.json` → `notBuilt`
- UI render: `src/components/PickLegRow.tsx`, `MultiLegRow.tsx`, `LegSheet.tsx`, `InjuriesScreen.tsx`, `InjuryBeneficiaryPanel.tsx`
- Sheet stats copy: `lib/leg-sheet-stats.ts`, `src/components/LegSheetStats.tsx`