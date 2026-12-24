# syntax=docker/dockerfile:1
# FlowForge admin panel — Next.js standalone output.
# Build context must be the repo root:
#   docker build -f apps/admin-panel/Dockerfile -t flowforge-admin .

FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_ADMIN_URL=http://localhost:3001
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_ADMIN_URL=$NEXT_PUBLIC_ADMIN_URL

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
RUN pnpm --filter @flowforge/admin-panel build

FROM node:22-slim AS runner
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /app/apps/admin-panel/.next/standalone ./
COPY --from=build /app/apps/admin-panel/.next/static ./apps/admin-panel/.next/static
COPY --from=build /app/apps/admin-panel/public ./apps/admin-panel/public
EXPOSE 3001
CMD ["node", "apps/admin-panel/server.js"]
