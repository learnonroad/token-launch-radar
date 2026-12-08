# Launch Radar — a token launch radar for make.fun's token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/learnonroad/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/learnonroad/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)


A program plus a static dashboard that reads a sealed DefiLlama snapshot of
758 protocols, finds the ones that still record no token (and are not a
wrapped, staked or bridged product of one that trades), ranks them by an
expected launch value derived only from the snapshot's own figures, and gives
every ranked protocol a concrete farm plan and a priced farm verdict.

**The model (v2)** — `expected value = raw implied value x launch odds`:

- *Raw implied value* — a log-log scale curve fitted on the snapshot's 128
  token-bearing protocols: `log(mcap) = 6.9646 + 0.5223 x log(TVL)`.
- *Launch odds* — the snapshot's own launch rates by age bucket x category,
  shrunk toward the bucket and global rates. Leave-one-out validated:
  Brier 0.2096 against 0.2500 for the flat base rate, AUC 0.7295
  (age alone: Brier 0.2188, AUC 0.6063), over the 645 dated protocols.
- *Ranges, not points* — every row carries p10-p90 ranges for its value and
  its rank from 200 bootstrap refits of the curve and the odds, using a
  fixed-seed PRNG so the program stays byte-for-byte deterministic.
- *Farm verdicts* — each plan is priced under stated assumptions (a reward
  pool of 3% of raw value reaching early users, one competing wallet per
  $25K of TVL clamped to [400, 80,000], cheapest-chain gas for 7 weeks,
  2.5 hours of hands-on time at $12/h): 77 farm, 72 thin, 49 skip. The
  crowded giants mostly skip — that is the honest answer, and the dashboard
  shows the arithmetic per protocol.

**What v2 threw out, and why.** The v1 model (TVL x category multiple x
growth x maturity x breadth) was put through leave-one-out and walk-forward
validation against the scale curve — mean absolute error in log market cap,
fitted on part of the token-bearing protocols, scored on the rest:

| Component | LOO MAE | Walk-forward MAE | Reference | Verdict |
|---|---|---|---|---|
| Log-log scale curve | 1.5959 | 1.6171 | global multiple 1.8070 / 1.8658 | kept as the value base |
| Category median multiple (v1 base) | 1.9071 | 1.9251 | global multiple 1.8070 / 1.8658 | dropped — worse than one global median |
| Growth factor | 1.6045 | 1.6173 | scale curve 1.5959 / 1.6171 | dropped — no out-of-sample gain |
| Maturity factor | 1.6007 | 1.6172 | scale curve 1.5959 / 1.6171 | dropped as a value factor — age returns through the odds layer, where it validates |
| Breadth factor | 1.6007 | 1.6438 | scale curve 1.5959 / 1.6171 | dropped — no out-of-sample gain |

The full verdict table is computed at run time (`validateValueModels` in
`lib/validate.ts`), printed on the dashboard's Methodology section, and
re-derives itself on any other snapshot. Nothing is hardcoded by name.

The board holds all 198 rankable pre-token protocols in the snapshot —
the whole 40-protocol watchlist plus 158 early finds below its $50M floor.
Protocols whose token already trades are never ranked; the top 24 of them
appear on the page only as a reference strip. An audit section on the
dashboard accounts for all 758 protocols: 198 ranked, 416 already live,
and 144 excluded, each named with its reason.

## Run it

Needs Node.js 22.18 or later (the program is TypeScript the runtime strips
natively; standard library only, nothing to install).

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

This writes `out/board.json` (the ranked board), `out/data.js` (the
dashboard's data), `out/dashboard/` and `out/screenshots/` (copied from this
repository), and `out/dossier.json` (built with `buildDossier` from
`vendor/makefun-board.ts`, the kit's library, vendored byte for byte).
The program is deterministic: two runs over the same snapshot write the
same bytes. It also self-checks the board against the gate's shape
(`boardIssue` in `lib/model.ts`) and refuses to write a board that would
fail it.

Open `out/dashboard/index.html` in a browser to use the radar: the board is
sortable and filterable (search, category, chain, watchlist-only, surging),
every row opens a detail view with the model's workings, its bootstrap
range and its farm verdict's arithmetic, and an integrity strip at the top
recomputes the #1 row from the fitted constants in the page's own data and
reports PASS/FAIL live. Views are addressable — `?detail=<slug>`,
`?watch=1`, `?cat=<category>` — which is how the three screenshots in
`screenshots/` were taken.

## Layout

- `main.ts` — the entry program: snapshot in, board + dashboard + dossier out.
- `lib/config.ts` — the template knobs: data source, board size, branding,
  and the model's structural constants (odds shrinkage, the validation
  margin, the bootstrap design, the farm economics).
- `lib/model.ts` — parsing, the pre-token rule, board building (expected
  value ranking, audit), and the gate-shaped self-check.
- `lib/validate.ts` — the evidence layer: the candidate value bases and
  the factor verdict table (leave-one-out + walk-forward), the launch-odds
  model and its validation, and the fixed-seed bootstrap intervals.
- `lib/farm.ts` — `farmPlan`: five concrete steps per protocol, generated
  from its category playbook and personalised with its chains, TVL,
  momentum and age; every step states a cost and a time budget. Plus
  `farmVerdict`: the per-row net-value judgement under the stated
  assumptions in `lib/config.ts`.
- `vendor/makefun-board.ts` — the make.fun kit's dossier library, unmodified.
- `dashboard/` — the static page (index.html, app.css, app.js); renders with
  no network and names no network address.
- `screenshots/` — the board, a protocol's detail view, and a filtered view.
- `transcripts/` — the build log of the sessions that wrote this entry.

## Reuse

The pipeline is a small "project data dashboard" template: point
`CONFIG.snapshotPath` (lib/config.ts) at another snapshot export with the
same schema, adjust the branding, and the same program rebuilds the board,
the page and the dossier for a new dataset.

## License

MIT — see LICENSE.md.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
