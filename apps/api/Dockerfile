# Build dari akar monorepo: docker build -f apps/api/Dockerfile .
# Deploy SSOT: script/build.sh → dist/ + PM2 (docs/deployment-release.md)

FROM node:20-alpine AS builder

WORKDIR /workspace

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci

COPY . .

RUN npm run build:dist

FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /workspace/dist/server/package.json ./
COPY --from=builder /workspace/dist/server/package-lock.json ./

RUN npm ci --omit=dev

COPY --from=builder /workspace/dist/server/ ./
COPY --from=builder /workspace/dist/mod /mod
COPY --from=builder /workspace/dist/public /public
COPY --from=builder /workspace/dist/app /app-data
COPY --from=builder /workspace/dist/log /log

EXPOSE 3002

CMD ["node", "index.js"]
