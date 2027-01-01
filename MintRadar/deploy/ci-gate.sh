#!/bin/bash
# The only thing the GitHub Actions SSH key may run on the server (forced command, 2027-01-01).
# Installed by hand as /usr/local/bin/ci-gate-mintradar (root:root 755); CI does not update it.
# ~deploy/.ssh/authorized_keys: restrict,command="/usr/local/bin/ci-gate-mintradar" ssh-ed25519 ...
# The client's command is compared with fixed words and never executed. The build arrives on
# stdin with its GitHub attestation (Sigstore) and is installed only when deploy.yml of this
# repository signed it on main, for a commit that is on origin/main and not older than the one
# already installed. So a leaked key alone can only read the drift-check files.
# Needs the GitHub CLI (`gh attestation verify`); no GitHub login.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/var/www/mintradar-repo
LIVE=/var/www/mintradar/dist
GITHUB_REPO=hroomnik007/MintRadar
STATE="$HOME/.local/state/ci-gate-mintradar"
MAX_BYTES=1073741824

fail() { echo "ci-gate: $*" >&2; exit 1; }

# Reads the build from stdin, verifies it, moves the checkout to its commit. Sets TMP and SHA.
receive() {
  TMP=$(mktemp -d /var/tmp/ci-gate-mintradar.XXXXXX)
  trap 'rm -rf "$TMP"' EXIT
  head -c "$MAX_BYTES" > "$TMP/in.tar"
  # To stdout: nothing in the archive can choose where it is written.
  tar -xOf "$TMP/in.tar" payload > "$TMP/payload"
  tar -xOf "$TMP/in.tar" bundle.json > "$TMP/bundle.json"
  rm "$TMP/in.tar"
  SHA=$(gh attestation verify "$TMP/payload" --bundle "$TMP/bundle.json" --repo "$GITHUB_REPO" \
    --signer-workflow "$GITHUB_REPO/.github/workflows/deploy.yml" --source-ref refs/heads/main \
    --deny-self-hosted-runners --format json \
    --jq '.[0].verificationResult.signature.certificate.sourceRepositoryDigest') || fail "attestation not valid"
  [[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail "no commit in the attestation"

  mkdir -p "$STATE"
  exec 9> "$STATE/lock"
  flock -w 900 9
  cd "$REPO"
  git fetch -q origin main
  git merge-base --is-ancestor "$SHA" origin/main || fail "$SHA is not on origin/main"
  # A replayed older build is refused. To go back, revert the commit (or delete this file).
  if [ -s "$STATE/installed" ]; then
    git merge-base --is-ancestor "$(cat "$STATE/installed")" "$SHA" || fail "$SHA is older than the installed build"
  fi
  git reset -q --hard "$SHA"
  echo "ci-gate: verified build of $SHA"
}

install() {
  receive
  local new="$TMP/dist"
  mkdir "$new"
  tar -xOf "$TMP/payload" frontend.tgz | tar -xzf - -C "$new" --no-same-owner --no-same-permissions
  [ -z "$(find "$new" ! -type f ! -type d -print -quit)" ] || fail "unexpected file type in the build"
  [ -s "$new/index.html" ] && [ -d "$new/assets" ] || fail "the build has no index.html or assets"

  tar -xOf "$TMP/payload" backend.tar.zst | zstd -dcq | docker load
  cd "$REPO/MintRadar"
  # Alpine plus the tor package, no npm: built here, cached until its Dockerfile changes.
  docker compose build --pull tor
  docker compose up -d --no-build

  sudo rm -rf "$LIVE"/assets/*
  sudo cp -r "$new"/. "$LIVE/"
  sudo systemctl reload nginx
  echo "$SHA" > "$STATE/installed"
}

# One line per file, in the format nginx-config-drift-check.yml decodes.
drift_file() { # <name in the repo> <live path>
  local out
  if out=$(sudo base64 -w0 "$2"); then
    echo "@@@MINTRADAR-DRIFT-B64@@@ $1 $out"
  else
    echo "@@@MINTRADAR-DRIFT-MISSING@@@ $1"
  fi
}

case "${SSH_ORIGINAL_COMMAND:-}" in
  install) install ;;
  drift-nginx)
    drift_file nginx.conf /etc/nginx/sites-available/mintradar.org.conf
    drift_file nginx-security-headers.conf /etc/nginx/snippets/mintradar-security-headers.conf
    ;;
  drift-strfry)
    for f in strfry.conf writePolicy.sh privileged-pubkeys.txt docker-compose.strfry.yml; do
      drift_file "$f" "/opt/mintradar-strfry/$f"
    done
    ;;
  *)
    cmd=${SSH_ORIGINAL_COMMAND:-}
    logger -p auth.warning -t ci-gate-mintradar "rejected from ${SSH_CLIENT%% *}: $(printf %q "${cmd:0:80}")"
    echo "ci-gate: command not allowed" >&2
    exit 126
    ;;
esac
