# syntax=docker/dockerfile:1
# Construit depuis la racine du dépôt : docker build -f apps/api/Dockerfile .

# ── Build ──
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci -w @rassemble/api
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @rassemble/api

# ── Exécution ──
FROM node:24-slim
# OpenSSL : requis par le moteur de migration Prisma.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
# TypeScript (peer optionnel de prisma, inutile à l'exécution) et npm lui-même sont retirés :
# moins de binaires embarqués, donc moins de failles à corriger.
RUN npm ci -w @rassemble/api --omit=dev \
  && rm -rf node_modules/typescript node_modules/@typescript \
  && npm cache clean --force \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist

WORKDIR /app/apps/api
USER node
EXPOSE 3000
# Applique les migrations en attente, puis démarre l'API.
CMD ["sh", "-c", "/app/node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
