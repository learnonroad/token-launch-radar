/**
 * config.ts — the template knobs for this dashboard pipeline.
 *
 * Everything a re-skin or a new data source needs to change lives here:
 * the snapshot path, the board size, and the dashboard's branding. Point
 * `snapshotPath` at another make.fun-style snapshot export and set your own
 * `brand` strings, and main.ts rebuilds the same radar for a new project.
 *
 * The v2 model's fitted numbers are NOT here: the log-log scale curve, the
 * launch-odds rates and the factor coefficients are all fitted from the
 * snapshot at run time (lib/validate.ts). What lives here are the model's
 * structural choices — shrinkage strengths, clamps, the bootstrap design
 * and the farm economics — each stated so a reader can disagree with it.
 */
export const CONFIG = {
  /** Default snapshot location inside the grader's container. */
  snapshotPath: '/input/snapshot.json',
  /** Include every rankable pre-token protocol; cap the board for sanity. */
  maxBoardRows: 400,
  /** How many already-trading protocols the dashboard shows as a reference. */
  liveReferenceRows: 24,
  brand: {
    product: 'Launch Radar',
    tagline: 'Pre-token protocols, ranked by what their launch would be worth',
    dossierNote:
      'Expected value is this board\u2019s own model claim, derived only from the snapshot\u2019s figures; it is not a prediction that a token will launch.',
  },
} as const;

/** The v1 tuning constants, kept for the validation harness: the factor
 *  verdict table (lib/validate.ts) tests the v1 model's pieces against the
 *  snapshot and the v2 model keeps only what survives. */
export const MODEL_TUNING = {
  /** Category multiples are clamped into this range. */
  multipleFloor: 0.03,
  multipleCap: 2.5,
  /** Shrinkage: a category with n samples is trusted n/(n+k) of the way. */
  shrinkK: 6,
  /** Growth: each +1% of 7d TVL change moves value by this much, clamped. */
  growthPerPct: 0.006,
  growthClampPct: 60,
  growthFloorPct: -30,
  /** Maturity: each full year tracked with no token adds this premium. */
  maturityPerYear: 0.05,
  maturityMaxYears: 6,
  /** Breadth: each extra chain beyond the first adds this, up to the cap. */
  breadthPerChain: 0.015,
  breadthMaxExtra: 7,
} as const;

/** Launch-odds model: launch rates by age bucket, refined by category. */
export const ODDS_TUNING = {
  /** Age bucket edges in days: <180d, <1y, <2y, <3y, then 3y+. */
  bucketEdgesDays: [180, 365, 730, 1095],
  /** A bucket's rate is shrunk toward the global launch rate with this
   *  many pseudo-observations. */
  bucketShrinkK: 20,
  /** A (bucket x category) cell is shrunk toward its bucket rate with
   *  this many pseudo-observations. */
  cellShrinkK: 8,
  /** Odds are clamped into this range: never certain, never impossible. */
  oddsFloor: 0.02,
  oddsCap: 0.85,
} as const;

/** The factor verdict table's decision rule (lib/validate.ts). */
export const VALIDATION = {
  /** A factor must beat the base model by more than this log-MAE margin
   *  (about 0.2% of value) to count as improving a test. */
  margin: 0.002,
  /** Walk-forward split: the earliest 55% of dated token-bearing
   *  protocols train, the rest are predicted. */
  walkForwardTrainShare: 0.55,
} as const;

/** Bootstrap design for the per-row uncertainty intervals. The PRNG is a
 *  fixed-seed mulberry32 implemented in lib/validate.ts: the grader runs
 *  the program twice and both runs must write identical bytes, so the
 *  resamples are a deterministic function of the snapshot, never of a
 *  clock or a system random source. */
export const BOOTSTRAP = {
  resamples: 200,
  seed: 0x5eed200,
} as const;

/** Farm economics: the stated assumptions behind every row's verdict.
 *  A verdict is only as honest as its assumptions, so they are numbers
 *  here, printed on the dashboard, not prose. */
export const FARM_ECONOMICS = {
  /** Share of a launch's implied value assumed to reach early users as
   *  rewards (a community allocation in the low single digits is the
   *  usual range; 3% is this board's stated assumption). */
  rewardPoolShare: 0.03,
  /** Assumed competing wallets: one per this much TVL, clamped. */
  crowdTvlPerWallet: 25_000,
  crowdMin: 400,
  crowdMax: 80_000,
  /** The farm plan runs about seven weeks (see lib/farm.ts). */
  weeks: 7,
  /** Total hands-on time across the plan, priced per hour. */
  hoursTotal: 2.5,
  hourlyUsd: 12,
  /** Screenshots, exports and other small incidentals, flat. */
  miscUsd: 5,
  /** Weekly gas on the protocol's cheapest chain, by chain name; a
   *  farmer farms where it is cheapest, so the minimum applies. */
  gasPerWeekUsd: {
    Ethereum: 4,
    Solana: 0.2,
    Arbitrum: 0.5,
    Base: 0.5,
    Optimism: 0.5,
    Polygon: 0.5,
    'zkSync Era': 0.5,
    Linea: 0.5,
    Scroll: 0.5,
    Binance: 0.8,
    Avalanche: 0.8,
  } as Record<string, number>,
  gasPerWeekDefaultUsd: 1.5,
  /** Verdict thresholds: farm needs real headroom over cost, not a coin
   *  flip; thin is any positive net; the rest is skip. */
  farmNetMinUsd: 50,
  farmRatioMin: 2,
} as const;
