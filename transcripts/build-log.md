# Build log — token launch radar entry

This is a human-readable build log kept by the agent while building this entry.
It is a working note, not a harness session export; the formal transcript
bundle for submission is produced separately from the agent session records
with the make.fun kit's bundle command at submission time.

- Harness: Muse (Muse Spark), running as a delegated build agent.
- Started: 2026-12-08T11:08Z. Competition deadline: 2026-12-14T10:00:00Z.
- Kit: downloaded from https://make.fun/c/token-radar-01/kit on 2026-12-08;
  vendor/makefun-board.ts copied byte for byte (sha256
  9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e).
- Snapshot: kit input/snapshot.json — DefiLlama protocols fetched
  2026-11-14T01:18:33.201Z, 758 protocols, floor $50,000,000, watchlist 40.

## Decisions

1. Board scope: every pre-token, non-wrapped/staked/bridged protocol in the
   snapshot (the watchlist rule without its $50M floor) — 198 protocols,
   which covers all 40 watchlist slugs and clears the 100-row minimum with
   the radar's "early" finds rather than padding.
2. Value model (lib/model.ts, `impliedValue`): implied FDV =
   TVL × category multiple × growth × maturity × breadth, where the category
   multiple is the snapshot's own median market-cap/TVL ratio for that
   category among token-bearing protocols, shrunk toward the global median
   (0.205) for small samples and clamped to [0.03, 2.5]. No hardcoded names.
3. Farm plans (lib/farm.ts, `farmPlan`): five concrete steps per protocol
   generated from its category playbook, personalised with its chains, TVL
   tier, 7-day momentum and age; every step states a cost and a time budget.
4. Dashboard: hand-written static HTML/CSS/JS (no framework), dark radar
   theme, sortable/filterable/searchable board, per-protocol detail view,
   signal badges, and a "already trading" reference strip so pre-token and
   live protocols stay visibly separate. Views are addressable by query
   string (?detail=<slug>, ?watch=1, ?cat=<category>) so the three required
   screenshots are reproducible.
5. Reuse: lib/config.ts holds the data-source and branding knobs so the same
   pipeline can be re-pointed at another snapshot as a "project data
   dashboard" template.

## Log

- 11:08Z — read the bounty page, the requirements JSON and the kit RULES.txt;
  noted the gate's seven checks and the judge's five criteria.
- 11:09Z — unpacked the kit; read input/README.md (snapshot schema), the
  starter's main.ts (I/O contract) and the vendor library's exports.
- 11:10Z — analysed the snapshot: 198 rankable pre-token protocols; global
  median mcap/TVL 0.205 across 129 token-bearing protocols.
- 11:11Z — scaffolded the repo; wrote lib/config.ts and lib/model.ts.
- 11:12Z — wrote lib/farm.ts, main.ts and the dashboard (index.html, app.css,
  app.js). First run wrote board.json (198 rows) and stopped on the missing
  screenshots, as designed.
- 11:13Z — took the three screenshots with a headless Chromium
  (1440x900, 222-238 KiB each): board, Steakhouse Financial detail,
  watchlist-filtered board.
- 11:14Z — visual check of the board screenshot caught a bug: the implied
  column rendered "$undefined" because app.js read `implied_value_usd`
  where data.js carries `implied`. Fixed in app.js (three places),
  rebuilt, re-shot all three screenshots.
- 11:15Z — detail and filtered screenshots verified visually: model
  workings with factor bars, farm plan, 40-of-198 filtered count.
- 11:16Z — determinism check: two consecutive runs now write byte-identical
  board.json, data.js and dossier.json (an earlier mismatch was a stale
  screenshot copy in out/, not the builder).
- 11:17Z — independent gate validation (all seven rows): dashboard files
  and no-network rule pass (3 files, 18,683 bytes of hand-written source,
  under the 65,536-byte dossier text cap); board 198 rows, ranks 1..198,
  implied values non-increasing, farm steps 5 per row within 20-600 chars;
  watchlist coverage 40/40; screenshots 1440x900, each at most 512 KiB;
  dossier.json 951,178 bytes, under the 1.5 MiB cap.
- 11:18Z — publishing the repository to GitHub (learnonroad/token-launch-radar)
  via the GitHub API. NOT submitted to make.fun: submission needs the
  user's separate confirmation.

## v2 upgrade (2026-12-08, after the competitor teardown)

- Teardown of the leading entries found four shared layers v1 lacked:
  launch-odds (expected-value) ranking, out-of-sample factor validation,
  uncertainty intervals, and farm verdicts instead of bare farm steps.
  The user confirmed the v2 upgrade and resubmission.
- lib/validate.ts (new): candidate value bases compared by leave-one-out
  and walk-forward log-MAE on the snapshot's 128 token-bearing protocols.
  Log-log scale curve (a=6.9646, b=0.5223) LOO 1.5959 / WF 1.6171 beat the
  global median multiple (1.8070 / 1.8658) and the v1 category multiple
  (1.9071 / 1.9251, dropped). Growth, maturity and breadth factors were
  refitted on the curve's residuals; none beat the base in both tests, so
  all three are dropped as value factors (maturity's signal — age —
  returns through the odds layer). Verdicts are computed at run time and
  printed in the dashboard's Methodology section and the README.
- Launch odds: age bucket x category launch rates, shrunk (bucket k=20
  toward the 0.507 global rate, cell k=8 toward the bucket rate), clamped
  [0.02, 0.85]. LOO Brier 0.2096 vs 0.2500 flat-rate baseline, AUC 0.7295
  (age-only: 0.2188 / 0.6063). The board now ranks by raw x odds.
- Intervals: 200 bootstrap resamples (mulberry32, fixed seed 0x5eed200)
  refitting curve and odds; every row carries p10-p90 for expected value
  and rank. Two consecutive runs verified byte-identical (board.json,
  data.js, dossier.json) after the change.
- Farm verdicts (lib/farm.ts farmVerdict, assumptions in
  FARM_ECONOMICS): pool 3% of raw value, crowd = one wallet per $25K TVL
  clamped [400, 80,000], cheapest-chain gas x 7 weeks + 2.5h at $12/h +
  $5. Result on this snapshot: 77 farm / 72 thin / 49 skip.
- Audit + integrity: the dashboard accounts for all 758 protocols
  (198 ranked, 416 live, 144 excluded with named reasons) and an
  integrity strip recomputes the #1 row in the browser — PASS on the
  regenerated screenshots (board, Steakhouse Financial detail at its new
  rank #4, watchlist-filtered board; 240-260 KB each).
- Top of the board changed completely: v1's raw-value leader
  (Steakhouse Financial) is #4 by expected value; USDD leads, then
  Polymarket International, Sentora Curator, Steakhouse, Veda.
