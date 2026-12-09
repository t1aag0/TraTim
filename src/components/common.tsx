// Éléments partagés entre plusieurs écrans.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FlaskConical, Save, Wallet } from 'lucide-react';
import type { Account } from '../../shared/types';
import { accountSchema, zodMessage } from '../../shared/schemas';
import { centsToInput, parseMoneyToCents } from '../../shared/money';
import { api, errorMessage } from '../lib/api';
import { useApp, useScope, type ScopeView } from '../lib/store';
import type { Scope } from '../../shared/calculs';
import { Button, Card, Field, cx } from './ui';

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'JPY', 'AUD'];

export function AccountForm({ account, onDone }: { account?: Account; onDone?: () => void }) {
  const { reload, toast } = useApp();
  const [name, setName] = useState(account?.name ?? '');
  const [broker, setBroker] = useState(account?.broker ?? '');
  const [type, setType] = useState<Account['type']>(account?.type ?? 'reel');
  const [currency, setCurrency] = useState(account?.currency ?? 'EUR');
  const [capital, setCapital] = useState(centsToInput(account?.initialCapitalCents ?? null));
  const [archived, setArchived] = useState(account?.archived ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const cap = capital.trim() ? parseMoneyToCents(capital) : 0;
    if (cap == null) errs.capital = 'Montant invalide.';
    else if (cap < 0) errs.capital = 'Le capital initial ne peut pas être négatif.';
    if (!name.trim()) errs.name = 'Le nom du compte est obligatoire.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const parsed = accountSchema.safeParse({ name, broker, type, currency, initialCapitalCents: cap, archived });
    if (!parsed.success) {
      setErrors({ form: zodMessage(parsed.error) });
      return;
    }
    setBusy(true);
    try {
      if (account) await api.put(`/accounts/${account.id}`, parsed.data);
      else await api.post('/accounts', parsed.data);
      await reload();
      toast(account ? 'Compte mis à jour.' : `Compte « ${parsed.data.name} » créé.`);
      onDone?.();
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
      <Field label="Nom du compte" htmlFor="a-nom" error={errors.name}>
        <input id="a-nom" data-autofocus="" className={cx('champ', errors.name && 'champ-erreur')} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="ex. Compte principal" />
      </Field>
      <Field label="Courtier" htmlFor="a-courtier">
        <input id="a-courtier" className="champ" value={broker} onChange={(e) => setBroker(e.target.value)} maxLength={80} />
      </Field>
      <Field label="Type" htmlFor="a-type">
        <select id="a-type" className="champ" value={type} onChange={(e) => setType(e.target.value as Account['type'])}>
          <option value="reel">Réel</option>
          <option value="demo">Démo</option>
          <option value="prop">Prop firm</option>
        </select>
      </Field>
      <Field label="Devise" htmlFor="a-devise" hint="Code à 3 lettres">
        <input id="a-devise" list="a-devises" className="champ uppercase" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))} />
        <datalist id="a-devises">
          {CURRENCIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label={`Capital initial (${currency})`} htmlFor="a-capital" error={errors.capital} hint="Solde de départ, avant tout dépôt ultérieur.">
        <input id="a-capital" inputMode="decimal" className={cx('champ chiffres', errors.capital && 'champ-erreur')} value={capital} onChange={(e) => setCapital(e.target.value)} placeholder="0" />
      </Field>
      {account && (
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
          Archivé (masqué des listes, données conservées)
        </label>
      )}
      {errors.form && (
        <p role="alert" className="text-sm text-neg sm:col-span-2">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2 sm:col-span-2">
        {onDone && account && (
          <Button type="button" variant="fantome" onClick={onDone}>
            Annuler
          </Button>
        )}
        <Button type="submit" variant="primaire" disabled={busy} icon={<Save size={16} />}>
          {account ? 'Enregistrer' : 'Créer le compte'}
        </Button>
      </div>
    </form>
  );
}

export function Onboarding() {
  const { reload, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const demo = async () => {
    setBusy(true);
    try {
      await api.post('/demo/activate');
      await reload();
      toast('Données de démonstration chargées (séparées de vos vraies données).', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">Bienvenue dans TraTim</h1>
        <p className="text-sm text-doux">
          Tout reste sur cet ordinateur : aucun compte en ligne, aucun envoi de données. Commencez par créer votre premier compte de trading.
        </p>
      </Card>
      <Card title="Créer un compte" icon={<Wallet size={16} />} delay={1}>
        <AccountForm />
      </Card>
      <Card delay={2}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-doux">
            Vous voulez d’abord explorer ? Chargez un jeu de données fictif, stocké à part et supprimable à tout moment.
          </p>
          <Button onClick={demo} disabled={busy} icon={<FlaskConical size={16} />}>
            Essayer la démo
          </Button>
        </div>
      </Card>
    </div>
  );
}

export type ScopedView = ScopeView & { scope: Scope };

/** Affiche le contenu si le périmètre est calculable, sinon explique pourquoi (devises, aucun compte). */
export function ScopeGuard({ children }: { children: (view: ScopedView) => ReactNode }) {
  const view = useScope();
  const { data } = useApp();
  if (!view || !data) return null;
  if (!data.accounts.length) return <Onboarding />;
  if (!view.res.ok) {
    return (
      <Card className="mx-auto max-w-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 shrink-0 text-alerte" size={20} />
          <div>
            <p className="font-medium">Devises différentes</p>
            <p className="mt-1 text-sm text-doux">{view.res.error}</p>
            <Link to="/reglages?onglet=devises" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">
              Saisir un taux de change →
            </Link>
          </div>
        </div>
      </Card>
    );
  }
  return <>{children({ ...view, scope: view.res.scope })}</>;
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-doux">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function periodLabel(from: string | null, to: string | null, fmt: (s: string) => string): string {
  if (!from && !to) return 'Depuis le début';
  if (from && to) return `Du ${fmt(from)} au ${fmt(to)}`;
  if (from) return `Depuis le ${fmt(from)}`;
  return `Jusqu’au ${fmt(to!)}`;
}
