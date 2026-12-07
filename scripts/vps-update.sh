#!/usr/bin/env bash
# Update VPS code from git. Does NOT wipe CMS uploads or case media edits.
# Optional hard reset to repo assets only: ZOND_RESTORE_CASES=1 npm run vps:update
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> git pull"
git fetch origin
git reset --hard origin/main

echo "==> npm install"
npm install

if [[ "${ZOND_RESTORE_CASES:-}" == "1" ]]; then
  echo "==> restore case media from repo (/assets/cases) [ZOND_RESTORE_CASES=1]"
  npm run cms:restore-cases
else
  echo "==> skip cms:restore-cases (keeps /uploads/cms and admin media)"
fi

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

echo "Done. CMS content under data/cms and data/uploads was left intact."
