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

# Caddy recompilé avec un Go et un golang.org/x/net à jour : le binaire de
# l'image officielle embarque des versions qui ont des CVE corrigées depuis.
# À retirer quand une image caddy officielle compilée avec ces versions sortira.
FROM golang:1.27.5-alpine3.25 AS caddy
RUN go install github.com/caddyserver/xcaddy/cmd/xcaddy@v0.4.7 \
 && CGO_ENABLED=0 xcaddy build v2.11.9 \
      --replace golang.org/x/net=golang.org/x/net@v0.65.0 \
      --output /usr/bin/caddy

# Caddy sert le front et relaie l'API (même origine : pas de CORS).
FROM caddy:2.11.9-alpine
# Correctifs de sécurité Alpine publiés depuis la construction de l'image de base.
RUN apk upgrade --no-cache
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
