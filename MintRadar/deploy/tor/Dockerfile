# Tor CLIENT for the backend's Tor check (backend/src/torCheck.ts, every 6 hours: GET /v1/info of the mints that list a
# Tor address). No relay, no exit, no hidden service: only a SOCKS port on the compose network (docker-compose.yml, no
# `ports:`), which only the backend reaches. Pinned by digest like the other images (2026-12-13 review, L6).
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
RUN apk add --no-cache tor
COPY torrc /etc/tor/torrc
USER tor
CMD ["tor", "-f", "/etc/tor/torrc"]
