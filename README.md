# AutoRip

Glissez un disque dans le lecteur de votre serveur, ouvrez une page web, cliquez : AutoRip en fait des fichiers prêts pour Jellyfin.

C'est le logiciel du chapitre 13 du livre **« Un vieux PC, un nuage à soi — Fabriquer son NAS maison avec du matériel de récupération »**, de Ian S. Mountain. Les autres fichiers du livre sont dans [`nas-maison`](https://github.com/ian-s-mountain/nas-maison).

## Ce qu'il fait

- **CD audio** : une série de fichiers FLAC, sans perte, rangés par artiste et par album.
- **DVD sans protection** (mariage, caméscope, cassettes transférées…) : un fichier MKV par film ou par épisode.
- **Titres et affiches** cherchés en ligne : OMDb ou TMDb pour la vidéo, MusicBrainz ou Discogs pour la musique. Pour des titres en français, activez TMDb dans l'onglet **Métadonnées** ; il demande une clé gratuite.
- **Historique** de chaque disque traité.

Il n'écrase jamais un fichier existant.

## Ce qu'il refuse

**AutoRip ne copie que les disques sans protection.** La plupart des DVD du commerce sont protégés contre la copie. Quand vous en insérez un, AutoRip affiche :

> Disque protégé : AutoRip ne copie que les disques sans protection.

et rien n'est copié. Ce n'est pas une panne, et il n'existe pas de réglage pour passer outre : en France, contourner la protection d'un disque est interdit, même s'il est à vous (article L335-3-1 du Code de la propriété intellectuelle).

Si un DVD est trop abîmé pour qu'AutoRip puisse vérifier l'absence de protection, il le refuse aussi. Nettoyez le disque et réessayez. Les Blu-ray ne sont pas pris en charge.

## Ce qu'il vous faut

- un serveur sous OpenMediaVault, avec l'extension Compose (chapitre 9 du livre) ;
- un lecteur de DVD dans ce serveur, ou branché en USB ;
- les dossiers `films`, `series`, `musique` et `data` sur votre disque de données.

Dans un terminal, en root, vérifiez que le serveur voit le lecteur, et installez `git`, dont Docker a besoin pour aller chercher AutoRip :

```bash
ls /dev/sr*
apt install git
```

La première commande doit répondre `/dev/sr0`. Si elle répond « Aucun fichier », le lecteur n'est pas reconnu : vérifiez ses câbles.

## Installation

1. Ouvrez **Services > Compose > Files**, bouton **+**. Nom : `autorip`.
2. Dans la zone *File*, collez le contenu de [`compose.yml`](compose.yml). Vous n'avez rien à y changer.
3. Cochez **Show environment file**. Dans la zone *Environment* qui apparaît, collez [`exemple.env`](exemple.env), puis remplacez `XXXX` pour obtenir le chemin de votre disque, le même que pour Jellyfin.
4. Enregistrez, sélectionnez la ligne `autorip`, puis cliquez sur **Up**.

Le premier démarrage est long, souvent plusieurs minutes : votre serveur fabrique AutoRip à partir de ses sources. Attendez « END OF LINE ».

Ouvrez ensuite `http://ADRESSE:8093`, où `ADRESSE` est celle de votre serveur, par exemple `192.168.1.50`.

AutoRip n'a pas de mot de passe. Gardez-le sur votre réseau : n'ouvrez jamais ce port sur votre box.

## Utilisation

1. Insérez un disque. AutoRip le reconnaît et l'analyse. Pour un DVD, il commence par vérifier qu'il n'est pas protégé.
2. Choisissez **Film** ou **Série**, le titre et les pistes audio. Pour un CD, vérifiez l'album proposé.
3. Lancez. Le disque sort tout seul à la fin. Un DVD peut prendre plusieurs heures sur un vieux processeur.

Où trouver les fichiers :

| Disque | Dossier |
|---|---|
| Film | `films` |
| Épisode de série | `rip`, en attente ; le bouton **Ranger** de l'historique l'envoie dans `series` |
| CD audio | `musique`, par artiste puis par album |

Choisissez l'encodeur **H.264 (x264)** : il marche partout. QuickSync va plus vite, mais demande un processeur Intel assez récent et les lignes en commentaire de la recette.

## En cas de problème

- **« Aucun disque » alors qu'il y en a un** : attendez une dizaine de secondes, puis vérifiez la valeur de `LECTEUR`.
- **Le service ne démarre pas et parle de `/dev/sr0`** : le lecteur est débranché ou n'a pas le même nom.
- **« Analyse impossible »** : le disque est sale ou rayé. Nettoyez-le du centre vers le bord.
- **Vous ne pouvez pas modifier un fichier depuis votre ordinateur** : AutoRip crée ses fichiers au nom de root. Redonnez les droits au dossier depuis OpenMediaVault (chapitre 8).

Pour toute autre erreur, ouvrez une *Issue* avec le message exact, sans vos clés ni vos mots de passe.

## Mettre à jour

Sélectionnez la ligne `autorip`, arrêtez-la avec **Down**, puis, dans un terminal en root :

```bash
docker image rm autorip-backend autorip-frontend
```

Un clic sur **Up** fabrique la nouvelle version. L'historique et vos fichiers sont conservés.

## Pour les développeurs

Backend Node.js, Express et Prisma (SQLite), qui pilote HandBrakeCLI, cdparanoia et flac. Frontend React et Vite.

```bash
docker compose -f compose.dev.yml up     # page sur http://localhost:5173
cd backend && npm ci && npx prisma generate && npm test
```

Les tests n'ont pas besoin de lecteur. La page `http://localhost:5173/?demo` montre tous les états de l'interface, dont le refus d'un disque protégé. La vérification des disques est dans `backend/src/services/discProtection.ts`.

AutoRip s'inspire d'[Automatic Ripping Machine](https://github.com/automatic-ripping-machine/automatic-ripping-machine).

## Licence

MIT, © 2026 Ian S. Mountain. Voir [`LICENSE`](LICENSE).
