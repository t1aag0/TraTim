@echo off
rem Double-cliquez sur ce fichier pour lancer TraTim (Windows).
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe.
  echo Installez la version LTS ^(22 ou plus recente^) depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
echo Lancement de TraTim... ^(laissez cette fenetre ouverte pendant l'utilisation^)
node scripts\start.mjs
if errorlevel 1 (
  echo Une erreur est survenue ^(voir ci-dessus^).
  pause
)
