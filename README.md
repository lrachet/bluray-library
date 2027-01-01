# Ma Filmothèque (Movie Cataloguer — Édition Docker)

Application web légère et auto-hébergée (Python **Flask** + **SQLite** + **Gunicorn**) pour cataloguer et consulter votre collection physique de films (**4K**, **Blu-ray**, **DVD**), optimisée pour **Docker**, **Portainer** et **Raspberry Pi** (ARM 32/64 bits & x86_64).

---

## Fonctionnalités

- **Consultation épurée** : en-tête compact sur une ligne (recherche, bascule grille/liste, tri, filtres, paramètres ⚙️) et bouton d'édition masqué hors survol par défaut.
- **Vue Grille & Vue Liste** : bascule en un clic (`☰ / ▦`) ; en vue liste, choix des colonnes visibles depuis ⚙️ (*Miniature*, *Année*, *Format*, *Durée*, *Statut*, *Saga*, *Version*, *Notes*).
- **Regroupement automatique par Saga** *(style Plex)* : les films d'une même saga (≥ 2 films) sont regroupés automatiquement sous une carte/ligne cliquable qui affiche les épisodes dans l'ordre chronologique.
- **Intégration API TMDb en français (`fr-FR`)** : récupération automatique du titre français, de l'affiche, de l'année, de la durée et de la saga, fenêtre d'identification visuelle, et bouton de synchronisation en un clic (*Synchroniser durées & sagas*).
- **Ajout rapide en modale** : formulaire `+ Ajouter` avec options avancées (version, pays, langue, région, nombre de disques, notes) et case *Enchaîner un autre ajout*.
- **Recherche, tri & filtres** : recherche instantanée (titre, saga, année, format), barre alphabétique, tri (alphabétique, ajouts récents, année, format) et filtres par statut (*Possédé* / *Recherché*) et format (*4K* / *Blu-ray* / *DVD*).
- **Édition en masse** : sélection multiple pour supprimer, changer le statut/format/version ou associer à une saga.
- **Personnalisation** : 3 thèmes (*Sombre*, *Clair*, *Classique*), taille des affiches et nombre de films par page mémorisés par navigateur.
- **Import / Export CSV** : sauvegarde et import rapide de la collection.

---

## Déploiement avec Docker / Portainer

Compatible `linux/amd64`, `linux/arm64` et `linux/arm/v7` (testé pour Raspberry Pi 3, faible empreinte ~40 Mo de RAM).

### Via Docker Compose
```bash
docker compose up -d --build
```
L'application est accessible sur `http://<IP-du-serveur>:5000`.

### Via Portainer
Consultez le guide pas-à-pas [DEPLOY_PORTAINER.md](DEPLOY_PORTAINER.md) (déploiement via **Stacks → Repository** ou directement sur le serveur).

### Variables d'environnement

| Variable | Défaut | Description |
| :--- | :--- | :--- |
| `TMDB_API_KEY` | *(vide)* | Clé API TMDb v3 (saisissable aussi dans l'interface web, persistée dans `/data/settings.json`). |
| `TMDB_LANGUAGE` | `fr-FR` | Langue des métadonnées et affiches TMDb. |
| `TMDB_POSTER_SIZE` | `w200` | Taille des affiches TMDb (`w200`, `w300`, `w500`…). |
| `MOVIE_CATALOGUE_TITLE` | `Ma Filmothèque` | Titre affiché dans l'application. |
| `SECRET_KEY` | *(à définir)* | Clé secrète Flask (utilisez une chaîne aléatoire). |
| `DB_PATH` | `/data/movies.db` | Chemin de la base SQLite (montée dans le volume persistant `/data`). |
| `PAGE_SIZE` | `78` | Nombre de films par page par défaut. |
| `DEFAULT_FORMAT` | `Blu-ray` | Format présélectionné (`4K`, `Blu-ray`, `DVD`). |
| `DEFAULT_STATUS` | `owned` | Statut par défaut (`owned` ou `wanted`). |
| `AUTO_ADD_COLLECTIONS` | `true` | Associe automatiquement les films à leur saga TMDb. |
| `DEBUG` | `false` | Mode debug Flask (laisser à `false` en production). |
| `TZ` | `Europe/Paris` | Fuseau horaire du conteneur. |

### Persistance des données
Toutes les données sont stockées dans le volume Docker `/data` :
- `/data/movies.db` : base SQLite (créée vierge automatiquement au premier démarrage).
- `/data/settings.json` : réglages saisis depuis l'interface web (ex. clé API TMDb).

---

## Lancement local (sans Docker)

```bash
cd movie_catelogue
python -m venv venv
# Windows : venv\Scripts\activate  |  Linux/macOS : source venv/bin/activate
pip install -r requirements.txt
python app.py
```
Ouvrez ensuite `http://127.0.0.1:5000`.

---

## Structure du projet

```text
.
├── Dockerfile               # Image Python 3.12 slim + Gunicorn (non-root, ARM/x86)
├── docker-compose.yml       # Stack prête pour Docker Compose & Portainer
├── DEPLOY_PORTAINER.md      # Guide de déploiement Portainer / Raspberry Pi
├── LICENSE                  # Licence MIT
└── movie_catelogue/
    ├── app.py               # Application Flask, SQLite & intégration TMDb
    ├── config.py            # Configuration via variables d'environnement
    ├── requirements.txt     # Dépendances Python
    ├── templates/           # Interface web (catalogue.html)
    └── static/              # Styles (dark, light, classic, main_layout) & JS
```

---

## Crédits & Licence

Ce projet est un fork adapté et enrichi du projet original **[movie-cataloguer](https://github.com/TheMarveled/movie-cataloguer)** créé par **Kyle (TheMarveled)** — Copyright © 2025 Kyle.

Distribué sous licence **MIT** — voir le fichier [LICENSE](LICENSE) pour le texte complet de la licence.
