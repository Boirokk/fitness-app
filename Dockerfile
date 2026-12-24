# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY .npmrc package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run typecheck && npm run build && npm prune --omit=dev --no-audit --no-fund
# Docker keeps file permissions from the NAS folder. Make everything readable, because the app does not run as root.
RUN chmod -R a+rX package.json shared server dist node_modules && chmod 755 docker-entrypoint.sh

FROM node:24-bookworm-slim
ENV NODE_ENV=production DATA_DIR=/data BACKUP_DIR=/backups PORT=8080
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
COPY --from=build /app/shared ./shared
COPY --from=build /app/server ./server
COPY --from=build /app/docker-entrypoint.sh /usr/local/bin/
RUN mkdir -p /data /backups && chown node:node /data /backups
VOLUME ["/data", "/backups"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/index.ts"]
