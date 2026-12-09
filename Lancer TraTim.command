#!/bin/bash
# Double-cliquez sur ce fichier pour lancer TraTim (macOS).
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé."
  echo "Installez la version LTS depuis https://nodejs.org puis double-cliquez à nouveau sur ce fichier."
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
