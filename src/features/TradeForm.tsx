// Ajout / modification / duplication d'un trade détaillé.
import { useEffect, useMemo, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { ImagePlus, Save, Trash2, X } from 'lucide-react';
import type { Trade } from '../../shared/types';
import { tradeSchema, zodMessage } from '../../shared/schemas';
import { centsToInput, parseDecimal, parseMoneyToCents } from '../../shared/money';
import { isIsoDate, todayLocal } from '../../shared/dates';
import { tradeR } from '../../shared/calculs';
import { api, errorMessage, readAsDataUrl } from '../lib/api';
import { useApp, useDefaultAccountId, type TradeModalState } from '../lib/store';
import { fmtMoney, fmtNum } from '../lib/format';
import { Button, Chip, Field, IconButton, Segmented, cx } from '../components/ui';

const numStr = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));
const MAX_MB = 15;

export function TradeForm({ state, onDone }: { state: TradeModalState; onDone: () => void }) {
  const { data, reload, toast, confirm, prefs } = useApp();
  const defaultAcc = useDefaultAccountId();
  const src: Partial<Trade> = state.trade ?? state.template ?? {};
  const editing = state.trade != null;

  const [f, setF] = useState(() => ({
    accountId: src.accountId ?? defaultAcc ?? 0,
    date: src.date ?? todayLocal(),
    entryTime: src.entryTime ?? '',
    exitTime: src.exitTime ?? '',
    asset: src.asset ?? '',
    side: (src.side ?? 'long') as Trade['side'],
    entryPrice: numStr(src.entryPrice),
    exitPrice: numStr(src.exitPrice),
    size: numStr(src.size),
    stopPrice: numStr(src.stopPrice),
    targetPrice: numStr(src.targetPrice),
    gross: centsToInput(src.grossCents),
    fees: centsToInput(src.feesCents),
    manualR: numStr(src.manualR),
    strategyId: src.strategyId ?? null,
    tagIds: src.tagIds ?? [],
    errorIds: src.errorIds ?? [],
    comment: src.comment ?? '',
  }));
  const [pending, setPending] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((cur) => ({ ...cur, [k]: v }));

  const accounts = (data?.accounts ?? []).filter((a) => !a.archived || a.id === f.accountId);
  const currency = accounts.find((a) => a.id === f.accountId)?.currency ?? 'EUR';
  const assets = useMemo(() => [...new Set((data?.trades ?? []).map((t) => t.asset))].sort(), [data]);
  const liveTrade = data?.trades.find((t) => t.id === state.trade?.id);
  const attachments = liveTrade?.attachments ?? [];

  const grossC = parseMoneyToCents(f.gross);
  const feesC = f.fees.trim() ? parseMoneyToCents(f.fees) : 0;
  const netPreview = grossC != null && feesC != null ? grossC - Math.abs(feesC) : null;
  const autoR = tradeR({ manualR: null, side: f.side, entryPrice: parseDecimal(f.entryPrice), exitPrice: parseDecimal(f.exitPrice), stopPrice: parseDecimal(f.stopPrice) });

  function addFiles(files: FileList | File[]) {
    const list = [...files].filter((x) => x.type.startsWith('image/'));
    const tooBig = list.filter((x) => x.size > MAX_MB * 1024 * 1024);
    if (tooBig.length) toast(`Image trop lourde (${MAX_MB} Mo maximum) : ${tooBig.map((x) => x.name).join(', ')}`, 'erreur');
    setPending((p) => [...p, ...list.filter((x) => x.size <= MAX_MB * 1024 * 1024)]);
  }
  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.items].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((x): x is File => !!x);
    if (files.some((x) => x.type.startsWith('image/'))) {
      e.preventDefault();
      addFiles(files);
    }
  };

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    const errs: Record<string, string> = {};
    const dec = (k: 'entryPrice' | 'exitPrice' | 'size' | 'stopPrice' | 'targetPrice' | 'manualR', label: string) => {
      if (!f[k].trim()) return null;
      const v = parseDecimal(f[k]);
      if (v == null) errs[k] = `${label} : nombre invalide.`;
      return v;
    };
    if (!f.accountId) errs.accountId = 'Choisissez un compte.';
    if (!isIsoDate(f.date)) errs.date = 'Date invalide.';
    if (!f.asset.trim()) errs.asset = "Indiquez l'actif (ex. DAX, EUR/USD).";
    const gross = parseMoneyToCents(f.gross);
    if (!f.gross.trim()) errs.gross = 'Indiquez le résultat brut (avant frais).';
    else if (gross == null) errs.gross = 'Montant invalide.';
    const fees = f.fees.trim() ? parseMoneyToCents(f.fees) : 0;
    if (fees == null) errs.fees = 'Montant invalide.';
    else if (fees < 0) errs.fees = 'Les frais sont un montant positif.';
    const body = {
      accountId: f.accountId,
      date: f.date,
      entryTime: f.entryTime || null,
      exitTime: f.exitTime || null,
      asset: f.asset.trim(),
      side: f.side,
      entryPrice: dec('entryPrice', "Prix d'entrée"),
      exitPrice: dec('exitPrice', 'Prix de sortie'),
      size: dec('size', 'Taille'),
      stopPrice: dec('stopPrice', 'Stop'),
      targetPrice: dec('targetPrice', 'Objectif'),
      grossCents: gross ?? 0,
      feesCents: fees ?? 0,
      manualR: dec('manualR', 'R multiple'),
      strategyId: f.strategyId,
      tagIds: f.tagIds,
      errorIds: f.errorIds,
      comment: f.comment,
    };
    if (body.size != null && body.size <= 0) errs.size = 'La taille doit être positive.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const parsed = tradeSchema.safeParse(body);
    if (!parsed.success) {
      setErrors({ form: zodMessage(parsed.error) });
      return;
    }
    setBusy(true);
    try {
      let id = state.trade?.id;
      if (editing && id) await api.put(`/trades/${id}`, parsed.data);
      else id = (await api.post('/trades', parsed.data)).id;
      let failed = 0;
      for (const file of pending) {
        try {
          await api.post(`/trades/${id}/attachments`, { name: file.name, dataUrl: await readAsDataUrl(file) });
        } catch {
          failed++;
        }
      }
      await reload();
      toast(`${editing ? 'Trade modifié' : 'Trade ajouté'} : ${f.asset.trim()} ${fmtMoney((gross ?? 0) - (fees ?? 0), currency, { sign: true, masked: prefs.maskAmounts })}`);
      if (failed) toast(`${failed} capture(s) n'ont pas pu être enregistrées.`, 'erreur');
      onDone();
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeAttachment(id: number) {
    if (!(await confirm({ title: 'Supprimer cette capture ?', message: 'Le fichier image sera supprimé définitivement.', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/attachments/${id}`);
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'erreur');
    }
  }

  async function removeTrade() {
    if (!state.trade) return;
    if (!(await confirm({ title: 'Supprimer ce trade ?', message: 'Le trade et ses captures seront supprimés définitivement.', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/trades/${state.trade.id}`);
      await reload();
      toast('Trade supprimé.', 'info');
      onDone();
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
  const toggle = (k: 'tagIds' | 'errorIds', id: number) => set(k, f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id]);
  const inp = (k: keyof typeof f, label: string, opts: { placeholder?: string; mode?: 'decimal' | 'text'; type?: string } = {}) => (
    <Field label={label} htmlFor={`t-${k}`} error={errors[k]}>
      <input
        id={`t-${k}`}
        type={opts.type ?? 'text'}
        inputMode={opts.mode === 'decimal' ? 'decimal' : undefined}
        autoComplete="off"
        placeholder={opts.placeholder}
        className={cx('champ chiffres', errors[k] && 'champ-erreur')}
        value={String(f[k] ?? '')}
        onChange={(e) => set(k, e.target.value as never)}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} onPaste={onPaste} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Compte" htmlFor="t-compte" error={errors.accountId} className="col-span-2">
          <select id="t-compte" className="champ" value={f.accountId || ''} onChange={(e) => set('accountId', Number(e.target.value))}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date" htmlFor="t-date" error={errors.date} className="col-span-2 sm:col-span-1">
          <input id="t-date" type="date" className={cx('champ', errors.date && 'champ-erreur')} value={f.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Sens" htmlFor="t-sens" className="col-span-2 sm:col-span-1">
          <Segmented ariaLabel="Sens" value={f.side} onChange={(v) => set('side', v)} options={[{ value: 'long', label: 'Long' }, { value: 'short', label: 'Short' }]} />
        </Field>
        <Field label="Actif" htmlFor="t-asset" error={errors.asset} className="col-span-2">
          <input id="t-asset" data-autofocus="" list="t-assets" autoComplete="off" className={cx('champ', errors.asset && 'champ-erreur')} placeholder="ex. DAX" value={f.asset} onChange={(e) => set('asset', e.target.value)} />
          <datalist id="t-assets">
            {assets.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        {inp('entryTime', "Heure d'entrée", { type: 'time' })}
        {inp('exitTime', 'Heure de sortie', { type: 'time' })}
        {inp('entryPrice', "Prix d'entrée", { mode: 'decimal' })}
        {inp('exitPrice', 'Prix de sortie', { mode: 'decimal' })}
        {inp('stopPrice', 'Stop', { mode: 'decimal' })}
        {inp('targetPrice', 'Objectif', { mode: 'decimal' })}
        {inp('size', 'Taille', { mode: 'decimal' })}
        {inp('gross', `Résultat brut (${currency})`, { mode: 'decimal', placeholder: 'avant frais' })}
        {inp('fees', 'Frais', { mode: 'decimal', placeholder: '0' })}
        {inp('manualR', 'R multiple', { mode: 'decimal', placeholder: autoR != null ? `auto : ${fmtNum(autoR, 2)}` : 'facultatif' })}
      </div>
      <p className="-mt-2 text-xs text-doux">
        Résultat net = brut − frais :{' '}
        <strong className={cx('chiffres', netPreview != null && (netPreview > 0 ? 'text-pos' : netPreview < 0 ? 'text-neg' : ''))}>
          {netPreview == null ? '—' : fmtMoney(netPreview, currency, { sign: true, masked: prefs.maskAmounts })}
        </strong>
        {autoR != null && !f.manualR.trim() && <> · R calculé depuis les prix : <strong className="chiffres">{fmtNum(autoR, 2, true)}</strong></>}
      </p>

      <Field label="Stratégie" htmlFor="t-strat">
        <select id="t-strat" className="champ" value={f.strategyId ?? ''} onChange={(e) => set('strategyId', e.target.value ? Number(e.target.value) : null)}>
          <option value="">— Aucune —</option>
          {(data?.strategies ?? []).filter((s) => !s.archived || s.id === f.strategyId).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {!!data?.tags.length && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-doux">Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {data.tags.filter((t) => !t.archived || f.tagIds.includes(t.id)).map((t) => (
              <Chip key={t.id} color={t.color} active={f.tagIds.includes(t.id)} onClick={() => toggle('tagIds', t.id)}>
                {t.name}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {!!data?.errorTypes.length && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-doux">Erreurs</span>
          <div className="flex flex-wrap gap-1.5">
            {data.errorTypes.filter((t) => !t.archived || f.errorIds.includes(t.id)).map((t) => (
              <Chip key={t.id} color={t.color} active={f.errorIds.includes(t.id)} onClick={() => toggle('errorIds', t.id)}>
                {t.name}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <Field label="Commentaire" htmlFor="t-comment">
        <textarea id="t-comment" rows={2} className="champ resize-y" value={f.comment} onChange={(e) => set('comment', e.target.value)} maxLength={5000} />
      </Field>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-doux">Captures d’écran (vous pouvez aussi coller une image avec Ctrl+V / ⌘V)</span>
        <div className="flex flex-wrap gap-2">
          {attachments.map((a) => (
            <div key={a.id} className="group relative">
              <a href={`/captures/${a.fileName}`} target="_blank" rel="noreferrer" title={a.originalName || 'Ouvrir la capture'}>
                <img src={`/captures/${a.fileName}`} alt={a.originalName || 'Capture'} className="h-20 w-28 rounded-lg border border-bord/60 object-cover" />
              </a>
              <IconButton label="Supprimer la capture" icon={<Trash2 size={14} />} onClick={() => removeAttachment(a.id)} className="absolute right-1 top-1 bg-carte/90 p-1" />
            </div>
          ))}
          {pending.map((p, i) => (
            <div key={i} className="relative">
              <PendingThumb file={p} />
              <IconButton label="Retirer" icon={<X size={14} />} onClick={() => setPending((x) => x.filter((_, j) => j !== i))} className="absolute right-1 top-1 bg-carte/90 p-1" />
            </div>
          ))}
          <label className="focus-within:ring-accent/60 flex h-20 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-bord text-xs text-doux transition hover:border-accent hover:text-texte focus-within:ring-2">
            <ImagePlus size={18} />
            Ajouter
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="sr-only" onChange={(e) => e.target.files && addFiles(e.target.files)} />
          </label>
        </div>
      </div>

      {errors.form && (
        <p role="alert" className="rounded-lg bg-neg/10 p-2 text-sm text-neg">
          {errors.form}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {editing && (
            <Button type="button" variant="fantome" className="text-neg" icon={<Trash2 size={16} />} onClick={removeTrade}>
              Supprimer
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="fantome" onClick={onDone}>
            Annuler
          </Button>
          <Button type="submit" variant="primaire" disabled={busy} icon={<Save size={16} />}>
            {editing ? 'Enregistrer' : 'Ajouter le trade'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function PendingThumb({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url ? <img src={url} alt={file.name} className="h-20 w-28 rounded-lg border border-dashed border-accent/60 object-cover opacity-80" /> : null;
}
