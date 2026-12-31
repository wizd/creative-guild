# The full image has the compiler that better-sqlite3 needs when no prebuilt binary is available.
FROM node:22-bookworm AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PM2_HOME=/tmp/pm2 \
    DATA_DIR=/app/data \
    DATABASE_PATH=/app/data/db/guild.db \
    UPLOAD_DIR=/app/data/uploads
RUN npm install -g pm2@7.1.4 --no-audit --no-fund \
    && npm cache clean --force \
    && mkdir -p /app/data/db /app/data/uploads/thumbs /app/data/uploads/models /app/data/uploads/files /app/backups \
    && chown -R node:node /app/data /app/backups
COPY --from=build --chown=1000:1000 /app ./
USER 1000
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["pm2-runtime", "start", "ecosystem.config.cjs"]
