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
# Retiré après l'installation (image plus petite, moins de failles à corriger) :
# - TypeScript (peer optionnel de prisma et de Nest), inutile à l'exécution ;
# - ce qui ne sert qu'à `prisma studio` et `prisma dev` : seul `prisma migrate deploy` sert ici.
#   La CLI charge au démarrage @prisma/studio-core/data/bff et @prisma/dev/internal/state :
#   on garde ces deux paquets, sans leur interface (dist/ui) ni leurs fichiers d'exécution ;
# - les moteurs de requêtes des autres bases (MySQL, SQLite, SQL Server, CockroachDB) et les
#   variantes « small » : le client généré ne charge que query_compiler_fast_bg.postgresql ;
# - les .map du runtime Prisma, et npm lui-même.
# Le job « docker » de la CI lance l'image sur un vrai PostgreSQL pour vérifier que tout démarre.
RUN npm ci -w @rassemble/api --omit=dev \
  && rm -rf node_modules/typescript node_modules/@typescript apps/api/node_modules/typescript \
  && cd node_modules \
  && rm -rf @prisma/studio-core/dist/ui @prisma/studio-core/dist/metafile-*.json @prisma/dev/dist/runtime-assets \
       @prisma/query-plan-executor @prisma/streams-local @electric-sql react react-dom scheduler elkjs @visx @radix-ui mysql2 \
  && for dir in @prisma/client/runtime prisma/build; do \
       rm -f $dir/*cockroachdb* $dir/*mysql* $dir/*sqlite* $dir/*sqlserver* $dir/query_compiler_small_bg.* ; \
     done \
  && rm -f @prisma/client/runtime/*.map prisma/build/studio.* \
  && cd .. \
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
