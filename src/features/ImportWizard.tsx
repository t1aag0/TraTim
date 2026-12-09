// Import CSV : fichier → choix des colonnes → aperçu (erreurs, doublons) → import.
import { useMemo, useState } from 'react';
import { FileUp, Upload } from 'lucide-react';
import { parseCsv } from '../../shared/csv';
import { IMPORT_FIELDS, convertRows, guessMapping, type ImportKind } from '../../shared/importer';
import type { DayImport, MovementImport, TradeImport } from '../../shared/schemas';
import { api, errorMessage, readAsText } from '../lib/api';
import { useApp, useDefaultAccountId } from '../lib/store';
import { fmtDate, fmtMoney } from '../lib/format';
import { Button, Field, Segmented, cx } from '../components/ui';

const KINDS: { value: ImportKind; label: string }[] = [
  { value: 'journees', label: 'Journées' },
  { value: 'trades', label: 'Trades' },
  { value: 'mouvements', label: 'Dépôts / retraits' },
];

export function ImportWizard() {
  const { data, reload, toast, confirm } = useApp();
  const def = useDefaultAccountId();
  const [kind, setKind] = useState<ImportKind>('journees');
  const [accountId, setAccountId] = useState<number>(def ?? 0);
  const [fileName, setFileName] = useState('');
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [skipDup, setSkipDup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const headers = table?.[0] ?? [];
  const body = useMemo(() => table?.slice(1) ?? [], [table]);
  const fields = IMPORT_FIELDS[kind];
  const account = data?.accounts.find((a) => a.id === accountId);
  const converted = useMemo(
    () => (table && data && accountId ? convertRows(kind, body, mapping, accountId, { days: data.days, trades: data.trades, movements: data.movements }) : []),
    [table, body, mapping, kind, accountId, data],
  );
  const valid = converted.filter((r) => r.value && !r.errors.length);
  const dups = valid.filter((r) => r.duplicate);
  const toImport = valid.filter((r) => !(skipDup && r.duplicate));
  const invalid = converted.filter((r) => r.errors.length);
  const missingRequired = fields.filter((f) => f.required && mapping[f.key] == null);

  async function onFile(file: File) {
    setError('');
    try {
      const text = await readAsText(file);
      const rows = parseCsv(text);
      if (rows.length < 2) {
        setError('Le fichier doit contenir une ligne d’en-tête et au moins une ligne de données.');
        setTable(null);
        return;
      }
      setFileName(file.name);
      setTable(rows);
      setMapping(guessMapping(rows[0], kind));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function changeKind(k: ImportKind) {
    setKind(k);
    if (table) setMapping(guessMapping(table[0], k));
  }

  async function run() {
    if (!toImport.length || !account) return;
    const ok = await confirm({
      title: 'Importer ces données ?',
      message: (
        <>
          {toImport.length} ligne(s) seront ajoutées au compte « {account.name} ».
          {kind === 'journees' && dups.length > 0 && !skipDup && ' Les journées en doublon remplaceront les valeurs saisies à la main.'}
          {invalid.length > 0 && ` ${invalid.length} ligne(s) en erreur seront ignorées.`} Une sauvegarde manuelle sera créée juste avant.
        </>
      ),
      confirmLabel: 'Importer',
    });
    if (!ok) return;
    setBusy(true);
    try {
      try {
        await api.post('/backups');
      } catch {
        /* pas encore de données réelles à sauvegarder, ou mode démo : on poursuit */
      }
      const rows = toImport.map((r) => r.value) as (DayImport | TradeImport | MovementImport)[];
      const res = await api.post<{ imported: number }>('/import', { kind, accountId, rows });
      await reload();
      toast(`${res.imported} ligne(s) importée(s).`);
      setTable(null);
      setFileName('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const previewValue = (v: DayImport | TradeImport | MovementImport | null) => {
    if (!v) return '';
    const cur = account?.currency ?? 'EUR';
    if (kind === 'journees') {
      const d = v as DayImport;
      return `${fmtDate(d.date)} · ${fmtMoney(d.netCents, cur, { sign: true })}${d.feesCents ? ` · frais ${fmtMoney(d.feesCents, cur)}` : ''}`;
    }
    if (kind === 'trades') {
      const t = v as TradeImport;
      return `${fmtDate(t.date)} · ${t.asset} ${t.side} · brut ${fmtMoney(t.grossCents, cur, { sign: true })} · frais ${fmtMoney(t.feesCents, cur)}`;
    }
    const m = v as MovementImport;
    return `${fmtDate(m.date)} · ${m.kind === 'depot' ? 'Dépôt' : 'Retrait'} ${fmtMoney(m.amountCents, cur)}`;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Type de données" htmlFor="imp-type">
          <Segmented ariaLabel="Type de données" value={kind} onChange={changeKind} options={KINDS} size="sm" />
        </Field>
        <Field label="Compte de destination" htmlFor="imp-compte">
          <select id="imp-compte" className="champ w-auto" value={accountId} onChange={(e) => setAccountId(Number(e.target.value))}>
            {data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </Field>
        <label className="focus-within:ring-accent/60 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-bord/70 bg-champ/70 px-3.5 py-2 text-sm font-medium transition hover:border-accent/60 focus-within:ring-2">
          <FileUp size={16} />
          {fileName ? 'Changer de fichier' : 'Choisir un fichier CSV'}
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = '';
            }}
          />
        </label>
        {fileName && <span className="text-xs text-doux">{fileName} · {body.length} ligne(s)</span>}
      </div>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}

      {table && (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Correspondance des colonnes</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <Field key={f.key} label={<>{f.label}{f.required && <span className="text-neg"> *</span>}</>} htmlFor={`map-${f.key}`}>
                  <select
                    id={`map-${f.key}`}
                    className={cx('champ', f.required && mapping[f.key] == null && 'champ-erreur')}
                    value={mapping[f.key] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value === '' ? null : Number(e.target.value) }))}
                  >
                    <option value="">— Ignorer —</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Colonne ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            {missingRequired.length > 0 && (
              <p className="mt-2 text-sm text-neg">Colonnes obligatoires à associer : {missingRequired.map((f) => f.label).join(', ')}.</p>
            )}
          </div>

          {!missingRequired.length && (
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <h3 className="font-semibold">Aperçu</h3>
                <span className="text-pos">{valid.length - dups.length} nouvelle(s)</span>
                <span className="text-alerte">{dups.length} doublon(s)</span>
                <span className="text-neg">{invalid.length} en erreur</span>
                <label className="ml-auto flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--accent))]" />
                  Ignorer les doublons
                </label>
              </div>
              <div className="max-h-80 overflow-auto rounded-lg border border-bord/50">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-carte text-left text-doux">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Ligne</th>
                      <th className="px-2 py-1.5 font-medium">Statut</th>
                      <th className="px-2 py-1.5 font-medium">Valeurs lues</th>
                    </tr>
                  </thead>
                  <tbody>
                    {converted.slice(0, 200).map((r) => (
                      <tr key={r.line} className="border-t border-bord/30">
                        <td className="chiffres px-2 py-1">{r.line}</td>
                        <td className="whitespace-nowrap px-2 py-1">
                          {r.errors.length ? <span className="text-neg">Erreur</span> : r.duplicate ? <span className="text-alerte">Doublon{skipDup ? ' (ignoré)' : ''}</span> : <span className="text-pos">OK</span>}
                        </td>
                        <td className="px-2 py-1">{r.errors.length ? <span className="text-neg">{r.errors.join(' ')}</span> : previewValue(r.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {converted.length > 200 && <p className="p-2 text-center text-xs text-doux">… et {converted.length - 200} autre(s) ligne(s).</p>}
              </div>
              <div className="mt-3 flex justify-end">
                <Button variant="primaire" icon={<Upload size={16} />} disabled={busy || !toImport.length} onClick={run}>
                  Importer {toImport.length} ligne(s)
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {!table && (
        <p className="text-xs text-doux">
          Séparateur « ; », « , » ou tabulation détecté automatiquement. Dates au format JJ/MM/AAAA ou AAAA-MM-JJ, montants « 1 234,56 » ou « 1234.56 ».
          Les fichiers exportés par TraTim peuvent être réimportés tels quels.
        </p>
      )}
    </div>
  );
}
