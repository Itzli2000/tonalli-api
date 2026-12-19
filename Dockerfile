# syntax=docker/dockerfile:1

# Base: Node 24 with pnpm pinned by the packageManager field (via Corepack).
FROM node:24-alpine AS base
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Build: all dependencies, then compile TypeScript to dist/.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm build

# Production dependencies only (no Jest, ESLint, TypeScript...).
FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod

# Runtime: what the container actually runs.
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
# Keep Railway's logs free of npm's update notice when the pre-deploy command runs.
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
