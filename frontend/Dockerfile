# Build from the repository root so deployments/ is available:
#   docker build -f frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.example.com -t mizanpay-web .
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --include=dev
COPY scripts/sync-frontend-deployments.mjs scripts/
COPY deployments deployments
COPY frontend frontend
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_DEFAULT_CHAIN=polygon-amoy
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_DEFAULT_CHAIN=$NEXT_PUBLIC_DEFAULT_CHAIN
RUN npm run build --workspace frontend

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/frontend/.next frontend/.next
COPY --from=build /app/frontend/next.config.ts frontend/next.config.ts
COPY --from=build /app/frontend/package.json frontend/package.json
EXPOSE 3000
USER node
WORKDIR /app/frontend
CMD ["npx", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
