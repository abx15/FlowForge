# syntax=docker/dockerfile:1
# FlowForge worker — BullMQ consumer. Build context must be the repo root:
#   docker build -f apps/worker/Dockerfile -t flowforge-worker .

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web-app/package.json apps/web-app/package.json
COPY apps/admin-panel/package.json apps/admin-panel/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/sandbox/package.json packages/sandbox/package.json
COPY packages/workflow-engine/package.json packages/workflow-engine/package.json
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @flowforge/database generate \
 && pnpm --filter @flowforge/database build \
 && pnpm --filter @flowforge/sandbox build \
 && pnpm --filter @flowforge/workflow-engine build \
 && pnpm --filter @flowforge/worker build

FROM node:22-slim AS runner
# Prisma engines need OpenSSL at runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app
COPY --from=build /app /app
EXPOSE 10000
CMD ["node", "apps/worker/dist/main.js"]
