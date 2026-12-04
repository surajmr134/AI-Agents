# For hosts other than Render (Railway, Fly.io, a VPS). Mount a volume at /data.
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY public ./public
COPY frameworks ./frameworks
COPY intake ./intake
VOLUME /data
EXPOSE 3000
CMD ["node", "dist/server.js"]
