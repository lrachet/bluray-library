# config.py
import os


def _env_bool(name, default=False):
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name, default):
    val = os.getenv(name)
    if not val:
        return default
    try:
        return int(val)
    except ValueError:
        return default


MOVIE_CATALOGUE_TITLE = os.getenv("MOVIE_CATALOGUE_TITLE") or "Ma Filmothèque"

# TMDb API key
TMDB_API_KEY = os.getenv("TMDB_API_KEY", "")

# SQLite database path
DB_PATH = os.getenv("DB_PATH") or "movies.db"

# Persistent runtime settings path (defaults next to DB_PATH when empty)
SETTINGS_PATH = os.getenv("SETTINGS_PATH", "")

# Default number of items per page
PAGE_SIZE = _env_int("PAGE_SIZE", 78)

# Maximum allowed page size
MAX_PAGE_SIZE = _env_int("MAX_PAGE_SIZE", 200)

# Flask secret key
SECRET_KEY = os.getenv("SECRET_KEY") or "supersecretkey"

# Default movie status
DEFAULT_STATUS = os.getenv("DEFAULT_STATUS") or "owned"

# Default movie format if not provided
DEFAULT_FORMAT = os.getenv("DEFAULT_FORMAT") or "Blu-ray"

# CSV export filename
CSV_EXPORT_FILENAME = os.getenv("CSV_EXPORT_FILENAME") or "movies_export.csv"

# TMDb image size for posters
TMDB_POSTER_SIZE = os.getenv("TMDB_POSTER_SIZE") or "w200"

# TMDb API language (e.g. fr-FR, en-US)
TMDB_LANGUAGE = os.getenv("TMDB_LANGUAGE") or "fr-FR"

# Debug mode (disabled by default for container/production safety)
DEBUG = _env_bool("DEBUG", False)

# Automatically add movies to TMDb collections
AUTO_ADD_COLLECTIONS = _env_bool("AUTO_ADD_COLLECTIONS", True)
