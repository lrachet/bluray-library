FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DB_PATH=/data/movies.db \
    SETTINGS_PATH=/data/settings.json \
    PORT=5000

WORKDIR /app

# Install Python dependencies first for better layer caching
COPY movie_catelogue/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY movie_catelogue/ ./

# Create persistent data directory and non-root user (UID 1000 matches default Raspberry Pi OS user)
RUN mkdir -p /data && \
    useradd -m -u 1000 appuser && \
    chown -R appuser:appuser /app /data

USER appuser

VOLUME ["/data"]
EXPOSE 5000

HEALTHCHECK --interval=60s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/health', timeout=3)" || exit 1

# 1 worker + 2 threads: low RAM footprint (~40 MB) and safe for SQLite writes on Raspberry Pi 3
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "1", "--threads", "2", "--timeout", "120", "app:app"]
