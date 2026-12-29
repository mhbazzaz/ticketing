FROM node:24-bookworm-slim AS build
WORKDIR /desk
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --no-audit
COPY . .
RUN npm run build -w api && INTERNAL_API=http://api:4000 npm run build -w web && npm prune --omit=dev --no-audit

FROM node:24-bookworm-slim AS runtime
WORKDIR /desk
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /desk/node_modules ./node_modules
COPY --from=build /desk/packages ./packages
COPY --from=build /desk/apps/api/package.json ./apps/api/
COPY --from=build /desk/apps/web/package.json ./apps/web/
USER node

FROM runtime AS api
COPY --from=build /desk/apps/api/dist ./apps/api/dist
COPY --from=build /desk/apps/api/schema.sql ./apps/api/
COPY --from=build /desk/apps/api/migrations ./apps/api/migrations
ENV BIND_ADDRESS=0.0.0.0
CMD ["node","apps/api/dist/main.js"]

FROM runtime AS web
WORKDIR /desk/apps/web
COPY --from=build --chown=node:node /desk/apps/web/.next ./.next
COPY --from=build /desk/apps/web/public ./public
COPY --from=build /desk/apps/web/next.config.mjs ./
ENV INTERNAL_API=http://api:4000
CMD ["node","../../node_modules/next/dist/bin/next","start","-H","0.0.0.0"]
