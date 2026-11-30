# Build from the repository root so deployments/ is available:
#   docker build -f backend/Dockerfile -t mizanpay-api .
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Prisma needs OpenSSL to pick the right query engine.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/
# The workspace postinstall runs prisma generate, so the schema must exist first.
COPY backend/prisma backend/prisma
RUN npm ci --workspace backend --include=dev
COPY backend/tsconfig.json backend/
COPY backend/src backend/src
RUN npm run build --workspace backend

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY backend/package.json backend/
# --ignore-scripts: the postinstall would run prisma generate before the schema is copied.
RUN npm ci --workspace backend --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/prisma backend/prisma
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/node_modules/@prisma node_modules/@prisma
COPY deployments deployments
ENV DEPLOYMENTS_DIR=/app/deployments
EXPOSE 4000
USER node
CMD ["node", "backend/dist/src/index.js"]
