import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, LineChart, TrendingDown, Wallet } from 'lucide-react';
import {
  MIN_JOURS_FIABLE, balanceCents, drawdownStats, movementSigned, performanceCurve, sumNet, twr, windowOf,
} from '../../shared/calculs';
import { useApp } from '../lib/store';
import { useAlerts } from '../lib/alerts';
import { INFO } from '../lib/infos';
import { MOOD_EMOJI, fmtDate, fmtDateJour, fmtPct } from '../lib/format';
import { Card, EmptyState, Money, Pct, SampleBadge, Stat, cx } from '../components/ui';
import { DrawdownChart, EquityChart, PerfChart } from '../components/charts';
import { PageTitle, ScopeGuard, periodLabel, type ScopedView } from '../components/common';

export default function Dashboard() {
  return <ScopeGuard>{(v) => <Inner {...v} />}</ScopeGuard>;
}

function Inner({ scope, series, from, to, today }: ScopedView) {
  const { data, openDay } = useApp();
  const alerts = useAlerts();
  const cur = scope.currency;
  const balance = balanceCents(scope);
  const flows = scope.movements.reduce((s, m) => s + movementSigned(m), 0);

  const windows = useMemo(() => {
    const w = (['jour', 'semaine', 'mois', 'annee'] as const).map((k) => {
      const [a, b] = windowOf(k, today);
      return { key: k, net: sumNet(scope.days, a, b), perf: twr(series, a, b), days: scope.days.filter((d) => d.date >= a && d.date <= b).length };
    });
    return [...w, { key: 'total' as const, net: sumNet(scope.days), perf: twr(series), days: scope.days.length }];
  }, [scope, series, today]);
  const labels = { jour: "Aujourd'hui", semaine: 'Cette semaine', mois: 'Ce mois', annee: 'Cette année', total: 'Total' };

  const curve = useMemo(() => performanceCurve(series, from, to), [series, from, to]);
  const dd = useMemo(() => drawdownStats(series, from, to), [series, from, to]);
  const perf = useMemo(() => twr(series, from, to), [series, from, to]);
  const recent = useMemo(() => [...scope.days].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 8), [scope]);
  const accName = (id: number) => data?.accounts.find((a) => a.id === id)?.name ?? '';
  const multi = scope.accounts.length > 1;

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Tableau de bord"
        subtitle={
          <>
            {multi ? `${scope.accounts.length} comptes` : scope.accounts[0]?.name}
            {scope.converted && ` · converti en ${cur} avec vos taux`} · {fmtDateJour(today)}
          </>
        }
      />

      {alerts.length > 0 && (
        <div className="flex flex-col gap-2">
          {alerts.map((a) => (
            <div
              key={`${a.account.id}-${a.kind}`}
              role="alert"
              className={cx(
                'verre flex items-center gap-3 rounded-xl px-4 py-3 text-sm',
                a.level === 'depasse' ? 'border-neg/70 text-neg' : 'border-alerte/70 text-alerte',
              )}
            >
              <AlertTriangle size={18} className="shrink-0" />
              <span className="text-texte">
                <strong>{a.account.name}</strong> : {a.kind === 'jour' ? 'perte du jour' : 'perte totale'} à{' '}
                <strong>{fmtPct(a.used, { decimals: 0 })}</strong> de la limite{a.level === 'depasse' ? ' — limite dépassée.' : '.'}
              </span>
              <Link to="/objectifs" className="ml-auto shrink-0 text-xs font-medium underline">
                Voir
              </Link>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat
          label="Solde"
          info={INFO.solde}
          sub={
            <span>
              Capital <Money cents={scope.initialCapitalCents} currency={cur} /> · Mouvements <Money cents={flows} currency={cur} sign />
            </span>
          }
        >
          <Money cents={balance} currency={cur} animated />
        </Stat>
        {windows.map((w, i) => (
          <Stat
            key={w.key}
            label={labels[w.key]}
            info={INFO.resultat + '\n\n' + INFO.twr}
            delay={i + 1}
            sub={
              <>
                <Pct value={w.perf.value} />
                <span>· {w.days} j.</span>
              </>
            }
          >
            <Money cents={w.net} currency={cur} sign colored animated />
          </Stat>
        ))}
      </div>

      <Card
        title="Courbe de capital"
        icon={<Wallet size={16} />}
        info={INFO.courbeCapital}
        delay={6}
        actions={<span className="text-xs text-doux">{periodLabel(from, to, fmtDate)}</span>}
      >
        {curve.length ? <EquityChart points={curve} currency={cur} /> : <EmptyState title="Aucune donnée sur cette période" text="Saisissez une journée avec la touche N." />}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Performance (TWR)"
          icon={<LineChart size={16} />}
          info={INFO.twr}
          delay={7}
          actions={
            <>
              <Pct value={perf.value} className="text-sm font-semibold" />
              <SampleBadge n={perf.days} min={MIN_JOURS_FIABLE} unit="jours" />
            </>
          }
        >
          {curve.length ? <PerfChart points={curve} /> : <EmptyState title="Pas encore de performance à afficher" />}
          {perf.undefinedDays > 0 && (
            <p className="mt-2 text-xs text-alerte">
              {perf.undefinedDays} jour(s) ignoré(s) : solde nul ou négatif en début de journée, rendement non défini.
            </p>
          )}
        </Card>
        <Card
          title="Drawdown"
          icon={<TrendingDown size={16} />}
          info={INFO.drawdown}
          delay={8}
          actions={
            <span className="text-xs text-doux">
              Max <Pct value={dd.max} className="font-semibold" /> · Actuel <Pct value={dd.current} className="font-semibold" />
            </span>
          }
        >
          {curve.length ? <DrawdownChart points={curve} /> : <EmptyState title="Pas encore de drawdown à afficher" />}
        </Card>
      </div>

      <Card title="Dernières journées saisies" icon={<CalendarClock size={16} />} delay={9} padded={false} className="p-4 sm:p-5">
        {recent.length ? (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-doux">
                  <th className="px-2 py-2 font-medium">Date</th>
                  {multi && <th className="px-2 py-2 font-medium">Compte</th>}
                  <th className="px-2 py-2 text-right font-medium">Résultat net</th>
                  <th className="px-2 py-2 text-right font-medium">Frais</th>
                  <th className="px-2 py-2 text-right font-medium">Trades</th>
                  <th className="px-2 py-2 text-center font-medium">Humeur</th>
                  <th className="px-2 py-2 text-center font-medium">Discipline</th>
                  <th className="px-2 py-2 text-center font-medium">Plan</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((d) => (
                  <tr
                    key={`${d.accountId}-${d.date}`}
                    tabIndex={0}
                    onClick={() => openDay({ date: d.date, accountId: d.accountId })}
                    onKeyDown={(e) => e.key === 'Enter' && openDay({ date: d.date, accountId: d.accountId })}
                    className="focus-anneau cursor-pointer border-t border-bord/40 transition hover:bg-bord/20"
                    title="Voir ou modifier"
                  >
                    <td className="px-2 py-2">{fmtDateJour(d.date)}</td>
                    {multi && <td className="max-w-[10rem] truncate px-2 py-2 text-doux">{accName(d.accountId)}</td>}
                    <td className="px-2 py-2 text-right font-medium">
                      <Money cents={d.netCents} currency={cur} sign colored />
                    </td>
                    <td className="px-2 py-2 text-right text-doux">
                      <Money cents={d.feesCents} currency={cur} />
                    </td>
                    <td className="chiffres px-2 py-2 text-right">{d.tradeCount}</td>
                    <td className="px-2 py-2 text-center" title={d.record?.mood ? `Humeur ${d.record.mood}/5` : 'Non renseignée'}>
                      {d.record?.mood ? MOOD_EMOJI[d.record.mood - 1] : '—'}
                    </td>
                    <td className="chiffres px-2 py-2 text-center">{d.record?.discipline ? `${d.record.discipline}/5` : '—'}</td>
                    <td className="px-2 py-2 text-center">{d.record?.planRespected == null ? '—' : d.record.planRespected ? 'Oui' : 'Non'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Aucune journée pour l’instant" text="Appuyez sur N ou utilisez le bouton « Journée » pour saisir votre première journée." />
        )}
      </Card>
    </div>
  );
}
