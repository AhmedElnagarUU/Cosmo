# The website, ready for a server. Build from the root of the repository:
#   docker build -f apps/web/Dockerfile .
# How it is used: docs/technical/06-deployment.md
FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@10.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @cosmo/web...
COPY packages/shared packages/shared
COPY apps/web apps/web
# Next.js saves the address of the backend while building, so changing it needs a new build
ARG API_URL=http://api.railway.internal:4000
ENV API_URL=$API_URL NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @cosmo/web build

FROM node:22-bookworm-slim
# Without HOSTNAME, Next.js would listen only on the name of the container
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build /repo/apps/web/public apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
