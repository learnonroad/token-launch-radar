/**
 * model.ts — the token launch radar's value model and board builder.
 *
 * Reads a sealed DefiLlama snapshot (see the kit's input/README.md for the
 * schema), finds every protocol that records no token and is not a wrapped,
 * staked or bridged product of one that trades, and ranks those protocols by
 * an implied launch value derived only from the snapshot's own figures:
 *
 *   implied = TVL x category multiple x growth x maturity x breadth
 *
 * The category multiple is the median market-cap/TVL ratio that the
 * snapshot's token-bearing protocols in the same category actually trade at,
 * shrunk toward the global median when a category has few samples. Nothing
 * is hardcoded by name: run the same code on a later snapshot and the board
 * re-derives itself, which is the point of a radar.
 */
import { CONFIG, MODEL_TUNING as T } from './config.ts';
import { farmPlan } from './farm.ts';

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

/**
 * True when the protocol is a candidate launch: it records no token and is
 * not a wrapped, staked or bridged product of a token that already trades.
 * This is the watchlist's own rule with the TVL floor removed, so the radar
 * also catches the same kind of protocol while it is still small.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (PRODUCT_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** Whole days between the day DefiLlama began tracking p and the snapshot day. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : null;
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/**
 * The category multiples: for each category, the median mcap/TVL of its
 * token-bearing protocols, shrunk toward the global median by sample size
 * and clamped. Returns the global median too, for uncategorised protocols.
 */
export function categoryMultiples(snapshot: Snapshot): { byCategory: Map<string, number>; global: number } {
  const ratios: number[] = [];
  const perCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      ratios.push(ratio);
      const key = p.category ?? '(none)';
      const list = perCategory.get(key) ?? [];
      list.push(ratio);
      perCategory.set(key, list);
    }
  }
  const global = ratios.length > 0 ? median(ratios) : 0.2;
  const byCategory = new Map<string, number>();
  for (const [key, list] of perCategory) {
    const trust = list.length / (list.length + T.shrinkK);
    const blended = median(list) * trust + global * (1 - trust);
    byCategory.set(key, Math.min(T.multipleCap, Math.max(T.multipleFloor, blended)));
  }
  return { byCategory, global };
}

export interface Scored {
  protocol: SnapshotProtocol;
  multiple: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  age: number | null;
  implied: number;
}

/** One protocol's implied launch value and the factors that produced it. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  multiples: { byCategory: Map<string, number>; global: number },
): Scored {
  const multiple = multiples.byCategory.get(p.category ?? '(none)') ?? multiples.global;
  const change = p.change_7d === null ? 0 : Math.min(T.growthClampPct, Math.max(T.growthFloorPct, p.change_7d));
  const growthMult = 1 + change * T.growthPerPct;
  const age = ageDays(asOf, p.listed_at);
  const years = age === null ? 0 : Math.min(T.maturityMaxYears, age / 365);
  const maturityMult = 1 + years * T.maturityPerYear;
  const breadthMult = 1 + Math.min(T.breadthMaxExtra, Math.max(0, p.chains.length - 1)) * T.breadthPerChain;
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult * breadthMult));
  return { protocol: p, multiple, growthMult, maturityMult, breadthMult, age, implied };
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

/** Signal flags the dashboard badges: derived, never hand-assigned. */
export function signals(s: Scored, onWatchlist: boolean): string[] {
  const out: string[] = [];
  if (onWatchlist) out.push('watchlist');
  if (s.protocol.tvl_usd >= 1_000_000_000) out.push('giant');
  if (s.protocol.change_7d !== null && s.protocol.change_7d >= 10) out.push('surging');
  if (s.protocol.change_7d !== null && s.protocol.change_7d <= -10) out.push('cooling');
  if (s.age !== null && s.age >= 3 * 365) out.push('veteran');
  if (s.age !== null && s.age <= 180) out.push('new');
  if (s.protocol.chains.length >= 5) out.push('multichain');
  return out;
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

/** Score every rankable protocol and rank it; the board is the top slice. */
export function buildBoard(snapshot: Snapshot): { rows: BoardRow[]; scored: Scored[] } {
  const multiples = categoryMultiples(snapshot);
  const scored = snapshot.protocols
    .filter(isRankable)
    .map((p) => impliedValue(p, snapshot.as_of, multiples))
    .sort((a, b) => b.implied - a.implied || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  const watch = new Set(snapshot.watchlist);
  const chosen = scored.slice(0, CONFIG.maxBoardRows);
  for (const s of scored) {
    if (watch.has(s.protocol.slug) && !chosen.includes(s)) chosen.push(s);
  }
  chosen.sort((a, b) => b.implied - a.implied || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  const rows: BoardRow[] = chosen.map((s, i) => ({
    slug: s.protocol.slug,
    name: s.protocol.name,
    rank: i + 1,
    implied_value_usd: s.implied,
    farm_steps: farmPlan(s.protocol, s.age),
  }));
  return { rows, scored };
}

/** Everything the dashboard renders: board rows with their workings, plus a
 *  reference set of already-trading protocols the multiples came from. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { rows } = buildBoard(snapshot);
  const multiples = categoryMultiples(snapshot);
  const watch = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const radarRows: RadarRow[] = rows.map((row) => {
    const s = impliedValue(bySlug.get(row.slug)!, snapshot.as_of, multiples);
    return {
      ...s,
      rank: row.rank,
      onWatchlist: watch.has(row.slug),
      signals: signals(s, watch.has(row.slug)),
      farm_steps: row.farm_steps,
    };
  });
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
  return {
    board: rows,
    radar: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocol_count: snapshot.protocols.length,
      watchlist_count: snapshot.watchlist.length,
      global_multiple: Math.round(multiples.global * 1000) / 1000,
      rows: radarRows,
      live,
    },
  };
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  protocol_count: number;
  watchlist_count: number;
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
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
