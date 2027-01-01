#!/usr/bin/env bash
# Streams a build and its signed attestation to the server's forced command (MintRadar/deploy/ci-gate.sh).
# usage: send-to-server.sh <command word> <payload> <attestation bundle>
# env: SSH_HOST, SSH_USER, SSH_KEY, SSH_FINGERPRINT (SHA256 of the server's ECDSA host key)
set -euo pipefail
umask 077
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
printf '%s\n' "$SSH_KEY" > "$d/key"
ssh-keyscan -T 10 -t ecdsa "$SSH_HOST" > "$d/known_hosts" 2>/dev/null
if [ "$(ssh-keygen -lf "$d/known_hosts" | awk '{print $2}')" != "$SSH_FINGERPRINT" ]; then
  echo "::error::The server's host key does not match the pinned fingerprint"
  exit 1
fi
mkdir "$d/out"
cp "$2" "$d/out/payload"
cp "$3" "$d/out/bundle.json"
tar -C "$d/out" -cf - payload bundle.json \
  | ssh -i "$d/key" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
      -o UserKnownHostsFile="$d/known_hosts" -o HostKeyAlgorithms=ecdsa-sha2-nistp256 \
      -o ServerAliveInterval=15 "$SSH_USER@$SSH_HOST" "$1"
