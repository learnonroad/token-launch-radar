/**
 * farm.ts — per-protocol farm plans.
 *
 * A plan is five concrete steps, generated from the protocol's category
 * playbook and personalised with its own snapshot figures (chains, TVL,
 * 7-day momentum, age). Every step states what it costs and how long it
 * takes, because a plan without a budget is a slogan. The steps are
 * deliberately conservative: small test amounts first, real usage over
 * weeks, and records kept so a future claim is provable. Nothing here is
 * financial advice; it is a usage checklist for a protocol that records
 * no token yet.
 */
import { FARM_ECONOMICS as E } from './config.ts';
import type { SnapshotProtocol } from './model.ts';

export interface FarmVerdict {
  verdict: 'farm' | 'thin' | 'skip';
  /** Expected reward for one farmer, under the stated assumptions. */
  expected_reward_usd: number;
  /** The plan's full cost: gas, priced time and incidentals. */
  est_cost_usd: number;
  net_usd: number;
  /** Assumed competing wallets sharing the reward pool. */
  crowd: number;
}

/**
 * The farm verdict: a net-value judgement, not a step list. The model is
 * deliberately simple and every assumption is a named constant in
 * lib/config.ts (FARM_ECONOMICS), printed on the dashboard beside the
 * verdicts: an assumed reward pool (a share of the protocol's raw
 * implied value, scaled by its launch odds) split across an assumed
 * crowd of competing wallets, against the plan's cost — gas on the
 * protocol's cheapest chain for the plan's seven weeks, plus the plan's
 * hands-on hours priced, plus incidentals. Farm needs real headroom
 * (net at least the threshold and expected reward at least twice the
 * cost); thin is any positive net; everything else is skip, which on
 * this snapshot is most of the board — that is the honest answer for
 * small, unlikely or crowded protocols.
 */
export function farmVerdict(p: SnapshotProtocol, rawImplied: number, odds: number): FarmVerdict {
  const gasPerWeek = Math.min(...p.chains.map((c) => E.gasPerWeekUsd[c] ?? E.gasPerWeekDefaultUsd));
  const cost = Math.round(gasPerWeek * E.weeks + E.hoursTotal * E.hourlyUsd + E.miscUsd);
  const crowd = Math.min(E.crowdMax, Math.max(E.crowdMin, Math.round(p.tvl_usd / E.crowdTvlPerWallet)));
  const expected = Math.round(((rawImplied * E.rewardPoolShare * odds) / crowd) * 100) / 100;
  const net = Math.round((expected - cost) * 100) / 100;
  const verdict = net >= E.farmNetMinUsd && expected >= E.farmRatioMin * cost ? 'farm' : net > 0 ? 'thin' : 'skip';
  return { verdict, expected_reward_usd: expected, est_cost_usd: cost, net_usd: net, crowd };
}

function money(usd: number): string {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  if (usd >= 1e3) return `$${(usd / 1e3).toFixed(0)}K`;
  return `$${usd}`;
}

function chainList(p: SnapshotProtocol): string {
  const shown = p.chains.slice(0, 3).join(', ');
  return p.chains.length > 3 ? `${shown} and ${p.chains.length - 3} more chains` : shown;
}

/** The category's core-usage step: what "using it for real" means there. */
function coreStep(p: SnapshotProtocol): string {
  const name = p.name;
  const cat = p.category ?? '';
  if (/Dexs|Derivatives|Prediction|OTC/.test(cat)) {
    return `Trade on ${name} itself: route at least 2 swaps or positions a week through its own interface rather than an aggregator, starting with $25-$50 a trade. Cost: spread plus roughly $0.10-$2 gas a trade on ${chainList(p)}; time: 10 minutes a session, 6-8 weeks of history.`;
  }
  if (/Lending|CDP|Leveraged|Uncollateralized/.test(cat)) {
    return `Supply before you borrow on ${name}: deposit $100-$250 of a major asset it lists, keep utilisation modest, and only then open one small borrow you can repay the same day. Cost: deposit gas of about $1-$5 plus borrow interest for the days held; time: 30 minutes to set up, then a weekly check.`;
  }
  if (/Bridge/.test(cat)) {
    return `Bridge real transfers through ${name} both ways: move $50-$100 across two of its routes (${chainList(p)}) once a week instead of a single large hop. Cost: bridge fee plus source-chain gas, typically $1-$6 a hop; time: 15 minutes a hop, spread over 4-6 weeks.`;
  }
  if (/RWA|Payments|Card/.test(cat)) {
    return `Use ${name}'s off-chain-facing product once, end to end: complete its onboarding, make one real deposit, payment or purchase of $50-$100, and keep the receipt. Cost: the transaction itself plus any stated onboarding fee; time: about an hour, once, then monthly activity.`;
  }
  if (/Chain/.test(cat)) {
    return `Be an early resident of ${name}: bridge $50-$100 in, hold a balance there, and use two of its native apps a week so your address reads as a user, not a passer-by. Cost: bridge and gas, about $2-$8 all in; time: 20 minutes a week for 6-8 weeks.`;
  }
  // Yield, staking, curator, allocator and everything else: deposit-shaped.
  return `Deposit into ${name}'s flagship vault or pool: start with a $25 test deposit, confirm the receipt position shows in your wallet, then build to $150-$300 if the test settles cleanly. Cost: approval plus deposit gas of roughly $1-$5 on ${chainList(p)}; time: 20 minutes, then a weekly rebalance check.`;
}

/** Five steps, in the order a farmer would actually do them. */
export function farmPlan(p: SnapshotProtocol, age: number | null): string[] {
  const name = p.name;
  const chains = chainList(p);
  const tvl = money(p.tvl_usd);
  const momentum =
    p.change_7d === null
      ? 'DefiLlama reports no 7-day TVL change for it, so size positions by its TVL alone'
      : p.change_7d >= 0
        ? `its TVL grew ${p.change_7d.toFixed(1)}% in the last 7 days, so early positions are still forming`
        : `its TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the last 7 days, so start smaller than usual`;
  const tenure =
    age === null
      ? 'DefiLlama gives no listing date for it, so treat its track record as unproven'
      : age >= 365
        ? `it has been tracked for ${(age / 365).toFixed(1)} years with no token recorded, a long pre-token run`
        : `it has been tracked for ${age} days, so its record is still short`;
  return [
    `Set up for ${name} on ${chains}: use a fresh wallet you control, fund it with $60-$320 of gas and working capital, and bookmark its official app from its DefiLlama page. Cost: network gas only, about $1-$5; time: 15 minutes, once.`,
    coreStep(p),
    `Add a second surface on ${name}: a second vault, market, chain or product line it runs, so your activity is not a single repeated action. ${name} holds ${tvl} of TVL and ${momentum}. Cost: one more deposit or trade, $25-$100; time: 15 minutes in week two.`,
    `Run a weekly routine for 6-8 weeks: one genuine interaction a week, a dated screenshot of each position, and a one-line log of amounts and fees. Consistency is what separates a user from a snapshot-day visitor. Cost: about $1-$4 a week in gas; time: 10 minutes a week.`,
    `Prepare for a launch you cannot schedule: follow ${name}'s official announcements, keep the wallet's records exportable, and re-check this board monthly; ${tenure}, and pre-token status can end without warning. Cost: nothing but attention; time: 5 minutes a month.`,
  ];
}
