/**
 * model.ts — the token launch radar's board builder (v2).
 *
 * Reads a sealed DefiLlama snapshot (see the kit's input/README.md for
 * the schema), finds every protocol that records no token and is not a
 * wrapped, staked or bridged product of one that trades, and ranks those
 * protocols by an expected launch value derived only from the snapshot's
 * own figures:
 *
 *   expected value = raw implied value x launch odds
 *
 * - Raw implied value comes from a log-log scale curve fitted on the
 *   snapshot's token-bearing protocols (log(mcap) = a + b * log(TVL)).
 *   v1's category multiple and its growth / maturity / breadth factors
 *   were put through leave-one-out and walk-forward validation against
 *   that curve (lib/validate.ts); they did not survive, so they are not
 *   in the model. The verdict table, with the numbers, ships in the
 *   board's data and on the dashboard.
 * - Launch odds are the snapshot's own launch rates by age bucket and
 *   category (how long a protocol has been tracked is the strongest
 *   launch signal the snapshot holds), shrunk toward the bucket and
 *   global rates and validated leave-one-out: Brier and AUC ship too.
 * - Every row also carries bootstrap p10-p90 ranges for its value and
 *   rank (fixed-seed, deterministic) and a farm verdict that prices the
 *   farm plan against an assumed reward pool under stated assumptions
 *   (lib/farm.ts, FARM_ECONOMICS in lib/config.ts).
 *
 * Nothing is hardcoded by name: run the same code on a later snapshot
 * and the board, the model and the verdicts re-derive themselves.
 */
import { BOOTSTRAP, CONFIG, FARM_ECONOMICS } from './config.ts';
const BOOTSTRAP_RESAMPLES = BOOTSTRAP.resamples;
import { farmPlan, farmVerdict, type FarmVerdict } from './farm.ts';
import {
  ageDays,
  bootstrapIntervals,
  fitOdds,
  rawImpliedValue,
  validateOdds,
  validateValueModels,
  type Interval,
  type ModelVerdict,
  type OddsValidation,
} from './validate.ts';

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export class SnapshotError extends Error {}

const PROTOCOL_FIELDS = ['slug', 'name', 'category', 'chains', 'tvl_usd', 'change_7d', 'mcap_usd', 'listed_at', 'gecko_id', 'symbol'];

/** Parse and shape-check a snapshot file's text; throws SnapshotError. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not valid JSON');
  }
  const snap = raw as Snapshot;
  if (typeof snap?.as_of !== 'string' || !Array.isArray(snap?.protocols) || !Array.isArray(snap?.watchlist)) {
    throw new SnapshotError('snapshot lacks as_of, protocols or watchlist');
  }
  for (const p of snap.protocols) {
    for (const f of PROTOCOL_FIELDS) {
      if (!(f in p)) throw new SnapshotError(`protocol ${String((p as SnapshotProtocol).slug)} lacks field ${f}`);
    }
  }
  return snap;
}

const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** True when DefiLlama records no token for the protocol. */
export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** Why a no-token protocol is not a launch candidate, or null when it is. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (VERSION_SUFFIX.test(p.name)) return 'versioned duplicate of another listing';
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return `a ${p.category} product of a token that trades`;
  if (PRODUCT_WORD.test(p.name)) return 'a wrapped or staked product of a token that trades';
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return 'an exchange\u2019s own product';
  return null;
}

/**
 * True when the protocol is a candidate launch: it records no token and
 * is not a wrapped, staked or bridged product of a token that already
 * trades. This is the watchlist's own rule with the TVL floor removed,
 * so the radar also catches the same kind of protocol while it is still
 * small.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  return recordsNoToken(p) && exclusionReason(p) === null;
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

export interface Scored {
  protocol: SnapshotProtocol;
  age: number | null;
  /** Raw implied value from the validated scale curve, whole dollars. */
  raw: number;
  /** Launch probability under the fitted odds model, 0..1. */
  odds: number;
  /** The board's ranking value: raw x odds, whole dollars. */
  expected: number;
  interval: Interval;
  farm: FarmVerdict;
}

/** Signal flags the dashboard badges: derived, never hand-assigned. */
export function signals(p: SnapshotProtocol, age: number | null, onWatchlist: boolean): string[] {
  const out: string[] = [];
  if (onWatchlist) out.push('watchlist');
  if (p.tvl_usd >= 1_000_000_000) out.push('giant');
  if (p.change_7d !== null && p.change_7d >= 10) out.push('surging');
  if (p.change_7d !== null && p.change_7d <= -10) out.push('cooling');
  if (age !== null && age >= 3 * 365) out.push('veteran');
  if (age !== null && age <= 180) out.push('new');
  if (p.chains.length >= 5) out.push('multichain');
  return out;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  /** The board's value: expected launch value (raw implied x odds). */
  implied_value_usd: number;
  raw_implied_value_usd: number;
  launch_odds: number;
  value_p10_usd: number;
  value_p90_usd: number;
  rank_p10: number;
  rank_p90: number;
  farm_verdict: string;
  farm_steps: string[];
}

export interface RadarRow extends Scored {
  rank: number;
  onWatchlist: boolean;
  signals: string[];
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  symbol: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface AuditEntry {
  slug: string;
  name: string;
  reason: string;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  protocol_count: number;
  watchlist_count: number;
  global_multiple: number;
  model: {
    loglog: { a: number; b: number; n: number };
    odds: OddsValidation & { global_rate: number };
    verdicts: ModelVerdict[];
    farm_assumptions: Record<string, number>;
    bootstrap_resamples: number;
  };
  audit: {
    total: number;
    ranked: number;
    live: number;
    excluded: number;
    reasons: Record<string, number>;
    excluded_list: AuditEntry[];
  };
  rows: RadarRow[];
  live: LiveRow[];
}

/** Score every rankable protocol, rank by expected value, build the
 *  board and everything the dashboard renders. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const asOf = snapshot.as_of;
  const validation = validateValueModels(snapshot);
  const oddsValidation = validateOdds(snapshot);
  const oddsModel = fitOdds(snapshot.protocols, asOf);
  const watch = new Set(snapshot.watchlist);

  const scoredAll = snapshot.protocols
    .filter(isRankable)
    .map((p) => {
      const raw = rawImpliedValue(p, asOf, validation);
      const odds = oddsModel.odds(p, asOf);
      return { protocol: p, raw, odds, expected: Math.max(1, Math.round(raw * odds)) };
    })
    .sort((a, b) => b.expected - a.expected || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  const chosen = scoredAll.slice(0, CONFIG.maxBoardRows);
  for (const s of scoredAll) {
    if (watch.has(s.protocol.slug) && !chosen.includes(s)) chosen.push(s);
  }
  chosen.sort((a, b) => b.expected - a.expected || (a.protocol.slug < b.protocol.slug ? -1 : 1));

  const intervals = bootstrapIntervals(
    snapshot,
    chosen.map((s) => s.protocol),
    validation,
  );

  const scored: Scored[] = chosen.map((s) => ({
    protocol: s.protocol,
    age: ageDays(asOf, s.protocol.listed_at),
    raw: s.raw,
    odds: Math.round(s.odds * 10000) / 10000,
    expected: s.expected,
    interval: intervals.get(s.protocol.slug)!,
    farm: farmVerdict(s.protocol, s.raw, s.odds),
  }));

  const rows: BoardRow[] = scored.map((s, i) => ({
    slug: s.protocol.slug,
    name: s.protocol.name,
    rank: i + 1,
    implied_value_usd: s.expected,
    raw_implied_value_usd: s.raw,
    launch_odds: s.odds,
    value_p10_usd: s.interval.evP10,
    value_p90_usd: s.interval.evP90,
    rank_p10: s.interval.rankP10,
    rank_p90: s.interval.rankP90,
    farm_verdict: s.farm.verdict,
    farm_steps: farmPlan(s.protocol, s.age),
  }));

  const radarRows: RadarRow[] = scored.map((s, i) => ({
    ...s,
    rank: i + 1,
    onWatchlist: watch.has(s.protocol.slug),
    signals: signals(s.protocol, s.age, watch.has(s.protocol.slug)),
    farm_steps: rows[i]!.farm_steps,
  }));

  // The audit: every protocol in the snapshot accounted for, by name.
  const boardSlugs = new Set(rows.map((r) => r.slug));
  const reasons: Record<string, number> = {};
  const excludedList: AuditEntry[] = [];
  let liveCount = 0;
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) continue;
    if (!recordsNoToken(p)) {
      liveCount += 1;
      continue;
    }
    const reason = exclusionReason(p) ?? 'not a launch candidate';
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    excludedList.push({ slug: p.slug, name: p.name, reason });
  }
  excludedList.sort((a, b) => (a.slug < b.slug ? -1 : 1));

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, CONFIG.liveReferenceRows)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      symbol: p.symbol,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      ratio: Math.round((p.mcap_usd! / p.tvl_usd) * 1000) / 1000,
    }));

  const ratios = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).map((p) => p.mcap_usd! / p.tvl_usd);

  return {
    board: rows,
    radar: {
      as_of: asOf,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocol_count: snapshot.protocols.length,
      watchlist_count: snapshot.watchlist.length,
      global_multiple: Math.round(median(ratios) * 1000) / 1000,
      model: {
        loglog: {
          a: Math.round(validation.loglog.a * 10000) / 10000,
          b: Math.round(validation.loglog.b * 10000) / 10000,
          n: validation.loglog.n,
        },
        odds: { ...oddsValidation, global_rate: Math.round(oddsModel.globalRate * 10000) / 10000 },
        verdicts: validation.verdicts,
        farm_assumptions: {
          reward_pool_share: FARM_ECONOMICS.rewardPoolShare,
          crowd_tvl_per_wallet: FARM_ECONOMICS.crowdTvlPerWallet,
          crowd_min: FARM_ECONOMICS.crowdMin,
          crowd_max: FARM_ECONOMICS.crowdMax,
          weeks: FARM_ECONOMICS.weeks,
          hours_total: FARM_ECONOMICS.hoursTotal,
          hourly_usd: FARM_ECONOMICS.hourlyUsd,
          misc_usd: FARM_ECONOMICS.miscUsd,
          farm_net_min_usd: FARM_ECONOMICS.farmNetMinUsd,
          farm_ratio_min: FARM_ECONOMICS.farmRatioMin,
        },
        bootstrap_resamples: BOOTSTRAP_RESAMPLES,
      },
      audit: {
        total: snapshot.protocols.length,
        ranked: rows.length,
        live: liveCount,
        excluded: excludedList.length,
        reasons,
        excluded_list: excludedList,
      },
      rows: radarRows,
      live,
    },
  };
}

/** The dashboard's data as a script it loads with no network: window.RADAR. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** A gate-shaped self-check of a finished board; null when it passes. */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return 'ranks are not exactly 1..N';
  for (const row of rows.slice().sort((a, b) => a.rank - b.rank)) {
    if (!slugs.has(row.slug)) return `invented slug ${row.slug}`;
    if (seen.has(row.slug)) return `duplicate slug ${row.slug}`;
    seen.add(row.slug);
    if (!(row.implied_value_usd > 0) || row.implied_value_usd > 1e14) return `bad implied value on ${row.slug}`;
    if (row.implied_value_usd > previous) return `implied value rises at rank ${row.rank}`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `farm_steps count on ${row.slug}`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `farm step of ${len} chars on ${row.slug}`;
    }
  }
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} missing`;
  if (new Set(rows.map((r) => r.implied_value_usd)).size < 2) return 'all implied values are equal';
  return null;
}
