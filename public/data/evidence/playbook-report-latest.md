---
cursor:
  subagentId: "bc-e74faa30-318b-5863-8c9a-b4eeb62f60cf"
---

# Full-season playbook backtest (Oct 21 – Nov 29, PIT)

**Written:** 2026-12-01T07:14:39.768Z

**Slates:** 2026-10-21, 2026-10-22, 2026-10-23, 2026-10-24, 2026-10-25, 2026-10-26, 2026-10-27, 2026-10-28, 2026-10-29, 2026-10-30, 2026-10-31, 2026-11-01, 2026-11-02, 2026-11-03, 2026-11-05, 2026-11-06, 2026-11-07, 2026-11-08, 2026-11-09, 2026-11-10, 2026-11-11, 2026-11-12, 2026-11-13, 2026-11-14, 2026-11-15, 2026-11-16, 2026-11-17, 2026-11-18, 2026-11-19, 2026-11-20, 2026-11-21, 2026-11-22, 2026-11-23, 2026-11-24, 2026-11-25, 2026-11-26, 2026-11-28, 2026-11-29

## Per-slate PLAYBOOK coverage (offline history-odds pool)

Situations = `detectPlaybookSituations` on PIT injuries + history pick pool (`playbook-offline-pool`). **Scored** = tagged legs with box/history settle at **exact model line** pre-tip (`lib/playbook/exact-line-price.ts` — no nearest rung).

| Slate | Situations | Tagged | Priced | Scored |
| --- | --- | --- | --- | --- |
| 2026-10-21 | 4 | 4 | 4 | 0 |
| 2026-10-22 | 18 | 41 | 41 | 25 |
| 2026-10-23 | 2 | 4 | 4 | 0 |
| 2026-10-24 | 23 | 49 | 49 | 27 |
| 2026-10-25 | 5 | 9 | 9 | 6 |
| 2026-10-26 | 11 | 20 | 20 | 2 |
| 2026-10-27 | 13 | 26 | 26 | 8 |
| 2026-10-28 | 3 | 3 | 3 | 3 |
| 2026-10-29 | 35 | 65 | 65 | 44 |
| 2026-10-30 | 1 | 3 | 3 | 3 |
| 2026-10-31 | 32 | 63 | 63 | 40 |
| 2026-11-01 | 9 | 17 | 17 | 7 |
| 2026-11-02 | 24 | 49 | 49 | 32 |
| 2026-11-03 | 20 | 40 | 40 | 39 |
| 2026-11-05 | 29 | 75 | 75 | 72 |
| 2026-11-06 | 6 | 3 | 3 | 3 |
| 2026-11-07 | 15 | 39 | 39 | 34 |
| 2026-11-08 | 18 | 31 | 31 | 19 |
| 2026-11-09 | 12 | 33 | 33 | 29 |
| 2026-11-10 | 10 | 34 | 34 | 30 |
| 2026-11-11 | 18 | 24 | 24 | 24 |
| 2026-11-12 | 17 | 35 | 35 | 35 |
| 2026-11-13 | 6 | 19 | 19 | 18 |
| 2026-11-14 | 31 | 57 | 57 | 57 |
| 2026-11-15 | 2 | 8 | 8 | 8 |
| 2026-11-16 | 29 | 66 | 66 | 11 |
| 2026-11-17 | 19 | 51 | 51 | 51 |
| 2026-11-18 | 16 | 19 | 19 | 18 |
| 2026-11-19 | 28 | 76 | 76 | 69 |
| 2026-11-20 | 9 | 10 | 10 | 9 |
| 2026-11-21 | 32 | 74 | 74 | 74 |
| 2026-11-22 | 18 | 34 | 34 | 23 |
| 2026-11-23 | 16 | 45 | 45 | 40 |
| 2026-11-24 | 21 | 58 | 58 | 54 |
| 2026-11-25 | 6 | 10 | 10 | 10 |
| 2026-11-26 | 30 | 63 | 63 | 58 |
| 2026-11-28 | 28 | 84 | 84 | 84 |
| 2026-11-29 | 24 | 38 | 38 | 26 |

## Settlement (LIVE rebuilt official multis)

Unsettled multis are **not** counted as 0.00u profit; they are **UNSETTLED** (rebuilt leg ids lack history/box settle).

| Slate | Built | Settled | Unsettled | Status | Settled u | Reason (first) |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-21 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-22 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-23 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-24 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-25 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-26 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-27 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-28 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-29 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-30 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-10-31 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-01 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-02 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-03 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-05 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-06 | 0 | 0 | 0 | — | 0.00 |  |
| 2026-11-07 | 1 | 1 | 0 | SETTLED | 0.96 |  |
| 2026-11-08 | 5 | 4 | 1 | UNSETTLED | -3.05 | q1Multi: leg 4432158-q1reb-2 (evan mobley q1reb 2+): no settled history row or box score; leg 4278104-q1reb-2 (michael porter q1reb 2+): no settled history row or box score; leg 4066383-q1reb-2 (miles bridges q1reb 2+): no settled history row or box score; +2 more pending legs |
| 2026-11-09 | 4 | 3 | 1 | UNSETTLED | -3.00 | q1Multi: leg 4065648-q1reb-2 (jayson tatum q1reb 2+): no settled history row or box score; leg 5041939-q1reb-2 (cooper flagg q1reb 2+): no settled history row or box score; leg 3155942-q1reb-2 (domantas sabonis q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-10 | 7 | 6 | 1 | UNSETTLED | 0.56 | q1Multi: leg 4432158-q1reb-2 (evan mobley q1reb 2+): no settled history row or box score; leg 5041939-q1reb-2 (cooper flagg q1reb 2+): no settled history row or box score; leg 3945274-q1reb-2 (luka doncic q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-11 | 4 | 3 | 1 | UNSETTLED | -3.00 | q1Multi: leg 3136195-q1reb-3 (karl-anthony towns q1reb 3+): no settled history row or box score; leg 4065648-q1reb-2 (jayson tatum q1reb 2+): no settled history row or box score; leg 3936099-q1reb-2 (derrick jones q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-12 | 6 | 5 | 1 | UNSETTLED | -3.55 | q1Multi: leg 4065648-q1reb-2 (jayson tatum q1reb 2+): no settled history row or box score; leg 6583-q1reb-2 (anthony davis q1reb 2+): no settled history row or box score; leg 3945274-q1reb-2 (luka doncic q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-13 | 5 | 4 | 1 | UNSETTLED | 1.15 | q1Multi: leg 5041939-q1reb-2 (cooper flagg q1reb 2+): no settled history row or box score; leg 3059318-q1reb-3 (joel embiid q1reb 3+): no settled history row or box score; leg 5160992-q1reb-2 (alex sarr q1reb 2+): no settled history row or box score; +1 more pending legs |
| 2026-11-14 | 4 | 3 | 1 | UNSETTLED | -3.00 | q1Multi: leg 4397189-q1reb-2 (jalen smith q1reb 2+): no settled history row or box score; leg 5104157-q1reb-2 (victor wembanyama q1reb 2+): no settled history row or box score; leg 5041955-q1reb-2 (darryn peterson q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-15 | 4 | 3 | 1 | UNSETTLED | -0.16 | q1Multi: leg 4903027-q1reb-2 (cedric coward q1reb 2+): no settled history row or box score; leg 4397189-q1reb-2 (jalen smith q1reb 2+): no settled history row or box score; leg 4278562-q1reb-2 (paul reed q1reb 2+): no settled history row or box score; +2 more pending legs |
| 2026-11-16 | 6 | 4 | 2 | UNSETTLED | -0.85 | longshot: leg 3945274-pts-45 (luka doncic pts 45+): no settled history row or box score; leg 3934672-pts-30 (jalen brunson pts 30+): no settled history row or box score; leg 5104157-pts-40 (victor wembanyama pts 40+): no settled history row or box score |
| 2026-11-17 | 5 | 4 | 1 | UNSETTLED | -3.10 | q1Multi: leg 4397189-q1reb-2 (jalen smith q1reb 2+): no settled history row or box score; leg 4278104-q1reb-2 (michael porter q1reb 2+): no settled history row or box score; leg 3112335-q1reb-3 (nikola jokic q1reb 3+): no settled history row or box score; +3 more pending legs |
| 2026-11-18 | 6 | 5 | 1 | UNSETTLED | 2.81 | q1Multi: leg 3032976-q1reb-2 (rudy gobert q1reb 2+): no settled history row or box score; leg 5104157-q1reb-2 (victor wembanyama q1reb 2+): no settled history row or box score; leg 4433249-q1reb-2 (moussa diabate q1reb 2+): no settled history row or box score; +1 more pending legs |
| 2026-11-19 | 6 | 5 | 1 | UNSETTLED | -1.12 | q1Multi: leg 3059318-q1reb-2 (joel embiid q1reb 2+): no settled history row or box score; leg 3112335-q1reb-3 (nikola jokic q1reb 3+): no settled history row or box score; leg 4397189-q1reb-2 (jalen smith q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-20 | 4 | 3 | 1 | UNSETTLED | -1.00 | q1Multi: leg 4903027-q1reb-2 (cedric coward q1reb 2+): no settled history row or box score; leg 3032976-q1reb-2 (rudy gobert q1reb 2+): no settled history row or box score; leg 5105565-q1reb-3 (donovan clingan q1reb 3+): no settled history row or box score |
| 2026-11-21 | 7 | 6 | 1 | UNSETTLED | 1.35 | q1Multi: leg 4066328-q1reb-2 (jarrett allen q1reb 2+): no settled history row or box score; leg 4396971-q1reb-2 (naz reid q1reb 2+): no settled history row or box score; leg 4397189-q1reb-2 (jalen smith q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-22 | 4 | 3 | 1 | UNSETTLED | -2.10 | q1Multi: leg 4065648-q1reb-3 (jayson tatum q1reb 3+): no settled history row or box score; leg 5144091-q1reb-2 (jeremiah fears q1reb 2+): no settled history row or box score; leg 3059318-q1reb-2 (joel embiid q1reb 2+): no settled history row or box score; +2 more pending legs |
| 2026-11-23 | 5 | 1 | 4 | UNSETTLED | -0.10 | mainPlay: leg 6475-pts-15 (klay thompson pts 15+): no settled history row or box score; leg 4431680-pts-15 (onyeka okongwu pts 15+): no settled history row or box score |
| 2026-11-24 | 6 | 5 | 1 | UNSETTLED | -3.30 | q1Multi: leg 5104157-q1reb-3 (victor wembanyama q1reb 3+): no settled history row or box score; leg 4432194-q1reb-2 (dayron sharpe q1reb 2+): no settled history row or box score; leg 4222252-q1reb-2 (isaiah hartenstein q1reb 2+): no settled history row or box score; +3 more pending legs |
| 2026-11-25 | 4 | 4 | 0 | SETTLED | -2.15 |  |
| 2026-11-26 | 6 | 6 | 0 | SETTLED | -4.15 |  |
| 2026-11-28 | 7 | 7 | 0 | SETTLED | -4.35 |  |
| 2026-11-29 | 4 | 1 | 3 | UNSETTLED | -1.00 | doubleUp: leg 6583-pts-25 (Anthony Davis pts 25+): no settled history row or box score |

**Totals:** built **110** · settled **86** · unsettled **24** · P&L (settled only) **-32.15u**

## (b) Three arms — official bets / units / value ROI

| Arm | Official built | Settled | Unsettled | Settled u | Tagged priced legs | Hit% | ROI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LIVE | 110 | 86 | 24 | -32.15 | 2714 | 24.9% | -16.4% |
| EXPERIMENTAL | 17 | 15 | 2 | -4.29 | 5183 | 27.8% | -16.0% |
| PLAYBOOK | 1 | 1 | 0 | -1.00 | 682 | 87.0% | -5.5% |

**playbookCardAdmin:** false — PLAYBOOK all-picks vs baseline Δ 3.2pp below LIVE 3.6pp (gate held off)

## PLAYBOOK scoring — rung rule

Priced/scored legs use **exact-line pre-tip** AU book prices from `public/data/history/<slate>/odds.json` (`exactLinePreTipPrice`). No nearest rung and not EV≥8% value pool.

## (a) Rule × stat (pts, reb, ast, 3pm)

| Rule | Stat | Tagged | Priced | Scored | Hit% | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R2 Rebound pool | reb | 331 | 331 | 331 | 92.1% | 93.0% | -0.8% | -0.8 |
| R3 Usage | pts | 247 | 247 | 247 | 93.5% | 96.7% | -3.3% | -3.3 |
| R3 Usage | 3pm | 247 | 247 | 247 | 81.0% | 86.4% | -6.1% | -6.1 |
| R4 Ball-handler | ast | 203 | 203 | 203 | 91.6% | 91.7% | 0.1% | 0.1 |
| R6 Returning | pts | 7 | 7 | 7 | 71.4% | 93.5% | -24.7% | -24.7 |
| R6 Returning | reb | 1 | 1 | 1 | 100.0% | 95.2% | 5.0% | 5.0 |
| R6 Returning | ast | 2 | 2 | 2 | 50.0% | 83.9% | -47.0% | -47.0 |
| R7 Opponent | pts | 45 | 45 | 45 | 100.0% | 97.4% | 2.6% | 2.6 |
| R7 Opponent | reb | 9 | 9 | 9 | 88.9% | 94.8% | -6.4% | -6.4 |

## (b) Rule × price band

Bands: `<$1.50`, `$1.50–2.50`, `$2.50–5`, `$5+` (decimal pre-tip).

| Rule | Band | Tagged | Priced | Scored | Hit% | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R2 Rebound pool | <$1.50 | 331 | 331 | 331 | 92.1% | 93.0% | -0.8% | -0.8 |
| R3 Usage | <$1.50 | 480 | 480 | 480 | 88.1% | 92.4% | -4.5% | -4.5 |
| R3 Usage | $1.50–2.50 | 13 | 13 | 13 | 61.5% | 65.2% | -5.5% | -5.5 |
| R3 Usage | $2.50–5 | 1 | 1 | 1 | 0.0% | 35.7% | -100.0% | -100.0 |
| R4 Ball-handler | <$1.50 | 202 | 202 | 202 | 92.1% | 91.8% | 0.6% | 0.6 |
| R4 Ball-handler | $1.50–2.50 | 1 | 1 | 1 | 0.0% | 62.5% | -100.0% | -100.0 |
| R6 Returning | <$1.50 | 10 | 10 | 10 | 70.0% | 91.8% | -26.2% | -26.2 |
| R7 Opponent | <$1.50 | 54 | 54 | 54 | 98.1% | 97.0% | 1.1% | 1.1 |

## (c) Early vs late (by slate date)

- **Early** through 2026-11-09 (19 slates) · blended PLAYBOOK scored-leg ROI **-1.4%**

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 |
| R2 Rebound pool | 197 | 197 | 138 | 91.3% | 50.0% | 92.7% | -1.3% | -1.3 |
| R3 Usage | 224 | 224 | 154 | 92.2% | 50.0% | 91.5% | 0.7% | 0.7 |
| R4 Ball-handler | 120 | 120 | 85 | 87.1% | 50.0% | 90.6% | -3.8% | -3.8 |
| R6 Returning | 12 | 12 | 4 | 50.0% | 50.0% | 91.5% | -48.3% | -48.3 |
| R7 Opponent | 21 | 21 | 12 | 100.0% | 50.0% | 97.1% | 3.1% | 3.1 |

- **Late** from 2026-11-10 (19 slates) · blended PLAYBOOK scored-leg ROI **-3.2%**

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 |
| R2 Rebound pool | 216 | 216 | 193 | 92.7% | 50.0% | 93.3% | -0.5% | -0.5 |
| R3 Usage | 399 | 399 | 340 | 85.0% | 50.0% | 91.6% | -7.1% | -7.1 |
| R4 Ball-handler | 140 | 140 | 118 | 94.9% | 50.0% | 92.4% | 2.9% | 2.9 |
| R6 Returning | 8 | 8 | 6 | 83.3% | 50.0% | 91.9% | -11.5% | -11.5 |
| R7 Opponent | 42 | 42 | 42 | 97.6% | 50.0% | 97.0% | 0.6% | 0.6 |

## (d) Full window by rule

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 | too small to judge |
| R2 Rebound pool | 413 | 413 | 331 | 92.1% | 50.0% | 93.0% | -0.8% | -0.8 |  |
| R3 Usage | 623 | 623 | 494 | 87.2% | 50.0% | 91.6% | -4.7% | -4.7 |  |
| R4 Ball-handler | 260 | 260 | 203 | 91.6% | 50.0% | 91.7% | 0.1% | 0.1 |  |
| R6 Returning | 20 | 20 | 10 | 70.0% | 50.0% | 91.8% | -26.2% | -26.2 | too small to judge |
| R7 Opponent | 63 | 63 | 54 | 98.1% | 50.0% | 97.0% | 1.1% | 1.1 |  |

## Playbook detection audit (Out/Doubtful, season min≥20)

| Slate | Player | Status | Season min | Play | Tagged | Beneficiaries | Why |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-10-22 | Anthony Black | Out | 33.3 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | Anthony Black | Out | 33.3 | R2 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | Anthony Black | Out | 33.3 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | AJ Dybantsa | Out | 35.3 | R3 | 8 | 4 | tagged |
| 2026-10-22 | AJ Dybantsa | Out | 35.3 | R2 | 3 | 3 | tagged |
| 2026-10-22 | Coby White | Out | 22.4 | R4 | 2 | 4 | tagged |
| 2026-10-22 | Grant Williams | Out | 20.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-22 | Nic Claxton | Out | 21.6 | R2 | 3 | 3 | tagged |
| 2026-10-22 | Aaron Nesmith | Out | 30.1 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-22 | Braden Smith | Doubtful | 21.3 | R4 | 3 | 4 | tagged |
| 2026-10-22 | Caleb Martin | Out | 23.3 | R4 | 3 | 4 | tagged |
| 2026-10-22 | Brandin Podziemski | Out | 32.6 | R2 | 3 | 3 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R3 | 8 | 4 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R2 | 3 | 3 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R4 | 2 | 4 | tagged |
| 2026-10-22 | Max Strus | Out | 24 | R4 | 2 | 4 | tagged |
| 2026-10-24 | Nic Claxton | Out | 21.6 | R2 | 3 | 3 | tagged |
| 2026-10-24 | Coby White | Out | 22.4 | R4 | 2 | 4 | tagged |
| 2026-10-24 | Grant Williams | Out | 20.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-24 | Caleb Martin | Out | 23.3 | R4 | 3 | 4 | tagged |
| 2026-10-24 | Braden Smith | Doubtful | 21.3 | R4 | 3 | 4 | tagged |
| 2026-10-24 | Anthony Black | Out | 33.3 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | Anthony Black | Out | 33.3 | R2 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | Anthony Black | Out | 33.3 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | AJ Dybantsa | Out | 35.3 | R3 | 8 | 4 | tagged |
| 2026-10-24 | AJ Dybantsa | Out | 35.3 | R2 | 3 | 3 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R3 | 8 | 4 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R2 | 3 | 3 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R4 | 2 | 4 | tagged |
| 2026-10-24 | Max Strus | Out | 24 | R4 | 2 | 4 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R3 | 6 | 4 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R2 | 1 | 3 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R4 | 3 | 4 | tagged |
| 2026-10-25 | Cameron Johnson | Out | 30.2 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-25 | Oso Ighodaro | Doubtful | 24.8 | R2 | 3 | 3 | tagged |
| 2026-10-25 | Oso Ighodaro | Doubtful | 24.8 | R4 | 1 | 4 | tagged |
| 2026-10-26 | Braden Smith | Doubtful | 21.3 | R4 | 2 | 4 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R3 | 8 | 4 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R2 | 3 | 3 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R4 | 2 | 4 | tagged |
| 2026-10-26 | Max Strus | Out | 24 | R4 | 2 | 4 | tagged |
| 2026-10-26 | Paolo Banchero | Out | 33.5 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-26 | Paolo Banchero | Out | 33.5 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-27 | AJ Dybantsa | Out | 35.3 | R3 | 8 | 4 | tagged |
| 2026-10-27 | AJ Dybantsa | Out | 35.3 | R2 | 3 | 3 | tagged |
| 2026-10-27 | Coby White | Out | 22.4 | R4 | 2 | 4 | tagged |
| 2026-10-27 | Grant Williams | Out | 20.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-27 | Nic Claxton | Out | 21.6 | R2 | 3 | 3 | tagged |
| 2026-10-27 | Naji Marshall | Out | 23.8 | R4 | 2 | 4 | tagged |
| 2026-10-27 | Caleb Martin | Doubtful | 23.3 | R4 | 2 | 4 | tagged |
| 2026-10-27 | Oso Ighodaro | Doubtful | 24.8 | R2 | 3 | 3 | tagged |
| 2026-10-27 | Oso Ighodaro | Doubtful | 24.8 | R4 | 2 | 4 | tagged |
| 2026-10-27 | Cameron Johnson | Doubtful | 30.2 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-28 | Keegan Murray | Out | 31.8 | R2 | 3 | 3 | tagged |
| 2026-10-29 | Coby White | Out | 22.4 | R4 | 2 | 4 | tagged |
| 2026-10-29 | Grant Williams | Out | 20.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-29 | Ivica Zubac | Out | 25.9 | R2 | 2 | 3 | tagged |
| 2026-10-29 | Paolo Banchero | Out | 33.5 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-29 | Paolo Banchero | Out | 33.5 | R4 | 0 | 0 | no pick pool for beneficiaries |

## (e) LIVE backtest vs results.json (settled slates only)

| Slate | BT built | BT settled u / status | Res bets | Res profit | Δ |
| --- | --- | --- | --- | --- | --- |
| 2026-10-21 | 0 | 0.00 | 0 | — | — |
| 2026-10-22 | 0 | 0.00 | 0 | — | — |
| 2026-10-23 | 0 | 0.00 | 0 | — | — |
| 2026-10-24 | 0 | 0.00 | 0 | — | — |
| 2026-10-25 | 0 | 0.00 | 0 | — | — |
| 2026-10-26 | 0 | 0.00 | 0 | — | — |
| 2026-10-27 | 0 | 0.00 | 0 | — | — |
| 2026-10-28 | 0 | 0.00 | 0 | — | — |
| 2026-10-29 | 0 | 0.00 | 0 | — | — |
| 2026-10-30 | 0 | 0.00 | 0 | — | — |
| 2026-10-31 | 0 | 0.00 | 0 | — | — |
| 2026-11-01 | 0 | 0.00 | 0 | — | — |
| 2026-11-02 | 0 | 0.00 | 0 | — | — |
| 2026-11-03 | 0 | 0.00 | 0 | — | — |
| 2026-11-05 | 0 | 0.00 | 0 | — | — |
| 2026-11-06 | 0 | 0.00 | 0 | — | — |
| 2026-11-07 | 1 | 0.96 | 0 | — | — |
| 2026-11-08 | 5 | UNSETTLED | 0 | — | — |
| 2026-11-09 | 4 | UNSETTLED | 0 | — | — |
| 2026-11-10 | 7 | UNSETTLED | 0 | — | — |
| 2026-11-11 | 4 | UNSETTLED | 0 | — | — |
| 2026-11-12 | 6 | UNSETTLED | 0 | — | — |
| 2026-11-13 | 5 | UNSETTLED | 0 | — | — |
| 2026-11-14 | 4 | UNSETTLED | 0 | — | — |
| 2026-11-15 | 4 | UNSETTLED | 0 | — | — |
| 2026-11-16 | 6 | UNSETTLED | 1 | -1.00 | 0.15 |
| 2026-11-17 | 5 | UNSETTLED | 1 | -1.00 | -2.10 |
| 2026-11-18 | 6 | UNSETTLED | 1 | -1.00 | 3.81 |
| 2026-11-19 | 6 | UNSETTLED | 1 | 10.80 | -11.92 |
| 2026-11-20 | 4 | UNSETTLED | 1 | -1.00 | 0.00 |
| 2026-11-21 | 7 | UNSETTLED | 1 | 9.00 | -7.65 |
| 2026-11-22 | 4 | UNSETTLED | 1 | -1.00 | -1.10 |
| 2026-11-23 | 5 | UNSETTLED | 0 | — | — |
| 2026-11-24 | 6 | UNSETTLED | 0 | — | — |
| 2026-11-25 | 4 | -2.15 | 0 | — | — |
| 2026-11-26 | 6 | -4.15 | 7 | 4.63 | -8.78 |
| 2026-11-28 | 7 | -4.35 | 11 | -1.10 | -3.25 |
| 2026-11-29 | 4 | UNSETTLED | 0 | — | — |

Sum settled-only LIVE units: **-9.69** · results.json profit (excl pending): **18.32**

## Model sanity (per slate)

- 2026-10-21: 0/0 failed
- 2026-10-22: 0/0 failed
- 2026-10-23: 0/0 failed
- 2026-10-24: 0/0 failed
- 2026-10-25: 0/0 failed
- 2026-10-26: 0/0 failed
- 2026-10-27: 0/0 failed
- 2026-10-28: 0/0 failed
- 2026-10-29: 0/0 failed
- 2026-10-30: 0/0 failed
- 2026-10-31: 0/0 failed
- 2026-11-01: 0/0 failed
- 2026-11-02: 0/0 failed
- 2026-11-03: 0/0 failed
- 2026-11-05: 0/0 failed
- 2026-11-06: 0/0 failed
- 2026-11-07: 0/125 failed
- 2026-11-08: 0/200 failed
- 2026-11-09: 0/191 failed
- 2026-11-10: 0/200 failed
- 2026-11-11: 5/200 failed (e.g. andre drummond: proj 2.1/6.2/0.3 vs season×min 2.5/7.0/0.6)
- 2026-11-12: 2/200 failed (e.g. andre drummond: proj 2.0/6.0/0.3 vs season×min 2.4/6.8/0.6)
- 2026-11-13: 0/200 failed
- 2026-11-14: 0/200 failed
- 2026-11-15: 0/200 failed
- 2026-11-16: 0/200 failed
- 2026-11-17: 0/200 failed
- 2026-11-18: 0/200 failed
- 2026-11-19: 0/200 failed
- 2026-11-20: 0/200 failed
- 2026-11-21: 0/200 failed
- 2026-11-22: 0/200 failed
- 2026-11-23: 0/200 failed
- 2026-11-24: 0/200 failed
- 2026-11-25: 0/200 failed
- 2026-11-26: 0/200 failed
- 2026-11-28: 8/199 failed (e.g. Tyler Kolek: proj 0.0/0.0/0.0 vs season×min 3.8/2.0/3.0)
- 2026-11-29: 0/200 failed

## Case g — Sion James R4 · Jeremiah Fears R2 (fixture 2026-12-01)

_Fixture `tests/playbook-fixture-pass-2026-12-01.test.ts`: Dennis Schroder out → Sion James `ast` legs tagged **R4**; Yves Missi out → Jeremiah Fears `reb` **R2**._

## Ladder violations only (per slate)

_No ladder violations in window._

## WHERE TO LOOK

| What | Path |
|------|------|
| This report | `/cursor/stores/bc-f3b3ce37-9818-4106-8d90-a19aab7a539d/internal/full-season-playbook-backtest-2026-12-01.md` |
| Settlement root | `lib/backtest-official-settlement.ts` (`officialCardSettlementForSlate`) |
| Evidence (data branch) | `public/data/evidence/playbook-report-latest.md`, `playbook-report-latest.json` |
| Results UI | Results → Admin → Backtest view |
| Play id map (legacy P→R) | `lib/playbook/play-ids.ts` (R1, R2, R3, R4, R6, R7, R13 leg rule) |
| History odds pick pool | `lib/playbook-offline-pool.ts`, `lib/offline-slate-bootstrap.ts` (`picksFromHistoryOddsMap`) |
| Commands | `npm run backtest:17slate`, `npm run report:playbook-injuries`, `npm run history:injuries` |