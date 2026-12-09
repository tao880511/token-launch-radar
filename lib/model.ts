// Token launch radar — value model, third revision.
//
// The entry reads one sealed snapshot of the protocol universe and ranks the
// protocols that record no token by what a token would be worth if one
// launched today. The number is an estimate, not a price, and it promises
// nothing: a token may never appear, and the farm plans are written for a
// position worth holding on its own.
//
// How the estimate is built, from the snapshot alone:
//   * Anchor. Every listed protocol that trades gives a market multiple,
//     its market cap over its TVL. The median multiple of a category is
//     that category's starting point.
//   * Shrinkage. A category with few listed peers is pulled toward the
//     whole market's median, with a prior weight of five peers, so a
//     single noisy listing cannot set a category's value. The result is
//     clamped to a band of 0.05 to 1.50.
//   * Scale. The protocol's own TVL times its category multiple is the
//     base value.
//   * Adjustment. Three factors move the base: seven-day TVL growth,
//     clamped to -50%..+100% and weighted at 0.4 (the snapshot's growth
//     runs from -73% to +4448%, so the clamp is doing real work); age
//     with no token, rising from 0.70 for a newborn protocol to 1.00 at
//     two years (the median protocol here is 677 days old); and chain
//     breadth, 3% per extra chain up to three.
//   * The product is rounded to whole dollars and floored at one dollar.
//
// The board is the whole watchlist plus every other pre-token protocol
// below the floor that passes the watchlist's own exclusion rule. No name
// is ever treated specially: the same arithmetic scores every row, and the
// dashboard recomputes each row from the same figures, so the page, the
// board file and the dossier cannot disagree.

/** One protocol exactly as the sealed snapshot records it. */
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

/** The sealed snapshot document as a whole. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's tuning knobs, kept in one place so the dashboard can print them. */
export interface Tuning {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  shrink_prior: number;
  multiple_floor: number;
  multiple_cap: number;
  chain_step: number;
  chain_max_steps: number;
}

export const TUNING: Tuning = {
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 730,
  unknown_age_days: 365,
  shrink_prior: 5,
  multiple_floor: 0.05,
  multiple_cap: 1.5,
  chain_step: 0.03,
  chain_max_steps: 3,
};

/** The version label the dashboard prints beside the model. */
export const MODEL_LABEL = 'radar-3';

/** How many listed protocols the dashboard's live-token view carries. */
export const LIVE_COUNT = 24;

/** One category's fitted multiple: the listed peers behind it. */
export interface CalibrationRow {
  category: string;
  listed_count: number;
  peer_median: number | null;
  multiple: number;
}

/** The fit for the whole snapshot: the market median and one row per category. */
export interface Calibration {
  overall_median: number;
  overall_count: number;
  by_category: CalibrationRow[];
}

/** The factor-by-factor breakdown of one protocol's implied value. */
export interface ScoreDetail {
  category_multiple: number;
  peer_median: number | null;
  peer_count: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  age_days: number | null;
}

/** One step of a farm plan: the action, its cost, and its time. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: a ranked protocol with its value and farm plan. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: ScoreDetail;
  farm_steps: string[];
}

/** One board row in the compact form the dashboard's data file carries. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  peer_median: number | null;
  peer_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  on_watchlist: boolean;
}

/** A protocol that already trades: the board shows its market cap, not a model. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard renders: the board, the live set, the fit, the tuning. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: Tuning;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  calibration: Calibration;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Thrown when the snapshot file is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 86_400_000;

/** `value` when it is a finite number, `fallback` otherwise. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The middle of an ascending array, or null when it holds nothing. */
function medianOfSorted(ascending: number[]): number | null {
  if (ascending.length === 0) return null;
  const middle = Math.floor(ascending.length / 2);
  if (ascending.length % 2 === 1) return ascending[middle]!;
  return (ascending[middle - 1]! + ascending[middle]!) / 2;
}

/** Whole days from `listedAt` to `asOf`, never below zero; null when a date is missing or bad. */
export function daysBetween(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const end = Date.parse(`${asOf}T00:00:00Z`);
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(end) || !Number.isFinite(start)) return null;
  const span = Math.floor((end - start) / MS_PER_DAY);
  return span < 0 ? 0 : span;
}

/** Whether a protocol's record carries no token at all. */
export function isUnlaunched(p: SnapshotProtocol): boolean {
  const hasCap = p.mcap_usd !== null;
  const hasGecko = p.gecko_id !== null;
  const hasSymbol = p.symbol !== null;
  return !hasCap && !hasGecko && !hasSymbol;
}

/** A number rounded to four decimals, for the multipliers the dashboard prints. */
function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Fit the category multiples from the snapshot's listed protocols. A protocol
 * anchors the fit when it trades and both its market cap and its TVL are
 * positive. The market median is the median multiple over all anchors; each
 * category's multiple is its own peer median, pulled toward the market
 * median by the prior, then clamped. A category with no listed peer takes
 * the market median outright. Multiples are kept at full precision: the
 * dashboard recomputes each row from the stored multiple, and rounding
 * here would move the recomputed value away from the board's.
 */
export function fitMultiples(snapshot: Snapshot, tuning: Tuning = TUNING): Calibration {
  const anchors: SnapshotProtocol[] = [];
  for (const p of snapshot.protocols) {
    if (isUnlaunched(p)) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0) continue;
    if (p.tvl_usd <= 0) continue;
    anchors.push(p);
  }
  const marketRatios = anchors.map((p) => p.mcap_usd! / p.tvl_usd);
  marketRatios.sort((a, b) => a - b);
  const marketMedian = medianOfSorted(marketRatios) ?? 0.2;
  const byCategory = new Map<string, number[]>();
  for (const p of anchors) {
    const key = p.category ?? 'Other';
    const bucket = byCategory.get(key);
    if (bucket === undefined) byCategory.set(key, [p.mcap_usd! / p.tvl_usd]);
    else bucket.push(p.mcap_usd! / p.tvl_usd);
  }
  const names = [...new Set(snapshot.protocols.map((p) => p.category ?? 'Other'))];
  names.sort();
  const by_category: CalibrationRow[] = [];
  for (const category of names) {
    const ratios = (byCategory.get(category) ?? []).slice();
    ratios.sort((a, b) => a - b);
    const peer = medianOfSorted(ratios);
    const n = ratios.length;
    const shrunk = peer === null ? marketMedian : (n * peer + tuning.shrink_prior * marketMedian) / (n + tuning.shrink_prior);
    const clamped = Math.min(tuning.multiple_cap, Math.max(tuning.multiple_floor, shrunk));
    by_category.push({ category, listed_count: n, peer_median: peer, multiple: clamped });
  }
  return { overall_median: marketMedian, overall_count: anchors.length, by_category };
}

/** The growth factor: the clamped seven-day change, weighted. */
function growthFactor(change7d: number | null, tuning: Tuning): { pct: number; mult: number } {
  const raw = finiteOr(change7d, 0);
  const pct = Math.min(tuning.growth_cap, Math.max(tuning.growth_floor, raw));
  return { pct, mult: 1 + (pct / 100) * tuning.growth_weight };
}

/** The maturity factor: age with no token, rising to full weight at maturity_days. */
function maturityFactor(age: number | null, tuning: Tuning): number {
  const days = age ?? tuning.unknown_age_days;
  return tuning.maturity_floor + (Math.min(Math.max(days, 0), tuning.maturity_days) / tuning.maturity_days) * tuning.maturity_range;
}

/** The chain factor: a little more for each extra chain, up to the cap. */
function chainFactor(chainCount: number, tuning: Tuning): number {
  const extra = Math.max(0, chainCount - 1);
  return 1 + Math.min(extra, tuning.chain_max_steps) * tuning.chain_step;
}

/**
 * Score one protocol: its implied value and the breakdown behind it. The
 * arithmetic is the one the dashboard recomputes for every row, so the
 * page and the board file agree to the dollar: TVL times the fitted
 * category multiple times the three factors, rounded to whole dollars.
 */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  fit: Calibration,
  tuning: Tuning = TUNING,
): { implied: number; detail: ScoreDetail } {
  const age = daysBetween(asOf, protocol.listed_at);
  const row = fit.by_category.find((c) => c.category === (protocol.category ?? 'Other'));
  const multiple = row === undefined ? fit.overall_median : row.multiple;
  const peerMedian = row === undefined ? null : row.peer_median;
  const peerCount = row === undefined ? 0 : row.listed_count;
  const growth = growthFactor(protocol.change_7d, tuning);
  const maturity = maturityFactor(age, tuning);
  const chain = chainFactor(protocol.chains.length, tuning);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growth.mult * maturity * chain));
  return {
    implied,
    detail: {
      category_multiple: multiple,
      peer_median: peerMedian,
      peer_count: peerCount,
      growth_pct: growth.pct,
      growth_multiplier: round4(growth.mult),
      maturity_multiplier: round4(maturity),
      chain_multiplier: round4(chain),
      age_days: age,
    },
  };
}

/** A version marker at the end of a name: a pool of another protocol, not a protocol. */
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word marking a wrapped or staked product of a token that trades. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;
/** Categories the watchlist's own rule keeps out. */
const OFF_LIMIT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
/** An exchange name at the start of a protocol's name. */
const EXCHANGE_LEADS = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * Whether a protocol may be ranked: it records no token, and it passes the
 * watchlist's own exclusion rule — not a wrapped, staked or bridged
 * product, not an exchange, not a versioned pool.
 */
export function isEligible(p: SnapshotProtocol): boolean {
  if (!isUnlaunched(p)) return false;
  if (p.category !== null && OFF_LIMIT.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_OR_STAKED.test(p.name)) return false;
  if (EXCHANGE_LEADS.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/**
 * Assemble the board: every watchlist slug the snapshot carries, then the
 * eligible pre-token protocols below the floor, strongest TVL first. Rows
 * are ordered by implied value, then TVL, then slug, and ranked 1..N.
 */
export function assembleBoard(snapshot: Snapshot, fit: Calibration, tuning: Tuning = TUNING): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols.filter((p) => !chosen.has(p.slug) && isEligible(p) && p.tvl_usd < snapshot.floor_usd);
  early.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);
  const scored: Array<{ protocol: SnapshotProtocol; implied: number; detail: ScoreDetail }> = [];
  for (const p of chosen.values()) {
    const s = scoreProtocol(p, snapshot.as_of, fit, tuning);
    scored.push({ protocol: p, implied: s.implied, detail: s.detail });
  }
  scored.sort(
    (a, b) =>
      b.implied - a.implied ||
      b.protocol.tvl_usd - a.protocol.tvl_usd ||
      (a.protocol.slug < b.protocol.slug ? -1 : a.protocol.slug > b.protocol.slug ? 1 : 0),
  );
  const rows: BoardRow[] = [];
  for (let i = 0; i < scored.length; i++) {
    const s = scored[i]!;
    const p = s.protocol;
    rows.push({
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: s.detail.age_days,
      implied_value_usd: s.implied,
      model: s.detail,
      farm_steps: planFarm(p, s.detail.age_days).map(formatStep),
    });
  }
  return rows;
}

/** The first chain a protocol names, or a neutral phrase when it names none. */
function firstChain(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  return p.chains[0]!;
}

/** The capital one farm position needs, from the protocol's own TVL. */
const CAPITAL_TIERS: Array<[number, number]> = [
  [5_000_000_000, 250],
  [1_000_000_000, 150],
  [100_000_000, 100],
];

function stakeFor(p: SnapshotProtocol): number {
  for (const [floor, capital] of CAPITAL_TIERS) {
    if (p.tvl_usd >= floor) return capital;
  }
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
const HOLD_TIERS: Array<[number, number]> = [
  [365, 30],
  [180, 45],
];

function holdFor(age: number | null): number {
  if (age === null) return 30;
  for (const [minAge, days] of HOLD_TIERS) {
    if (age >= minAge) return days;
  }
  return 60;
}

/** Gas for one transaction on a chain, in words a farmer can budget with. */
function gasPrices(chain: string): { tx: string; weekly: string } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { tx: 'about $6 of gas', weekly: 'about $3 of gas a week' };
  if (c === 'solana') return { tx: 'about $0.05 of gas', weekly: 'under $0.05 of gas a week' };
  if (['base', 'arbitrum', 'optimism', 'polygon', 'zksync', 'linea', 'blast', 'mode', 'scroll', 'mantle'].includes(c)) {
    return { tx: 'about $0.30 of gas', weekly: 'about $0.10 of gas a week' };
  }
  return { tx: 'about $2 of gas', weekly: 'about $1 of gas a week' };
}

/**
 * One rule for picking a farm action from a category: the first rule whose
 * keywords appear in the category wins, so the table's order is the rule.
 */
interface MoveRule {
  keys: string[];
  text: (name: string, capital: number, chain: string) => string;
}

/** The main action per category, in the order the rules are tried. */
const PRIMARY_MOVES: MoveRule[] = [
  { keys: ['lend', 'cdp', 'collateral'], text: (name, capital, chain) => `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.` },
  { keys: ['dex', 'yield', 'leveraged farm'], text: (name, capital, chain) => `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.` },
  { keys: ['bridge'], text: (name, capital, chain) => `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.` },
  { keys: ['staking', 'restak'], text: (name, capital) => `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.` },
  { keys: ['perpetual', 'derivative'], text: (name, capital) => `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.` },
  { keys: ['prediction'], text: (name, capital) => `Fund $${capital} and place one market position on ${name}.` },
  { keys: ['curator', 'allocator'], text: (name, capital, chain) => `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.` },
  { keys: ['stable'], text: (name, capital, chain) => `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.` },
  { keys: ['rwa'], text: (name, capital, chain) => `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.` },
  { keys: ['insurance'], text: (name, capital, chain) => `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.` },
  { keys: ['payment', 'card'], text: (name, capital, chain) => `Spend $${capital} through ${name} on ${chain} and keep the receipts.` },
  { keys: ['farm'], text: (name, capital, chain) => `Deposit $${capital} of USDC into ${name}'s farm on ${chain} and keep the position open.` },
];

/** The weekly action per category, tried in this order; a second, distinct move. */
const WEEKLY_MOVES: Array<{ keys: string[]; text: (name: string) => string }> = [
  { keys: ['lend', 'cdp', 'collateral'], text: (name) => `On ${name}, borrow a small amount against the deposit one week and repay it the next.` },
  { keys: ['dex', 'yield', 'leveraged farm'], text: (name) => `On ${name}, swap a small amount through its main pool each week.` },
  { keys: ['curator', 'allocator'], text: (name) => `On ${name}, vote on the vault's allocation or rebalance when a proposal opens.` },
  { keys: ['perpetual', 'derivative'], text: (name) => `On ${name}, close the hedge and open a fresh one at a smaller size.` },
  { keys: ['rwa'], text: (name) => `On ${name}, check the yield asset's accrual and reinvest one payout.` },
  { keys: ['prediction'], text: (name) => `On ${name}, settle one market and open a position in the next.` },
  { keys: ['payment', 'card'], text: (name) => `On ${name}, make one small purchase through the card or checkout.` },
  { keys: ['chain'], text: (name) => `On ${name}, send one transaction through the chain's own app each week.` },
];

/** The protocol's main farm action, from its category. */
function mainMove(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  for (const rule of PRIMARY_MOVES) {
    if (rule.keys.some((k) => c.includes(k))) return rule.text(p.name, capital, chain);
  }
  return `Deposit $${capital} of USDC into ${p.name} on ${chain} and keep the position open.`;
}

/** The protocol's weekly action, from its category. */
function weeklyMove(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  for (const rule of WEEKLY_MOVES) {
    if (rule.keys.some((k) => c.includes(k))) return rule.text(p.name);
  }
  return `On ${p.name}, make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains,
 * TVL, age), never from a hand-written list of names. It promises no
 * airdrop: a token may never launch, and the steps are worth doing only
 * for the position itself.
 */
export function planFarm(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = stakeFor(p);
  const hold = holdFor(age);
  const gas = gasPrices(chain);
  return [
    {
      text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: mainMove(p, capital, chain),
      cost: `$${capital} of capital and ${gas.tx}`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyMove(p),
      cost: gas.weekly,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; a token may never launch, so treat the position as the reward.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.',
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** One step as a single string: its action, then its cost and time. */
export function formatStep(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The live-token protocols, by market cap, for the dashboard's live view. */
export function liveSet(snapshot: Snapshot): LiveRow[] {
  const trading = snapshot.protocols.filter((p) => !isUnlaunched(p) && p.category !== 'CEX');
  trading.sort(
    (a, b) =>
      (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) ||
      b.tvl_usd - a.tvl_usd ||
      (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
  );
  return trading.slice(0, LIVE_COUNT).map((p) => ({
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    mcap_usd: p.mcap_usd,
    change_7d: p.change_7d,
  }));
}

/** A board row's compact form for data.js; the farm plan is generated in the page. */
export function toRadarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    peer_median: row.model.peer_median,
    peer_count: row.model.peer_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    on_watchlist: false,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildDataset(snapshot: Snapshot, tuning: Tuning = TUNING): { board: BoardRow[]; radar: RadarData; fit: Calibration } {
  const fit = fitMultiples(snapshot, tuning);
  const board = assembleBoard(snapshot, fit, tuning);
  const live = liveSet(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: tuning,
    model_version: MODEL_LABEL,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    calibration: fit,
    rows: board.map((r) => {
      const row = toRadarRow(r);
      row.on_watchlist = snapshot.watchlist.includes(r.slug);
      return row;
    }),
    live,
  };
  return { board, radar, fit };
}

/**
 * The snapshot out of a file's text, refused unless it is the shape the
 * model scores: the fetch date, the source, a positive floor, a protocols
 * array and a watchlist of slugs, each protocol carrying a slug, a name
 * and a finite TVL.
 */
export function readSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot must be a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot has no as_of date (YYYY-MM-DD)');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot has no source string');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot has no positive floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot has no watchlist of slugs');
  }
  const protocols: SnapshotProtocol[] = [];
  for (let i = 0; i < o.protocols.length; i++) {
    const v = o.protocols[i];
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError(`snapshot protocol ${i} is not an object`);
    }
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot protocol ${i} lacks a slug, a name or a finite TVL`);
    }
    protocols.push({
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    });
  }
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/**
 * Why a board is not one the gate will take, or null: the watchlist
 * covered, ranks exactly 1..N, implied values strictly falling with rank
 * (no two rows sharing a value), and every farm plan within its bounds.
 */
export function checkBoard(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) {
    return `board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} does not fall below row ${i} on implied value`;
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** The dashboard's dataset as one script: no fetch, no network. */
export function renderData(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
