# Build from the repository root so deployments/ is available:
#   docker build -f backend/Dockerfile -t mizanpay-api .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --workspace backend --include=dev
COPY backend/tsconfig.json backend/
COPY backend/src backend/src
COPY backend/prisma backend/prisma
RUN cd backend && npx prisma generate --schema ./prisma/schema.prisma && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --workspace backend --omit=dev && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/prisma backend/prisma
COPY --from=build /app/backend/node_modules/.prisma backend/node_modules/.prisma
COPY --from=build /app/backend/node_modules/@prisma backend/node_modules/@prisma
COPY deployments deployments
ENV DEPLOYMENTS_DIR=/app/deployments
EXPOSE 4000
USER node
CMD ["node", "backend/dist/src/index.js"]
