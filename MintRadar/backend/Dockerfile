# Pinned by digest (2026-12-13 review, L6): the tag alone can be re-pushed and `docker compose build --pull` would take
# the new content into production unreviewed. Dependabot (docker ecosystem) proposes digest updates. Keep the tag for humans.
FROM node:26.15.0-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --omit=optional --ignore-scripts
COPY dist/ ./dist/
# Fonts of the per-mint link preview image (ogImage.ts, 2026-12-15): static TTFs of the site's MintRadar Sans (OFL).
COPY assets/ ./assets/
EXPOSE 3002
# Production mode in the image itself (audit run-5 hardening, 2026-12-10), not only through backend/.env: IS_DEV
# (serverConfig.ts) decides CORS origins, error logging and the NIP-98 origin.
ENV NODE_ENV=production
USER node
CMD ["node", "dist/index.js"]
