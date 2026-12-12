# Line vs ladder — published legs (2026-12-13)

## Method

- **Sources:** results.json official legs + Picks tab freeze; clv-legs.json for CLV; per-slate picks.json from data branch (git show) for ladder position.
- **LINE:** lowest $1.50+ rung for player+market at the publish bookie (picksTabRungPosition → lowest). **LADDER:** higher rung on the same ladder.
- **Split:** bet type × market × LINE/LADDER.
- **Window cut:** before/after **2026-12-06** (record start / post–6 Dec system). Groups with **<30 legs** flagged (⚠).
- **Flat ROI:** $1 flat stake per decided leg (win pays decimal−1).

## Decision (Main Play builder)

**INCONCLUSIVE** — Main Play sample too small (LINE legs 28, LADDER legs 6; need ≥30 each).

No Main Play builder change on this evidence.

Main Play leg counts (official results): **LINE 28**, **LADDER 6** (need ≥30 each for a LINE-only switch).

## All published legs (official + Picks tab + CLV officialCard)

| Bet type | Market | Kind | Legs |  | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| booster | ast | LADDER | 1 | ⚠ | 0.0% | 36.4% | -0.364 | -0.054 | 100.0% | -100.0% |
| booster | ast | LINE | 1 | ⚠ | 0.0% | 41.2% | -0.412 | -0.233 | 0.0% | -100.0% |
| booster | pts | LADDER | 1 | ⚠ | 0.0% | 30.0% | -0.300 | — | — | -100.0% |
| booster | reb | LADDER | 1 | ⚠ | 0.0% | 8.7% | -0.087 | 0.378 | 100.0% | -100.0% |
| boostSgm | ast | LINE | 1 | ⚠ | 100.0% | 51.8% | 0.482 | -0.082 | 0.0% | 138.0% |
| boostSgm | pts | LINE | 3 | ⚠ | 66.7% | 63.3% | 0.034 | -0.069 | 33.3% | 21.7% |
| crossGameSgm | 3pm | LINE | 2 | ⚠ | 100.0% | 80.0% | 0.200 | -0.005 | 50.0% | 13.0% |
| crossGameSgm | pts | LINE | 10 | ⚠ | 83.3% | 77.1% | 0.062 | 0.030 | 50.0% | 14.3% |
| crossGameSgm | reb | LINE | 3 | ⚠ | 100.0% | 84.4% | 0.156 | 0.026 | 0.0% | 24.0% |
| doubleUp | ast | LADDER | 1 | ⚠ | — | — | — | — | — | — |
| doubleUp | pts | LADDER | 1 | ⚠ | 100.0% | 56.0% | 0.440 | 0.067 | 100.0% | 105.0% |
| doubleUp | reb | LINE | 1 | ⚠ | 0.0% | 34.0% | -0.340 | 0.024 | 0.0% | -100.0% |
| longshot | ast | LADDER | 3 | ⚠ | 0.0% | 28.9% | -0.289 | -0.129 | 33.3% | -100.0% |
| longshot | pts | LADDER | 1 | ⚠ | — | — | — | — | — | — |
| longshot | reb | LADDER | 1 | ⚠ | 0.0% | 21.7% | -0.217 | — | — | -100.0% |
| mainPlay | 3pm | LADDER | 3 | ⚠ | 0.0% | 36.5% | -0.365 | -0.087 | 0.0% | -100.0% |
| mainPlay | 3pm | LINE | 2 | ⚠ | 0.0% | 32.0% | -0.320 | 0.114 | 50.0% | -100.0% |
| mainPlay | ast | LINE | 5 | ⚠ | 75.0% | 61.7% | 0.133 | -0.007 | 60.0% | 22.2% |
| mainPlay | pts | LADDER | 3 | ⚠ | 0.0% | 47.6% | -0.476 | 0.542 | 66.7% | -100.0% |
| mainPlay | pts | LINE | 13 | ⚠ | 33.3% | 55.3% | -0.220 | -0.015 | 46.2% | -41.2% |
| mainPlay | reb | LINE | 8 | ⚠ | 62.5% | 56.2% | 0.063 | 0.100 | 42.9% | 9.5% |
| Picks tab | 3pm | LADDER | 175 |  | 21.3% | 21.4% | -0.000 | 0.264 | 59.9% | -9.4% |
| Picks tab | 3pm | LINE | 156 |  | 43.6% | 40.6% | 0.030 | 0.152 | 61.7% | 4.2% |
| Picks tab | ast | LADDER | 68 |  | 26.9% | 23.6% | 0.032 | 0.080 | 56.4% | 31.3% |
| Picks tab | ast | LINE | 130 |  | 49.6% | 44.0% | 0.056 | 0.145 | 49.0% | -4.5% |
| Picks tab | dd | LINE | 115 |  | 24.5% | 28.1% | -0.036 | 0.088 | 52.1% | -7.9% |
| Picks tab | pts | LADDER | 185 |  | 28.1% | 27.2% | 0.008 | 0.115 | 51.0% | 11.1% |
| Picks tab | pts | LINE | 202 |  | 43.8% | 46.1% | -0.023 | 0.100 | 50.0% | -11.5% |
| Picks tab | q1pts | LINE | 98 |  | 0.0% | 19.6% | -0.196 | 0.000 | 37.2% | -100.0% |
| Picks tab | reb | LADDER | 89 |  | 27.3% | 24.2% | 0.031 | 0.055 | 37.8% | -3.1% |
| Picks tab | reb | LINE | 134 |  | 48.5% | 43.9% | 0.046 | 0.075 | 46.6% | -4.1% |
| Picks tab | td | LINE | 15 | ⚠ | 14.3% | 9.3% | 0.050 | -0.027 | 28.6% | -31.6% |
| q1Multi | q1reb | LINE | 6 | ⚠ | 50.0% | 67.7% | -0.177 | — | — | 0.0% |

### Before 2026-12-06

| Bet type | Market | Kind | Legs |  | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| crossGameSgm | pts | LINE | 1 | ⚠ | 100.0% | 79.3% | 0.207 | -0.014 | 100.0% | 38.0% |
| mainPlay | 3pm | LADDER | 2 | ⚠ | 0.0% | 34.1% | -0.341 | -0.087 | 0.0% | -100.0% |
| mainPlay | ast | LINE | 3 | ⚠ | 100.0% | 66.7% | 0.333 | 0.048 | 66.7% | 63.0% |
| mainPlay | pts | LADDER | 1 | ⚠ | 0.0% | 45.3% | -0.453 | -0.387 | 0.0% | -100.0% |
| mainPlay | pts | LINE | 7 | ⚠ | 33.3% | 57.1% | -0.237 | -0.029 | 28.6% | -41.7% |
| mainPlay | reb | LINE | 6 | ⚠ | 50.0% | 56.7% | -0.067 | 0.112 | 50.0% | -9.8% |
| q1Multi | q1reb | LINE | 2 | ⚠ | 100.0% | 68.8% | 0.313 | — | — | 100.0% |

### Since 2026-12-06

| Bet type | Market | Kind | Legs |  | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| booster | ast | LADDER | 1 | ⚠ | 0.0% | 36.4% | -0.364 | -0.054 | 100.0% | -100.0% |
| booster | ast | LINE | 1 | ⚠ | 0.0% | 41.2% | -0.412 | -0.233 | 0.0% | -100.0% |
| booster | pts | LADDER | 1 | ⚠ | 0.0% | 30.0% | -0.300 | — | — | -100.0% |
| booster | reb | LADDER | 1 | ⚠ | 0.0% | 8.7% | -0.087 | 0.378 | 100.0% | -100.0% |
| boostSgm | ast | LINE | 1 | ⚠ | 100.0% | 51.8% | 0.482 | -0.082 | 0.0% | 138.0% |
| boostSgm | pts | LINE | 3 | ⚠ | 66.7% | 63.3% | 0.034 | -0.069 | 33.3% | 21.7% |
| crossGameSgm | 3pm | LINE | 2 | ⚠ | 100.0% | 80.0% | 0.200 | -0.005 | 50.0% | 13.0% |
| crossGameSgm | pts | LINE | 9 | ⚠ | 80.0% | 76.7% | 0.033 | 0.038 | 40.0% | 9.6% |
| crossGameSgm | reb | LINE | 3 | ⚠ | 100.0% | 84.4% | 0.156 | 0.026 | 0.0% | 24.0% |
| doubleUp | ast | LADDER | 1 | ⚠ | — | — | — | — | — | — |
| doubleUp | pts | LADDER | 1 | ⚠ | 100.0% | 56.0% | 0.440 | 0.067 | 100.0% | 105.0% |
| doubleUp | reb | LINE | 1 | ⚠ | 0.0% | 34.0% | -0.340 | 0.024 | 0.0% | -100.0% |
| longshot | ast | LADDER | 3 | ⚠ | 0.0% | 28.9% | -0.289 | -0.129 | 33.3% | -100.0% |
| longshot | pts | LADDER | 1 | ⚠ | — | — | — | — | — | — |
| longshot | reb | LADDER | 1 | ⚠ | 0.0% | 21.7% | -0.217 | — | — | -100.0% |
| mainPlay | 3pm | LADDER | 1 | ⚠ | 0.0% | 41.5% | -0.415 | -0.087 | 0.0% | -100.0% |
| mainPlay | 3pm | LINE | 2 | ⚠ | 0.0% | 32.0% | -0.320 | 0.114 | 50.0% | -100.0% |
| mainPlay | ast | LINE | 2 | ⚠ | 0.0% | 46.9% | -0.469 | -0.089 | 50.0% | -100.0% |
| mainPlay | pts | LADDER | 2 | ⚠ | 0.0% | 49.8% | -0.498 | 1.007 | 100.0% | -100.0% |
| mainPlay | pts | LINE | 6 | ⚠ | 33.3% | 53.5% | -0.202 | 0.002 | 66.7% | -40.7% |
| mainPlay | reb | LINE | 2 | ⚠ | 100.0% | 54.8% | 0.452 | 0.026 | 0.0% | 67.5% |
| Picks tab | 3pm | LADDER | 175 |  | 21.3% | 21.4% | -0.000 | 0.264 | 59.9% | -9.4% |
| Picks tab | 3pm | LINE | 156 |  | 43.6% | 40.6% | 0.030 | 0.152 | 61.7% | 4.2% |
| Picks tab | ast | LADDER | 68 |  | 26.9% | 23.6% | 0.032 | 0.080 | 56.4% | 31.3% |
| Picks tab | ast | LINE | 130 |  | 49.6% | 44.0% | 0.056 | 0.145 | 49.0% | -4.5% |
| Picks tab | dd | LINE | 115 |  | 24.5% | 28.1% | -0.036 | 0.088 | 52.1% | -7.9% |
| Picks tab | pts | LADDER | 185 |  | 28.1% | 27.2% | 0.008 | 0.115 | 51.0% | 11.1% |
| Picks tab | pts | LINE | 202 |  | 43.8% | 46.1% | -0.023 | 0.100 | 50.0% | -11.5% |
| Picks tab | q1pts | LINE | 98 |  | 0.0% | 19.6% | -0.196 | 0.000 | 37.2% | -100.0% |
| Picks tab | reb | LADDER | 89 |  | 27.3% | 24.2% | 0.031 | 0.055 | 37.8% | -3.1% |
| Picks tab | reb | LINE | 134 |  | 48.5% | 43.9% | 0.046 | 0.075 | 46.6% | -4.1% |
| Picks tab | td | LINE | 15 | ⚠ | 14.3% | 9.3% | 0.050 | -0.027 | 28.6% | -31.6% |
| q1Multi | q1reb | LINE | 4 | ⚠ | 25.0% | 67.1% | -0.421 | — | — | -50.0% |

## Main Play summary (LINE vs LADDER, all markets pooled)

**All**
| Kind | Legs | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LINE | 28 | 48.0% | 55.7% | -0.077 | 0.026 | 48.1% | -17.2% |
| LADDER | 6 | 0.0% | 40.9% | -0.409 | 0.228 | 33.3% | -100.0% |

**Before 2026-12-06**
| Kind | Legs | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LINE | 16 | 53.3% | 58.8% | -0.055 | 0.038 | 43.8% | -8.0% |
| LADDER | 3 | 0.0% | 37.8% | -0.378 | -0.187 | 0.0% | -100.0% |

**Since 2026-12-06**
| Kind | Legs | Hit% | Avg p | Cal gap | Avg CLV | Beat close | Flat ROI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LINE | 12 | 40.0% | 50.9% | -0.109 | 0.008 | 54.5% | -30.9% |
| LADDER | 3 | 0.0% | 45.6% | -0.457 | 0.642 | 66.7% | -100.0% |

## WHERE TO LOOK

| Piece | Path |
| --- | --- |
| Classification constants | `lib/line-vs-ladder.ts` |
| Rung position (LINE = lowest $1.50+) | `lib/picks-tab-freeze.ts` `picksTabRungPosition` |
| Main Play rung pick today | `lib/playbook/builder-rung-gates.ts` `selectBuilderRungAtBookie` |
| Regenerate this doc | `npx tsx scripts/line-vs-ladder-analysis-doc.ts` |
| Settled official legs | `public/data/results.json` → `official.legs` (data branch) |