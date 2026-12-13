# Pinned by digest (2026-12-13 review, L6): the tag alone can be re-pushed and `docker compose build --pull` would take
# the new content into production unreviewed. Dependabot (docker ecosystem) proposes digest updates. Keep the tag for humans.
FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --omit=optional --ignore-scripts
COPY dist/ ./dist/
EXPOSE 3002
# Production mode in the image itself (audit run-5 hardening, 2026-12-10), not only through backend/.env: IS_DEV
# (serverConfig.ts) decides CORS origins, error logging and the NIP-98 origin.
ENV NODE_ENV=production
USER node
CMD ["node", "dist/index.js"]
