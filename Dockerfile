# syntax=docker/dockerfile:1

# Build the Angular app once. Supabase settings are not baked in; the runtime container writes
# config.json from environment variables when it starts (ADR 0013).
#
# Angular CLI checks the Node version even though Bun runs the scripts, so the build stage uses
# Node 24 and copies the pinned Bun binary in for install/build.
FROM oven/bun:1.3.14 AS bun

FROM node:24-bookworm-slim AS build

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Serve the static build. The nginx entrypoint runs the small startup hook below before serving,
# so the same image can point at self-hosted Supabase or Supabase Cloud.
FROM nginx:1.29-alpine AS runtime

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/docker-entrypoint.d/40-runtime-config.sh /docker-entrypoint.d/40-runtime-config.sh
RUN chmod +x /docker-entrypoint.d/40-runtime-config.sh

COPY --from=build /app/dist/mtg-lib/browser /usr/share/nginx/html
# config.json is generated at startup; never ship the build-time placeholder.
RUN rm -f /usr/share/nginx/html/config.json

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
