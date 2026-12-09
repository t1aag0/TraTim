// =====================================================================
// MODULE DE CALCUL — fonctions pures, sans état, entièrement testées.
// Rien n'est mis en cache : tout est recalculé à partir des données brutes,
// donc une saisie antidatée est automatiquement prise en compte.
//
// CONVENTIONS DOCUMENTÉES
// 1. Résultat net = toujours après frais. Pour un trade : net = brut − frais.
// 2. Une journée qui contient au moins un trade détaillé tire son résultat,
//    ses frais et son nombre de trades des trades (les valeurs manuelles sont
//    alors ignorées : pas de double comptage).
// 3. Solde = capital initial + dépôts − retraits + somme des résultats nets.
//    Les dépôts et retraits ne sont jamais des gains ou des pertes.
// 4. Performance « time-weighted » (TWR) : les mouvements d'argent sont pris
//    en compte EN DÉBUT DE JOURNÉE.
//      base du jour   = solde de la veille + dépôts − retraits du jour
//      rendement jour = résultat net du jour / base du jour
//      performance    = (1 + r1) × (1 + r2) × … − 1
//    Si la base est nulle ou négative, le rendement du jour n'est pas défini :
//    il est ignoré (signalé) et la chaîne continue au jour suivant.
//    Le capital initial d'un compte est injecté comme un mouvement au début
//    de son premier jour d'activité.
// 5. Drawdown = baisse de l'indice de performance (base 1) par rapport à son
//    plus haut précédent, et non du solde brut (un retrait n'est pas un drawdown).
// 6. Taux de réussite = gagnants / (gagnants + perdants). Les résultats nuls
//    (break-even) sont exclus du taux et interrompent les séries.
// =====================================================================

import type { Account, AppData, DayRecord, FxRate, Goal, Movement, Trade } from './types';
import { addDays, endOfMonth, startOfMonth, weekdayIndex } from './dates';
import { convertCents } from './money';

export const MIN_TRADES_FIABLE = 20;
export const MIN_JOURS_FIABLE = 10;

// ---------------------------------------------------------------------
// Trades
// ---------------------------------------------------------------------

export function tradeNetCents(t: Pick<Trade, 'grossCents' | 'feesCents'>): number {
  return t.grossCents - t.feesCents;
}

/**
 * R multiple : valeur saisie si présente, sinon calculée depuis les prix
 *   long  : (sortie − entrée) / |entrée − stop|
 *   short : (entrée − sortie) / |entrée − stop|
 */
export function tradeR(
  t: Pick<Trade, 'manualR' | 'side' | 'entryPrice' | 'exitPrice' | 'stopPrice'>,
): number | null {
  if (t.manualR != null && Number.isFinite(t.manualR)) return t.manualR;
  const { entryPrice: e, exitPrice: x, stopPrice: s } = t;
  if (e == null || x == null || s == null) return null;
  const risk = Math.abs(e - s);
  if (risk === 0) return null;
  const dir = t.side === 'long' ? 1 : -1;
  return (dir * (x - e)) / risk;
}

// ---------------------------------------------------------------------
// Journées effectives
// ---------------------------------------------------------------------

export interface EffectiveDay {
  accountId: number;
  date: string;
  netCents: number;
  feesCents: number;
  tradeCount: number;
  fromTrades: boolean;
  record: DayRecord | null;
}

export function effectiveDays(days: DayRecord[], trades: Trade[]): EffectiveDay[] {
  const map = new Map<string, EffectiveDay>();
  const key = (a: number, d: string) => `${a}|${d}`;
  for (const t of trades) {
    const k = key(t.accountId, t.date);
    let e = map.get(k);
    if (!e) {
      e = { accountId: t.accountId, date: t.date, netCents: 0, feesCents: 0, tradeCount: 0, fromTrades: true, record: null };
      map.set(k, e);
    }
    e.netCents += tradeNetCents(t);
    e.feesCents += t.feesCents;
    e.tradeCount += 1;
  }
  for (const d of days) {
    const k = key(d.accountId, d.date);
    const e = map.get(k);
    if (e) {
      e.record = d; // trades prioritaires : valeurs manuelles ignorées
    } else {
      map.set(k, {
        accountId: d.accountId,
        date: d.date,
        netCents: d.manualNetCents ?? 0,
        feesCents: d.manualFeesCents ?? 0,
        tradeCount: d.manualTradeCount ?? 0,
        fromTrades: false,
        record: d,
      });
    }
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.accountId - b.accountId));
}

// ---------------------------------------------------------------------
// Périmètre (un compte ou plusieurs, avec conversion de devise)
// ---------------------------------------------------------------------

export interface Scope {
  currency: string;
  accounts: Account[];
  days: EffectiveDay[];
  movements: Movement[];
  trades: Trade[];
  initialCapitalCents: number;
  converted: boolean;
}

export type ScopeResult =
  | { ok: true; scope: Scope }
  | { ok: false; error: string; missingRates: string[] };

/**
 * Construit le périmètre d'analyse. `accountIds` = 'tous' (comptes non archivés)
 * ou une liste d'identifiants. On n'additionne jamais deux devises sans taux saisi.
 */
export function buildScope(
  data: Pick<AppData, 'accounts' | 'days' | 'trades' | 'movements'>,
  accountIds: number[] | 'tous',
  refCurrency: string,
  fxRates: FxRate[],
): ScopeResult {
  const accounts =
    accountIds === 'tous'
      ? data.accounts.filter((a) => !a.archived)
      : data.accounts.filter((a) => accountIds.includes(a.id));
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  let currency = currencies.length === 1 ? currencies[0] : refCurrency;
  const rates = new Map<number, number>();
  let converted = false;
  if (currencies.length > 1) {
    const missing = currencies.filter((c) => c !== refCurrency && !fxRates.some((r) => r.currency === c && r.rate > 0));
    if (missing.length) {
      return {
        ok: false,
        missingRates: missing,
        error: `Ces comptes utilisent plusieurs devises. Pour les additionner, saisissez un taux de change vers ${refCurrency} pour : ${missing.join(', ')} (Réglages › Devises), ou choisissez un seul compte.`,
      };
    }
    converted = true;
    for (const a of accounts) {
      rates.set(a.id, a.currency === refCurrency ? 1 : fxRates.find((r) => r.currency === a.currency)!.rate);
    }
  } else if (accounts.length === 0) {
    currency = refCurrency;
  }
  const ids = new Set(accounts.map((a) => a.id));
  const conv = (accountId: number, cents: number) => (converted ? convertCents(cents, rates.get(accountId) ?? 1) : cents);

  const trades = data.trades
    .filter((t) => ids.has(t.accountId))
    .map((t) => (converted ? { ...t, grossCents: conv(t.accountId, t.grossCents), feesCents: conv(t.accountId, t.feesCents) } : t));
  const daysRaw = data.days.filter((d) => ids.has(d.accountId));
  const days = effectiveDays(
    converted
      ? daysRaw.map((d) => ({
          ...d,
          manualNetCents: d.manualNetCents == null ? null : conv(d.accountId, d.manualNetCents),
          manualFeesCents: d.manualFeesCents == null ? null : conv(d.accountId, d.manualFeesCents),
        }))
      : daysRaw,
    trades,
  );
  const movements = data.movements
    .filter((m) => ids.has(m.accountId))
    .map((m) => (converted ? { ...m, amountCents: conv(m.accountId, m.amountCents) } : m));
  const initialCapitalCents = accounts.reduce((s, a) => s + conv(a.id, a.initialCapitalCents), 0);
  return {
    ok: true,
    scope: {
      currency,
      accounts: converted ? accounts.map((a) => ({ ...a, initialCapitalCents: conv(a.id, a.initialCapitalCents), currency })) : accounts,
      days,
      movements,
      trades,
      initialCapitalCents,
      converted,
    },
  };
}

// ---------------------------------------------------------------------
// Solde
// ---------------------------------------------------------------------

export function movementSigned(m: Pick<Movement, 'kind' | 'amountCents'>): number {
  return m.kind === 'depot' ? m.amountCents : -m.amountCents;
}

/** Solde = capital initial + dépôts − retraits + somme des résultats nets (jusqu'à `upTo` inclus si fourni). */
export function balanceCents(scope: Scope, upTo?: string): number {
  const inRange = (d: string) => upTo == null || d <= upTo;
  const flows = scope.movements.filter((m) => inRange(m.date)).reduce((s, m) => s + movementSigned(m), 0);
  const nets = scope.days.filter((d) => inRange(d.date)).reduce((s, d) => s + d.netCents, 0);
  return scope.initialCapitalCents + flows + nets;
}

// ---------------------------------------------------------------------
// Série journalière : solde, rendement TWR, indice, drawdown
// ---------------------------------------------------------------------

export interface SeriesPoint {
  date: string;
  flowCents: number; // capital injecté + dépôts − retraits du jour
  netCents: number;
  feesCents: number;
  tradeCount: number;
  balanceBeforeCents: number;
  baseCents: number;
  balanceCents: number;
  dailyReturn: number | null;
  undefinedReturn: boolean; // résultat non nul sur une base ≤ 0
  index: number; // indice de performance, base 1
  peak: number;
  drawdown: number; // ≤ 0
}

export function buildSeries(scope: Scope): SeriesPoint[] {
  const flows = new Map<string, number>();
  const nets = new Map<string, { net: number; fees: number; count: number }>();
  const add = (d: string, v: number) => flows.set(d, (flows.get(d) ?? 0) + v);
  for (const m of scope.movements) add(m.date, movementSigned(m));
  for (const d of scope.days) {
    const cur = nets.get(d.date) ?? { net: 0, fees: 0, count: 0 };
    cur.net += d.netCents;
    cur.fees += d.feesCents;
    cur.count += d.tradeCount;
    nets.set(d.date, cur);
  }
  const allDates = [...new Set([...flows.keys(), ...nets.keys()])].sort();
  if (allDates.length === 0) return [];
  // capital initial injecté au premier jour d'activité de chaque compte
  for (const a of scope.accounts) {
    const own = [
      ...scope.movements.filter((m) => m.accountId === a.id).map((m) => m.date),
      ...scope.days.filter((d) => d.accountId === a.id).map((d) => d.date),
    ].sort();
    add(own[0] ?? allDates[0], a.initialCapitalCents);
  }
  const dates = [...new Set([...flows.keys(), ...nets.keys()])].sort();
  const out: SeriesPoint[] = [];
  let balance = 0;
  let index = 1;
  let peak = 1;
  for (const date of dates) {
    const flow = flows.get(date) ?? 0;
    const n = nets.get(date) ?? { net: 0, fees: 0, count: 0 };
    const base = balance + flow;
    let r: number | null = null;
    let undefinedReturn = false;
    if (base > 0) r = n.net / base;
    else undefinedReturn = n.net !== 0;
    if (r != null) index = Math.max(0, index * (1 + r));
    peak = Math.max(peak, index);
    const end = base + n.net;
    out.push({
      date,
      flowCents: flow,
      netCents: n.net,
      feesCents: n.fees,
      tradeCount: n.count,
      balanceBeforeCents: balance,
      baseCents: base,
      balanceCents: end,
      dailyReturn: r,
      undefinedReturn,
      index,
      peak,
      drawdown: peak > 0 ? index / peak - 1 : 0,
    });
    balance = end;
  }
  return out;
}

const within = (d: string, from?: string | null, to?: string | null) => (!from || d >= from) && (!to || d <= to);

export interface TwrResult {
  value: number | null;
  days: number; // jours avec un rendement défini
  undefinedDays: number;
}

/** Performance time-weighted sur une période (bornes incluses). */
export function twr(series: SeriesPoint[], from?: string | null, to?: string | null): TwrResult {
  let prod = 1;
  let days = 0;
  let undef = 0;
  for (const p of series) {
    if (!within(p.date, from, to)) continue;
    if (p.dailyReturn != null) {
      prod *= 1 + p.dailyReturn;
      days++;
    } else if (p.undefinedReturn) undef++;
  }
  return { value: days === 0 ? null : Math.max(-1, prod - 1), days, undefinedDays: undef };
}

export interface PerfPoint {
  date: string;
  perf: number; // performance cumulée depuis le début de la période
  drawdown: number;
  balanceCents: number;
}

/** Courbe de performance et de drawdown recalculées depuis le début de la période (indice = 1). */
export function performanceCurve(series: SeriesPoint[], from?: string | null, to?: string | null): PerfPoint[] {
  let index = 1;
  let peak = 1;
  const out: PerfPoint[] = [];
  for (const p of series) {
    if (!within(p.date, from, to)) continue;
    if (p.dailyReturn != null) index = Math.max(0, index * (1 + p.dailyReturn));
    peak = Math.max(peak, index);
    out.push({ date: p.date, perf: index - 1, drawdown: peak > 0 ? index / peak - 1 : 0, balanceCents: p.balanceCents });
  }
  return out;
}

export interface DrawdownStats {
  max: number; // le plus négatif, ex. -0.12
  maxDate: string | null;
  current: number;
  days: number;
}

export function drawdownStats(series: SeriesPoint[], from?: string | null, to?: string | null): DrawdownStats {
  const curve = performanceCurve(series, from, to);
  let max = 0;
  let maxDate: string | null = null;
  for (const p of curve) {
    if (p.drawdown < max) {
      max = p.drawdown;
      maxDate = p.date;
    }
  }
  return { max, maxDate, current: curve.length ? curve[curve.length - 1].drawdown : 0, days: curve.length };
}

// ---------------------------------------------------------------------
// Totaux par date (vue consolidée)
// ---------------------------------------------------------------------

export interface DailyTotal {
  date: string;
  netCents: number;
  feesCents: number;
  tradeCount: number;
}

export function dailyTotals(days: EffectiveDay[], from?: string | null, to?: string | null): DailyTotal[] {
  const map = new Map<string, DailyTotal>();
  for (const d of days) {
    if (!within(d.date, from, to)) continue;
    const cur = map.get(d.date) ?? { date: d.date, netCents: 0, feesCents: 0, tradeCount: 0 };
    cur.netCents += d.netCents;
    cur.feesCents += d.feesCents;
    cur.tradeCount += d.tradeCount;
    map.set(d.date, cur);
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function sumNet(days: EffectiveDay[], from?: string | null, to?: string | null): number {
  return days.filter((d) => within(d.date, from, to)).reduce((s, d) => s + d.netCents, 0);
}

// ---------------------------------------------------------------------
// Statistiques de résultats (trades ou journées)
// ---------------------------------------------------------------------

export interface OutcomeStats {
  count: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null;
  totalCents: number;
  grossProfitCents: number;
  grossLossCents: number; // valeur positive
  profitFactor: number | null; // Infinity si aucun perdant mais des gagnants
  avgWinCents: number | null;
  avgLossCents: number | null; // valeur négative
  payoffRatio: number | null;
  expectancyCents: number | null;
  maxWinStreak: number;
  maxLossStreak: number;
  currentStreak: { kind: 'gain' | 'perte' | null; length: number };
}

/** `values` : résultats nets en centimes, dans l'ordre chronologique. */
export function outcomeStats(values: number[]): OutcomeStats {
  let wins = 0, losses = 0, be = 0, gp = 0, gl = 0, total = 0;
  let maxW = 0, maxL = 0, runW = 0, runL = 0;
  for (const v of values) {
    total += v;
    if (v > 0) {
      wins++; gp += v; runW++; runL = 0;
    } else if (v < 0) {
      losses++; gl += -v; runL++; runW = 0;
    } else {
      be++; runW = 0; runL = 0;
    }
    maxW = Math.max(maxW, runW);
    maxL = Math.max(maxL, runL);
  }
  const decided = wins + losses;
  const avgWin = wins ? gp / wins : null;
  const avgLoss = losses ? -gl / losses : null;
  return {
    count: values.length,
    wins,
    losses,
    breakeven: be,
    winRate: decided ? wins / decided : null,
    totalCents: total,
    grossProfitCents: gp,
    grossLossCents: gl,
    profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : null,
    avgWinCents: avgWin,
    avgLossCents: avgLoss,
    payoffRatio: avgWin != null && avgLoss != null ? avgWin / -avgLoss : null,
    expectancyCents: values.length ? total / values.length : null,
    maxWinStreak: maxW,
    maxLossStreak: maxL,
    currentStreak: runW ? { kind: 'gain', length: runW } : runL ? { kind: 'perte', length: runL } : { kind: null, length: 0 },
  };
}

export function averageR(trades: Trade[]): { value: number | null; count: number } {
  const rs = trades.map(tradeR).filter((r): r is number => r != null);
  return { value: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null, count: rs.length };
}

export function sortTradesChrono(trades: Trade[]): Trade[] {
  return [...trades].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1)
      : (a.entryTime ?? '') !== (b.entryTime ?? '') ? ((a.entryTime ?? '') < (b.entryTime ?? '') ? -1 : 1)
      : a.id - b.id,
  );
}

// ---------------------------------------------------------------------
// Répartitions
// ---------------------------------------------------------------------

export interface BreakdownRow {
  key: string;
  count: number;
  netCents: number;
  winRate: number | null;
  avgCents: number | null;
  profitFactor: number | null;
}

/** Regroupe des éléments (un élément peut appartenir à plusieurs groupes, ex. plusieurs erreurs). */
export function breakdown<T>(items: T[], keysOf: (t: T) => string[], valueOf: (t: T) => number): BreakdownRow[] {
  const groups = new Map<string, number[]>();
  for (const it of items) {
    for (const k of keysOf(it)) {
      const arr = groups.get(k) ?? [];
      arr.push(valueOf(it));
      groups.set(k, arr);
    }
  }
  return [...groups.entries()].map(([key, vals]) => {
    const s = outcomeStats(vals);
    return { key, count: s.count, netCents: s.totalCents, winRate: s.winRate, avgCents: s.expectancyCents, profitFactor: s.profitFactor };
  });
}

export const weekdayKey = (date: string) => String(weekdayIndex(date));
export const hourKey = (time: string | null) => (time && /^\d{1,2}:/.test(time) ? String(parseInt(time, 10)) : 'Non renseignée');

// ---------------------------------------------------------------------
// Objectifs et limites
// ---------------------------------------------------------------------

export type AlertLevel = 'ok' | 'attention' | 'depasse';

export interface GoalStatus {
  monthNetCents: number;
  monthlyProgress: number | null;
  todayNetCents: number;
  dailyLossUsed: number | null;
  dailyLevel: AlertLevel;
  totalLossCents: number;
  totalLossUsed: number | null;
  totalLevel: AlertLevel;
}

const level = (used: number | null): AlertLevel => (used == null ? 'ok' : used >= 1 ? 'depasse' : used >= 0.75 ? 'attention' : 'ok');

/**
 * - Objectif mensuel : résultat net du mois / objectif.
 * - Perte du jour : perte nette du jour / perte maximale autorisée (0 si le jour est positif).
 * - Perte totale : perte nette cumulée depuis le début du compte (hors dépôts et retraits)
 *   / perte totale maximale autorisée (0 si le cumul est positif).
 * Alerte « attention » à partir de 75 % de la limite, « dépassée » à 100 %.
 */
export function goalStatus(goal: Goal | undefined, days: EffectiveDay[], today: string): GoalStatus {
  const own = goal ? days.filter((d) => d.accountId === goal.accountId) : [];
  const monthNet = sumNet(own, startOfMonth(today), endOfMonth(today));
  const todayNet = sumNet(own, today, today);
  const total = sumNet(own);
  const totalLoss = Math.max(0, -total);
  const dailyUsed = goal?.dailyMaxLossCents ? Math.max(0, -todayNet) / goal.dailyMaxLossCents : null;
  const totalUsed = goal?.totalMaxLossCents ? totalLoss / goal.totalMaxLossCents : null;
  return {
    monthNetCents: monthNet,
    monthlyProgress: goal?.monthlyTargetCents ? monthNet / goal.monthlyTargetCents : null,
    todayNetCents: todayNet,
    dailyLossUsed: dailyUsed,
    dailyLevel: level(dailyUsed),
    totalLossCents: totalLoss,
    totalLossUsed: totalUsed,
    totalLevel: level(totalUsed),
  };
}

// ---------------------------------------------------------------------
// Bilan d'une période
// ---------------------------------------------------------------------

export interface PeriodSummary {
  from: string;
  to: string;
  netCents: number;
  feesCents: number;
  performance: TwrResult;
  tradeCount: number;
  dayStats: OutcomeStats; // par journée (totaux consolidés par date)
  tradeStats: OutcomeStats | null; // si des trades détaillés existent
  bestDay: DailyTotal | null;
  worstDay: DailyTotal | null;
  avgDiscipline: { value: number | null; count: number };
  avgMood: { value: number | null; count: number };
  planRespect: { rate: number | null; count: number };
  maxDrawdown: number;
}

const avg = (vals: number[]) => ({ value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, count: vals.length });

export function periodSummary(scope: Scope, series: SeriesPoint[], from: string, to: string): PeriodSummary {
  const totals = dailyTotals(scope.days, from, to);
  const accDays = scope.days.filter((d) => within(d.date, from, to));
  const trades = sortTradesChrono(scope.trades.filter((t) => within(t.date, from, to)));
  const best = totals.reduce<DailyTotal | null>((b, d) => (!b || d.netCents > b.netCents ? d : b), null);
  const worst = totals.reduce<DailyTotal | null>((w, d) => (!w || d.netCents < w.netCents ? d : w), null);
  const recs = accDays.map((d) => d.record).filter((r): r is DayRecord => r != null);
  const plan = recs.filter((r) => r.planRespected != null);
  return {
    from,
    to,
    netCents: totals.reduce((s, d) => s + d.netCents, 0),
    feesCents: totals.reduce((s, d) => s + d.feesCents, 0),
    performance: twr(series, from, to),
    tradeCount: totals.reduce((s, d) => s + d.tradeCount, 0),
    dayStats: outcomeStats(totals.map((d) => d.netCents)),
    tradeStats: trades.length ? outcomeStats(trades.map(tradeNetCents)) : null,
    bestDay: best,
    worstDay: worst,
    avgDiscipline: avg(recs.filter((r) => r.discipline != null).map((r) => r.discipline!)),
    avgMood: avg(recs.filter((r) => r.mood != null).map((r) => r.mood!)),
    planRespect: { rate: plan.length ? plan.filter((r) => r.planRespected).length / plan.length : null, count: plan.length },
    maxDrawdown: drawdownStats(series, from, to).max,
  };
}

/** Bornes d'une fenêtre glissante utile au tableau de bord. */
export function windowOf(kind: 'jour' | 'semaine' | 'mois' | 'annee', today: string): [string, string] {
  switch (kind) {
    case 'jour':
      return [today, today];
    case 'semaine': {
      const wd = weekdayIndex(today);
      return [addDays(today, -wd), addDays(today, 6 - wd)];
    }
    case 'mois':
      return [startOfMonth(today), endOfMonth(today)];
    case 'annee':
      return [today.slice(0, 4) + '-01-01', today.slice(0, 4) + '-12-31'];
  }
}
