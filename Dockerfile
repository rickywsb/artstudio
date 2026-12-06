# syntax=docker/dockerfile:1
# ---- frontend --------------------------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN mkdir -p ../src/artstudio && npm run build

# ---- app -------------------------------------------------------------------
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PORT=8080 ARTSTUDIO_DATA=/data ARTSTUDIO_SECURE_COOKIE=1
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
COPY --from=frontend /src/artstudio/static/app ./src/artstudio/static/app
RUN pip install --no-cache-dir . gunicorn
EXPOSE 8080
CMD ["sh", "-c", "gunicorn --workers 2 --threads 8 --timeout 60 --bind 0.0.0.0:${PORT} 'artstudio.app:create_app()'"]
