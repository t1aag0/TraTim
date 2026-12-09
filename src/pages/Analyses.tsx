import { useMemo, useState, type ReactNode } from 'react';
import { BarChart3, PieChart } from 'lucide-react';
import {
  MIN_JOURS_FIABLE, MIN_TRADES_FIABLE, averageR, breakdown, dailyTotals, drawdownStats, hourKey, outcomeStats,
  sortTradesChrono, tradeNetCents, twr, weekdayKey, type BreakdownRow,
} from '../../shared/calculs';
import { WEEKDAYS_FR } from '../../shared/dates';
import { useApp } from '../lib/store';
import { INFO } from '../lib/infos';
import { MOODS, fmtDate, fmtDateJour, fmtNum, fmtPct } from '../lib/format';
import { Card, EmptyState, Money, Pct, SampleBadge, Segmented, Stat, cx } from '../components/ui';
import { BreakdownBars } from '../components/charts';
import { PageTitle, ScopeGuard, periodLabel, type ScopedView } from '../components/common';

export default function Analyses() {
  return <ScopeGuard>{(v) => <Inner {...v} />}</ScopeGuard>;
}

interface Group {
  id: string;
  title: string;
  basis: 'trades' | 'jours';
  rows: (BreakdownRow & { label: string })[];
  empty?: string;
}

function Inner({ scope, series, from, to }: ScopedView) {
  const data = useApp().data!;
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to);
  const trades = useMemo(() => sortTradesChrono(scope.trades.filter((t) => inRange(t.date))), [scope, from, to]);
  const totals = useMemo(() => dailyTotals(scope.days, from, to), [scope, from, to]);
  const accDays = useMemo(() => scope.days.filter((d) => inRange(d.date)), [scope, from, to]);
  const [base, setBase] = useState<'trades' | 'jours'>(trades.length ? 'trades' : 'jours');
  const basis = base === 'trades' && trades.length ? 'trades' : 'jours';
  const cur = scope.currency;

  const s = useMemo(() => outcomeStats(basis === 'trades' ? trades.map(tradeNetCents) : totals.map((d) => d.netCents)), [basis, trades, totals]);
  const unit = basis === 'trades' ? 'trades' : 'jours';
  const min = basis === 'trades' ? MIN_TRADES_FIABLE : MIN_JOURS_FIABLE;
  const dd = useMemo(() => drawdownStats(series, from, to), [series, from, to]);
  const perf = useMemo(() => twr(series, from, to), [series, from, to]);
  const avgR = useMemo(() => averageR(trades), [trades]);
  const best = totals.reduce<(typeof totals)[number] | null>((b, d) => (!b || d.netCents > b.netCents ? d : b), null);
  const worst = totals.reduce<(typeof totals)[number] | null>((w, d) => (!w || d.netCents < w.netCents ? d : w), null);
  const fees = totals.reduce((a, d) => a + d.feesCents, 0);
  const b = (n: number) => <SampleBadge n={n} min={min} unit={unit} />;
  const bd = (n: number) => <SampleBadge n={n} min={MIN_JOURS_FIABLE} unit="jours" />;

  const groups = useMemo<Group[]>(() => {
    const nm = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name;
    const withLabel = (rows: BreakdownRow[], label: (k: string) => string) => rows.map((r) => ({ ...r, label: label(r.key) }));
    const byNet = (rows: (BreakdownRow & { label: string })[]) => rows.sort((a, b) => b.netCents - a.netCents);
    const byKeyNum = (rows: (BreakdownRow & { label: string })[]) => rows.sort((a, b) => (Number(a.key) || 99) - (Number(b.key) || 99));
    const noTrades = 'Ajoutez des trades détaillés pour voir cette répartition.';
    const recDays = accDays.filter((d) => d.record);
    const wdRows =
      basis === 'trades'
        ? breakdown(trades, (t) => [weekdayKey(t.date)], tradeNetCents)
        : breakdown(totals, (d) => [weekdayKey(d.date)], (d) => d.netCents);
    return [
      { id: 'actif', title: 'Par actif', basis: 'trades', rows: byNet(withLabel(breakdown(trades, (t) => [t.asset], tradeNetCents), (k) => k)), empty: noTrades },
      { id: 'strategie', title: 'Par stratégie', basis: 'trades', rows: byNet(withLabel(breakdown(trades, (t) => [String(t.strategyId ?? '')], tradeNetCents), (k) => (k ? nm(data.strategies, Number(k)) ?? 'Supprimée' : 'Sans stratégie'))), empty: noTrades },
      { id: 'jour', title: 'Par jour de la semaine', basis, rows: byKeyNum(withLabel(wdRows, (k) => WEEKDAYS_FR[Number(k)])) },
      { id: 'heure', title: "Par heure d'entrée", basis: 'trades', rows: withLabel(breakdown(trades, (t) => [hourKey(t.entryTime)], tradeNetCents), (k) => (k === 'Non renseignée' ? k : `${k} h`)).sort((a, b) => (a.key === 'Non renseignée' ? 1 : b.key === 'Non renseignée' ? -1 : Number(a.key) - Number(b.key))), empty: noTrades },
      { id: 'sens', title: 'Long / short', basis: 'trades', rows: withLabel(breakdown(trades, (t) => [t.side], tradeNetCents), (k) => (k === 'long' ? 'Long' : 'Short')), empty: noTrades },
      { id: 'humeur', title: 'Par humeur', basis: 'jours', rows: byKeyNum(withLabel(breakdown(recDays, (d) => [String(d.record!.mood ?? '')], (d) => d.netCents), (k) => (k ? `${k} — ${MOODS[Number(k) - 1]}` : 'Non renseignée'))), empty: 'Renseignez l’humeur dans vos journées.' },
      { id: 'discipline', title: 'Par discipline', basis: 'jours', rows: byKeyNum(withLabel(breakdown(recDays, (d) => [String(d.record!.discipline ?? '')], (d) => d.netCents), (k) => (k ? `${k} / 5` : 'Non renseignée'))), empty: 'Renseignez la discipline dans vos journées.' },
      { id: 'erreur', title: 'Par erreur', basis: 'trades', rows: byNet(withLabel(breakdown(trades, (t) => (t.errorIds.length ? t.errorIds.map(String) : ['']), tradeNetCents), (k) => (k ? nm(data.errorTypes, Number(k)) ?? 'Supprimée' : 'Sans erreur'))), empty: noTrades },
    ];
  }, [trades, totals, accDays, basis, data]);

  const kpis: { label: string; info: string; value: ReactNode; badge?: ReactNode; sub?: ReactNode }[] = [
    { label: 'Résultat net', info: INFO.netTotal, value: <Money cents={s.totalCents} currency={cur} sign colored animated />, badge: b(s.count), sub: <>Frais <Money cents={fees} currency={cur} /></> },
    { label: 'Performance (TWR)', info: INFO.twr, value: <Pct value={perf.value} />, badge: bd(perf.days) },
    { label: 'Taux de réussite', info: INFO.winRate, value: fmtPct(s.winRate, { decimals: 1 }), badge: b(s.wins + s.losses), sub: <>{s.wins} gagnants · {s.losses} perdants{s.breakeven ? ` · ${s.breakeven} nuls` : ''}</> },
    { label: 'Profit factor', info: INFO.profitFactor, value: <span className={cx(s.profitFactor != null && (s.profitFactor >= 1 ? 'text-pos' : 'text-neg'))}>{fmtNum(s.profitFactor, 2)}</span>, badge: b(s.count) },
    { label: 'Gain moyen', info: INFO.avgWin, value: <Money cents={s.avgWinCents == null ? null : Math.round(s.avgWinCents)} currency={cur} sign colored />, badge: b(s.wins) },
    { label: 'Perte moyenne', info: INFO.avgLoss, value: <Money cents={s.avgLossCents == null ? null : Math.round(s.avgLossCents)} currency={cur} sign colored />, badge: b(s.losses) },
    { label: 'Ratio gain/perte', info: INFO.payoff, value: fmtNum(s.payoffRatio, 2), badge: b(s.wins + s.losses) },
    { label: `Espérance par ${basis === 'trades' ? 'trade' : 'jour'}`, info: INFO.expectancy, value: <Money cents={s.expectancyCents == null ? null : Math.round(s.expectancyCents)} currency={cur} sign colored />, badge: b(s.count) },
    { label: 'R moyen', info: INFO.avgR, value: <span className={cx(avgR.value != null && (avgR.value >= 0 ? 'text-pos' : 'text-neg'))}>{avgR.value == null ? '—' : `${fmtNum(avgR.value, 2, true)} R`}</span>, badge: <SampleBadge n={avgR.count} min={MIN_TRADES_FIABLE} unit="trades" /> },
    { label: 'Drawdown maximal', info: INFO.ddMax, value: <Pct value={dd.max} />, badge: bd(dd.days), sub: dd.maxDate ? <>le {fmtDate(dd.maxDate)}</> : undefined },
    { label: 'Drawdown actuel', info: INFO.ddActuel, value: <Pct value={dd.current} />, badge: bd(dd.days) },
    { label: 'Séries max (gain / perte)', info: INFO.streaks, value: <><span className="text-pos">{s.maxWinStreak}</span> <span className="text-doux">/</span> <span className="text-neg">{s.maxLossStreak}</span></>, badge: b(s.count) },
    { label: 'Série en cours', info: INFO.currentStreak, value: s.currentStreak.kind ? <span className={s.currentStreak.kind === 'gain' ? 'text-pos' : 'text-neg'}>{s.currentStreak.length} {s.currentStreak.kind === 'gain' ? 'gain' : 'perte'}{s.currentStreak.length > 1 ? 's' : ''}</span> : '—', badge: b(s.count) },
    { label: 'Meilleur jour', info: INFO.bestDay, value: <Money cents={best?.netCents} currency={cur} sign colored />, sub: best ? fmtDateJour(best.date) : undefined, badge: bd(totals.length) },
    { label: 'Pire jour', info: INFO.worstDay, value: <Money cents={worst?.netCents} currency={cur} sign colored />, sub: worst ? fmtDateJour(worst.date) : undefined, badge: bd(totals.length) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Analyses"
        subtitle={periodLabel(from, to, fmtDate) + (scope.converted ? ` · converti en ${cur}` : '')}
        actions={
          <div className="flex items-center gap-2 text-xs text-doux">
            Calcul par
            <Segmented
              ariaLabel="Base de calcul"
              size="sm"
              value={basis}
              onChange={setBase}
              options={[
                { value: 'trades', label: `Trade (${trades.length})`, title: trades.length ? undefined : 'Aucun trade détaillé sur la période' },
                { value: 'jours', label: `Journée (${totals.length})` },
              ]}
            />
          </div>
        }
      />
      {base === 'trades' && !trades.length && (
        <p className="text-sm text-doux">Aucun trade détaillé sur la période : les statistiques sont calculées par journée.</p>
      )}
      {!totals.length ? (
        <Card>
          <EmptyState icon={<BarChart3 size={32} />} title="Aucune donnée sur cette période" text="Changez de période ou saisissez des journées." />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {kpis.map((k, i) => (
              <Stat key={k.label} label={k.label} info={k.info} badge={k.badge} sub={k.sub} delay={i}>
                {k.value}
              </Stat>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {groups.map((g, i) => (
              <BreakdownCard key={g.id} group={g} currency={cur} delay={i + 4} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function BreakdownCard({ group, currency, delay }: { group: Group; currency: string; delay: number }) {
  const unit = group.basis;
  const min = unit === 'trades' ? MIN_TRADES_FIABLE : MIN_JOURS_FIABLE;
  const total = group.rows.reduce((s, r) => s + r.count, 0);
  const [view, setView] = useState<'graphique' | 'tableau'>('graphique');
  return (
    <Card
      title={group.title}
      icon={<PieChart size={16} />}
      delay={delay}
      info={`Résultat net, nombre de ${unit}, taux de réussite et moyenne par groupe.\nUn groupe de moins de ${min} ${unit} est signalé comme échantillon faible.${group.id === 'erreur' ? '\nUn trade avec plusieurs erreurs compte dans chacune.' : ''}`}
      actions={
        group.rows.length ? (
          <Segmented ariaLabel="Affichage" size="sm" value={view} onChange={setView} options={[{ value: 'graphique', label: 'Graphique' }, { value: 'tableau', label: 'Tableau' }]} />
        ) : undefined
      }
    >
      {!group.rows.length ? (
        <p className="py-6 text-center text-sm text-doux">{group.empty ?? 'Aucune donnée.'}</p>
      ) : view === 'graphique' ? (
        <BreakdownBars rows={group.rows.map((r) => ({ label: r.label, value: r.netCents, count: r.count }))} currency={currency} unit={unit} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-doux">
              <tr>
                <th className="py-1.5 pr-2 font-medium">Groupe</th>
                <th className="px-2 py-1.5 text-right font-medium">{unit === 'trades' ? 'Trades' : 'Jours'}</th>
                <th className="px-2 py-1.5 text-right font-medium">Net</th>
                <th className="px-2 py-1.5 text-right font-medium">Réussite</th>
                <th className="py-1.5 pl-2 text-right font-medium">Moyenne</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((r) => (
                <tr key={r.key} className="border-t border-bord/40">
                  <td className="py-1.5 pr-2">{r.label}</td>
                  <td className={cx('chiffres px-2 py-1.5 text-right', r.count < min && 'text-alerte')} title={r.count < min ? 'Échantillon faible' : undefined}>
                    {r.count}
                    {r.count < min && ' ⚠'}
                  </td>
                  <td className="px-2 py-1.5 text-right"><Money cents={r.netCents} currency={currency} sign colored /></td>
                  <td className="chiffres px-2 py-1.5 text-right">{fmtPct(r.winRate, { decimals: 0 })}</td>
                  <td className="py-1.5 pl-2 text-right"><Money cents={r.avgCents == null ? null : Math.round(r.avgCents)} currency={currency} sign colored /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-doux">
        Basé sur {total} {unit === 'trades' ? 'trade(s)' : 'journée(s)'}{group.id === 'erreur' ? ' (affectations)' : ''}.
        {total < min && <span className="text-alerte"> Échantillon faible : interprétez avec prudence.</span>}
      </p>
    </Card>
  );
}
