FROM node:20-slim AS base
RUN npm install -g pnpm@9.4.0
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium nvidia-cuda-toolkit-minimal 2>/dev/null || true && rm -rf /var/lib/apt/lists/*

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY packages/ws-protocol/package.json ./packages/ws-protocol/
COPY apps/worker/package.json ./apps/worker/
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm --filter @flowtide/shared-types build
RUN pnpm --filter @flowtide/ws-protocol build
RUN pnpm --filter @flowtide/worker build

FROM base AS runner
WORKDIR /app
COPY --from=builder /app/apps/worker/dist ./dist
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/packages/ws-protocol/dist ./packages/ws-protocol/dist
COPY --from=builder /app/apps/worker/package.json ./
COPY --from=builder /app/node_modules ./node_modules

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

CMD ["node", "dist/index.js"]
