#!/usr/bin/env bash
# Lance TraTim sous Linux : ./lancer-tratim.sh (ou double-clic « Exécuter » selon votre gestionnaire de fichiers).
cd "$(dirname "$(readlink -f "$0")")" || exit 1
export PATH="$HOME/.volta/bin:$HOME/.local/bin:/usr/local/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé."
  echo "Installez la version LTS (22 ou plus récente) depuis https://nodejs.org puis relancez."
  read -r -p "Appuyez sur Entrée pour fermer…"
  exit 1
fi
echo "Lancement de TraTim… (laissez cette fenêtre ouverte pendant l'utilisation)"
node scripts/start.mjs
status=$?
if [ $status -ne 0 ]; then
  read -r -p "Une erreur est survenue (voir ci-dessus). Appuyez sur Entrée pour fermer…"
fi
exit $status
