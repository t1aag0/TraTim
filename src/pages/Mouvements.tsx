import { useMemo, useState, type FormEvent } from 'react';
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import type { Movement } from '../../shared/types';
import { movementSchema, zodMessage } from '../../shared/schemas';
import { centsToInput, parseMoneyToCents } from '../../shared/money';
import { isIsoDate, todayLocal } from '../../shared/dates';
import { api, errorMessage } from '../lib/api';
import { periodRange, useApp, useDefaultAccountId } from '../lib/store';
import { fmtDate, fmtMoney } from '../lib/format';
import { Button, Card, EmptyState, Field, IconButton, Modal, Money, Segmented, cx } from '../components/ui';
import { Onboarding, PageTitle, periodLabel } from '../components/common';

function MovementForm({ movement, onDone }: { movement?: Movement; onDone: () => void }) {
  const { data, reload, toast, prefs } = useApp();
  const def = useDefaultAccountId();
  const [accountId, setAccountId] = useState(movement?.accountId ?? def ?? 0);
  const [date, setDate] = useState(movement?.date ?? todayLocal());
  const [kind, setKind] = useState<Movement['kind']>(movement?.kind ?? 'depot');
  const [amount, setAmount] = useState(centsToInput(movement?.amountCents));
  const [comment, setComment] = useState(movement?.comment ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived || a.id === accountId);
  const cur = accounts.find((a) => a.id === accountId)?.currency ?? 'EUR';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const cents = parseMoneyToCents(amount);
    if (!amount.trim()) errs.amount = 'Indiquez le montant.';
    else if (cents == null) errs.amount = 'Montant invalide.';
    else if (cents <= 0) errs.amount = 'Le montant doit être positif : choisissez « Retrait » pour une sortie d’argent.';
    if (!isIsoDate(date)) errs.date = 'Date invalide.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const parsed = movementSchema.safeParse({ accountId, date, kind, amountCents: cents, comment });
    if (!parsed.success) {
      setErrors({ form: zodMessage(parsed.error) });
      return;
    }
    setBusy(true);
    try {
      if (movement) await api.put(`/movements/${movement.id}`, parsed.data);
      else await api.post('/movements', parsed.data);
      await reload();
      toast(`${kind === 'depot' ? 'Dépôt' : 'Retrait'} de ${fmtMoney(cents!, cur, { masked: prefs.maskAmounts })} enregistré.`);
      onDone();
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
      <Field label="Type" htmlFor="m-type" className="sm:col-span-2">
        <Segmented ariaLabel="Type" value={kind} onChange={setKind} options={[{ value: 'depot', label: 'Dépôt' }, { value: 'retrait', label: 'Retrait' }]} />
      </Field>
      <Field label="Compte" htmlFor="m-compte">
        <select id="m-compte" className="champ" value={accountId} onChange={(e) => setAccountId(Number(e.target.value))}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      </Field>
      <Field label="Date" htmlFor="m-date" error={errors.date}>
        <input id="m-date" type="date" className={cx('champ', errors.date && 'champ-erreur')} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label={`Montant (${cur})`} htmlFor="m-montant" error={errors.amount}>
        <input id="m-montant" data-autofocus="" inputMode="decimal" className={cx('champ chiffres', errors.amount && 'champ-erreur')} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex. 1000" />
      </Field>
      <Field label="Commentaire" htmlFor="m-com">
        <input id="m-com" className="champ" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} />
      </Field>
      <p className="text-xs text-doux sm:col-span-2">Les dépôts et retraits modifient le solde mais ne sont jamais comptés comme des gains ou des pertes.</p>
      {errors.form && <p role="alert" className="text-sm text-neg sm:col-span-2">{errors.form}</p>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="fantome" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" variant="primaire" disabled={busy} icon={<Save size={16} />}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

export default function Mouvements() {
  const { data, filter, confirm, reload, toast } = useApp();
  const [modal, setModal] = useState<{ movement?: Movement } | null>(null);
  const [from, to] = periodRange(filter, todayLocal());
  const rows = useMemo(
    () =>
      (data?.movements ?? [])
        .filter((m) => (filter.account === 'tous' ? !data!.accounts.find((a) => a.id === m.accountId)?.archived : m.accountId === filter.account))
        .filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)),
    [data, filter.account, from, to],
  );
  if (!data) return null;
  if (!data.accounts.length) return <Onboarding />;
  const acc = (id: number) => data.accounts.find((a) => a.id === id);
  const byCur = new Map<string, { dep: number; ret: number }>();
  for (const m of rows) {
    const c = acc(m.accountId)?.currency ?? 'EUR';
    const t = byCur.get(c) ?? { dep: 0, ret: 0 };
    if (m.kind === 'depot') t.dep += m.amountCents;
    else t.ret += m.amountCents;
    byCur.set(c, t);
  }

  const remove = async (m: Movement) => {
    const a = acc(m.accountId);
    if (!(await confirm({ title: 'Supprimer ce mouvement ?', message: `${m.kind === 'depot' ? 'Dépôt' : 'Retrait'} du ${fmtDate(m.date)} (${fmtMoney(m.amountCents, a?.currency)}) — le solde sera recalculé.`, confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/movements/${m.id}`);
      await reload();
      toast('Mouvement supprimé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Dépôts et retraits"
        subtitle={periodLabel(from, to, fmtDate)}
        actions={
          <Button variant="primaire" icon={<Plus size={16} />} onClick={() => setModal({})}>
            Nouveau mouvement
          </Button>
        }
      />
      <div className="grid gap-3 sm:grid-cols-3">
        {[...byCur.entries()].map(([c, t], i) => (
          <Card key={c} delay={i} className="!p-4">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5 text-doux"><ArrowDownCircle size={15} className="text-pos" /> Dépôts</span>
              <Money cents={t.dep} currency={c} className="font-semibold" />
            </div>
            <div className="mt-1 flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5 text-doux"><ArrowUpCircle size={15} className="text-neg" /> Retraits</span>
              <Money cents={t.ret} currency={c} className="font-semibold" />
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-bord/40 pt-2 text-sm">
              <span className="text-doux">Flux net</span>
              <Money cents={t.dep - t.ret} currency={c} sign colored className="font-semibold" />
            </div>
          </Card>
        ))}
      </div>
      <Card padded={false} className="overflow-hidden" delay={2}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-champ/50 text-left text-xs text-doux">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Compte</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 text-right font-medium">Montant</th>
                  <th className="px-3 py-2 font-medium">Commentaire</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className="border-t border-bord/40 hover:bg-bord/15">
                    <td className="px-3 py-2">{fmtDate(m.date)}</td>
                    <td className="px-3 py-2 text-doux">{acc(m.accountId)?.name}</td>
                    <td className="px-3 py-2">{m.kind === 'depot' ? 'Dépôt' : 'Retrait'}</td>
                    <td className="px-3 py-2 text-right font-medium">
                      <Money cents={m.kind === 'depot' ? m.amountCents : -m.amountCents} currency={acc(m.accountId)?.currency ?? 'EUR'} sign />
                    </td>
                    <td className="max-w-[16rem] truncate px-3 py-2 text-doux">{m.comment}</td>
                    <td className="whitespace-nowrap px-2 py-1 text-right">
                      <IconButton label="Modifier" icon={<Pencil size={15} />} onClick={() => setModal({ movement: m })} />
                      <IconButton label="Supprimer" icon={<Trash2 size={15} />} onClick={() => remove(m)} className="hover:text-neg" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<ArrowLeftRight size={32} />} title="Aucun dépôt ni retrait sur cette période" text="Enregistrez ici l’argent ajouté ou retiré du compte : il est exclu du calcul de performance." />
        )}
      </Card>
      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.movement ? 'Modifier le mouvement' : 'Nouveau mouvement'}>
        {modal && <MovementForm movement={modal.movement} onDone={() => setModal(null)} />}
      </Modal>
    </div>
  );
}
