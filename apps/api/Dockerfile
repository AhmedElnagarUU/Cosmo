# The backend. Build from the main folder of the project:
#   docker build -f apps/api/Dockerfile -t cosmo-api .
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @cosmo/api...
COPY tsconfig*.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @cosmo/api build \
 && pnpm --filter @cosmo/api deploy --prod --legacy /out \
 && rm -rf /out/src /out/tests /out/dist && cp -r apps/api/dist /out/dist

FROM node:22-bookworm-slim
# Chromium makes the PDF of an invoice (C-115). The Arabic font comes with the app.
RUN apt-get update && apt-get install -y --no-install-recommends chromium && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app
COPY --from=build /out ./
# Only used with STORAGE_DRIVER=local, for a trial without a photo bucket
RUN mkdir uploads && chown node uploads
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
