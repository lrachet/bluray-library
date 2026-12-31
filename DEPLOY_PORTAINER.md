# Déploiement de Movie Cataloguer sur Raspberry Pi 3 avec Portainer

Ce projet est configuré pour tourner dans un conteneur léger (`python:3.12-slim` + Gunicorn, ~40 Mo de RAM) compatible Raspberry Pi 3 (32 bits `arm/v7` et 64 bits `arm64`), avec une base SQLite vierge persistante dans le volume Docker `movie_cataloguer_data` (`/data`).

L'application sera accessible sur le port **5000** (`http://<IP-de-votre-Pi>:5000`), sans conflit avec vos services existants (`80`, `3000`, `9443`).

---

## Méthode 1 — Déploiement via Git + Portainer (Recommandé)

Idéal si vous souhaitez tout gérer et mettre à jour en un clic depuis l'interface Portainer.

1. Créez un dépôt Git (GitHub, GitLab ou Gitea) et poussez le contenu du dossier `movie-cataloguer-main/` (contenant `Dockerfile`, `docker-compose.yml`, `.dockerignore` et `movie_catelogue/`).
2. Ouvrez **Portainer** (`https://<IP-de-votre-Pi>:9443`).
3. Allez dans **Stacks → + Add stack**.
4. Remplissez :
   - **Name** : `movie-cataloguer`
   - **Build method** : sélectionnez **Repository**
   - **Repository URL** : URL de votre dépôt Git
   - **Repository reference** : `refs/heads/main` (selon votre branche)
   - **Compose path** : `docker-compose.yml`
5. Dans **Environment variables** (en bas de la page), ajoutez si vous le souhaitez :
   - `SECRET_KEY` : une chaîne aléatoire longue (ex. `ma-cle-secrete-aleatoire-2026`)
   - `TMDB_API_KEY` : votre clé API TMDb *(facultatif ici : vous pouvez aussi la saisir directement dans l'interface web après démarrage)*
6. Cliquez sur **Deploy the stack**.
   - Le premier build sur Raspberry Pi 3 prend environ 1 à 2 minutes.
7. Une fois déployé, ouvrez `http://<IP-de-votre-Pi>:5000`.

---

## Méthode 2 — Déploiement sans Git (Copie directe sur le Pi 3)

Exactement comme votre stack `factures` (`factures-garanties`), vous pouvez transférer le dossier sur le Raspberry Pi et le lancer directement ; il apparaîtra automatiquement dans Portainer.

1. Copiez le dossier `movie-cataloguer-main` sur votre Raspberry Pi 3 (via **WinSCP**, **FileZilla** en SFTP, ou **SCP** depuis PowerShell) :
   ```powershell
   scp -r "movie-cataloguer-main" pi@<IP-de-votre-Pi>:~/movie-cataloguer
   ```
2. Connectez-vous en SSH au Raspberry Pi :
   ```bash
   ssh pi@<IP-de-votre-Pi>
   cd ~/movie-cataloguer
   ```
3. *(Optionnel)* Créez un fichier `.env` à côté de `docker-compose.yml` :
   ```env
   SECRET_KEY=une-cle-secrete-aleatoire
   TMDB_API_KEY=votre-cle-tmdb-si-vous-en-avez-une
   ```
4. Construisez et démarrez le conteneur :
   ```bash
   docker compose up -d --build
   ```
5. Vérifiez dans **Portainer → Containers** : le conteneur `movie-cataloguer` apparaît en statut **running (healthy)** sur le port `5000:5000`.
6. Accédez à l'application sur `http://<IP-de-votre-Pi>:5000`.

---

## Utilisation & Persistance

- **Base vierge** : au premier démarrage, SQLite crée automatiquement `/data/movies.db` vide dans le volume `movie_cataloguer_data`.
- **Clé TMDb** : si vous ne l'avez pas définie en variable d'environnement, un bandeau rouge en haut de l'interface vous permet de la saisir ; elle est enregistrée de façon persistante dans `/data/settings.json` et activée immédiatement sans redémarrer le conteneur.
- **Importer des films en masse** : vous pouvez importer un fichier CSV (ou tester avec `movie_catelogue/movies_export.csv`) via le bouton **Import CSV** en bas de page.
- **Sauvegarde** : vos données sont stockées dans le volume Docker `movie_cataloguer_data` (`/data/movies.db` et `/data/settings.json`) et peuvent aussi être exportées à tout moment via **Export CSV**.
