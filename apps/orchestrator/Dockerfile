FROM node:20-alpine AS base
RUN npm install -g pnpm@9.4.0

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/ws-protocol/package.json ./packages/ws-protocol/
COPY packages/config-schema/package.json ./packages/config-schema/
COPY apps/orchestrator/package.json ./apps/orchestrator/
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages ./packages_pkgs
COPY . .
RUN pnpm --filter @flowtide/shared-types build
RUN pnpm --filter @flowtide/ws-protocol build
RUN pnpm --filter @flowtide/config-schema build
RUN pnpm --filter @flowtide/orchestrator build

FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm@9.4.0
COPY --from=builder /app/apps/orchestrator/dist ./dist
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/ws-protocol/dist ./packages/ws-protocol/dist
COPY --from=builder /app/packages/config-schema/dist ./packages/config-schema/dist
COPY --from=builder /app/apps/orchestrator/package.json ./
COPY --from=builder /app/node_modules ./node_modules

RUN mkdir -p /app/data /app/keys

EXPOSE 3001
CMD ["node", "dist/index.js"]
