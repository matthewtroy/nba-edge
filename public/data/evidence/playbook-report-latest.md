---
cursor:
  subagentId: "bc-8947a4a1-490d-5675-aacd-9090fa4c3a5a"
---

# Full-season playbook backtest (Oct 21 – Nov 29, PIT)

**Written:** 2026-12-01T11:33:13.442Z

**Slates:** 2026-10-21, 2026-10-22, 2026-10-23, 2026-10-24, 2026-10-25, 2026-10-26, 2026-10-27, 2026-10-28, 2026-10-29, 2026-10-30, 2026-10-31, 2026-11-01, 2026-11-02, 2026-11-03, 2026-11-05, 2026-11-06, 2026-11-07, 2026-11-08, 2026-11-09, 2026-11-10, 2026-11-11, 2026-11-12, 2026-11-13, 2026-11-14, 2026-11-15, 2026-11-16, 2026-11-17, 2026-11-18, 2026-11-19, 2026-11-20, 2026-11-21, 2026-11-22, 2026-11-23, 2026-11-24, 2026-11-25, 2026-11-26, 2026-11-28, 2026-11-29

## Per-slate PLAYBOOK coverage (offline history-odds pool)

Situations = `detectPlaybookSituations` on PIT injuries + history pick pool (`playbook-offline-pool`). **Scored** = first-rung legs only (shortest line per player-stat-situation with pre-tip AU exact-line **≥$1.50**).

**No $1.50+ rung (groups):** 2 across window.

### No $1.50+ rung — sample diagnostics (up to 10)

| Slate | Player | Stat | Rule | Reason | Detail |
| --- | --- | --- | --- | --- | --- |
| 2026-10-25 | lebron james | reb | R2 | truly_no_rung | 1 odds rungs; best pre-tip $1.03 |
| 2026-11-13 | lebron james | reb | R2 | truly_no_rung | 1 odds rungs; best pre-tip $1.03 |

| Slate | Situations | Tagged | Priced | Scored (1st rung) | No $1.50+ grp |
| --- | --- | --- | --- | --- | --- |
| 2026-10-21 | 6 | 72 | 72 | 0 | 0 |
| 2026-10-22 | 17 | 505 | 505 | 25 | 0 |
| 2026-10-23 | 2 | 63 | 63 | 0 | 0 |
| 2026-10-24 | 23 | 637 | 637 | 27 | 0 |
| 2026-10-25 | 4 | 92 | 92 | 5 | 1 |
| 2026-10-26 | 12 | 243 | 243 | 2 | 0 |
| 2026-10-27 | 12 | 322 | 322 | 9 | 0 |
| 2026-10-28 | 5 | 69 | 69 | 4 | 0 |
| 2026-10-29 | 35 | 908 | 908 | 43 | 0 |
| 2026-10-30 | 2 | 46 | 46 | 3 | 0 |
| 2026-10-31 | 31 | 801 | 801 | 40 | 0 |
| 2026-11-01 | 8 | 182 | 182 | 5 | 0 |
| 2026-11-02 | 25 | 604 | 604 | 32 | 0 |
| 2026-11-03 | 20 | 458 | 458 | 38 | 0 |
| 2026-11-05 | 31 | 943 | 943 | 71 | 0 |
| 2026-11-06 | 6 | 24 | 24 | 3 | 0 |
| 2026-11-07 | 15 | 497 | 497 | 35 | 0 |
| 2026-11-08 | 18 | 354 | 354 | 18 | 0 |
| 2026-11-09 | 13 | 416 | 416 | 29 | 0 |
| 2026-11-10 | 9 | 458 | 458 | 31 | 0 |
| 2026-11-11 | 17 | 274 | 274 | 24 | 0 |
| 2026-11-12 | 16 | 403 | 403 | 33 | 0 |
| 2026-11-13 | 6 | 277 | 277 | 19 | 1 |
| 2026-11-14 | 29 | 685 | 685 | 55 | 0 |
| 2026-11-15 | 4 | 154 | 154 | 9 | 0 |
| 2026-11-16 | 31 | 859 | 859 | 14 | 0 |
| 2026-11-17 | 19 | 675 | 675 | 51 | 0 |
| 2026-11-18 | 13 | 264 | 264 | 18 | 0 |
| 2026-11-19 | 30 | 905 | 905 | 69 | 0 |
| 2026-11-20 | 9 | 136 | 136 | 9 | 0 |
| 2026-11-21 | 30 | 948 | 948 | 71 | 0 |
| 2026-11-22 | 21 | 497 | 497 | 23 | 0 |
| 2026-11-23 | 15 | 558 | 558 | 40 | 0 |
| 2026-11-24 | 18 | 633 | 633 | 47 | 0 |
| 2026-11-25 | 5 | 91 | 91 | 7 | 0 |
| 2026-11-26 | 29 | 788 | 788 | 54 | 0 |
| 2026-11-28 | 27 | 1066 | 1066 | 81 | 0 |
| 2026-11-29 | 22 | 449 | 449 | 28 | 0 |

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
| 2026-11-29 | 4 | 4 | 0 | SETTLED | -4.00 |  |

**Totals:** built **110** · settled **89** · unsettled **21** · P&L (settled only) **-35.15u**

## (b) Three arms — official bets / units / value ROI

| Arm | Official built | Settled | Unsettled | Settled u | Tagged priced legs | Hit% | ROI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| LIVE | 110 | 89 | 21 | -35.15 | 2721 | 24.9% | -16.6% |
| EXPERIMENTAL | 17 | 15 | 2 | -4.29 | 5188 | 27.8% | -16.0% |
| PLAYBOOK | 1 | 1 | 0 | -1.00 | 8584 | 40.6% | -18.2% |

**playbookCardAdmin:** false — PLAYBOOK all-picks vs baseline Δ -3.8pp below LIVE 3.9pp (gate held off)

## PLAYBOOK scoring — rung rule

Pre-tip AU **exact-line** prices from `public/data/history/<slate>/odds.json` (`exactLinePreTipPrice`). Only rungs **≥$1.50**. **First-rung** = shortest qualifying line per player-stat-situation (headline views). **All-rungs** = every qualifying rung (price-band table; overlapping legs).

## (a) Rule × stat (pts, reb, ast, 3pm) — first rung

| Rule | Stat | Tagged | Priced | Scored | Hit% | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R2 Rebound pool | reb | 4043 | 4043 | 326 | 61.0% | 59.3% | 3.0% | 3.0 |
| R3 Usage | pts | 7496 | 7496 | 246 | 61.4% | 63.8% | -3.7% | -3.7 |
| R3 Usage | 3pm | 1837 | 1837 | 247 | 52.6% | 52.8% | 0.8% | 0.8 |
| R4 Ball-handler | ast | 2282 | 2282 | 196 | 55.6% | 58.0% | -2.9% | -2.9 |
| R6 Returning | pts | 536 | 536 | 13 | 61.5% | 63.6% | -3.0% | -3.0 |
| R6 Returning | reb | 155 | 155 | 8 | 37.5% | 58.9% | -35.8% | -35.8 |
| R7 Opponent | pts | 923 | 923 | 30 | 80.0% | 64.6% | 24.2% | 24.2 |
| R7 Opponent | reb | 84 | 84 | 6 | 100.0% | 61.0% | 65.0% | 65.0 |

## (b) Rule × price band — all $1.50+ rungs (overlapping legs)

Bands: `$1.50–2.00`, `$2.00–3.00`, `$3.00–5.00`, `$5.00+` (decimal pre-tip).

| Rule | Band | Tagged | Priced | Scored | Hit% | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R2 Rebound pool | $1.50–2.00 | 365 | 365 | 365 | 59.5% | 58.9% | 0.9% | 0.9 |
| R2 Rebound pool | $2.00–3.00 | 412 | 412 | 412 | 40.8% | 41.8% | -1.9% | -1.9 |
| R2 Rebound pool | $3.00–5.00 | 400 | 400 | 400 | 28.0% | 26.6% | 7.3% | 7.3 |
| R2 Rebound pool | $5.00+ | 1107 | 1107 | 1107 | 8.5% | 11.6% | -34.3% | -34.3 |
| R3 Usage | $1.50–2.00 | 838 | 838 | 838 | 56.8% | 58.7% | -3.0% | -3.0 |
| R3 Usage | $2.00–3.00 | 922 | 922 | 922 | 40.6% | 41.7% | -2.7% | -2.7 |
| R3 Usage | $3.00–5.00 | 902 | 902 | 902 | 24.7% | 26.7% | -7.6% | -7.6 |
| R3 Usage | $5.00+ | 2437 | 2437 | 2437 | 7.1% | 10.8% | -39.3% | -39.3 |
| R4 Ball-handler | $1.50–2.00 | 190 | 190 | 190 | 55.8% | 58.6% | -4.0% | -4.0 |
| R4 Ball-handler | $2.00–3.00 | 217 | 217 | 217 | 40.6% | 41.3% | -0.2% | -0.2 |
| R4 Ball-handler | $3.00–5.00 | 207 | 207 | 207 | 27.5% | 26.3% | 5.7% | 5.7 |
| R4 Ball-handler | $5.00+ | 683 | 683 | 683 | 7.5% | 10.8% | -36.6% | -36.6 |
| R6 Returning | $1.50–2.00 | 43 | 43 | 43 | 55.8% | 59.0% | -5.3% | -5.3 |
| R6 Returning | $2.00–3.00 | 49 | 49 | 49 | 42.9% | 41.9% | 4.4% | 4.4 |
| R6 Returning | $3.00–5.00 | 46 | 46 | 46 | 37.0% | 27.0% | 40.4% | 40.4 |
| R6 Returning | $5.00+ | 119 | 119 | 119 | 19.3% | 11.5% | 53.2% | 53.2 |
| R7 Opponent | $1.50–2.00 | 105 | 105 | 105 | 75.2% | 58.7% | 28.5% | 28.5 |
| R7 Opponent | $2.00–3.00 | 102 | 102 | 102 | 61.8% | 41.4% | 50.3% | 50.3 |
| R7 Opponent | $3.00–5.00 | 103 | 103 | 103 | 41.7% | 26.6% | 55.8% | 55.8 |
| R7 Opponent | $5.00+ | 230 | 230 | 230 | 19.1% | 11.7% | 65.6% | 65.6 |

## (c) Early vs late (by slate date) — first rung

- **Early** through 2026-11-09 (19 slates) · blended PLAYBOOK scored-leg ROI **5.4%**

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 |
| R2 Rebound pool | 1961 | 1961 | 137 | 60.6% | 50.0% | 59.1% | 2.6% | 2.6 |
| R3 Usage | 3371 | 3371 | 154 | 64.9% | 50.0% | 58.1% | 12.0% | 12.0 |
| R4 Ball-handler | 1038 | 1038 | 78 | 53.8% | 50.0% | 57.9% | -6.1% | -6.1 |
| R6 Returning | 444 | 444 | 10 | 60.0% | 50.0% | 61.9% | -2.5% | -2.5 |
| R7 Opponent | 422 | 422 | 10 | 90.0% | 50.0% | 65.0% | 38.5% | 38.5 |

- **Late** from 2026-11-10 (19 slates) · blended PLAYBOOK scored-leg ROI **-2.3%**

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 |
| R2 Rebound pool | 2082 | 2082 | 189 | 61.4% | 50.0% | 59.3% | 3.3% | 3.3 |
| R3 Usage | 5962 | 5962 | 339 | 53.4% | 50.0% | 58.4% | -7.5% | -7.5 |
| R4 Ball-handler | 1244 | 1244 | 118 | 56.8% | 50.0% | 58.1% | -0.8% | -0.8 |
| R6 Returning | 247 | 247 | 11 | 45.5% | 50.0% | 61.8% | -27.3% | -27.3 |
| R7 Opponent | 585 | 585 | 26 | 80.8% | 50.0% | 63.6% | 28.2% | 28.2 |

## (d) Full window by rule — first rung

| Rule | Tagged | Priced | Scored | Hit% | Avg p | Implied | ROI | Δ pp | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1 Starter replaced | 0 | 0 | 0 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0 | too small to judge |
| R2 Rebound pool | 4043 | 4043 | 326 | 61.0% | 50.0% | 59.3% | 3.0% | 3.0 |  |
| R3 Usage | 9333 | 9333 | 493 | 57.0% | 50.0% | 58.3% | -1.4% | -1.4 |  |
| R4 Ball-handler | 2282 | 2282 | 196 | 55.6% | 50.0% | 58.0% | -2.9% | -2.9 |  |
| R6 Returning | 691 | 691 | 21 | 52.4% | 50.0% | 61.8% | -15.5% | -15.5 | too small to judge |
| R7 Opponent | 1007 | 1007 | 36 | 83.3% | 50.0% | 64.0% | 31.0% | 31.0 |  |

## Playbook detection audit (Out/Doubtful, season min≥20)

| Slate | Player | Status | Season min | Play | Tagged | Beneficiaries | Why |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-10-22 | Anthony Black | Out | 33.3 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | Anthony Black | Out | 33.3 | R2 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | Anthony Black | Out | 33.3 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-22 | AJ Dybantsa | Out | 35.1 | R3 | 133 | 4 | tagged |
| 2026-10-22 | AJ Dybantsa | Out | 35.1 | R2 | 35 | 3 | tagged |
| 2026-10-22 | Coby White | Out | 23.1 | R4 | 18 | 4 | tagged |
| 2026-10-22 | Grant Williams | Out | 21 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-22 | Nic Claxton | Out | 21.6 | R2 | 32 | 3 | tagged |
| 2026-10-22 | Aaron Nesmith | Out | 30.1 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-22 | Braden Smith | Doubtful | 21.3 | R4 | 27 | 4 | tagged |
| 2026-10-22 | Caleb Martin | Out | 23.3 | R4 | 28 | 4 | tagged |
| 2026-10-22 | Brandin Podziemski | Out | 32.6 | R2 | 26 | 3 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R3 | 128 | 4 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R2 | 29 | 3 | tagged |
| 2026-10-22 | Brandon Ingram | Out | 28.8 | R4 | 21 | 4 | tagged |
| 2026-10-22 | Max Strus | Out | 24 | R4 | 21 | 4 | tagged |
| 2026-10-23 | Julian Strawther | Out | 20 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-24 | Nic Claxton | Out | 21.6 | R2 | 33 | 3 | tagged |
| 2026-10-24 | Coby White | Out | 23.1 | R4 | 19 | 4 | tagged |
| 2026-10-24 | Grant Williams | Out | 21 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-24 | Caleb Martin | Out | 23.3 | R4 | 30 | 4 | tagged |
| 2026-10-24 | Braden Smith | Doubtful | 21.3 | R4 | 26 | 4 | tagged |
| 2026-10-24 | Anthony Black | Out | 33.3 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | Anthony Black | Out | 33.3 | R2 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | Anthony Black | Out | 33.3 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-24 | AJ Dybantsa | Out | 35.1 | R3 | 130 | 4 | tagged |
| 2026-10-24 | AJ Dybantsa | Out | 35.1 | R2 | 35 | 3 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R3 | 126 | 4 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R2 | 29 | 3 | tagged |
| 2026-10-24 | Brandon Ingram | Out | 28.8 | R4 | 21 | 4 | tagged |
| 2026-10-24 | Max Strus | Out | 24 | R4 | 21 | 4 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R3 | 88 | 4 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R2 | 12 | 3 | tagged |
| 2026-10-24 | Cedric Coward | Doubtful | 29 | R4 | 30 | 4 | tagged |
| 2026-10-25 | Cameron Johnson | Out | 30.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-25 | Julian Strawther | Out | 20 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-25 | Oso Ighodaro | Doubtful | 24.8 | R2 | 29 | 3 | tagged |
| 2026-10-25 | Oso Ighodaro | Doubtful | 24.8 | R4 | 10 | 4 | tagged |
| 2026-10-26 | Braden Smith | Doubtful | 21.3 | R4 | 22 | 4 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R3 | 120 | 4 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R2 | 29 | 3 | tagged |
| 2026-10-26 | Brandon Ingram | Out | 28.8 | R4 | 20 | 4 | tagged |
| 2026-10-26 | Max Strus | Out | 24 | R4 | 20 | 4 | tagged |
| 2026-10-26 | Paolo Banchero | Out | 33.5 | R3 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-26 | Paolo Banchero | Out | 33.5 | R4 | 0 | 0 | no pick pool for beneficiaries |
| 2026-10-27 | AJ Dybantsa | Out | 35.1 | R3 | 126 | 4 | tagged |
| 2026-10-27 | AJ Dybantsa | Out | 35.1 | R2 | 34 | 3 | tagged |
| 2026-10-27 | Coby White | Out | 23.1 | R4 | 20 | 4 | tagged |
| 2026-10-27 | Grant Williams | Out | 21 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-27 | Nic Claxton | Out | 21.6 | R2 | 33 | 3 | tagged |
| 2026-10-27 | Naji Marshall | Out | 23.6 | R4 | 20 | 4 | tagged |
| 2026-10-27 | Caleb Martin | Doubtful | 23.3 | R4 | 20 | 4 | tagged |
| 2026-10-27 | Oso Ighodaro | Doubtful | 24.8 | R2 | 26 | 3 | tagged |
| 2026-10-27 | Oso Ighodaro | Doubtful | 24.8 | R4 | 17 | 4 | tagged |
| 2026-10-27 | Cameron Johnson | Doubtful | 30.6 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-27 | Julian Strawther | Out | 20 | R3 | 0 | 0 | no situation detected (thresholds not met) |
| 2026-10-28 | Keegan Murray | Out | 32 | R2 | 34 | 3 | tagged |
| 2026-10-29 | Coby White | Out | 23.1 | R4 | 18 | 4 | tagged |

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
| 2026-11-16 | 6 | UNSETTLED | 0 | — | — |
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
| 2026-11-29 | 4 | -4.00 | 0 | — | — |

Sum settled-only LIVE units: **-13.69** · results.json profit (excl pending): **19.32**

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
| Rung selection ($1.50+) | `lib/playbook/rung-selection.ts` |
| History odds pick pool | `lib/playbook-offline-pool.ts`, `lib/offline-slate-bootstrap.ts` (`picksFromHistoryOddsMap`) |
| Commands | `npm run backtest:17slate`, `npm run report:playbook-injuries`, `npm run history:injuries` |