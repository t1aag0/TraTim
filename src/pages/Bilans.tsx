import { useEffect, useMemo, useState } from 'react';
import { NotebookPen, Save, Trash2, Flag } from 'lucide-react';
import { MIN_JOURS_FIABLE, MIN_TRADES_FIABLE, periodSummary } from '../../shared/calculs';
import { addDays, addMonths, endOfMonth, endOfWeek, isoWeekNumber, startOfMonth, startOfWeek } from '../../shared/dates';
import type { ReviewType } from '../../shared/types';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/store';
import { INFO } from '../lib/infos';
import { MOODS, fmtDate, fmtDateJour, fmtMois, fmtNum, fmtPct } from '../lib/format';
import { Button, Card, Field, InfoTip, Money, Pct, SampleBadge, Segmented, cx } from '../components/ui';
import { PageTitle, ScopeGuard, type ScopedView } from '../components/common';

export default function Bilans() {
  return <ScopeGuard>{(v) => <Inner {...v} />}</ScopeGuard>;
}

const periodEnd = (type: ReviewType, start: string) => (type === 'semaine' ? endOfWeek(start) : endOfMonth(start));
const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const periodName = (type: ReviewType, start: string) =>
  type === 'semaine' ? `Semaine ${isoWeekNumber(start)} — du ${fmtDate(start)} au ${fmtDate(endOfWeek(start))}` : fmtMois(start);

function Inner({ scope, series, today }: ScopedView) {
  const { data, filter, reload, toast, confirm } = useApp();
  const [type, setType] = useState<ReviewType>('semaine');
  const scopeKey = filter.account === 'tous' ? 'tous' : String(filter.account);
  const cur = scope.currency;

  const periods = useMemo(() => {
    const first = scope.days.length ? scope.days[0].date : today;
    const out: string[] = [];
    let p = type === 'semaine' ? startOfWeek(today) : startOfMonth(today);
    const stop = type === 'semaine' ? startOfWeek(first) : startOfMonth(first);
    while (p >= stop && out.length < 600) {
      out.push(p);
      p = type === 'semaine' ? addDays(p, -7) : addMonths(p, -1);
    }
    return out;
  }, [scope, type, today]);
  const [selected, setSelected] = useState(periods[0]);
  useEffect(() => {
    if (!periods.includes(selected)) setSelected(periods[0]);
  }, [periods, selected]);

  const start = periods.includes(selected) ? selected : periods[0];
  const end = periodEnd(type, start);
  const summary = useMemo(() => periodSummary(scope, series, start, end), [scope, series, start, end]);
  const reviews = (data?.reviews ?? []).filter((r) => r.scope === scopeKey && r.periodType === type);
  const review = reviews.find((r) => r.periodStart === start);
  const prevStart = type === 'semaine' ? addDays(start, -7) : addMonths(start, -1);
  const prevReview = reviews.find((r) => r.periodStart === prevStart);
  const hasData = (p: string) => scope.days.some((d) => d.date >= p && d.date <= periodEnd(type, p));

  const [worked, setWorked] = useState('');
  const [notWorked, setNotWorked] = useState('');
  const [nextGoal, setNextGoal] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setWorked(review?.worked ?? '');
    setNotWorked(review?.notWorked ?? '');
    setNextGoal(review?.nextGoal ?? '');
  }, [review, start, type, scopeKey]);

  async function save() {
    setBusy(true);
    try {
      await api.put('/reviews', { scope: scopeKey, periodType: type, periodStart: start, worked, notWorked, nextGoal });
      await reload();
      toast('Bilan enregistré.');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!review) return;
    if (!(await confirm({ title: 'Supprimer ce bilan ?', message: 'Les textes de ce bilan seront supprimés (les chiffres, eux, restent calculés automatiquement).', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/reviews/${review.id}`);
      await reload();
      toast('Bilan supprimé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  }

  const s = summary;
  const nDays = s.dayStats.count;
  const line = (label: string, value: React.ReactNode, info?: string, badge?: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3 border-t border-bord/30 py-1.5 text-sm first:border-t-0">
      <span className="flex items-center gap-1.5 text-doux">
        {label}
        {info && <InfoTip text={info} />}
      </span>
      <span className="flex items-center gap-2 font-medium">
        {value}
        {badge}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Bilans"
        subtitle={filter.account === 'tous' ? 'Tous les comptes' : scope.accounts[0]?.name}
        actions={<Segmented ariaLabel="Type de bilan" value={type} onChange={setType} options={[{ value: 'semaine', label: 'Hebdomadaires' }, { value: 'mois', label: 'Mensuels' }]} />}
      />
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card padded={false} className="max-h-[70vh] overflow-y-auto p-2">
          <ul className="flex flex-col gap-0.5">
            {periods.map((p) => {
              const has = hasData(p);
              const rev = reviews.some((r) => r.periodStart === p);
              return (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => setSelected(p)}
                    className={cx(
                      'focus-anneau flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition',
                      p === start ? 'bg-accent/20 text-texte' : 'text-doux hover:bg-bord/25 hover:text-texte',
                      !has && 'opacity-60',
                    )}
                  >
                    <span>{type === 'semaine' ? `S${isoWeekNumber(p)} · ${fmtDateJour(p)}` : ucfirst(fmtMois(p))}</span>
                    {rev && <NotebookPen size={13} className="text-accent" aria-label="Bilan rédigé" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title={ucfirst(periodName(type, start))} icon={<NotebookPen size={16} />} actions={<SampleBadge n={nDays} min={MIN_JOURS_FIABLE} unit="jours" />}>
            {nDays === 0 ? (
              <p className="text-sm text-doux">Aucune journée saisie sur cette période.</p>
            ) : (
              <div className="grid gap-x-8 md:grid-cols-2">
                <div>
                  {line('Résultat net', <Money cents={s.netCents} currency={cur} sign colored />, INFO.netTotal)}
                  {line('Performance (TWR)', <Pct value={s.performance.value} />, INFO.twr)}
                  {line('Frais', <Money cents={s.feesCents} currency={cur} />, INFO.fees)}
                  {line('Jours gagnants / perdants', <>{s.dayStats.wins} / {s.dayStats.losses}</>)}
                  {line('Taux de réussite (jours)', fmtPct(s.dayStats.winRate, { decimals: 0 }), INFO.winRate)}
                  {line('Drawdown maximal', <Pct value={s.maxDrawdown} />, INFO.ddMax)}
                </div>
                <div>
                  {line('Trades', s.tradeCount)}
                  {s.tradeStats && line('Taux de réussite (trades)', fmtPct(s.tradeStats.winRate, { decimals: 0 }), INFO.winRate, <SampleBadge n={s.tradeStats.count} min={MIN_TRADES_FIABLE} unit="trades" />)}
                  {s.tradeStats && line('Profit factor', fmtNum(s.tradeStats.profitFactor, 2), INFO.profitFactor)}
                  {line('Meilleur jour', s.bestDay ? <><Money cents={s.bestDay.netCents} currency={cur} sign colored /> <span className="text-xs text-doux">{fmtDateJour(s.bestDay.date)}</span></> : '—', INFO.bestDay)}
                  {line('Pire jour', s.worstDay ? <><Money cents={s.worstDay.netCents} currency={cur} sign colored /> <span className="text-xs text-doux">{fmtDateJour(s.worstDay.date)}</span></> : '—', INFO.worstDay)}
                  {line('Discipline moyenne', s.avgDiscipline.value == null ? '—' : `${fmtNum(s.avgDiscipline.value, 1)} / 5`, INFO.discipline)}
                  {line('Humeur moyenne', s.avgMood.value == null ? '—' : `${fmtNum(s.avgMood.value, 1)} (${MOODS[Math.round(s.avgMood.value) - 1]})`)}
                  {line('Plan respecté', s.planRespect.rate == null ? '—' : `${fmtPct(s.planRespect.rate, { decimals: 0 })} des jours`, INFO.plan)}
                </div>
              </div>
            )}
          </Card>

          {prevReview?.nextGoal && (
            <Card delay={1} className="!p-4">
              <p className="flex items-start gap-2 text-sm">
                <Flag size={16} className="mt-0.5 shrink-0 text-accent" />
                <span>
                  <span className="text-doux">Objectif fixé la période précédente : </span>
                  {prevReview.nextGoal}
                </span>
              </p>
            </Card>
          )}

          <Card title="Mon bilan" delay={2}>
            <div className="grid gap-3">
              <Field label="Ce qui a marché" htmlFor="b-ok">
                <textarea id="b-ok" rows={3} className="champ resize-y" value={worked} onChange={(e) => setWorked(e.target.value)} maxLength={10000} />
              </Field>
              <Field label="Ce qui n’a pas marché" htmlFor="b-ko">
                <textarea id="b-ko" rows={3} className="champ resize-y" value={notWorked} onChange={(e) => setNotWorked(e.target.value)} maxLength={10000} />
              </Field>
              <Field label={`Objectif pour ${type === 'semaine' ? 'la semaine' : 'le mois'} suivant(e)`} htmlFor="b-next">
                <textarea id="b-next" rows={2} className="champ resize-y" value={nextGoal} onChange={(e) => setNextGoal(e.target.value)} maxLength={10000} />
              </Field>
              <div className="flex justify-between gap-2">
                <div>
                  {review && (
                    <Button variant="fantome" className="text-neg" icon={<Trash2 size={16} />} onClick={remove}>
                      Supprimer le bilan
                    </Button>
                  )}
                </div>
                <Button variant="primaire" icon={<Save size={16} />} onClick={save} disabled={busy}>
                  Enregistrer le bilan
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
