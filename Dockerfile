# Build:  docker build -t kickstart .
# Run:    docker run -p 4280:4280 kickstart
# With Azure OpenAI:
#   docker run -p 4280:4280 \
#     -e AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com \
#     -e AZURE_OPENAI_API_KEY=<key> \
#     -e AZURE_OPENAI_DEPLOYMENT=gpt-4o \
#     kickstart

# --- Build stage ---
FROM node:22-alpine AS build

ARG VITE_AZURE_CLIENT_ID=""
ARG VITE_AZURE_TENANT_ID=""
ARG VITE_GITHUB_CLIENT_ID=""

WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/web/package.json packages/web/
COPY packages/web/api/package.json packages/web/api/
COPY packages/mcp-server/package.json packages/mcp-server/

RUN npm ci

COPY tsconfig.json ./
COPY packages/core/ packages/core/
COPY packages/web/ packages/web/
COPY packages/mcp-server/ packages/mcp-server/

RUN NODE_OPTIONS="--max-old-space-size=3072" \
    npm run build -w @kickstart/core && \
    npm run build -w @kickstart/web && \
    npm run server:build

# --- Runtime stage ---
FROM node:22-alpine

WORKDIR /app

COPY --from=build /app/packages/web/server/dist/server.mjs ./server.mjs
COPY --from=build /app/packages/web/server/dist/server.mjs.map ./server.mjs.map
COPY --from=build /app/packages/web/dist ./dist

RUN npm init -y && npm install express@^5.1.0

ENV DIST_DIR=/app/dist
ENV PORT=4280
EXPOSE 4280

CMD ["node", "server.mjs"]
