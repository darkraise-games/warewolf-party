# syntax=docker/dockerfile:1

# Build stage: the full Debian image carries the toolchain for bcrypt and the Prisma engines.
FROM node:22-bookworm AS build
WORKDIR /srv
RUN npm install -g pnpm@10.28.2 && pnpm config set store-dir /pnpm/store --global
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
ENV HUSKY=0 PRISMA_SKIP_POSTINSTALL_GENERATE=true
# Production dependencies only. The Prisma CLI is one, because start.cjs runs migrations.
# The pnpm store lives in a build cache mount and never reaches the image.
RUN --mount=type=cache,id=warewolf-pnpm-store,target=/pnpm/store \
    pnpm --filter @warewolf-party/api... install --prod --frozen-lockfile --ignore-scripts \
 && npm_config_build_from_source=true pnpm --filter @warewolf-party/api rebuild bcrypt @prisma/engines
COPY apps/api/prisma apps/api/prisma
WORKDIR /srv/apps/api
RUN pnpm exec prisma generate && node -e "require('bcrypt')"

# Runtime stage: same Debian release, so the native modules built above load unchanged.
FROM node:22-bookworm-slim
# Prisma's engines link against libssl, which the slim image leaves out.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
COPY --from=build /srv /srv
WORKDIR /srv/apps/api
COPY packages/shared/dist /srv/packages/shared/dist
COPY apps/api/dist dist
COPY start.cjs .
RUN node -e "require('bcrypt'); require('@prisma/client')"
USER node
CMD ["node", "start.cjs"]
