// Sauvegardes : base + captures des données RÉELLES (jamais la démo).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { BackupInfo } from '../shared/types';
import { BACKUP_DIR, REAL_CAPTURES, REAL_DB, closeDb, getMode, switchMode } from './db';
import { HttpError } from './repo';

const KEEP_AUTO = 30;
const pad = (x: number) => String(x).padStart(2, '0');

function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function countFiles(dir: string): number {
  try {
    return fs.readdirSync(dir).length;
  } catch {
    return 0;
  }
}

export function createBackup(kind: BackupInfo['kind']): BackupInfo {
  if (!fs.existsSync(REAL_DB)) throw new HttpError(400, 'Aucune donnée réelle à sauvegarder pour le moment.');
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  let name = `${stamp()}_${kind}`;
  let i = 2;
  while (fs.existsSync(path.join(BACKUP_DIR, name))) name = `${stamp()}_${kind}-${i++}`;
  const dir = path.join(BACKUP_DIR, name);
  fs.mkdirSync(dir);
  // Copie cohérente de la base, même si elle est ouverte.
  const src = new DatabaseSync(REAL_DB);
  try {
    src.exec(`VACUUM INTO '${path.join(dir, 'tratim.sqlite').replace(/'/g, "''")}'`);
  } finally {
    src.close();
  }
  if (fs.existsSync(REAL_CAPTURES)) fs.cpSync(REAL_CAPTURES, path.join(dir, 'captures'), { recursive: true });
  else fs.mkdirSync(path.join(dir, 'captures'));
  const info: BackupInfo = {
    name, kind, date: new Date().toISOString(),
    sizeBytes: fs.statSync(path.join(dir, 'tratim.sqlite')).size,
    captures: countFiles(path.join(dir, 'captures')),
  };
  fs.writeFileSync(path.join(dir, 'infos.json'), JSON.stringify(info, null, 2));
  if (kind === 'auto') prune();
  return info;
}

export function listBackups(): BackupInfo[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((n) => fs.existsSync(path.join(BACKUP_DIR, n, 'tratim.sqlite')))
    .map((n) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, n, 'infos.json'), 'utf8')) as BackupInfo;
      } catch {
        const st = fs.statSync(path.join(BACKUP_DIR, n, 'tratim.sqlite'));
        return { name: n, kind: 'manuelle', date: st.mtime.toISOString(), sizeBytes: st.size, captures: countFiles(path.join(BACKUP_DIR, n, 'captures')) } as BackupInfo;
      }
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

function prune() {
  const autos = listBackups().filter((b) => b.kind === 'auto');
  for (const b of autos.slice(KEEP_AUTO)) fs.rmSync(path.join(BACKUP_DIR, b.name), { recursive: true, force: true });
}

export function restoreBackup(name: string): BackupInfo {
  const safe = path.basename(name);
  const dir = path.join(BACKUP_DIR, safe);
  const file = path.join(dir, 'tratim.sqlite');
  if (!fs.existsSync(file)) throw new HttpError(404, 'Sauvegarde introuvable.');
  // vérifie que la sauvegarde est lisible avant de toucher quoi que ce soit
  const check = new DatabaseSync(file, { readOnly: true });
  try {
    const r = check.prepare('PRAGMA integrity_check').get() as Record<string, string>;
    if (Object.values(r)[0] !== 'ok') throw new HttpError(400, 'Cette sauvegarde est endommagée.');
  } finally {
    check.close();
  }
  const safety = fs.existsSync(REAL_DB) ? createBackup('avant-restauration') : null;
  const mode = getMode();
  closeDb();
  for (const ext of ['', '-journal', '-wal', '-shm']) fs.rmSync(REAL_DB + ext, { force: true });
  fs.copyFileSync(file, REAL_DB);
  fs.rmSync(REAL_CAPTURES, { recursive: true, force: true });
  if (fs.existsSync(path.join(dir, 'captures'))) fs.cpSync(path.join(dir, 'captures'), REAL_CAPTURES, { recursive: true });
  else fs.mkdirSync(REAL_CAPTURES, { recursive: true });
  switchMode(mode);
  return safety ?? listBackups()[0];
}

/** Crée la sauvegarde automatique du jour si elle n'existe pas encore. */
export function autoBackupIfNeeded(): BackupInfo | null {
  if (!fs.existsSync(REAL_DB)) return null;
  const today = stamp().slice(0, 10);
  if (listBackups().some((b) => b.kind === 'auto' && b.name.startsWith(today))) return null;
  return createBackup('auto');
}

export function scheduleAutoBackups(log: (m: string) => void) {
  const tick = () => {
    try {
      const b = autoBackupIfNeeded();
      if (b) log(`Sauvegarde automatique créée : ${b.name}`);
    } catch (e) {
      log(`Échec de la sauvegarde automatique : ${(e as Error).message}`);
    }
  };
  tick();
  const t = setInterval(tick, 60 * 60 * 1000);
  t.unref();
}
