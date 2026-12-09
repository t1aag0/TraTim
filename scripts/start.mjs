// Lancement de TraTim en une commande : npm start
// 1. vérifie Node.js  2. installe les dépendances si besoin  3. compile l'interface si elle a changé
// 4. démarre le serveur (127.0.0.1 uniquement)  5. ouvre le navigateur
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.TRATIM_PORT ?? 5317);
const URL = `http://127.0.0.1:${PORT}`;
const noOpen = process.argv.includes('--no-open') || process.env.TRATIM_NO_OPEN === '1';
const log = (m) => console.log(`[TraTim] ${m}`);

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 13)) {
  console.error(`[TraTim] Node.js ${process.versions.node} est trop ancien. Installez Node.js 22.13 ou plus récent (version LTS) depuis https://nodejs.org puis relancez.`);
  process.exit(1);
}

if (!fs.existsSync(path.join(ROOT, 'node_modules', 'vite'))) {
  log('Première installation des dépendances (une seule fois, connexion internet nécessaire)…');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['install', '--no-fund', '--no-audit'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error('[TraTim] L’installation a échoué. Vérifiez votre connexion internet puis relancez.');
    process.exit(1);
  }
}

function newestMtime(p) {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return fs.readdirSync(p).reduce((m, f) => Math.max(m, newestMtime(path.join(p, f))), st.mtimeMs);
}
const distIndex = path.join(ROOT, 'dist', 'index.html');
const built = fs.existsSync(distIndex) ? fs.statSync(distIndex).mtimeMs : 0;
const sources = Math.max(
  ...['src', 'shared', 'public', 'index.html', 'tailwind.config.js', 'vite.config.ts', 'package.json'].map((f) => newestMtime(path.join(ROOT, f))),
);
if (sources > built) {
  log('Préparation de l’interface…');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error('[TraTim] La compilation de l’interface a échoué.');
    process.exit(1);
  }
}

async function isUp() {
  try {
    const res = await fetch(`${URL}/api/meta`, { signal: AbortSignal.timeout(800) });
    return res.ok;
  } catch {
    return false;
  }
}

function openBrowser() {
  if (noOpen) return;
  const cmd = process.platform === 'darwin' ? ['open', [URL]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', URL]] : ['xdg-open', [URL]];
  try {
    spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
  } catch {
    /* navigateur introuvable : l’adresse est affichée */
  }
}

if (await isUp()) {
  log(`TraTim est déjà lancé : ${URL}`);
  openBrowser();
  process.exit(0);
}

const tsx = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', tsx, path.join(ROOT, 'server', 'index.ts')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));

for (let i = 0; i < 60; i++) {
  if (await isUp()) {
    log(`Ouvrez ${URL} dans votre navigateur (s’il ne s’ouvre pas tout seul).`);
    log('Pour arrêter TraTim : fermez cette fenêtre ou appuyez sur Ctrl+C.');
    openBrowser();
    break;
  }
  await new Promise((r) => setTimeout(r, 250));
}
