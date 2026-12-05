# Reasoning inventory (user-facing copy)

Templates the app shows on legs, cards, the leg sheet, Injuries beneficiaries, and multi **not built** rows. Examples from **`2026-12-06`** pipeline JSON (`public/data/2026-12-06/` on the data branch).

## Decisions (Matthew)

- **Tone:** green = help (absence lift, starter slot, positive injury), red = risk (sheet-only downsides), grey = neutral (form, matchup).
- **Absence headline:** `With {Absent} out, {Ben} averages {stat} and {min} min over {n} games (season {season})`.
- **Form:** `Hit this line in {h} of last {n}` · `Hit this line in all 10 recent games` · `Last {n}: {avg} {stat} avg (season …)`.
- **DD/TD:** `With {Absent} out, {Ben} averaged {min} min, {pts} pts and {reb} reb over {n} games (season …)`.
- **Returning teammate:** negative return copy **excludes** leg from Picks (`negativeRuleExcluded`); no Role risk / “fewer minutes” on rows.
- **Starter slot:** `{Inj} out — {Backup} steps into the starting role (~{min} min)`.
- **Status change (Injuries):** plain `Available → Out` text; green when teammate effects exist, red when worsening without evidence, else grey.
- **Price:** bookie disagreement = **tag only** (no reason line); no `% vs fair` in reason strings (badge only).
- **Awaiting odds:** **`Prices not out yet`** on picks / draft slates.
- **notBuilt:** plain `Main Play not built: …` / `Booster not built: …` (no builder jargon).

| # | Rule / source | When | Template | Examples (2026-12-06) |
|---|----------------|------|----------|------------------------|
| **Angle** |
| 1 | `lib/absence-angle-engine.ts` `formatHeadlineAbsence` | Playbook R1–R4 leg; measured without-sample | `With {Absent} out, {Ben} averages {stat} and {min} min over {n} games (season {season})` | `With Cunningham out, Jenkins averages 5.3 ast and 34 min over 6 games (season 4.1)` |
| 2 | `lib/leg-reason-builder.ts` matchup | Defense rank ≤10 vs position/market | `{Opp} rank #{rank} in allowing {stat} to {pos}s (avg. {perGame})` | `Celtics rank #4 in allowing reb to guards (avg. 5.2)` |
| 3 | `lib/leg-reason-minimum.ts` form / L10 | Default reason pool | `Last {n}: {avg} {stat} avg` · `Hit this line in {h} of last {n}` | `Last 10: 14.2 pts avg (season 14.3)` |
| 4 | `lib/playbook/` + `lib/named-angle-reason.ts` | Tagged playbook leg | Same absence headline as #1 when tag kept | Ronald Holland II R3 pts with Cunningham-out line |
| 5 | `lib/dd-td-angle.ts` | DD/TD angle legs | Milestone evidence sentence on `reasonLine` | DD/TD legs with dual/triple lift |
| **Risk** |
| 6 | `lib/leg-display.ts` `legSheetRiskLines` | Leg sheet only | Opponent-size / pecking / role downsides (not on row Why) | Filtered `reasons[]` negatives |
| 7 | `lib/leg-rules/starter-replaced.ts` | Starter slot change | `{Inj} out — {Name} steps into the starting role` | Pipeline-dependent |
| 8 | `lib/injury-rise-cause.ts` | Beneficiary panel | `Risks: {riskLine}` under beneficiary | Injuries tab |
| 9 | `lib/pricing.ts` + `lib/injury-leg-tags.ts` | Q/D teammate on card | Tag **`Check news`** | Q/D on rotation teammate |
| **Price** |
| 10 | `lib/leg-rules/bookie-disagreement.ts` | Model vs book gap | Tag **`Bookie disagreement`** only | No reason line |
| 11 | `lib/price-vs-fair.ts` | Picks / multi rows (price slot) | `+n% vs fair` badge | Row / sheet UI |
| 12 | `lib/pricing.ts` `CHECK_NEWS_PP` | Price >> implied | Tag **`Check news`** | Leg rows |
| 13 | `lib/slate-odds-ui.ts` | Slate awaiting odds | **`Prices not out yet`** | Tomorrow pre-odds |
| **Card** |
| 14 | `lib/multis.ts` `LABELS` + built multis | Multi headers | Main Play / Booster + leg `reasonLine` | Built multis on 6 Dec |
| 15 | `lib/slate-publication.ts` | Date tab / meta | Draft / Official labels | 6 Dec official; 7 Dec draft |
| 16 | `lib/today-text.ts` | Admin / today meta | Publish stamps | 9:50pm Sydney |
| 17 | `lib/breaking-angles.ts` | Admin Breaking panel | `{beneficiary} {rung} · {bookie} $price` | `BreakingAnglesPanel.tsx` |
| **Injury / beneficiary** |
| 18 | `lib/absence-angle-engine.ts` `plainCountingLiftLine` | Injuries tab measured lift | `{Ben} is about … up, over {n} games without {Absent}.` | Beneficiaries |
| 19 | `lib/injury-beneficiaries.ts` | `teammateEffects` | `{Last} +{delta} {stat}` list | Injuries pipeline |
| 20 | `lib/injuries-tab-seen.ts` | Injuries NEW rows | **`NEW`** pill | Unseen since last open |
| 21 | `lib/injury-display.ts` | Leg injury chip | **Out / Q / …** badge | `InjuryStatusBadge` |
| 22 | `src/components/InjuryStatusTransition.tsx` | Status change | `From → To` plain words + tone | Injuries list |
| **notBuilt** |
| 23 | `lib/multis.ts` `buildMainPlay` | Main missing | `Main Play not built: …` | When pool too small |
| 24 | `lib/multis.ts` `buildBooster` | Booster missing | `Booster not built: need … higher rungs …` | Stepped legs |
| 25 | `lib/multis.ts` cross-game | Cross SGM missing | `Cross-game SGM not built: …` | Coverage gaps |
| 26 | `lib/multis.ts` longshot | Longshot missing | `Longshot not built: …` | Combo band |
| 27 | `lib/multi-gate.ts` | Best SGM gated | `Gate: {player} edge miss at {bookie}; …` | Admin gate copy |
| 28 | `lib/multis.ts` `buildQ1Multi` | Q1 multi missing | `Only {n} games with Q1 fair ≥1.30 (…)` | Q1 builder |

## WHERE TO LOOK

- Copy build: `lib/absence-angle-engine.ts`, `lib/leg-reason-builder.ts`, `lib/leg-reason-minimum.ts`, `lib/dd-td-angle.ts`, `lib/leg-rules/starter-replaced.ts`, `lib/multis.ts`
- Exclusions / scrub: `lib/leg-rules/negative-exclusions.ts`, `lib/leg-rules/bookie-disagreement.ts`, `lib/reason-render-filter.ts`
- Row / sheet tone: `src/lib/leg-reason-ui.ts`, `lib/leg-display.ts` `legSheetRiskLines`
- Injuries status: `src/components/InjuryStatusTransition.tsx`
- Prices pending: `lib/slate-odds-ui.ts` `PRICES_PENDING_LABEL`
- Tests: `tests/reasoning-copy.test.ts`