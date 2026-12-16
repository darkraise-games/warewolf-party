FROM node:22-bookworm
WORKDIR /srv
RUN npm install -g pnpm@10.28.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
ENV HUSKY=0 PRISMA_SKIP_POSTINSTALL_GENERATE=true
RUN pnpm --filter @warewolf-party/api... install --frozen-lockfile --ignore-scripts \
 && npm_config_build_from_source=true pnpm --filter @warewolf-party/api rebuild bcrypt @prisma/engines
COPY apps/api/prisma apps/api/prisma
WORKDIR /srv/apps/api
RUN pnpm exec prisma generate && node -e "require('bcrypt')"
COPY packages/shared/dist /srv/packages/shared/dist
COPY apps/api/dist dist
COPY start.cjs .
USER node
CMD ["node", "start.cjs"]
