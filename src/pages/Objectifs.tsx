import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Save, Target } from 'lucide-react';
import { goalSchema, zodMessage } from '../../shared/schemas';
import { centsToInput, parseMoneyToCents } from '../../shared/money';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/store';
import { useGoalViews, type AccountGoalView } from '../lib/alerts';
import { INFO } from '../lib/infos';
import { fmtPct } from '../lib/format';
import { Button, Card, Field, InfoTip, Money, ProgressBar, cx } from '../components/ui';
import { Onboarding, PageTitle } from '../components/common';

export default function Objectifs() {
  const { data } = useApp();
  const views = useGoalViews();
  if (!data) return null;
  if (!data.accounts.length) return <Onboarding />;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Objectifs et limites" subtitle="Fixez un objectif mensuel et des pertes maximales ; les alertes apparaissent à 75 % puis 100 % de la limite." />
      <div className="grid gap-4 xl:grid-cols-2">
        {views.map((v, i) => (
          <GoalCard key={v.account.id} view={v} delay={i} />
        ))}
      </div>
    </div>
  );
}

function LevelLine({ label, info, used, level, children }: { label: string; info: string; used: number | null; level: 'ok' | 'attention' | 'depasse' | 'objectif'; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-1.5 text-doux">
          {label} <InfoTip text={info} />
        </span>
        <span className="flex items-center gap-2">
          {children}
          {used != null && (
            <span className={cx('chiffres text-xs font-semibold', level === 'depasse' ? 'text-neg' : level === 'attention' ? 'text-alerte' : level === 'objectif' ? 'text-pos' : 'text-doux')}>
              {fmtPct(used, { decimals: 0 })}
            </span>
          )}
        </span>
      </div>
      {used != null ? <ProgressBar value={used} level={level} label={label} /> : <p className="text-xs text-doux">Non défini.</p>}
      {(level === 'attention' || level === 'depasse') && (
        <p role="alert" className={cx('flex items-center gap-1 text-xs font-medium', level === 'depasse' ? 'text-neg' : 'text-alerte')}>
          <AlertTriangle size={13} /> {level === 'depasse' ? 'Limite dépassée : arrêtez de trader.' : 'Attention : plus de 75 % de la limite.'}
        </p>
      )}
      {level === 'objectif' && (
        <p className="flex items-center gap-1 text-xs font-medium text-pos">
          <CheckCircle2 size={13} /> Objectif atteint !
        </p>
      )}
    </div>
  );
}

function GoalCard({ view, delay }: { view: AccountGoalView; delay: number }) {
  const { reload, toast } = useApp();
  const { account, goal, status } = view;
  const cur = account.currency;
  const [monthly, setMonthly] = useState(centsToInput(goal?.monthlyTargetCents));
  const [daily, setDaily] = useState(centsToInput(goal?.dailyMaxLossCents));
  const [total, setTotal] = useState(centsToInput(goal?.totalMaxLossCents));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const read = (k: string, v: string) => {
      if (!v.trim()) return null;
      const c = parseMoneyToCents(v);
      if (c == null) errs[k] = 'Montant invalide.';
      else if (c <= 0) errs[k] = 'Saisissez un montant positif (ou laissez vide).';
      return c != null && c > 0 ? c : null;
    };
    const body = { monthlyTargetCents: read('monthly', monthly), dailyMaxLossCents: read('daily', daily), totalMaxLossCents: read('total', total) };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const parsed = goalSchema.safeParse(body);
    if (!parsed.success) {
      setErrors({ form: zodMessage(parsed.error) });
      return;
    }
    setBusy(true);
    try {
      await api.put(`/goals/${account.id}`, parsed.data);
      await reload();
      toast(`Objectifs de « ${account.name} » enregistrés.`);
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  const monthLevel = status.monthlyProgress != null && status.monthlyProgress >= 1 ? 'objectif' : 'ok';
  return (
    <Card title={account.name} icon={<Target size={16} />} delay={delay} actions={<span className="text-xs text-doux">{cur}</span>}>
      <div className="flex flex-col gap-4">
        <LevelLine label="Objectif du mois" info={INFO.objectifMensuel} used={status.monthlyProgress} level={monthLevel}>
          <Money cents={status.monthNetCents} currency={cur} sign colored className="text-sm font-semibold" />
          {goal?.monthlyTargetCents && <span className="text-xs text-doux">/ <Money cents={goal.monthlyTargetCents} currency={cur} /></span>}
        </LevelLine>
        <LevelLine label="Perte du jour" info={INFO.perteJour} used={status.dailyLossUsed} level={status.dailyLevel}>
          <Money cents={status.todayNetCents} currency={cur} sign colored className="text-sm font-semibold" />
          {goal?.dailyMaxLossCents && <span className="text-xs text-doux">/ −<Money cents={goal.dailyMaxLossCents} currency={cur} /></span>}
        </LevelLine>
        <LevelLine label="Perte totale" info={INFO.perteTotale} used={status.totalLossUsed} level={status.totalLevel}>
          <Money cents={-status.totalLossCents} currency={cur} sign colored className="text-sm font-semibold" />
          {goal?.totalMaxLossCents && <span className="text-xs text-doux">/ −<Money cents={goal.totalMaxLossCents} currency={cur} /></span>}
        </LevelLine>

        <form onSubmit={save} className="grid grid-cols-1 gap-3 border-t border-bord/40 pt-4 sm:grid-cols-3" noValidate>
          <Field label={`Objectif mensuel (${cur})`} htmlFor={`g-m-${account.id}`} error={errors.monthly}>
            <input id={`g-m-${account.id}`} inputMode="decimal" className={cx('champ chiffres', errors.monthly && 'champ-erreur')} value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="ex. 1000" />
          </Field>
          <Field label="Perte max. par jour" htmlFor={`g-d-${account.id}`} error={errors.daily}>
            <input id={`g-d-${account.id}`} inputMode="decimal" className={cx('champ chiffres', errors.daily && 'champ-erreur')} value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="ex. 300" />
          </Field>
          <Field label="Perte max. totale" htmlFor={`g-t-${account.id}`} error={errors.total}>
            <input id={`g-t-${account.id}`} inputMode="decimal" className={cx('champ chiffres', errors.total && 'champ-erreur')} value={total} onChange={(e) => setTotal(e.target.value)} placeholder="ex. 2500" />
          </Field>
          {errors.form && <p role="alert" className="text-sm text-neg sm:col-span-3">{errors.form}</p>}
          <div className="flex justify-end sm:col-span-3">
            <Button type="submit" variant="primaire" size="sm" disabled={busy} icon={<Save size={14} />}>
              Enregistrer
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
}
