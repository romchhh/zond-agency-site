#!/usr/bin/env bash
# Bring the VPS code + case media in line with the local/git version.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> git pull"
git fetch origin
git reset --hard origin/main

echo "==> npm install"
npm install

echo "==> restore case media from repo (/assets/cases)"
npm run cms:restore-cases

echo "==> build"
npm run build

if command -v pm2 >/dev/null 2>&1; then
  echo "==> pm2 restart"
  pm2 restart all
elif systemctl is-active --quiet zond 2>/dev/null; then
  echo "==> systemctl restart zond"
  sudo systemctl restart zond
else
  echo "Restart your Next process manually (pm2/systemd)."
fi

echo "Done. Case media now points at /assets/cases from git."
