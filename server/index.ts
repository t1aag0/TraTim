// Point d'entrée du serveur : écoute uniquement sur 127.0.0.1 (cet ordinateur).
import { createApp } from './app';
import { getDb, closeDb } from './db';
import { scheduleAutoBackups } from './backup';

const PORT = Number(process.env.TRATIM_PORT ?? 5317);
const HOST = '127.0.0.1';

getDb(); // crée la base au premier lancement
const log = (m: string) => console.log(`[TraTim] ${m}`);
scheduleAutoBackups(log);

const server = createApp().listen(PORT, HOST, () => {
  log(`Prêt : http://${HOST}:${PORT}`);
});
server.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') log(`Le port ${PORT} est déjà utilisé (TraTim est peut-être déjà ouvert).`);
  else log(`Erreur serveur : ${e.message}`);
  process.exit(1);
});

const stop = () => {
  log('Arrêt…');
  server.close();
  closeDb();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
