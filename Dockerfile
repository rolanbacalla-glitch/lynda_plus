FROM node:22-slim AS builder
WORKDIR /app

ENV CI=true
ENV NODE_OPTIONS="--max-old-space-size=1536"

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --maxsockets=4

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=80

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

EXPOSE 80
CMD ["./node_modules/.bin/tsx", "server.ts"]
