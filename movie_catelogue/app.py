from flask import Flask, request, jsonify, render_template, redirect, send_file
import sqlite3
import requests
from contextlib import closing
import csv
from io import StringIO, BytesIO
import json
import os

# Import configuration
import config

# === FLASK APP SETUP ===
app = Flask(__name__)
app.secret_key = config.SECRET_KEY

# === CONFIG VARIABLES ===
MOVIE_CATALOGUE_TITLE = config.MOVIE_CATALOGUE_TITLE
TMDB_API_KEY = config.TMDB_API_KEY
DB_PATH = config.DB_PATH
SETTINGS_PATH = getattr(config, "SETTINGS_PATH", "") or os.path.join(
    os.path.dirname(os.path.abspath(DB_PATH)), "settings.json"
)
PAGE_SIZE = config.PAGE_SIZE
# maximum allowed page size to prevent abuse
MAX_PAGE_SIZE = getattr(config, 'MAX_PAGE_SIZE', 200)
DEFAULT_STATUS = config.DEFAULT_STATUS
DEFAULT_FORMAT = config.DEFAULT_FORMAT
CSV_EXPORT_FILENAME = config.CSV_EXPORT_FILENAME
TMDB_POSTER_SIZE = config.TMDB_POSTER_SIZE
TMDB_LANGUAGE = getattr(config, "TMDB_LANGUAGE", "fr-FR")
DEBUG = config.DEBUG
AUTO_ADD_COLLECTIONS = config.AUTO_ADD_COLLECTIONS


def _load_runtime_settings():
    if not SETTINGS_PATH or not os.path.exists(SETTINGS_PATH):
        return {}
    try:
        with open(SETTINGS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception as e:
        print("Warning: failed to load runtime settings:", e)
        return {}


def _save_runtime_settings(updates):
    settings = _load_runtime_settings()
    settings.update(updates)
    parent_dir = os.path.dirname(os.path.abspath(SETTINGS_PATH))
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)
    with open(SETTINGS_PATH, "w", encoding="utf-8") as f:
        json.dump(settings, f, indent=2)


# Apply persisted UI settings when environment variables are not explicitly overriding them
_saved_settings = _load_runtime_settings()
if not os.getenv("TMDB_API_KEY") and _saved_settings.get("TMDB_API_KEY"):
    TMDB_API_KEY = _saved_settings["TMDB_API_KEY"]
if (
    not os.getenv("MOVIE_CATALOGUE_TITLE")
    or os.getenv("MOVIE_CATALOGUE_TITLE") in ("Movie Cataloguer", "Ma Filmothèque")
) and _saved_settings.get("MOVIE_CATALOGUE_TITLE"):
    MOVIE_CATALOGUE_TITLE = _saved_settings["MOVIE_CATALOGUE_TITLE"]


def has_tmdb_key():
    return bool(TMDB_API_KEY and TMDB_API_KEY != "YOUR_TMDB_API_KEY_HERE")


if not has_tmdb_key():
    print("Warning: TMDb API key is not set. Identification of movies will not work.")

# === DATABASE HELPER ===
def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    db_dir = os.path.dirname(DB_PATH)
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute(f"""
            CREATE TABLE IF NOT EXISTS movies (
                rowid INTEGER PRIMARY KEY,
                barcode TEXT,
                title TEXT NOT NULL,
                year TEXT,
                format TEXT,
                poster_path TEXT,
                tmdb_id INTEGER,
                status TEXT DEFAULT '{DEFAULT_STATUS}',
                version TEXT,
                country TEXT,
                language TEXT,
                region TEXT,
                disc_count INTEGER,
                notes TEXT
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_title ON movies(title COLLATE NOCASE)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_year ON movies(year)")
        c.execute("CREATE INDEX IF NOT EXISTS idx_status ON movies(status)")
        conn.commit()
        # ensure tmdb_id and runtime columns exist for older DBs
        cols = [r[1] for r in conn.execute("PRAGMA table_info(movies)").fetchall()]
        if 'tmdb_id' not in cols:
            c.execute("ALTER TABLE movies ADD COLUMN tmdb_id INTEGER")
            conn.commit()
        if 'runtime' not in cols:
            c.execute("ALTER TABLE movies ADD COLUMN runtime INTEGER")
            conn.commit()
        # Collections support
        c.execute("""
            CREATE TABLE IF NOT EXISTS collections (
                id INTEGER PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                poster_path TEXT
            )
        """)
        coll_cols = [r[1] for r in conn.execute("PRAGMA table_info(collections)").fetchall()]
        if 'poster_path' not in coll_cols:
            c.execute("ALTER TABLE collections ADD COLUMN poster_path TEXT")
            conn.commit()
        c.execute("""
            CREATE TABLE IF NOT EXISTS movie_collections (
                movie_rowid INTEGER NOT NULL,
                collection_id INTEGER NOT NULL,
                PRIMARY KEY(movie_rowid, collection_id)
            )
        """)
        c.execute("CREATE INDEX IF NOT EXISTS idx_collection_name ON collections(name COLLATE NOCASE)")
        conn.commit()

init_db()

# === HEALTH CHECK ===
@app.route("/health")
def health():
    return jsonify({"status": "ok"}), 200

# === TMDb KEY SETTER ===
@app.route("/set_tmdb_key", methods=["POST"])
def set_tmdb_key():
    global TMDB_API_KEY
    new_key = request.form.get("tmdb_key", "").strip()
    if not new_key:
        return "No key provided", 400
    TMDB_API_KEY = new_key
    _save_runtime_settings({"TMDB_API_KEY": new_key})
    return "TMDb API key updated successfully.", 200

# === TMDb LOOKUP ===
def lookup_tmdb(title_guess, year_guess=None):
    if not title_guess or not has_tmdb_key():
        return None, None, None, None
    try:
        url = "https://api.themoviedb.org/3/search/movie"
        params = {"api_key": TMDB_API_KEY, "query": title_guess, "language": TMDB_LANGUAGE}
        if year_guess:
            params["year"] = year_guess
        r = requests.get(url, params=params, timeout=10)
        r.raise_for_status()
        results = r.json().get("results", [])
        if results:
            movie = results[0]
            title = movie.get("title")
            year = movie.get("release_date", "")[:4]
            poster_path = movie.get("poster_path")
            tmdb_id = movie.get("id")
            if poster_path:
                poster_path = f"https://image.tmdb.org/t/p/{TMDB_POSTER_SIZE}{poster_path}"
            return title, year, poster_path, tmdb_id
    except Exception as e:
        print("TMDb lookup error:", e)
    return None, None, None, None

# === TMDb MOVIE DETAILS ===
def get_tmdb_movie_details(tmdb_id):
    if not tmdb_id or not has_tmdb_key():
        return None
    try:
        url = f"https://api.themoviedb.org/3/movie/{tmdb_id}"
        params = {"api_key": TMDB_API_KEY, "language": TMDB_LANGUAGE}
        r = requests.get(url, params=params, timeout=10)
        r.raise_for_status()
        movie = r.json()
        runtime = movie.get("runtime")
        try:
            runtime = int(runtime) if runtime else None
        except Exception:
            runtime = None
        collection = movie.get("belongs_to_collection")
        coll_info = None
        if collection and collection.get("name"):
            coll_poster = collection.get("poster_path")
            if coll_poster and not coll_poster.startswith("http"):
                coll_poster = f"https://image.tmdb.org/t/p/{TMDB_POSTER_SIZE}{coll_poster}"
            coll_info = {
                "name": collection.get("name"),
                "id": collection.get("id"),
                "poster_path": coll_poster,
            }
        return {"runtime": runtime, "collection": coll_info}
    except Exception as e:
        print("TMDb movie details error:", e)
    return None


def _attach_movie_collection(conn, rowid, coll_name, coll_poster=None):
    if not coll_name:
        return False
    c = conn.cursor()
    c.execute("SELECT id, poster_path FROM collections WHERE name = ? COLLATE NOCASE", (coll_name,))
    row = c.fetchone()
    if row:
        cid = row[0]
        if coll_poster and not row[1]:
            c.execute("UPDATE collections SET poster_path = ? WHERE id = ?", (coll_poster, cid))
    else:
        c.execute("INSERT INTO collections (name, poster_path) VALUES (?, ?)", (coll_name, coll_poster))
        cid = c.lastrowid
    c.execute(
        "INSERT OR IGNORE INTO movie_collections (movie_rowid, collection_id) VALUES (?, ?)",
        (rowid, cid),
    )
    return c.rowcount > 0

# === CONTEXT PROCESSOR ===
@app.context_processor
def inject_api_key_status():
    return {"tmdb_key_set": has_tmdb_key()}

# === ROUTES ===
@app.route("/")
def home():
    return redirect("/catalogue")

@app.route("/catalogue")
def catalogue():
    return render_template(
        "catalogue.html",
        catalogue_title=MOVIE_CATALOGUE_TITLE,
        page=1,
        total=0,
        total_pages=1,
        query=""
    )

@app.route("/set_catalogue_title", methods=["POST"])
def set_catalogue_title():
    global MOVIE_CATALOGUE_TITLE
    new_title = request.form.get("catalogue_title", "").strip()
    if not new_title:
        return "No title provided", 400
    MOVIE_CATALOGUE_TITLE = new_title
    _save_runtime_settings({"MOVIE_CATALOGUE_TITLE": new_title})
    return "Title updated successfully", 200

# --- ADD MOVIE ---
@app.route("/add", methods=["POST"])
def add_movie():
    if request.is_json:
        data = request.get_json()
        barcode = data.get("barcode") or None
        title_guess = (data.get("title") or "").strip()
        year_guess = data.get("year") or None
        format_ = data.get("format") or DEFAULT_FORMAT
        status = data.get("status") or DEFAULT_STATUS
        version = data.get("version") or None
        country = data.get("country") or None
        language = data.get("language") or None
        region = data.get("region") or None
        disc_count = data.get("disc_count") or None
        notes = data.get("notes") or None
    else:
        barcode = request.form.get("barcode") or None
        title_guess = (request.form.get("title") or "").strip()
        year_guess = request.form.get("year") or None
        format_ = request.form.get("format") or DEFAULT_FORMAT
        status = request.form.get("status") or DEFAULT_STATUS
        version = request.form.get("version") or None
        country = request.form.get("country") or None
        language = request.form.get("language") or None
        region = request.form.get("region") or None
        disc_count = request.form.get("disc_count") or None
        notes = request.form.get("notes") or None

    if not title_guess:
        return "Title cannot be empty", 400

    title, year, poster_path, tmdb_id = lookup_tmdb(title_guess, year_guess)
    if not title:
        title = title_guess
        year = year_guess
        poster_path = None
        tmdb_id = None

    runtime = None
    tmdb_collection = None
    if tmdb_id:
        details = get_tmdb_movie_details(tmdb_id)
        if details:
            runtime = details.get("runtime")
            tmdb_collection = details.get("collection")

    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute("""
            INSERT INTO movies (barcode, title, year, format, poster_path, tmdb_id, runtime, status,
                                version, country, language, region, disc_count, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (barcode, title, year, format_, poster_path, tmdb_id, runtime, status,
              version, country, language, region, disc_count, notes))
        rowid = c.lastrowid
        if AUTO_ADD_COLLECTIONS and tmdb_collection:
            _attach_movie_collection(conn, rowid, tmdb_collection.get("name"), tmdb_collection.get("poster_path"))
        conn.commit()

    if request.is_json or request.headers.get("X-Requested-With") == "XMLHttpRequest":
        return jsonify({
            "rowid": rowid,
            "title": title,
            "year": year,
            "tmdb_id": tmdb_id,
            "runtime": runtime,
            "format": format_,
            "status": status,
            "version": version,
            "country": country,
            "language": language,
            "region": region,
            "disc_count": disc_count,
            "notes": notes,
            "poster_path": poster_path
        })

    return redirect("/catalogue")

# --- EDIT MOVIE ---
@app.route("/edit/<int:rowid>", methods=["POST"])
def edit_movie(rowid):
    data = request.get_json() if request.is_json else request.form
    new_title = (data.get("title") or "").strip()
    new_year = data.get("year") or None
    new_format = data.get("format") or DEFAULT_FORMAT
    new_status = data.get("status") or DEFAULT_STATUS
    version = data.get("version") or None
    country = data.get("country") or None
    language = data.get("language") or None
    region = data.get("region") or None
    disc_count = data.get("disc_count") or None
    notes = data.get("notes") or None

    if not new_title:
        return "Title cannot be empty", 400

    title, year, poster_path, tmdb_id = lookup_tmdb(new_title, new_year)
    if not title:
        title = new_title
        year = new_year
        poster_path = None
        tmdb_id = None
    # prefer client-provided tmdb_id if present
    provided_tmdb = data.get('tmdb_id') if isinstance(data, dict) else None
    if provided_tmdb:
        try:
            tmdb_id = int(provided_tmdb)
        except Exception:
            pass

    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute("""
            UPDATE movies
            SET title = ?, year = ?, format = ?, poster_path = ?, tmdb_id = ?, status = ?,
                version = ?, country = ?, language = ?, region = ?, disc_count = ?, notes = ?
            WHERE rowid = ?
        """, (title, year, new_format, poster_path, tmdb_id, new_status,
              version, country, language, region, disc_count, notes, rowid))
        conn.commit()

    # handle collections (client may send a list of collection names or a comma-separated string)
    try:
        coll_input = data.get('collections') if isinstance(data, dict) else data.get('collections')
        coll_names = []
        if coll_input:
            if isinstance(coll_input, list):
                coll_names = [str(x).strip() for x in coll_input if str(x).strip()]
            else:
                coll_names = [x.strip() for x in str(coll_input).split(',') if x.strip()]
        if coll_names:
            with closing(get_db()) as conn:
                c = conn.cursor()
                # ensure collections exist
                coll_ids = []
                for name in coll_names:
                    c.execute("SELECT id FROM collections WHERE name = ? COLLATE NOCASE", (name,))
                    r = c.fetchone()
                    if r:
                        coll_ids.append(r[0])
                    else:
                        c.execute("INSERT INTO collections (name) VALUES (?)", (name,))
                        coll_ids.append(c.lastrowid)
                # clear existing associations
                c.execute("DELETE FROM movie_collections WHERE movie_rowid = ?", (rowid,))
                # insert new
                for cid in coll_ids:
                    c.execute("INSERT OR IGNORE INTO movie_collections (movie_rowid, collection_id) VALUES (?, ?)", (rowid, cid))
                conn.commit()
        else:
            # if empty list provided, remove associations
            if 'collections' in (data if isinstance(data, dict) else {}):
                with closing(get_db()) as conn:
                    c = conn.cursor()
                    c.execute("DELETE FROM movie_collections WHERE movie_rowid = ?", (rowid,))
                    conn.commit()
    except Exception:
        pass

    return jsonify({
        "rowid": rowid,
        "title": title,
        "year": year,
        "tmdb_id": tmdb_id,
        "format": new_format,
        "status": new_status,
        "version": version,
        "country": country,
        "language": language,
        "region": region,
        "disc_count": disc_count,
        "notes": notes,
        "poster_path": poster_path
    })

# --- DELETE MOVIE ---
@app.route("/delete/<int:rowid>", methods=["POST"])
def delete_movie(rowid):
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute("DELETE FROM movies WHERE rowid = ?", (rowid,))
        c.execute("DELETE FROM movie_collections WHERE movie_rowid = ?", (rowid,))
        c.execute("DELETE FROM collections WHERE id NOT IN (SELECT DISTINCT collection_id FROM movie_collections)")
        conn.commit()
    if request.headers.get("X-Requested-With") == "XMLHttpRequest":
        return jsonify({"rowid": rowid, "deleted": True})
    return redirect("/catalogue")


@app.route("/delete_bulk", methods=["POST"])
def delete_bulk():
    # expects JSON: { "rowids": [1,2,3] }
    data = None
    try:
        data = request.get_json(force=True)
    except Exception:
        return jsonify({"error": "Invalid JSON"}), 400
    if not data or 'rowids' not in data:
        return jsonify({"error": "rowids required"}), 400
    rowids = [int(r) for r in data.get('rowids') if str(r).isdigit()]
    if not rowids:
        return jsonify({"deleted": 0})
    placeholders = ','.join(['?'] * len(rowids))
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute(f"DELETE FROM movies WHERE rowid IN ({placeholders})", tuple(rowids))
        deleted = c.rowcount
        c.execute(f"DELETE FROM movie_collections WHERE movie_rowid IN ({placeholders})", tuple(rowids))
        c.execute("DELETE FROM collections WHERE id NOT IN (SELECT DISTINCT collection_id FROM movie_collections)")
        conn.commit()
    return jsonify({"deleted": deleted})


@app.route("/update_bulk", methods=["POST"])
def update_bulk():
    try:
        data = request.get_json(force=True)
    except Exception:
        return jsonify({"error": "Invalid JSON"}), 400
    if not data or 'rowids' not in data or 'fields' not in data:
        return jsonify({"error": "rowids and fields required"}), 400
    rowids = [int(r) for r in data.get('rowids') if str(r).isdigit()]
    fields = data.get('fields') or {}
    if not rowids or not fields:
        return jsonify({"updated": 0})
    allowed = {'status','format','version','country','language','region','disc_count','notes'}
    set_parts = []
    params = []
    for k, v in fields.items():
        if k not in allowed: continue
        set_parts.append(f"{k} = ?")
        params.append(v)
    if not set_parts:
        return jsonify({"updated": 0})
    placeholders = ','.join(['?'] * len(rowids))
    sql = f"UPDATE movies SET {', '.join(set_parts)} WHERE rowid IN ({placeholders})"
    params.extend(rowids)
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute(sql, tuple(params))
        updated = c.rowcount
        conn.commit()
    return jsonify({"updated": updated})


@app.route('/add_bulk_collections', methods=['POST'])
def add_bulk_collections():
    try:
        data = request.get_json(force=True)
    except Exception:
        return jsonify({"error": "Invalid JSON"}), 400
    if not data or 'rowids' not in data or 'collections' not in data:
        return jsonify({"error": "rowids and collections required"}), 400
    rowids = [int(r) for r in data.get('rowids') if str(r).isdigit()]
    coll_in = data.get('collections') or []
    coll_names = []
    if isinstance(coll_in, list):
        coll_names = [str(x).strip() for x in coll_in if str(x).strip()]
    else:
        coll_names = [x.strip() for x in str(coll_in).split(',') if x.strip()]
    if not rowids or not coll_names:
        return jsonify({"added": 0})
    added = 0
    with closing(get_db()) as conn:
        c = conn.cursor()
        coll_ids = []
        for name in coll_names:
            c.execute("SELECT id FROM collections WHERE name = ? COLLATE NOCASE", (name,))
            r = c.fetchone()
            if r:
                coll_ids.append(r[0])
            else:
                c.execute("INSERT INTO collections (name) VALUES (?)", (name,))
                coll_ids.append(c.lastrowid)
        # insert associations
        for rid in rowids:
            for cid in coll_ids:
                c.execute("INSERT OR IGNORE INTO movie_collections (movie_rowid, collection_id) VALUES (?, ?)", (rid, cid))
                # rowcount for sqlite with INSERT OR IGNORE is 1 if inserted, 0 if ignored
                added += c.rowcount
        conn.commit()
    return jsonify({"added": added})

# --- TMDb Suggestions ---
@app.route("/tmdb_suggestions")
def tmdb_suggestions():
    if not has_tmdb_key():
        return jsonify([])
    title = request.args.get("title")
    year = request.args.get("year")
    if not title:
        return jsonify([])
    params = {"api_key": TMDB_API_KEY, "query": title, "language": TMDB_LANGUAGE}
    if year:
        params["year"] = year
    r = requests.get("https://api.themoviedb.org/3/search/movie", params=params, timeout=10)
    results = r.json().get("results", [])
    return jsonify(results[:20])


@app.route('/api/collections')
def api_collections():
    with closing(get_db()) as conn:
        c = conn.cursor()
        rows = c.execute("SELECT id, name, (SELECT COUNT(*) FROM movie_collections mc WHERE mc.collection_id = collections.id) as count FROM collections ORDER BY name COLLATE NOCASE ASC").fetchall()
        cols = [{'id': r[0], 'name': r[1], 'count': r[2]} for r in rows]
    return jsonify(cols)


@app.route('/api/collection/<int:cid>/movies')
def api_collection_movies(cid):
    with closing(get_db()) as conn:
        c = conn.cursor()
        rows = c.execute("""
            SELECT m.rowid, m.title, m.poster_path
            FROM movies m
            JOIN movie_collections mc ON mc.movie_rowid = m.rowid
            WHERE mc.collection_id = ?
            ORDER BY m.title COLLATE NOCASE ASC
        """, (cid,)).fetchall()
        movies = [dict(r) for r in rows]
    return jsonify(movies)


@app.route('/api/movie_collections/<int:rowid>')
def api_movie_collections(rowid):
    with closing(get_db()) as conn:
        c = conn.cursor()
        rows = c.execute("SELECT c.name FROM collections c JOIN movie_collections mc ON mc.collection_id = c.id WHERE mc.movie_rowid = ? ORDER BY c.name COLLATE NOCASE ASC", (rowid,)).fetchall()
        names = [r[0] for r in rows]
    return jsonify(names)

# --- UPDATE MOVIE POSTER/TITLE/YEAR ---
@app.route("/update_movie/<int:rowid>", methods=["POST"])
def update_movie(rowid):
    data = request.get_json()
    title = (data.get("title") or "").strip()
    year = data.get("year") or None
    poster_path = data.get("poster_path") or None

    if not title:
        return "Title cannot be empty", 400
    if poster_path and not poster_path.startswith("http"):
        poster_path = f"https://image.tmdb.org/t/p/{TMDB_POSTER_SIZE}{poster_path}"

    tmdb_id = data.get("tmdb_id") or None
    if tmdb_id:
        try:
            tmdb_id = int(tmdb_id)
        except Exception:
            tmdb_id = None

    runtime = None
    tmdb_collection = None
    if tmdb_id:
        details = get_tmdb_movie_details(tmdb_id)
        if details:
            runtime = details.get("runtime")
            tmdb_collection = details.get("collection")

    with closing(get_db()) as conn:
        c = conn.cursor()
        if runtime is not None:
            c.execute("""
                UPDATE movies
                SET title = ?, year = ?, poster_path = ?, tmdb_id = ?, runtime = ?
                WHERE rowid = ?
            """, (title, year, poster_path, tmdb_id, runtime, rowid))
        else:
            c.execute("""
                UPDATE movies
                SET title = ?, year = ?, poster_path = ?, tmdb_id = ?
                WHERE rowid = ?
            """, (title, year, poster_path, tmdb_id, rowid))
        if AUTO_ADD_COLLECTIONS and tmdb_collection:
            _attach_movie_collection(conn, rowid, tmdb_collection.get("name"), tmdb_collection.get("poster_path"))
        conn.commit()
    return "", 204


@app.route("/api/sync_tmdb_metadata", methods=["POST"])
def api_sync_tmdb_metadata():
    if not has_tmdb_key():
        return jsonify({"error": "Clé API TMDb non configurée"}), 400

    processed = 0
    updated_runtime = 0
    sagas_linked = 0

    with closing(get_db()) as conn:
        c = conn.cursor()
        rows = c.execute("""
            SELECT m.rowid, m.title, m.year, m.poster_path, m.tmdb_id, m.runtime,
                   (SELECT COUNT(*) FROM movie_collections mc WHERE mc.movie_rowid = m.rowid) AS coll_count
            FROM movies m
        """).fetchall()

        for row in rows:
            rowid = row["rowid"]
            tmdb_id = row["tmdb_id"]
            poster_path = row["poster_path"]
            runtime = row["runtime"]
            coll_count = row["coll_count"]

            if tmdb_id and runtime is not None and coll_count > 0:
                continue

            processed += 1
            if not tmdb_id:
                found_title, found_year, found_poster, found_id = lookup_tmdb(row["title"], row["year"])
                if found_id:
                    tmdb_id = found_id
                    if not poster_path and found_poster:
                        poster_path = found_poster
                    c.execute(
                        "UPDATE movies SET tmdb_id = ?, poster_path = ? WHERE rowid = ?",
                        (tmdb_id, poster_path, rowid),
                    )

            if tmdb_id:
                details = get_tmdb_movie_details(tmdb_id)
                if details:
                    new_runtime = details.get("runtime")
                    if new_runtime is not None and runtime is None:
                        c.execute("UPDATE movies SET runtime = ? WHERE rowid = ?", (new_runtime, rowid))
                        updated_runtime += 1
                    coll = details.get("collection")
                    if AUTO_ADD_COLLECTIONS and coll and coll.get("name"):
                        if _attach_movie_collection(conn, rowid, coll.get("name"), coll.get("poster_path")):
                            sagas_linked += 1

        conn.commit()

    return jsonify({
        "processed": processed,
        "updated_runtime": updated_runtime,
        "sagas_linked": sagas_linked,
    })

# --- SEARCH API ---
@app.route("/api/search")
def api_search():
    page = request.args.get("page", 1, type=int)
    query = request.args.get("q", "").strip()
    sort = request.args.get("sort", "recent")
    starts_with = request.args.get("starts_with", "").strip()
    status = request.args.get("status", "")
    collection_id = request.args.get("collection_id", type=int)
    group_sagas = request.args.get("group_sagas", "0").lower() in ("1", "true", "yes")

    # optional page_size param (client-controlled). Validate and cap to MAX_PAGE_SIZE
    page_size = request.args.get('page_size', type=int)
    if not page_size or page_size < 1:
        page_size = PAGE_SIZE
    else:
        page_size = min(page_size, MAX_PAGE_SIZE)

    # formats: comma-separated list
    formats_raw = request.args.get("formats", "").strip()
    formats = [f.strip() for f in formats_raw.split(",") if f.strip()] if formats_raw else []

    where_clauses = []
    params = []

    if collection_id:
        where_clauses.append("EXISTS (SELECT 1 FROM movie_collections mc2 WHERE mc2.movie_rowid = m.rowid AND mc2.collection_id = ?)")
        params.append(collection_id)

    if status:
        where_clauses.append("m.status = ?")
        params.append(status)

    if starts_with:
        where_clauses.append("""(
            m.title LIKE ?
            OR EXISTS (
                SELECT 1 FROM movie_collections mc_sw
                JOIN collections c_sw ON c_sw.id = mc_sw.collection_id
                WHERE mc_sw.movie_rowid = m.rowid AND c_sw.name LIKE ?
            )
        )""")
        params.extend([f"{starts_with}%", f"{starts_with}%"])
    elif query:
        q = f"%{query}%"
        where_clauses.append("""(
            m.title LIKE ? OR m.year LIKE ? OR m.format LIKE ?
            OR EXISTS (
                SELECT 1 FROM movie_collections mc_q
                JOIN collections c_q ON c_q.id = mc_q.collection_id
                WHERE mc_q.movie_rowid = m.rowid AND c_q.name LIKE ?
            )
        )""")
        params.extend([q, q, q, q])

    if formats:
        placeholders = ",".join(["?"] * len(formats))
        where_clauses.append(f"m.format IN ({placeholders})")
        params.extend(formats)

    where_sql = "WHERE " + " AND ".join(where_clauses) if where_clauses else ""

    # When inside a specific saga, default to chronological year ascending
    if collection_id:
        order_by = "CAST(COALESCE(NULLIF(m.year, ''), '9999') AS INTEGER) ASC, m.title COLLATE NOCASE ASC"
    elif sort == "recent":
        order_by = "m.rowid DESC"
    elif sort == "alpha":
        order_by = "m.title COLLATE NOCASE ASC"
    elif sort == "year_desc":
        order_by = "CAST(COALESCE(NULLIF(m.year, ''), '0') AS INTEGER) DESC, m.title COLLATE NOCASE ASC"
    elif sort == "year_asc":
        order_by = "CAST(COALESCE(NULLIF(m.year, ''), '9999') AS INTEGER) ASC, m.title COLLATE NOCASE ASC"
    elif sort == "format":
        order_by = "m.format COLLATE NOCASE ASC, m.title COLLATE NOCASE ASC"
    else:
        order_by = "m.rowid DESC"

    base_select = f"""
        SELECT m.rowid, m.barcode, m.title, m.year, m.format, m.poster_path, m.tmdb_id, m.runtime, m.status,
               m.version, m.country, m.language, m.region, m.disc_count, m.notes,
               (SELECT c.id FROM collections c JOIN movie_collections mc ON mc.collection_id = c.id
                WHERE mc.movie_rowid = m.rowid ORDER BY c.id ASC LIMIT 1) AS collection_id,
               (SELECT c.name FROM collections c JOIN movie_collections mc ON mc.collection_id = c.id
                WHERE mc.movie_rowid = m.rowid ORDER BY c.id ASC LIMIT 1) AS collection_name,
               (SELECT c.poster_path FROM collections c JOIN movie_collections mc ON mc.collection_id = c.id
                WHERE mc.movie_rowid = m.rowid ORDER BY c.id ASC LIMIT 1) AS collection_poster
        FROM movies m
        {where_sql}
        ORDER BY {order_by}
    """

    with closing(get_db()) as conn:
        all_rows = [dict(r) for r in conn.execute(base_select, params).fetchall()]
        collection_info = None
        if collection_id:
            crow = conn.execute("SELECT id, name, poster_path FROM collections WHERE id = ?", (collection_id,)).fetchone()
            if crow:
                collection_info = dict(crow)

    total_movies = len(all_rows)

    # Plex-style saga grouping: group collections that have >= 2 matching movies
    if group_sagas and not collection_id:
        coll_buckets = {}
        for m in all_rows:
            cid = m.get("collection_id")
            if cid:
                coll_buckets.setdefault(cid, []).append(m)

        items = []
        seen_cids = set()
        for m in all_rows:
            cid = m.get("collection_id")
            if cid and len(coll_buckets.get(cid, [])) >= 2:
                if cid in seen_cids:
                    continue
                seen_cids.add(cid)
                group = coll_buckets[cid]
                # Sort group movies chronologically for preview & year range
                group_sorted = sorted(
                    group,
                    key=lambda x: (int(x["year"]) if str(x.get("year") or "").isdigit() else 9999, (x.get("title") or "").lower()),
                )
                years = [int(x["year"]) for x in group_sorted if str(x.get("year") or "").isdigit()]
                runtimes = [int(x["runtime"]) for x in group_sorted if x.get("runtime")]
                unique_formats = list(dict.fromkeys(x["format"] for x in group_sorted if x.get("format")))
                saga_poster = group_sorted[0].get("collection_poster") or next((x.get("poster_path") for x in group_sorted if x.get("poster_path")), None)
                items.append({
                    "is_saga": True,
                    "collection_id": cid,
                    "title": group_sorted[0].get("collection_name") or "Saga",
                    "poster_path": saga_poster,
                    "movie_count": len(group_sorted),
                    "year": f"{min(years)}–{max(years)}" if len(years) >= 2 and min(years) != max(years) else (str(years[0]) if years else ""),
                    "year_sort_min": min(years) if years else 9999,
                    "year_sort_max": max(years) if years else 0,
                    "max_rowid": max(x["rowid"] for x in group_sorted),
                    "format": " / ".join(unique_formats),
                    "runtime": sum(runtimes) if runtimes else None,
                    "status": "wanted" if all(x.get("status") == "wanted" for x in group_sorted) else "owned",
                })
            else:
                # If filtering by starts_with, ensure standalone movie itself matches starts_with
                if starts_with and not (m.get("title") or "").lower().startswith(starts_with.lower()):
                    continue
                items.append(m)

        # If filtering by starts_with, ensure saga title matches starts_with (or keep if any movie matches)
        if starts_with:
            sw = starts_with.lower()
            items = [
                it for it in items
                if (it.get("title") or "").lower().startswith(sw)
            ]

        # Re-sort combined list of sagas + standalone movies cleanly
        if sort == "alpha":
            items.sort(key=lambda x: (x.get("title") or "").lower())
        elif sort == "recent":
            items.sort(key=lambda x: x.get("max_rowid", x.get("rowid", 0)), reverse=True)
        elif sort == "year_desc":
            items.sort(key=lambda x: (x.get("year_sort_max", int(x["year"]) if str(x.get("year") or "").isdigit() else 0), (x.get("title") or "").lower()), reverse=True)
        elif sort == "year_asc":
            items.sort(key=lambda x: (x.get("year_sort_min", int(x["year"]) if str(x.get("year") or "").isdigit() else 9999), (x.get("title") or "").lower()))
        elif sort == "format":
            items.sort(key=lambda x: ((x.get("format") or "").lower(), (x.get("title") or "").lower()))
    else:
        if starts_with and not collection_id:
            sw = starts_with.lower()
            items = [m for m in all_rows if (m.get("title") or "").lower().startswith(sw)]
        else:
            items = all_rows

    items_total = len(items)
    total_pages = max(1, (items_total + page_size - 1) // page_size) if items_total else 1
    page = max(1, min(page, total_pages))
    offset = (page - 1) * page_size
    page_items = items[offset:offset + page_size]

    return jsonify({
        "movies": page_items,
        "total": total_movies,
        "items_total": items_total,
        "page": page,
        "pages": total_pages,
        "page_size": page_size,
        "collection": collection_info,
    })

# --- EXPORT CSV ---
@app.route("/export_csv")
def export_csv():
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute("""
            SELECT barcode, title, year, format, poster_path, tmdb_id, status,
                   version, country, language, region, disc_count, notes
            FROM movies
            ORDER BY rowid ASC
        """)
        movies = c.fetchall()

    si = StringIO()
    writer = csv.writer(si)
    writer.writerow(["barcode", "title", "year", "format", "poster_path", "tmdb_id", "status",
                     "version", "country", "language", "region", "disc_count", "notes"])
    for m in movies:
        writer.writerow([m["barcode"], m["title"], m["year"], m["format"], m["poster_path"], m["tmdb_id"], m["status"],
                         m["version"], m["country"], m["language"], m["region"], m["disc_count"], m["notes"]])
    si.seek(0)
    return send_file(BytesIO(si.getvalue().encode("utf-8")),
                     mimetype="text/csv",
                     as_attachment=True,
                     download_name=CSV_EXPORT_FILENAME)

# --- IMPORT CSV ---
@app.route("/import_csv", methods=["POST"])
def import_csv():
    file = request.files.get("csv_file")
    if not file or not file.filename.endswith(".csv"):
        return redirect("/catalogue")

    stream = StringIO(file.stream.read().decode("utf-8"))
    reader = csv.DictReader(stream)

    with closing(get_db()) as conn:
        c = conn.cursor()
        for row in reader:
            title = (row.get("title") or "").strip()
            if not title:
                continue
            c.execute("""
                INSERT INTO movies (barcode, title, year, format, poster_path, tmdb_id, status,
                                    version, country, language, region, disc_count, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                row.get("barcode") or None,
                title,
                row.get("year") or None,
                row.get("format") or DEFAULT_FORMAT,
                row.get("poster_path") or None,
                int(row.get("tmdb_id")) if row.get("tmdb_id") else None,
                row.get("status") or DEFAULT_STATUS,
                row.get("version") or None,
                row.get("country") or None,
                row.get("language") or None,
                row.get("region") or None,
                row.get("disc_count") or None,
                row.get("notes") or None
            ))
        conn.commit()

    return redirect("/catalogue")

# --- CLEAR ALL MOVIES ---
@app.route("/clear_movies", methods=["POST"])
def clear_movies():
    with closing(get_db()) as conn:
        c = conn.cursor()
        c.execute("DELETE FROM movies")
        c.execute("DELETE FROM movie_collections")
        c.execute("DELETE FROM collections")
        conn.commit()
    return redirect("/catalogue")

# === RUN APP ===
if __name__ == "__main__":
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "5000"))
    app.run(host=host, port=port, debug=DEBUG)
