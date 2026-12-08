/**
 * config.ts — the template knobs for this dashboard pipeline.
 *
 * Everything a re-skin or a new data source needs to change lives here:
 * the snapshot path, the board size, and the dashboard's branding. Point
 * `snapshotPath` at another make.fun-style snapshot export and set your own
 * `brand` strings, and main.ts rebuilds the same radar for a new project.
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
      'Implied value is this board\u2019s own model claim, derived only from the snapshot\u2019s figures; it is not a prediction that a token will launch.',
  },
} as const;

/** Model constants for impliedValue in lib/model.ts. Kept together so a
 *  future template user can retune the radar without touching the maths. */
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
