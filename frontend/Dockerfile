# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------------------------------------------
# Étape 1 — compilation : le mode et l'adresse de l'API sont figés à la construction (Vite les inscrit dans le code).
# ---------------------------------------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# `api` par défaut dans l'image : un site publié sans API n'aurait aucun intérêt. VITE_API_URL est obligatoire dans ce mode
# (sans barre finale) ; le build échoue ici plutôt que d'afficher un écran d'erreur à l'ouverture.
ARG VITE_API_MODE=api
ARG VITE_API_URL
ENV VITE_API_MODE=${VITE_API_MODE} \
    VITE_API_URL=${VITE_API_URL}
RUN if [ "$VITE_API_MODE" = "api" ] && [ -z "$VITE_API_URL" ]; then echo "VITE_API_URL est obligatoire quand VITE_API_MODE=api (--build-arg VITE_API_URL=https://...)" >&2; exit 1; fi
RUN npm run build

# ---------------------------------------------------------------------------------------------------------------
# Étape 2 — serveur statique sans privilèges (port 8080), repli vers index.html pour les routes de l'application.
# ---------------------------------------------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
