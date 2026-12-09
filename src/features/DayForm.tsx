// Saisie rapide d'une journée — pensée pour le clavier (moins de 30 secondes).
import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, ListPlus, Pencil, Save, Trash2 } from 'lucide-react';
import { dayInputSchema, zodMessage } from '../../shared/schemas';
import { centsToInput, parseMoneyToCents } from '../../shared/money';
import { isIsoDate, todayLocal } from '../../shared/dates';
import { tradeNetCents } from '../../shared/calculs';
import { api, errorMessage } from '../lib/api';
import { useApp, useDefaultAccountId } from '../lib/store';
import { MOODS, fmtDateLongue, fmtMoney } from '../lib/format';
import { Button, Field, IconButton, Money, ScoreInput, Segmented, cx } from '../components/ui';

const DISCIPLINE = ['Très faible', 'Faible', 'Moyenne', 'Bonne', 'Excellente'];

export function DayForm({ initialDate, initialAccountId, onDone, autoFocus = true }: {
  initialDate?: string; initialAccountId?: number; onDone?: () => void; autoFocus?: boolean;
}) {
  const { data, reload, toast, setPrefs, confirm, openTrade, prefs } = useApp();
  const defaultAcc = useDefaultAccountId();
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived || a.id === initialAccountId);
  const [accountId, setAccountId] = useState<number | null>(initialAccountId ?? defaultAcc);
  const [date, setDate] = useState(initialDate ?? todayLocal());
  const [net, setNet] = useState('');
  const [fees, setFees] = useState('');
  const [count, setCount] = useState('');
  const [mood, setMood] = useState<number | null>(null);
  const [discipline, setDiscipline] = useState<number | null>(null);
  const [plan, setPlan] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [savedFlash, setSavedFlash] = useState(0);

  const account = accounts.find((a) => a.id === accountId);
  const currency = account?.currency ?? 'EUR';
  const existing = useMemo(() => data?.days.find((d) => d.accountId === accountId && d.date === date) ?? null, [data, accountId, date]);
  const dayTrades = useMemo(() => (data?.trades ?? []).filter((t) => t.accountId === accountId && t.date === date), [data, accountId, date]);
  const fromTrades = dayTrades.length > 0;
  const tradesNet = dayTrades.reduce((s, t) => s + tradeNetCents(t), 0);
  const tradesFees = dayTrades.reduce((s, t) => s + t.feesCents, 0);

  // la coche de confirmation disparaît après un court instant
  useEffect(() => {
    if (!savedFlash) return;
    const t = setTimeout(() => setSavedFlash(0), 1600);
    return () => clearTimeout(t);
  }, [savedFlash]);

  // charge la journée existante quand on change de date ou de compte
  useEffect(() => {
    setNet(centsToInput(existing?.manualNetCents));
    setFees(centsToInput(existing?.manualFeesCents));
    setCount(existing?.manualTradeCount != null ? String(existing.manualTradeCount) : '');
    setMood(existing?.mood ?? null);
    setDiscipline(existing?.discipline ?? null);
    setPlan(existing?.planRespected ?? null);
    setNote(existing?.note ?? '');
    setErrors({});
  }, [existing]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    if (!accountId) errs.account = 'Choisissez un compte (ou créez-en un dans Réglages).';
    if (!isIsoDate(date)) errs.date = 'Date invalide.';
    let netCents: number | null = null;
    let feesCents: number | null = null;
    let tradeCount: number | null = null;
    if (!fromTrades) {
      if (!net.trim()) errs.net = 'Indiquez le résultat net de la journée (0 si aucun trade).';
      else {
        netCents = parseMoneyToCents(net);
        if (netCents == null) errs.net = 'Montant invalide. Exemples : 125,50 ou -80.';
      }
      if (fees.trim()) {
        feesCents = parseMoneyToCents(fees);
        if (feesCents == null) errs.fees = 'Montant invalide.';
        else if (feesCents < 0) errs.fees = 'Les frais sont un montant positif.';
      }
      if (count.trim()) {
        tradeCount = Number(count);
        if (!Number.isInteger(tradeCount) || tradeCount < 0) errs.count = 'Nombre entier attendu.';
      }
    } else {
      // valeurs manuelles conservées mais ignorées tant que des trades existent
      netCents = existing?.manualNetCents ?? null;
      feesCents = existing?.manualFeesCents ?? null;
      tradeCount = existing?.manualTradeCount ?? null;
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body = { accountId, date, manualNetCents: netCents, manualFeesCents: feesCents, manualTradeCount: tradeCount, note, mood, discipline, planRespected: plan };
    const parsed = dayInputSchema.safeParse(body);
    if (!parsed.success) {
      setErrors({ form: zodMessage(parsed.error) });
      return;
    }
    setBusy(true);
    try {
      await api.post('/days', parsed.data);
      if (prefs.lastAccountId !== accountId) setPrefs({ lastAccountId: accountId });
      await reload();
      const shown = fromTrades ? tradesNet : netCents ?? 0;
      toast(`Journée du ${fmtDateLongue(date)} enregistrée : ${fmtMoney(shown, currency, { sign: true, masked: prefs.maskAmounts })}`);
      setSavedFlash(Date.now());
      onDone?.();
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!accountId) return;
    const ok = await confirm({
      title: 'Supprimer cette journée ?',
      message: fromTrades
        ? `La fiche du ${fmtDateLongue(date)} et ses ${dayTrades.length} trade(s) détaillé(s) (avec leurs captures) seront supprimés définitivement.`
        : `La journée du ${fmtDateLongue(date)} sera supprimée définitivement.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/days?accountId=${accountId}&date=${date}&withTrades=1`);
      await reload();
      toast('Journée supprimée.', 'info');
      onDone?.();
    } catch (err) {
      toast(errorMessage(err), 'erreur');
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  if (!accounts.length) {
    return <p className="text-sm text-doux">Créez d’abord un compte dans Réglages › Comptes.</p>;
  }

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Date" htmlFor="j-date" error={errors.date}>
          <input id="j-date" type="date" className={cx('champ', errors.date && 'champ-erreur')} value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Compte" htmlFor="j-compte" error={errors.account}>
          <select id="j-compte" className="champ" value={accountId ?? ''} onChange={(e) => setAccountId(Number(e.target.value) || null)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </Field>
      </div>

      {fromTrades ? (
        <div className="rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm">
          <p className="mb-2">
            <strong>{dayTrades.length} trade(s) détaillé(s)</strong> ce jour-là : le résultat et les frais sont calculés automatiquement
            (saisie manuelle ignorée, pas de double comptage).
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span>Résultat net : <Money cents={tradesNet} currency={currency} sign colored className="font-semibold" /></span>
            <span>Frais : <Money cents={tradesFees} currency={currency} /></span>
          </div>
          <ul className="mt-2 divide-y divide-bord/40">
            {dayTrades.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 py-1">
                <span className="truncate">
                  {t.entryTime ?? '—'} · {t.asset} · {t.side === 'long' ? 'Long' : 'Short'}
                </span>
                <span className="flex items-center gap-1">
                  <Money cents={tradeNetCents(t)} currency={currency} sign colored />
                  <IconButton label="Modifier ce trade" icon={<Pencil size={14} />} onClick={() => openTrade({ trade: t })} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={`Résultat net (${currency}, après frais)`} htmlFor="j-net" error={errors.net} className="col-span-2 sm:col-span-1">
            <input
              id="j-net"
              data-autofocus={autoFocus ? '' : undefined}
              autoFocus={autoFocus}
              inputMode="decimal"
              autoComplete="off"
              placeholder="ex. 125,50 ou -80"
              className={cx('champ chiffres text-base font-semibold', errors.net && 'champ-erreur')}
              value={net}
              onChange={(e) => {
                setNet(e.target.value);
                if (errors.net) setErrors(({ net: _n, ...rest }) => rest);
              }}
            />
          </Field>
          <Field label="Frais" htmlFor="j-frais" error={errors.fees}>
            <input id="j-frais" inputMode="decimal" autoComplete="off" placeholder="0" className={cx('champ chiffres', errors.fees && 'champ-erreur')} value={fees} onChange={(e) => {
                setFees(e.target.value);
                if (errors.fees) setErrors(({ fees: _f, ...rest }) => rest);
              }} />
          </Field>
          <Field label="Nombre de trades" htmlFor="j-nb" error={errors.count}>
            <input id="j-nb" inputMode="numeric" autoComplete="off" placeholder="0" className={cx('champ chiffres', errors.count && 'champ-erreur')} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={`Humeur${mood ? ` — ${MOODS[mood - 1]}` : ''}`} htmlFor="j-humeur">
          <ScoreInput id="j-humeur" label="Humeur" value={mood} onChange={setMood} labels={MOODS} />
        </Field>
        <Field label={`Discipline${discipline ? ` — ${DISCIPLINE[discipline - 1]}` : ''}`} htmlFor="j-discipline">
          <ScoreInput id="j-discipline" label="Discipline" value={discipline} onChange={setDiscipline} labels={DISCIPLINE} />
        </Field>
      </div>
      <Field label="Plan respecté" htmlFor="j-plan">
        <Segmented
          ariaLabel="Plan respecté"
          value={plan}
          onChange={setPlan}
          options={[
            { value: true, label: 'Oui' },
            { value: false, label: 'Non' },
            { value: null, label: 'Non renseigné' },
          ]}
        />
      </Field>
      <Field label="Note" htmlFor="j-note">
        <textarea id="j-note" rows={3} className="champ resize-y" placeholder="Contexte, ressenti, leçons…" value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} />
      </Field>

      {errors.form && (
        <p role="alert" className="rounded-lg bg-neg/10 p-2 text-sm text-neg">
          {errors.form}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="fantome" icon={<ListPlus size={16} />} onClick={() => accountId && openTrade({ template: { accountId, date } })}>
            Ajouter un trade détaillé
          </Button>
          {(existing || fromTrades) && (
            <Button type="button" variant="fantome" className="text-neg" icon={<Trash2 size={16} />} onClick={remove}>
              Supprimer
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <AnimatePresence>
            {savedFlash > 0 && (
              <motion.span
                key={savedFlash}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="text-pos"
                aria-hidden
              >
                <CheckCircle2 size={22} />
              </motion.span>
            )}
          </AnimatePresence>
          <span className="hidden text-xs text-doux sm:inline">Entrée ou Ctrl+Entrée</span>
          <Button type="submit" variant="primaire" disabled={busy} icon={<Save size={16} />}>
            {existing ? 'Mettre à jour' : 'Enregistrer'}
          </Button>
        </div>
      </div>
    </form>
  );
}
