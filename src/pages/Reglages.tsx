import { useEffect, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive, ArchiveRestore, Database, Download, FlaskConical, HardDrive, ListChecks, Palette, Pencil, Plus, RefreshCw, RotateCcw, Save,
  Trash2, Upload, Wallet, Coins,
} from 'lucide-react';
import type { BackupInfo, ListItem } from '../../shared/types';
import { listItemSchema, zodMessage } from '../../shared/schemas';
import { parseDecimal } from '../../shared/money';
import { api, errorMessage } from '../lib/api';
import { useApp } from '../lib/store';
import { ACCOUNT_TYPES, fmtBytes, fmtNum } from '../lib/format';
import { Button, Card, EmptyState, Field, IconButton, Modal, Money, Segmented, cx } from '../components/ui';
import { AccountForm, CURRENCIES, PageTitle } from '../components/common';
import { ImportWizard } from '../features/ImportWizard';

const TABS = [
  { id: 'comptes', label: 'Comptes', icon: Wallet },
  { id: 'listes', label: 'Listes', icon: ListChecks },
  { id: 'devises', label: 'Devises', icon: Coins },
  { id: 'apparence', label: 'Apparence', icon: Palette },
  { id: 'donnees', label: 'Données', icon: Database },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Reglages() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('onglet')) ? params.get('onglet') : 'comptes') as TabId;
  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Réglages" />
      <div role="tablist" aria-label="Sections des réglages" className="verre flex flex-wrap gap-1 rounded-xl p-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setParams({ onglet: id })}
            className={cx('focus-anneau flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition', tab === id ? 'bg-accent text-white' : 'text-doux hover:bg-bord/25 hover:text-texte')}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      {tab === 'comptes' && <Comptes />}
      {tab === 'listes' && <Listes />}
      {tab === 'devises' && <Devises />}
      {tab === 'apparence' && <Apparence />}
      {tab === 'donnees' && <Donnees />}
    </div>
  );
}

// ---------------------------------------------------------------------------
function Comptes() {
  const { data, confirm, reload, toast } = useApp();
  const [edit, setEdit] = useState<{ id?: number } | null>(null);
  if (!data) return null;
  const counts = (id: number) => ({
    days: data.days.filter((d) => d.accountId === id).length,
    trades: data.trades.filter((t) => t.accountId === id).length,
    movements: data.movements.filter((m) => m.accountId === id).length,
  });
  const remove = async (id: number) => {
    const a = data.accounts.find((x) => x.id === id)!;
    const c = counts(id);
    const ok = await confirm({
      title: `Supprimer le compte « ${a.name} » ?`,
      message: `Seront supprimés définitivement : ${c.days} journée(s), ${c.trades} trade(s) avec leurs captures, ${c.movements} mouvement(s), ses objectifs et bilans. Astuce : vous pouvez plutôt l’archiver pour conserver l’historique.`,
      confirmLabel: 'Supprimer définitivement',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/accounts/${id}`);
      await reload();
      toast('Compte supprimé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  };
  const toggleArchive = async (id: number) => {
    const a = data.accounts.find((x) => x.id === id)!;
    try {
      await api.put(`/accounts/${id}`, { ...a, archived: !a.archived });
      await reload();
      toast(a.archived ? 'Compte réactivé.' : 'Compte archivé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  };
  const editing = edit?.id ? data.accounts.find((a) => a.id === edit.id) : undefined;
  return (
    <Card title="Comptes de trading" icon={<Wallet size={16} />} actions={<Button size="sm" variant="primaire" icon={<Plus size={14} />} onClick={() => setEdit({})}>Nouveau compte</Button>}>
      {data.accounts.length ? (
        <ul className="divide-y divide-bord/40">
          {data.accounts.map((a) => {
            const c = counts(a.id);
            return (
              <li key={a.id} className={cx('flex flex-wrap items-center gap-3 py-3', a.archived && 'opacity-60')}>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    {a.name} {a.archived && <span className="ml-1 rounded bg-bord/40 px-1.5 py-0.5 text-[11px]">Archivé</span>}
                  </div>
                  <div className="text-xs text-doux">
                    {ACCOUNT_TYPES[a.type]} · {a.broker || 'Courtier non précisé'} · {a.currency} · capital initial <Money cents={a.initialCapitalCents} currency={a.currency} /> · {c.days} j. · {c.trades} trades
                  </div>
                </div>
                <IconButton label="Modifier" icon={<Pencil size={16} />} onClick={() => setEdit({ id: a.id })} />
                <IconButton label={a.archived ? 'Réactiver' : 'Archiver'} icon={a.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />} onClick={() => toggleArchive(a.id)} />
                <IconButton label="Supprimer" icon={<Trash2 size={16} />} onClick={() => remove(a.id)} className="hover:text-neg" />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="Aucun compte" action={<Button onClick={() => setEdit({})}>Créer un compte</Button>} />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={editing ? 'Modifier le compte' : 'Nouveau compte'} width="max-w-2xl">
        {edit && <AccountForm key={edit.id ?? 'nouveau'} account={editing} onDone={() => setEdit(null)} />}
      </Modal>
    </Card>
  );
}

// ---------------------------------------------------------------------------
const PALETTE = ['#7c5cff', '#2dd4bf', '#38bdf8', '#22c55e', '#f59e0b', '#f97316', '#ef4444', '#e11d48', '#a855f7', '#94a3b8'];

function ListEditor({ kind, title, items, usage }: { kind: 'strategies' | 'tags' | 'erreurs'; title: string; items: ListItem[]; usage: (id: number) => number }) {
  const { reload, toast, confirm } = useApp();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[items.length % PALETTE.length]);
  const [error, setError] = useState('');

  const save = async (item: ListItem | null, patch: Partial<ListItem>) => {
    const body = { name: item?.name ?? name, color: item?.color ?? color, archived: item?.archived ?? false, ...patch };
    const parsed = listItemSchema.safeParse(body);
    if (!parsed.success) {
      setError(zodMessage(parsed.error));
      return false;
    }
    try {
      if (item) await api.put(`/lists/${kind}/${item.id}`, parsed.data);
      else await api.post(`/lists/${kind}`, parsed.data);
      setError('');
      await reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };
  const add = async () => {
    if (await save(null, {})) {
      setName('');
      setColor(PALETTE[(items.length + 1) % PALETTE.length]);
    }
  };
  const remove = async (it: ListItem) => {
    const n = usage(it.id);
    const ok = await confirm({
      title: `Supprimer « ${it.name} » ?`,
      message: n ? `Utilisé par ${n} trade(s) : ${kind === 'strategies' ? 'ces trades n’auront plus de stratégie' : 'il sera retiré de ces trades'}. Vous pouvez aussi l’archiver pour le masquer sans rien perdre.` : 'Cet élément n’est utilisé par aucun trade.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/lists/${kind}/${it.id}`);
      await reload();
      toast('Élément supprimé.', 'info');
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    }
  };
  return (
    <Card title={title}>
      <ul className="flex flex-col gap-1.5">
        {items.map((it) => (
          <ListRow key={it.id} item={it} usage={usage(it.id)} onSave={(p) => save(it, p)} onDelete={() => remove(it)} />
        ))}
        {!items.length && <li className="text-sm text-doux">Liste vide.</li>}
      </ul>
      <div className="mt-3 flex items-center gap-2 border-t border-bord/40 pt-3">
        <input type="color" aria-label="Couleur" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-9 shrink-0 cursor-pointer rounded border border-bord/60 bg-transparent" />
        <input
          aria-label={`Nouvel élément : ${title}`}
          className="champ"
          placeholder="Ajouter…"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
        />
        <IconButton label="Ajouter" icon={<Plus size={18} />} onClick={add} disabled={!name.trim()} />
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-neg">{error}</p>}
    </Card>
  );
}

function ListRow({ item, usage, onSave, onDelete }: { item: ListItem; usage: number; onSave: (p: Partial<ListItem>) => Promise<boolean>; onDelete: () => void }) {
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);
  const commit = async () => {
    if (name.trim() !== item.name) {
      const ok = await onSave({ name: name.trim() });
      if (!ok) setName(item.name);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    if (e.key === 'Escape') setName(item.name);
  };
  return (
    <li className={cx('flex items-center gap-2', item.archived && 'opacity-55')}>
      <input type="color" aria-label={`Couleur de ${item.name}`} value={item.color} onChange={(e) => onSave({ color: e.target.value })} className="h-8 w-8 shrink-0 cursor-pointer rounded border border-bord/60 bg-transparent" />
      <input aria-label="Nom" className="champ py-1.5" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={onKey} />
      <span className="w-10 shrink-0 text-right text-xs text-doux" title="Nombre de trades concernés">{usage}</span>
      <IconButton label={item.archived ? 'Réactiver' : 'Archiver'} icon={item.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />} onClick={() => onSave({ archived: !item.archived })} />
      <IconButton label="Supprimer" icon={<Trash2 size={15} />} onClick={onDelete} className="hover:text-neg" />
    </li>
  );
}

function Listes() {
  const { data } = useApp();
  if (!data) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <ListEditor kind="strategies" title="Stratégies" items={data.strategies} usage={(id) => data.trades.filter((t) => t.strategyId === id).length} />
      <ListEditor kind="tags" title="Tags" items={data.tags} usage={(id) => data.trades.filter((t) => t.tagIds.includes(id)).length} />
      <ListEditor kind="erreurs" title="Types d’erreurs" items={data.errorTypes} usage={(id) => data.trades.filter((t) => t.errorIds.includes(id)).length} />
    </div>
  );
}

// ---------------------------------------------------------------------------
function Devises() {
  const { data, reload, toast } = useApp();
  const [ref, setRef] = useState(data?.refCurrency ?? 'EUR');
  const used = [...new Set((data?.accounts ?? []).map((a) => a.currency))];
  const others = [...new Set([...used, ...(data?.fxRates ?? []).map((r) => r.currency)])].filter((c) => c !== ref).sort();
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries((data?.fxRates ?? []).map((r) => [r.currency, String(r.rate).replace('.', ',')])),
  );
  const [error, setError] = useState('');
  const save = async () => {
    const list: { currency: string; rate: number }[] = [];
    for (const c of others) {
      const raw = rates[c]?.trim();
      if (!raw) continue;
      const v = parseDecimal(raw);
      if (v == null || v <= 0) {
        setError(`Taux invalide pour ${c}.`);
        return;
      }
      list.push({ currency: c, rate: v });
    }
    try {
      await api.put('/fx', { refCurrency: ref, rates: list });
      await reload();
      setError('');
      toast('Devises enregistrées.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Card title="Devises et taux de change" icon={<Coins size={16} />}>
      <p className="mb-4 text-sm text-doux">
        TraTim n’additionne jamais deux devises sans taux. Pour la vue « Tous les comptes », saisissez le taux de chaque devise vers la devise de référence
        (taux fixe, saisi à la main, aucune connexion internet).
      </p>
      <div className="grid max-w-xl gap-3">
        <Field label="Devise de référence" htmlFor="fx-ref">
          <input id="fx-ref" list="fx-devises" className="champ w-32 uppercase" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase().slice(0, 3))} />
          <datalist id="fx-devises">
            {CURRENCIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        {others.length ? (
          others.map((c) => (
            <Field key={c} label={`1 ${c} = … ${ref}`} htmlFor={`fx-${c}`} hint={used.includes(c) ? undefined : 'Devise non utilisée par vos comptes'}>
              <input id={`fx-${c}`} inputMode="decimal" className="champ chiffres w-40" placeholder="ex. 0,92" value={rates[c] ?? ''} onChange={(e) => setRates((r) => ({ ...r, [c]: e.target.value }))} />
            </Field>
          ))
        ) : (
          <p className="text-sm text-doux">Tous vos comptes sont en {ref} : aucun taux nécessaire.</p>
        )}
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div>
          <Button variant="primaire" icon={<Save size={16} />} onClick={save}>
            Enregistrer
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function Apparence() {
  const { prefs, setPrefs } = useApp();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return (
    <Card title="Apparence" icon={<Palette size={16} />}>
      <div className="grid max-w-2xl gap-5">
        <Field label="Thème" htmlFor="ap-theme">
          <Segmented ariaLabel="Thème" value={prefs.theme} onChange={(v) => setPrefs({ theme: v })} options={[{ value: 'sombre', label: 'Sombre' }, { value: 'clair', label: 'Clair' }]} />
        </Field>
        <Field label="Fond animé" htmlFor="ap-fond" hint="Le fond se met en pause quand l’onglet est masqué. « Discrète » réduit les couleurs et la vitesse.">
          <Segmented
            ariaLabel="Intensité du fond"
            value={prefs.background}
            onChange={(v) => setPrefs({ background: v })}
            options={[{ value: 'normale', label: 'Normale' }, { value: 'discrete', label: 'Discrète' }, { value: 'desactivee', label: 'Désactivée' }]}
          />
        </Field>
        {reduced && (
          <p className="rounded-lg bg-accent/10 p-3 text-sm">
            Votre système demande de réduire les animations : le fond reste fixe et les animations sont désactivées ou raccourcies.
          </p>
        )}
        <Field label="Montants" htmlFor="ap-masque" hint="Pratique pour partager votre écran. Aussi disponible avec l’icône en forme d’œil en haut de l’écran.">
          <Segmented ariaLabel="Masquer les montants" value={prefs.maskAmounts} onChange={(v) => setPrefs({ maskAmounts: v })} options={[{ value: false, label: 'Visibles' }, { value: true, label: 'Masqués' }]} />
        </Field>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function Donnees() {
  const { meta, reload, toast, confirm } = useApp();
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const loadBackups = () => api.get<BackupInfo[]>('/backups').then(setBackups).catch((e) => toast(errorMessage(e), 'erreur'));
  useEffect(() => {
    loadBackups();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      await loadBackups();
      toast(ok);
    } catch (e) {
      toast(errorMessage(e), 'erreur');
    } finally {
      setBusy(false);
    }
  };
  const restore = async (b: BackupInfo) => {
    const ok = await confirm({
      title: 'Restaurer cette sauvegarde ?',
      message: `Vos données réelles actuelles seront remplacées par celles du ${new Date(b.date).toLocaleString('fr-FR')}. Une sauvegarde de sécurité de l’état actuel est créée automatiquement juste avant.`,
      confirmLabel: 'Restaurer',
      danger: true,
    });
    if (ok) act(() => api.post(`/backups/${encodeURIComponent(b.name)}/restore`), 'Sauvegarde restaurée.');
  };
  const kindLabel = { auto: 'Automatique', manuelle: 'Manuelle', 'avant-restauration': 'Avant restauration' };
  const demo = meta?.mode === 'demo';

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Exporter" icon={<Download size={16} />}>
        <p className="mb-3 text-sm text-doux">Téléchargez vos données {demo ? '(de démonstration, car le mode démo est actif)' : ''} pour les ouvrir dans un tableur ou les archiver.</p>
        <div className="flex flex-wrap gap-2">
          <a className="focus-anneau inline-flex items-center gap-2 rounded-lg border border-bord/70 bg-champ/70 px-3 py-2 text-sm font-medium hover:border-accent/60" href="/api/export/json" download>
            <Download size={15} /> Tout (JSON)
          </a>
          {[['journees', 'Journées'], ['trades', 'Trades'], ['mouvements', 'Mouvements']].map(([k, l]) => (
            <a key={k} className="focus-anneau inline-flex items-center gap-2 rounded-lg border border-bord/70 bg-champ/70 px-3 py-2 text-sm font-medium hover:border-accent/60" href={`/api/export/csv/${k}`} download>
              <Download size={15} /> {l} (CSV)
            </a>
          ))}
        </div>
      </Card>

      <Card title="Données de démonstration" icon={<FlaskConical size={16} />} delay={1}>
        <p className="mb-3 text-sm text-doux">
          Un jeu de données fictif, stocké dans un fichier séparé (<code className="text-xs">data/demo</code>). Vos vraies données ne sont jamais modifiées.
          {demo ? ' Le mode démo est actif.' : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          {demo ? (
            <Button variant="primaire" disabled={busy} onClick={() => act(() => api.post('/demo/deactivate'), 'Retour à vos données réelles.')}>
              Revenir à mes données
            </Button>
          ) : (
            <Button disabled={busy} icon={<FlaskConical size={16} />} onClick={() => act(() => api.post('/demo/activate'), 'Mode démo activé.')}>
              {meta?.demoExists ? 'Ouvrir la démo' : 'Créer et ouvrir la démo'}
            </Button>
          )}
          {meta?.demoExists && (
            <>
              <Button disabled={busy} variant="fantome" icon={<RefreshCw size={16} />} onClick={() => act(() => api.post('/demo/regenerate'), 'Démo régénérée.')}>
                Régénérer
              </Button>
              <Button
                disabled={busy}
                variant="fantome"
                className="text-neg"
                icon={<Trash2 size={16} />}
                onClick={async () => {
                  if (await confirm({ title: 'Supprimer la démo ?', message: 'Le fichier de démonstration sera effacé. Vos vraies données ne sont pas concernées.', confirmLabel: 'Supprimer', danger: true }))
                    act(() => api.del('/demo'), 'Démo supprimée.');
                }}
              >
                Supprimer la démo
              </Button>
            </>
          )}
        </div>
      </Card>

      <Card title="Importer un fichier CSV" icon={<Upload size={16} />} className="xl:col-span-2" delay={2}>
        {demo && <p className="mb-3 rounded-lg bg-alerte/10 p-2 text-sm text-alerte">Mode démo actif : l’import ira dans les données de démonstration.</p>}
        <ImportWizard />
      </Card>

      <Card
        title="Sauvegardes"
        icon={<HardDrive size={16} />}
        className="xl:col-span-2"
        delay={3}
        actions={
          <Button size="sm" disabled={busy} icon={<Save size={14} />} onClick={() => act(() => api.post('/backups'), 'Sauvegarde créée.')}>
            Sauvegarder maintenant
          </Button>
        }
      >
        <p className="mb-3 text-sm text-doux">
          Une sauvegarde automatique de vos données réelles (base + captures d’écran) est faite chaque jour au lancement, puis toutes les heures si besoin.
          Les 30 dernières sont conservées dans <code className="text-xs">data/sauvegardes</code>. Pour plus de sécurité, copiez régulièrement ce dossier sur un disque externe.
        </p>
        {backups == null ? (
          <p className="text-sm text-doux">Chargement…</p>
        ) : backups.length ? (
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs text-doux">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">Date</th>
                  <th className="px-2 py-1.5 font-medium">Type</th>
                  <th className="px-2 py-1.5 text-right font-medium">Taille</th>
                  <th className="px-2 py-1.5 text-right font-medium">Captures</th>
                  <th className="py-1.5 pl-2 text-right font-medium" />
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.name} className="border-t border-bord/40">
                    <td className="py-1.5 pr-2">{new Date(b.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td className="px-2 py-1.5 text-doux">{kindLabel[b.kind]}</td>
                    <td className="chiffres px-2 py-1.5 text-right">{fmtBytes(b.sizeBytes)}</td>
                    <td className="chiffres px-2 py-1.5 text-right">{fmtNum(b.captures, 0)}</td>
                    <td className="py-1 pl-2 text-right">
                      <Button size="sm" variant="fantome" disabled={busy} icon={<RotateCcw size={14} />} onClick={() => restore(b)}>
                        Restaurer
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-doux">Aucune sauvegarde pour l’instant (elle sera créée dès que des données réelles existent).</p>
        )}
      </Card>
    </div>
  );
}
