# Game server only. The web app is deployed separately (see README).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/server ./apps/server
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --workspace @dropzone/server --workspace @dropzone/shared --include-workspace-root
RUN npm run build:server && npm prune --omit=dev --workspace @dropzone/server

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/server/package.json ./package.json
USER node
EXPOSE 2567
CMD ["node", "--enable-source-maps", "dist/index.js"]
