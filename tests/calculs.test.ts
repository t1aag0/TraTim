import { describe, expect, it } from 'vitest';
import {
  averageR, balanceCents, breakdown, buildScope, buildSeries, drawdownStats, effectiveDays, goalStatus,
  outcomeStats, performanceCurve, periodSummary, sumNet, tradeNetCents, tradeR, twr, windowOf,
} from '../shared/calculs';
import type { Account, AppData, DayRecord, Movement, Trade } from '../shared/types';

// ---------- fabriques de données ----------
const acc = (id: number, capital: number, currency = 'EUR'): Account => ({
  id, name: `C${id}`, broker: '', type: 'reel', currency, initialCapitalCents: capital, archived: false,
});
let nid = 1;
const day = (accountId: number, date: string, net: number | null, extra: Partial<DayRecord> = {}): DayRecord => ({
  id: nid++, accountId, date, manualNetCents: net, manualFeesCents: null, manualTradeCount: null,
  note: '', mood: null, discipline: null, planRespected: null, ...extra,
});
const mov = (accountId: number, date: string, kind: 'depot' | 'retrait', amount: number): Movement => ({
  id: nid++, accountId, date, kind, amountCents: amount, comment: '',
});
const trade = (accountId: number, date: string, gross: number, fees = 0, extra: Partial<Trade> = {}): Trade => ({
  id: nid++, accountId, date, entryTime: null, exitTime: null, asset: 'DAX', side: 'long', entryPrice: null,
  exitPrice: null, size: null, stopPrice: null, targetPrice: null, grossCents: gross, feesCents: fees, manualR: null,
  strategyId: null, tagIds: [], errorIds: [], comment: '', attachments: [], ...extra,
});
const data = (p: Partial<AppData>): Pick<AppData, 'accounts' | 'days' | 'trades' | 'movements'> => ({
  accounts: [], days: [], trades: [], movements: [], ...p,
});
const scopeOf = (d: ReturnType<typeof data>, ids: number[] | 'tous' = 'tous', fx: { currency: string; rate: number }[] = []) => {
  const r = buildScope(d, ids, 'EUR', fx);
  if (!r.ok) throw new Error(r.error);
  return r.scope;
};

// =====================================================================
// Exemple vérifié à la main n°1 : dépôt en cours de période
// ---------------------------------------------------------------------
// Capital initial 10 000 €.
// J1 (02/12) : +200 €         base 10 000        r = 200/10 000   = +2 %
// J2 (03/12) : dépôt 4 800 €, +300 €
//              base = 10 200 + 4 800 = 15 000     r = 300/15 000   = +2 %
// J3 (04/12) : −765 €         base 15 300        r = −765/15 300  = −5 %
// Solde = 10 000 + 4 800 + (200 + 300 − 765) = 14 800 − 265 = 14 535 €
// TWR = 1,02 × 1,02 × 0,95 − 1 = 0,98838 − 1 = −1,162 %
// (Le calcul naïf sur le solde donnerait +45,35 % : faux, à cause du dépôt.)
// Drawdown : indice 1 → 1,02 → 1,0404 → 0,98838 ; plus haut 1,0404
//            0,98838 / 1,0404 − 1 = −5 % exactement.
// =====================================================================
describe('Exemple 1 — dépôt en cours de période', () => {
  const d = data({
    accounts: [acc(1, 1_000_000)],
    days: [day(1, '2026-12-04', -76_500), day(1, '2026-12-02', 20_000), day(1, '2026-12-03', 30_000)], // ordre volontairement mélangé
    movements: [mov(1, '2026-12-03', 'depot', 480_000)],
  });
  const scope = scopeOf(d);
  const series = buildSeries(scope);

  it('calcule le solde sans compter le dépôt comme un gain', () => {
    expect(balanceCents(scope)).toBe(1_453_500);
    expect(series.at(-1)!.balanceCents).toBe(1_453_500);
    expect(sumNet(scope.days)).toBe(-26_500);
  });
  it('prend le dépôt en compte en début de journée', () => {
    expect(series[1].baseCents).toBe(1_500_000);
    expect(series[1].dailyReturn).toBeCloseTo(0.02, 12);
  });
  it('calcule la performance time-weighted', () => {
    expect(series.map((p) => p.dailyReturn)).toEqual([0.02, 0.02, -0.05]);
    expect(twr(series).value).toBeCloseTo(-0.01162, 10);
    expect(twr(series).days).toBe(3);
  });
  it('calcule le drawdown sur la courbe de performance', () => {
    const dd = drawdownStats(series);
    expect(dd.max).toBeCloseTo(-0.05, 12);
    expect(dd.current).toBeCloseTo(-0.05, 12);
    expect(dd.maxDate).toBe('2026-12-04');
  });
  it('limite la performance à une sous-période', () => {
    expect(twr(series, '2026-12-03', '2026-12-04').value).toBeCloseTo(1.02 * 0.95 - 1, 12);
    expect(performanceCurve(series, '2026-12-03').map((p) => +p.perf.toFixed(4))).toEqual([0.02, -0.031]);
  });
  it('donne le solde à une date', () => {
    expect(balanceCents(scope, '2026-12-02')).toBe(1_020_000);
    expect(balanceCents(scope, '2026-12-01')).toBe(1_000_000);
  });
});

// =====================================================================
// Exemple vérifié à la main n°2 : série de pertes (trades)
// ---------------------------------------------------------------------
// Résultats nets : +100, −50, −30, −20, +40, −10 (€)
// Gagnants 2, perdants 4  → taux de réussite 2/6 = 33,33 %
// Gains bruts 140, pertes brutes 110 → profit factor 140/110 = 1,2727
// Gain moyen 70, perte moyenne −27,5 → ratio gain/perte 70/27,5 = 2,5455
// Espérance = (100 − 50 − 30 − 20 + 40 − 10) / 6 = 30/6 = 5 € par trade
// Plus longue série perdante : 3 (−50, −30, −20) ; gagnante : 1
// Série en cours : 1 perte
// =====================================================================
describe('Exemple 2 — série de pertes', () => {
  const s = outcomeStats([10_000, -5_000, -3_000, -2_000, 4_000, -1_000]);
  it('compte gagnants et perdants', () => {
    expect([s.count, s.wins, s.losses, s.breakeven]).toEqual([6, 2, 4, 0]);
    expect(s.winRate).toBeCloseTo(1 / 3, 12);
  });
  it('calcule profit factor, moyennes, ratio et espérance', () => {
    expect(s.grossProfitCents).toBe(14_000);
    expect(s.grossLossCents).toBe(11_000);
    expect(s.profitFactor).toBeCloseTo(14 / 11, 12);
    expect(s.avgWinCents).toBe(7_000);
    expect(s.avgLossCents).toBe(-2_750);
    expect(s.payoffRatio).toBeCloseTo(7000 / 2750, 12);
    expect(s.expectancyCents).toBe(500);
    expect(s.totalCents).toBe(3_000);
  });
  it('détecte les séries', () => {
    expect(s.maxLossStreak).toBe(3);
    expect(s.maxWinStreak).toBe(1);
    expect(s.currentStreak).toEqual({ kind: 'perte', length: 1 });
  });
  it('enchaîne les pertes journalières dans le drawdown', () => {
    // Capital 1 000 € ; −100 puis −90 puis −81 : chaque jour −10 %
    const d = data({
      accounts: [acc(1, 100_000)],
      days: [day(1, '2026-01-05', -10_000), day(1, '2026-01-06', -9_000), day(1, '2026-01-07', -8_100)],
    });
    const series = buildSeries(scopeOf(d));
    expect(series.map((p) => p.dailyReturn)).toEqual([-0.1, -0.1, -0.1]);
    expect(drawdownStats(series).max).toBeCloseTo(0.9 ** 3 - 1, 12); // −27,1 %
    expect(series.at(-1)!.balanceCents).toBe(72_900);
  });
});

describe('Retrait en cours de période', () => {
  // Capital 5 000. J1 +500 (r = 10 %). J2 retrait 2 750 : base 2 750, +275 (r = 10 %).
  // TWR = 1,1 × 1,1 − 1 = 21 %. Solde = 5 000 − 2 750 + 775 = 3 025.
  // Le retrait ne crée aucun drawdown.
  const d = data({
    accounts: [acc(1, 500_000)],
    days: [day(1, '2026-03-02', 50_000), day(1, '2026-03-03', 27_500)],
    movements: [mov(1, '2026-03-03', 'retrait', 275_000)],
  });
  const scope = scopeOf(d);
  const series = buildSeries(scope);
  it('neutralise le retrait', () => {
    expect(twr(series).value).toBeCloseTo(0.21, 12);
    expect(balanceCents(scope)).toBe(302_500);
    expect(drawdownStats(series).max).toBe(0);
  });
});

describe('Cas limites', () => {
  it('aucune donnée', () => {
    const scope = scopeOf(data({}));
    const series = buildSeries(scope);
    expect(series).toEqual([]);
    expect(balanceCents(scope)).toBe(0);
    expect(twr(series)).toEqual({ value: null, days: 0, undefinedDays: 0 });
    expect(drawdownStats(series)).toEqual({ max: 0, maxDate: null, current: 0, days: 0 });
    const s = outcomeStats([]);
    expect([s.winRate, s.profitFactor, s.avgWinCents, s.avgLossCents, s.payoffRatio, s.expectancyCents]).toEqual([null, null, null, null, null, null]);
  });
  it('compte sans activité : solde = capital initial', () => {
    const scope = scopeOf(data({ accounts: [acc(1, 123_456)] }));
    expect(balanceCents(scope)).toBe(123_456);
    expect(buildSeries(scope)).toEqual([]);
  });
  it('solde nul : rendement non défini, signalé, sans division par zéro', () => {
    // capital 0, perte de 50 le premier jour, dépôt 1 000 le lendemain puis +100
    const d = data({
      accounts: [acc(1, 0)],
      days: [day(1, '2026-02-02', -5_000), day(1, '2026-02-03', 10_000)],
      movements: [mov(1, '2026-02-03', 'depot', 100_000)],
    });
    const scope = scopeOf(d);
    const series = buildSeries(scope);
    expect(series[0].dailyReturn).toBeNull();
    expect(series[0].undefinedReturn).toBe(true);
    // base J2 = −50 + 1 000 = 950 → r = 100 / 950
    expect(series[1].dailyReturn).toBeCloseTo(100 / 950, 12);
    const t = twr(series);
    expect(t.days).toBe(1);
    expect(t.undefinedDays).toBe(1);
    expect(balanceCents(scope)).toBe(105_000);
  });
  it('perte supérieure au solde : performance bornée à −100 %', () => {
    const d = data({ accounts: [acc(1, 10_000)], days: [day(1, '2026-02-02', -15_000)] });
    const series = buildSeries(scopeOf(d));
    expect(twr(series).value).toBe(-1);
    expect(series[0].index).toBe(0);
    expect(drawdownStats(series).max).toBe(-1);
  });
  it('profit factor infini sans perte, null sans trade décisif', () => {
    expect(outcomeStats([100, 200]).profitFactor).toBe(Infinity);
    expect(outcomeStats([0, 0]).profitFactor).toBeNull();
    expect(outcomeStats([0, 0]).winRate).toBeNull();
  });
  it('un résultat nul interrompt les séries', () => {
    const s = outcomeStats([-1, -1, 0, -1]);
    expect(s.maxLossStreak).toBe(2);
    expect(s.breakeven).toBe(1);
    expect(s.currentStreak).toEqual({ kind: 'perte', length: 1 });
  });
  it('saisie antidatée : tout se recalcule', () => {
    const base = data({ accounts: [acc(1, 100_000)], days: [day(1, '2026-05-10', 10_000)] });
    const before = buildSeries(scopeOf(base));
    expect(before[0].dailyReturn).toBeCloseTo(0.1, 12);
    const after = data({ ...base, days: [...base.days, day(1, '2026-05-01', -50_000)] });
    const s2 = buildSeries(scopeOf(after));
    expect(s2.map((p) => p.date)).toEqual(['2026-05-01', '2026-05-10']);
    expect(s2[0].dailyReturn).toBeCloseTo(-0.5, 12);
    expect(s2[1].dailyReturn).toBeCloseTo(100 / 500, 12); // 100 € sur 500 €
    expect(twr(s2).value).toBeCloseTo(0.5 * 1.2 - 1, 12);
  });
});

describe('Journées et trades — pas de double comptage', () => {
  it('ignore les valeurs manuelles quand des trades existent', () => {
    const days = [day(1, '2026-06-01', 99_999, { manualFeesCents: 500, manualTradeCount: 7, mood: 4 })];
    const trades = [trade(1, '2026-06-01', 10_000, 300), trade(1, '2026-06-01', -4_000, 200)];
    const eff = effectiveDays(days, trades);
    expect(eff).toHaveLength(1);
    expect(eff[0]).toMatchObject({ netCents: 5_500, feesCents: 500, tradeCount: 2, fromTrades: true });
    expect(eff[0].record?.mood).toBe(4);
  });
  it('utilise la saisie manuelle sans trade', () => {
    const eff = effectiveDays([day(1, '2026-06-02', -1_234, { manualFeesCents: 100, manualTradeCount: 3 })], []);
    expect(eff[0]).toMatchObject({ netCents: -1_234, feesCents: 100, tradeCount: 3, fromTrades: false });
  });
  it('net = brut − frais', () => {
    expect(tradeNetCents({ grossCents: 10_000, feesCents: 450 })).toBe(9_550);
  });
});

describe('R multiple', () => {
  it('long : entrée 100, stop 98, sortie 104 → +2R', () => {
    expect(tradeR({ manualR: null, side: 'long', entryPrice: 100, stopPrice: 98, exitPrice: 104 })).toBeCloseTo(2, 12);
  });
  it('short : entrée 50, stop 51, sortie 48 → +2R ; sortie 51,5 → −1,5R', () => {
    expect(tradeR({ manualR: null, side: 'short', entryPrice: 50, stopPrice: 51, exitPrice: 48 })).toBeCloseTo(2, 12);
    expect(tradeR({ manualR: null, side: 'short', entryPrice: 50, stopPrice: 51, exitPrice: 51.5 })).toBeCloseTo(-1.5, 12);
  });
  it('valeur manuelle prioritaire, stop absent ou égal à l’entrée → null', () => {
    expect(tradeR({ manualR: 0.7, side: 'long', entryPrice: 1, stopPrice: 0, exitPrice: 5 })).toBe(0.7);
    expect(tradeR({ manualR: null, side: 'long', entryPrice: 1, stopPrice: null, exitPrice: 5 })).toBeNull();
    expect(tradeR({ manualR: null, side: 'long', entryPrice: 1, stopPrice: 1, exitPrice: 5 })).toBeNull();
  });
  it('R moyen', () => {
    const ts = [trade(1, '2026-01-01', 0, 0, { manualR: 2 }), trade(1, '2026-01-01', 0, 0, { manualR: -1 }), trade(1, '2026-01-01', 0)];
    expect(averageR(ts)).toEqual({ value: 0.5, count: 2 });
  });
});

describe('Devises', () => {
  const d = data({
    accounts: [acc(1, 100_000, 'EUR'), acc(2, 100_000, 'USD')],
    days: [day(1, '2026-01-02', 1_000), day(2, '2026-01-02', 1_000)],
  });
  it("refuse d'additionner deux devises sans taux", () => {
    const r = buildScope(d, 'tous', 'EUR', []);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missingRates).toEqual(['USD']);
  });
  it('convertit avec un taux saisi', () => {
    const scope = scopeOf(d, 'tous', [{ currency: 'USD', rate: 0.9 }]);
    expect(scope.currency).toBe('EUR');
    expect(balanceCents(scope)).toBe(100_000 + 90_000 + 1_000 + 900);
  });
  it('un seul compte : pas de conversion', () => {
    const scope = scopeOf(d, [2]);
    expect(scope.currency).toBe('USD');
    expect(balanceCents(scope)).toBe(101_000);
  });
});

describe('Vue consolidée : capital injecté au premier jour de chaque compte', () => {
  // Compte 1 : 1 000 € dès le 01/01, +100 le 01/01 (r = 10 %).
  // Compte 2 : 1 000 € qui démarre le 02/01, +110 le 02/01.
  // Base du 02/01 = 1 100 + 1 000 = 2 100 → r = 110/2 100.
  const d = data({
    accounts: [acc(1, 100_000), acc(2, 100_000)],
    days: [day(1, '2026-01-01', 10_000), day(2, '2026-01-02', 11_000)],
  });
  it('ne dilue pas le premier jour', () => {
    const series = buildSeries(scopeOf(d));
    expect(series[0].dailyReturn).toBeCloseTo(0.1, 12);
    expect(series[1].baseCents).toBe(210_000);
    expect(series[1].dailyReturn).toBeCloseTo(110 / 2100, 12);
  });
});

describe('Répartitions, objectifs, bilans', () => {
  it('regroupe par clé (un trade peut avoir plusieurs erreurs)', () => {
    const ts = [trade(1, '2026-01-01', 100, 0, { errorIds: [1, 2] }), trade(1, '2026-01-01', -50, 0, { errorIds: [1] })];
    const rows = breakdown(ts, (t) => t.errorIds.map(String), tradeNetCents);
    expect(rows.find((r) => r.key === '1')).toMatchObject({ count: 2, netCents: 50, winRate: 0.5 });
    expect(rows.find((r) => r.key === '2')).toMatchObject({ count: 1, netCents: 100 });
  });
  it('alerte à 75 % et 100 % de la limite', () => {
    const eff = effectiveDays([day(1, '2026-12-09', -7_500), day(1, '2026-12-01', 20_000)], []);
    const g = goalStatus({ accountId: 1, monthlyTargetCents: 50_000, dailyMaxLossCents: 10_000, totalMaxLossCents: 100_000 }, eff, '2026-12-09');
    expect(g.monthNetCents).toBe(12_500);
    expect(g.monthlyProgress).toBeCloseTo(0.25, 12);
    expect(g.dailyLossUsed).toBeCloseTo(0.75, 12);
    expect(g.dailyLevel).toBe('attention');
    expect(g.totalLossCents).toBe(0);
    expect(g.totalLevel).toBe('ok');
    const g2 = goalStatus({ accountId: 1, monthlyTargetCents: null, dailyMaxLossCents: 5_000, totalMaxLossCents: null }, eff, '2026-12-09');
    expect(g2.dailyLevel).toBe('depasse');
    expect(goalStatus(undefined, eff, '2026-12-09').dailyLossUsed).toBeNull();
  });
  it('résume une période', () => {
    const d = data({
      accounts: [acc(1, 100_000)],
      days: [
        day(1, '2026-12-07', 2_000, { discipline: 4, mood: 3, planRespected: true }),
        day(1, '2026-12-08', -1_000, { discipline: 2, planRespected: false }),
        day(1, '2026-12-01', 500),
      ],
    });
    const scope = scopeOf(d);
    const s = periodSummary(scope, buildSeries(scope), '2026-12-07', '2026-12-13');
    expect(s.netCents).toBe(1_000);
    expect(s.dayStats.count).toBe(2);
    expect(s.bestDay?.date).toBe('2026-12-07');
    expect(s.worstDay?.date).toBe('2026-12-08');
    expect(s.avgDiscipline).toEqual({ value: 3, count: 2 });
    expect(s.planRespect).toEqual({ rate: 0.5, count: 2 });
    expect(s.tradeStats).toBeNull();
  });
  it('fenêtres du tableau de bord (semaine du lundi au dimanche)', () => {
    expect(windowOf('semaine', '2026-12-09')).toEqual(['2026-12-07', '2026-12-13']);
    expect(windowOf('mois', '2026-02-10')).toEqual(['2026-02-01', '2026-02-28']);
    expect(windowOf('annee', '2026-02-10')).toEqual(['2026-01-01', '2026-12-31']);
  });
});
