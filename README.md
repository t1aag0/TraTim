# TraTim — journal de trading local

TraTim est un journal de trading **personnel** qui fonctionne **entièrement sur votre ordinateur** :
aucun compte en ligne, aucun envoi de données, aucune publicité, aucun suivi.
Après l’installation, il fonctionne **sans connexion internet**.

---

TraTim fonctionne sur **Mac**, **Windows** et **Linux**. Seule la façon de le lancer change :

| Système | Fichier à double-cliquer | Commande équivalente |
|---|---|---|
| macOS | `Lancer TraTim.command` | `npm start` dans le Terminal |
| Windows | `Lancer TraTim.bat` | `npm start` dans l’Invite de commandes ou PowerShell |
| Linux | `lancer-tratim.sh` | `./lancer-tratim.sh` ou `npm start` dans un terminal |

## 1. Installer (une seule fois)

1. **Récupérez le dossier `TraTim`** :
   - depuis GitHub : bouton vert **Code › Download ZIP**, puis décompressez le fichier
     (Windows : clic droit › *Extraire tout*) ;
   - ou, si vous utilisez git : `git clone https://github.com/t1aag0/TraTim.git`.

   Placez le dossier où vous voulez (par exemple dans *Documents*). Évitez un dossier synchronisé en
   permanence (OneDrive, iCloud Drive, Dropbox) : la base de données n’aime pas être copiée pendant qu’elle est ouverte.
2. **Installez Node.js** (le moteur qui fait tourner TraTim), version **LTS 22 ou plus récente** :
   - **Mac** : téléchargez l’installateur sur <https://nodejs.org>, ouvrez-le et suivez les étapes.
   - **Windows** : téléchargez l’installateur Windows (`.msi`) sur <https://nodejs.org>, ouvrez-le et
     gardez les options proposées. Ensuite, **redémarrez l’ordinateur** (ou au moins fermez toutes les fenêtres
     de commande) pour que Windows trouve `node`.
   - **Linux** : les versions fournies par certaines distributions sont trop anciennes. Utilisez de préférence
     les instructions de <https://nodejs.org/fr/download> (gestionnaire `nvm` ou paquets officiels), puis
     vérifiez dans un terminal que `node --version` affiche **v22.13** ou plus.
3. **Premier lancement** : lancez TraTim comme décrit ci-dessous **avec une connexion internet**.
   TraTim télécharge alors ses composants (une à deux minutes, une seule fois).

## 2. Lancer TraTim

Quel que soit le système, une fenêtre de commande s’ouvre, puis votre navigateur affiche TraTim à l’adresse
<http://127.0.0.1:5317>. **Laissez cette fenêtre ouverte** tant que vous utilisez TraTim.
Si le navigateur ne s’ouvre pas tout seul, tapez cette adresse vous-même.

### Sur Mac

Double-cliquez sur **`Lancer TraTim.command`** dans le dossier `TraTim`.

- La première fois, macOS peut afficher « impossible d’ouvrir, développeur non identifié » :
  faites **clic droit (ou Ctrl + clic) sur le fichier › Ouvrir › Ouvrir**. Il n’est demandé qu’une fois.
- Autre méthode : ouvrez l’application *Terminal*, tapez `cd ` (avec un espace), glissez le dossier
  `TraTim` dans la fenêtre, appuyez sur Entrée, puis tapez `npm start`.

### Sur Windows

Double-cliquez sur **`Lancer TraTim.bat`** dans le dossier `TraTim`.

- La première fois, Windows peut afficher « Windows a protégé votre ordinateur » (SmartScreen) :
  cliquez sur **Informations complémentaires › Exécuter quand même**.
- Si Windows affiche les fichiers sans leur extension, le lanceur apparaît sous le nom
  « Lancer TraTim » avec une icône d’engrenage.
- Autre méthode : ouvrez le dossier `TraTim` dans l’Explorateur, cliquez dans la barre d’adresse, tapez
  `cmd` puis Entrée : une invite de commandes s’ouvre dans le bon dossier. Tapez alors `npm start`.
- Le serveur n’écoute que sur votre ordinateur : le pare-feu Windows n’a normalement rien à autoriser.
  S’il pose quand même la question, vous pouvez refuser l’accès aux réseaux publics comme privés.

### Sur Linux

Dans un terminal, placez-vous dans le dossier `TraTim` puis tapez :

```
./lancer-tratim.sh
```

- Si le système répond « Permission non accordée », rendez le fichier exécutable une fois pour toutes :
  `chmod +x lancer-tratim.sh`.
- Selon votre gestionnaire de fichiers (Nautilus, Dolphin, Thunar…), un double-clic peut ouvrir le
  script dans un éditeur au lieu de le lancer. Utilisez alors **clic droit › Exécuter comme un programme**,
  ou activez l’option « Exécuter les fichiers texte exécutables » dans les préférences du gestionnaire.
- Autre méthode : `npm start` dans le dossier `TraTim`. Le navigateur s’ouvre avec `xdg-open`.

### Arrêter TraTim

Fermez la fenêtre de commande (ou appuyez sur `Ctrl + C` dedans).
Vos données sont enregistrées au fur et à mesure : rien n’est perdu.

> Si vous relancez TraTim alors qu’il tourne déjà, il ouvre simplement le navigateur sur la fenêtre existante.

## 3. Premiers pas

1. Au premier lancement, créez votre **compte de trading** (nom, courtier, type, devise, capital initial).
   Vous pouvez aussi cliquer sur **« Essayer la démo »** pour explorer avec des données fictives.
2. Appuyez sur la touche **`N`** (n’importe où) pour **saisir votre journée** :
   tapez le résultat net, `Tab`, les frais, `Tab`, le nombre de trades, puis les notes d’humeur et de
   discipline avec les touches `1` à `5`, et **`Entrée`** pour enregistrer.
3. Les **trades détaillés** sont facultatifs. Si une journée en contient, son résultat et ses frais
   sont calculés à partir d’eux (votre saisie manuelle est alors ignorée : pas de double comptage).
4. Enregistrez vos **dépôts et retraits** dans l’écran du même nom : ils changent le solde mais ne sont
   **jamais** comptés comme des gains ou des pertes.

Les écrans : Tableau de bord · Saisie rapide · Calendrier · Trades · Analyses · Objectifs et limites ·
Bilans · Dépôts et retraits · Réglages. Le sélecteur en haut filtre par **compte** et par **période**.
L’icône **œil** masque tous les montants (pratique pour partager votre écran).

## 4. Où sont mes données ?

Tout est dans le dossier **`TraTim/data`** :

| Élément | Contenu |
|---|---|
| `data/tratim.sqlite` | vos données (comptes, journées, trades, mouvements, bilans…) |
| `data/captures/` | vos captures d’écran de trades |
| `data/sauvegardes/` | les sauvegardes automatiques et manuelles |
| `data/demo/` | les données de démonstration (séparées, supprimables) |
| `data/preferences.json` | thème, fond animé, montants masqués |

Les montants sont stockés en **centimes** (nombres entiers) : aucune erreur d’arrondi.

## 5. Sauvegarder

- **Automatique** : chaque jour, au lancement (puis toutes les heures si nécessaire), TraTim copie
  votre base **et** vos captures dans `data/sauvegardes/`. Les 30 dernières sauvegardes automatiques
  sont conservées.
- **Manuelle** : *Réglages › Données › Sauvegardes › « Sauvegarder maintenant »*.
- **Indispensable de temps en temps** : copiez tout le dossier **`TraTim/data`** sur une clé USB,
  un disque externe, ou incluez-le dans la sauvegarde de votre système (Time Machine sur Mac,
  *Historique des fichiers* sur Windows, Déjà Dup ou équivalent sur Linux). Une sauvegarde sur le même
  disque ne protège pas d’une panne de l’ordinateur. Faites cette copie **TraTim arrêté**.

Vous pouvez aussi **exporter** vos données (*Réglages › Données › Exporter*) en JSON (tout) ou en CSV
(journées, trades, mouvements) pour les ouvrir dans Excel ou Numbers.

## 6. Restaurer

**Depuis TraTim** : *Réglages › Données › Sauvegardes*, puis **« Restaurer »** sur la ligne voulue.
Avant de restaurer, TraTim crée automatiquement une sauvegarde « avant restauration » de l’état actuel,
pour pouvoir revenir en arrière.

**À la main** (si TraTim ne démarre plus, ou sur un nouvel ordinateur) :

1. arrêtez TraTim (fermez la fenêtre de commande) ;
2. ouvrez `data/sauvegardes/` et choisissez un dossier (son nom commence par la date) ;
3. copiez son fichier `tratim.sqlite` dans `data/` (en remplaçant l’ancien) ;
4. copiez son dossier `captures` dans `data/` (en remplaçant l’ancien) ;
5. relancez TraTim.

Pour **changer d’ordinateur** : installez TraTim sur le nouvel ordinateur, puis copiez-y votre ancien
dossier `data` complet. Cela fonctionne aussi d’un système à l’autre (par exemple d’un Mac vers un PC Windows) :
le fichier de base et les captures sont identiques partout.

## 7. Importer depuis un fichier CSV

*Réglages › Données › Importer* : choisissez le type (journées, trades ou dépôts/retraits), le compte,
puis le fichier. TraTim devine les colonnes ; vous pouvez corriger chaque correspondance.
Un **aperçu** montre les lignes valides, les **erreurs** (avec leur explication) et les **doublons**
(déjà présents ou répétés dans le fichier), que vous pouvez ignorer. Une sauvegarde est faite juste avant l’import.
Les fichiers exportés par TraTim se réimportent tels quels.

## 8. Comment les chiffres sont calculés

Chaque indicateur a une **infobulle** (icône ⓘ) qui affiche sa formule. Les règles principales :

- **Résultat net** : toujours **après frais**. Pour un trade : net = résultat brut − frais.
- **Solde** = capital initial + dépôts − retraits + somme des résultats nets.
- **Performance en %** : méthode *time-weighted* (TWR), qui **neutralise les dépôts et retraits**.
  **Convention : les mouvements d’argent sont pris en compte en début de journée.**
  Rendement du jour = résultat net ÷ (solde de la veille + dépôts − retraits du jour) ;
  performance = (1 + r₁) × (1 + r₂) × … − 1.
  Exemple : capital 10 000 €, +200 € le lundi (+2 %), dépôt de 4 800 € le mardi matin puis +300 € (+2 % de 15 000 €),
  −765 € le mercredi (−5 % de 15 300 €) → performance = 1,02 × 1,02 × 0,95 − 1 = **−1,16 %**,
  alors que le solde est passé de 10 000 € à 14 535 € grâce au dépôt.
- Le **capital initial** d’un compte compte comme un apport au début de son premier jour d’activité.
- Si le solde de début de journée est **nul ou négatif**, le rendement du jour n’est pas défini : il est
  ignoré et signalé. Une perte supérieure au solde amène la performance à −100 %.
- **Drawdown** : baisse de la **courbe de performance** depuis son plus haut (et non du solde brut :
  un retrait n’est pas un drawdown).
- **Taux de réussite** = gagnants ÷ (gagnants + perdants) ; les résultats nuls sont exclus et
  interrompent les séries.
- **R multiple** : saisi, ou calculé depuis les prix = (sortie − entrée) ÷ |entrée − stop| (signe inversé pour un short).
- **Plusieurs devises** : TraTim n’additionne jamais deux devises sans un **taux saisi** par vous
  (*Réglages › Devises*). Sans taux, la vue « Tous les comptes » l’explique et propose de choisir un seul compte.
- **Échantillon faible** : un badge orange signale une statistique calculée sur moins de **20 trades**
  ou moins de **10 jours**.
- Tout est **recalculé à chaque affichage** : une journée saisie en retard (antidatée) est prise en compte partout.

## 9. Données de démonstration

*Réglages › Données › Données de démonstration* : TraTim crée un jeu fictif (environ 5 mois, 2 comptes
dont un en dollars) dans un **fichier séparé**. Un badge « Démo » s’affiche tant qu’il est actif.
« Revenir à mes données » vous ramène à vos vraies données, et « Supprimer la démo » efface le fichier de démonstration.

## 10. Apparence

Thème sombre (par défaut) ou clair, fond animé « aurore » réglable (normal, discret, désactivé).
Si votre système demande de réduire les animations, le fond reste fixe et les animations sont réduites :

- **Mac** : *Réglages Système › Accessibilité › Affichage › Réduire les animations* ;
- **Windows 11** : *Paramètres › Accessibilité › Effets visuels › Effets d’animation* (désactivé) ;
- **Linux (GNOME)** : *Paramètres › Accessibilité › Animations* (désactivé).

## 11. En cas de problème

| Problème | Solution |
|---|---|
| « Node.js n’est pas installé » ou « trop ancien » | Installez la version LTS depuis <https://nodejs.org>. Sous Windows, redémarrez ensuite l’ordinateur. |
| « Le port 5317 est déjà utilisé » | TraTim est sans doute déjà ouvert : allez sur <http://127.0.0.1:5317>. Sinon, redémarrez l’ordinateur. |
| Le premier lancement échoue | Vérifiez la connexion internet (nécessaire une seule fois), puis relancez. |
| La page ne s’affiche pas | Vérifiez que la fenêtre de commande est toujours ouverte, puis rechargez la page. |
| Le fond animé ralentit l’ordinateur | *Réglages › Apparence › Fond animé › Discrète* ou *Désactivée*. |
| Windows : la fenêtre s’ouvre et se ferme aussitôt | Lancez `npm start` depuis une invite de commandes (voir « Sur Windows ») pour lire le message d’erreur. |
| Windows : « l’exécution de scripts est désactivée » (PowerShell) | Utilisez l’invite de commandes (`cmd`) ou le fichier `Lancer TraTim.bat` plutôt que PowerShell. |
| Linux : le navigateur ne s’ouvre pas | Ouvrez vous-même <http://127.0.0.1:5317> (le paquet `xdg-utils` gère l’ouverture automatique). |

Sécurité : le serveur n’écoute que sur `127.0.0.1` (votre ordinateur). Il refuse les connexions venant
d’autres appareils et les requêtes envoyées par d’autres sites web...

---

## Pour les développeurs

- Pile : React 18 + TypeScript + Vite + Tailwind CSS + Recharts + Framer Motion ; serveur Express ;
  base SQLite via le module intégré `node:sqlite` (aucun module natif à compiler).
- `npm start` : compile l’interface si nécessaire, démarre le serveur et ouvre le navigateur.
- `npm run dev` : serveur API rechargé automatiquement + Vite sur <http://127.0.0.1:5318>.
- `npm test` : tests unitaires (calculs, montants, dates, CSV, import) et tests d’intégration de l’API.
- `npm run typecheck` : vérification TypeScript.
- Structure : `shared/` (types, validation zod, **module de calcul pur** `calculs.ts`), `server/` (API, base,
  sauvegardes, démo), `src/` (interface), `tests/`, `scripts/` (lancement).
- Variables utiles : `TRATIM_PORT` (port, 5317 par défaut), `TRATIM_DATA_DIR` (dossier de données),
  `TRATIM_NO_OPEN=1` (ne pas ouvrir le navigateur).
