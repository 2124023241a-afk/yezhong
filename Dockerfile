FROM node:20-alpine AS build

WORKDIR /app

# `npm run build` fails fast unless the VITE_* values are available (see
# scripts/check-env.cjs), so a filled `.env` must stay inside the build context
# (.dockerignore deliberately keeps it). Those values are public and get baked
# into dist/ anyway; the runtime image never copies `.env`.
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/dist ./dist
COPY --chown=app:app server.cjs .
COPY --chown=app:app scripts ./scripts
COPY --from=build --chown=app:app /app/server ./server
USER app
EXPOSE 5173
CMD ["node", "server.cjs"]
