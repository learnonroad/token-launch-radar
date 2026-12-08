# Launch Radar — a token launch radar for make.fun's token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/learnonroad/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/learnonroad/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)


A program plus a static dashboard that reads a sealed DefiLlama snapshot of
758 protocols, finds the ones that still record no token (and are not a
wrapped, staked or bridged product of one that trades), ranks them by an
implied launch value derived only from the snapshot's own figures, and gives
every ranked protocol a concrete farm plan.

**The model** (`impliedValue` in `lib/model.ts`):

```
implied = TVL x category multiple x growth x maturity x breadth
```

- *Category multiple* — the median market-cap/TVL ratio of the snapshot's
  token-bearing protocols in the same category, shrunk toward the global
  median (0.205) when a category has few samples, clamped to [0.03, 2.5].
  Measured from the data, never hardcoded by name.
- *Growth* — the protocol's 7-day TVL change, clamped to [-30%, +60%].
- *Maturity* — +5% per full year the protocol has been tracked with no
  token recorded, up to six years.
- *Breadth* — +1.5% per chain beyond the first, up to seven extra chains.

The board holds all 198 rankable pre-token protocols in the snapshot —
the whole 40-protocol watchlist plus 158 early finds below its $50M floor.
Protocols whose token already trades are never ranked; the top 24 of them
appear on the page only as the yardstick the multiples were measured from.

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
and every row opens a detail view with the model's workings and the farm
plan. Views are addressable — `?detail=<slug>`, `?watch=1`, `?cat=<category>`
— which is how the three screenshots in `screenshots/` were taken.

## Layout

- `main.ts` — the entry program: snapshot in, board + dashboard + dossier out.
- `lib/config.ts` — the template knobs: data source, board size, branding,
  and the model's tuning constants.
- `lib/model.ts` — parsing, the pre-token rule, category multiples,
  `impliedValue`, board building, and the gate-shaped self-check.
- `lib/farm.ts` — `farmPlan`: five concrete steps per protocol, generated
  from its category playbook and personalised with its chains, TVL,
  momentum and age; every step states a cost and a time budget.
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
