#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server (Oracle Always Free) for SplitOuting.
# Run as the default "ubuntu" user from the folder that holds the backend code:
#   bash deploy/bootstrap.sh <public-hostname> <google-web-client-id> [google-android-client-ids]
# Safe to run again: every step checks before it changes anything.
set -euo pipefail

DOMAIN="${1:?usage: bootstrap.sh <public-hostname> <google-web-client-id> [android-client-ids]}"
WEB_CLIENT="${2:?google web client id required}"
ANDROID_CLIENTS="${3:-$WEB_CLIENT}"
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "== swap (2 GB): keeps small servers from running out of memory during builds"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "== packages: Docker, compose, firewall persistence, automatic security updates"
sudo DEBIAN_FRONTEND=noninteractive apt-get update -y -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q \
  docker.io docker-compose-v2 iptables-persistent unattended-upgrades openssl >/dev/null
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo "== host firewall: Oracle's Ubuntu images only allow SSH; open 80 and 443"
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null; then
    # Insert before Oracle's final REJECT rule.
    line=$(sudo iptables -L INPUT --line-numbers | awk '/REJECT/ {print $1; exit}')
    sudo iptables -I INPUT "${line:-1}" -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  fi
done
sudo netfilter-persistent save >/dev/null

echo "== secrets: generated here, written only to deploy/.env (never committed)"
ENV_FILE="$HERE/.env"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<EOF
SPLITOUTING_DOMAIN=$DOMAIN
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SIGNING_KEY=$(openssl rand -base64 48 | tr -d '\n')
GOOGLE_WEB_CLIENT_ID=$WEB_CLIENT
GOOGLE_ANDROID_CLIENT_IDS=$ANDROID_CLIENTS
SENTRY_DSN=
MIN_APP_VERSION=0.0.0
LATEST_APP_VERSION=0.0.0
CRITICAL_UPDATE_AFTER=
SUPPORT_EMAIL=
EOF
  echo "   wrote $ENV_FILE"
else
  echo "   $ENV_FILE exists, kept as is"
fi

echo "== start: database, API and HTTPS"
cd "$HERE"
sudo docker compose up -d --build
sudo docker compose ps
echo "== done. Check: https://$DOMAIN/healthz"
