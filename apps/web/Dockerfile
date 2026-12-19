# syntax=docker/dockerfile:1
# Construit depuis la racine du dépôt : docker build -f apps/web/Dockerfile .

FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @rassemble/web
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @rassemble/web

# Caddy sert le front et relaie l'API (même origine : pas de CORS).
FROM caddy:2.11.9-alpine
# Correctifs de sécurité Alpine publiés depuis la construction de l'image de base.
RUN apk upgrade --no-cache
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
