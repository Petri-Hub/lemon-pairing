# Relay image. The build stage bundles the relay and the protocol into one file,
# so the runtime image carries no node_modules and no package manager.
FROM oven/bun:1.3.12 AS bun

FROM node:24-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/relay/package.json apps/relay/package.json
COPY apps/companion/package.json apps/companion/package.json
COPY libs/protocol/package.json libs/protocol/package.json
COPY tools/fake-studio-mcp/package.json tools/fake-studio-mcp/package.json
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json ./
COPY libs/protocol libs/protocol
COPY apps/relay apps/relay
RUN bun build apps/relay/src/main.ts --target=bun --outfile=/app/relay.js

FROM oven/bun:1.3.12-distroless
WORKDIR /app
COPY --from=build /app/relay.js ./relay.js

ENV LEMON_PAIRING_PORT=8080
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/bun", "/app/relay.js"]
