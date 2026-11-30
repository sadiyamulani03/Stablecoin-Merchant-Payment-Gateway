# Build from the repository root so deployments/ is available:
#   docker build -f backend/Dockerfile -t mizanpay-api .
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Prisma picks its query engine from the OpenSSL version it detects.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/
# npm workspaces run the backend postinstall (prisma generate), which needs the schema present.
COPY backend/prisma backend/prisma
RUN npm ci --workspace backend --include=dev
COPY backend/tsconfig.json backend/
COPY backend/src backend/src
RUN npm run build --workspace backend && npm prune --omit=dev && rm -rf backend/node_modules

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/backend/package.json backend/package.json
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/prisma backend/prisma
COPY deployments deployments
ENV DEPLOYMENTS_DIR=/app/deployments
EXPOSE 4000
USER node
CMD ["node", "backend/dist/src/index.js"]
