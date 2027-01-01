#!/bin/bash
# The only thing the GitHub Actions SSH key may run on the server (forced command, 2027-01-01).
# Installed by hand as /usr/local/bin/ci-gate-mintradar (root:root 755); CI does not update it.
# ~deploy/.ssh/authorized_keys: restrict,command="/usr/local/bin/ci-gate-mintradar" ssh-ed25519 ...
# The client's command is compared with fixed words and never executed, so a leaked key
# can only deploy what is already on origin/main and read the drift-check files.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

REPO=/var/www/mintradar-repo

update_repo() {
  exec 9> "$HOME/.ci-gate-mintradar.lock"
  flock -w 900 9
  cd "$REPO"
  git fetch origin main
  git reset --hard origin/main
}

deploy_backend() {
  update_repo
  cd "$REPO/MintRadar/backend"
  npm ci --ignore-scripts
  npm run build
  cd "$REPO/MintRadar"
  docker compose build --pull backend tor
  docker compose up -d
}

deploy_frontend() {
  update_repo
  cd "$REPO/MintRadar"
  npm ci --ignore-scripts
  npm run build
  sudo rm -rf /var/www/mintradar/dist/assets/*
  sudo cp -r dist/. /var/www/mintradar/dist/
  sudo systemctl reload nginx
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
  deploy-backend) deploy_backend ;;
  deploy-frontend) deploy_frontend ;;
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
