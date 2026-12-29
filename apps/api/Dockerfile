# The backend, ready for a server. Build from the root of the repository:
#   docker build -f apps/api/Dockerfile .
# How it is used: docs/technical/06-deployment.md
FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@10.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @cosmo/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @cosmo/api build
# Only what the running app needs, without the development tools
RUN pnpm --filter @cosmo/api deploy --prod --legacy /out

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /out/node_modules node_modules
COPY --from=build /repo/apps/api/package.json ./
COPY --from=build /repo/apps/api/dist dist
COPY --from=build /repo/apps/api/migrations migrations
COPY --from=build /repo/apps/api/docker-start.sh ./
USER node
EXPOSE 4000
CMD ["sh", "docker-start.sh"]
