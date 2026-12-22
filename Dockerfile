# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json prisma.config.ts ./
COPY src ./src
RUN npm run contract:emit && npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV TZ=UTC

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist
COPY --from=build /app/src/prisma/contract.json ./dist/src/prisma/contract.json

USER node
EXPOSE 3000

# Default command runs the Slack API server.
# Override with ["npm", "run", "start:worker"] for the background worker container.
CMD ["node", "dist/src/main.js"]
