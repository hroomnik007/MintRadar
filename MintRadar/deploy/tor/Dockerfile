# Tor CLIENT for the backend's Tor check (backend/src/torCheck.ts, every 6 hours: GET /v1/info of the mints that list a
# Tor address). No relay, no exit, no hidden service: only a SOCKS port on the compose network (docker-compose.yml, no
# `ports:`), which only the backend reaches. Pinned by digest like the other images (2026-12-13 review, L6).
FROM alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2
RUN apk add --no-cache tor
COPY torrc /etc/tor/torrc
USER tor
CMD ["tor", "-f", "/etc/tor/torrc"]
