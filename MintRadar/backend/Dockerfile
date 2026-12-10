FROM node:22.23.4-alpine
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
