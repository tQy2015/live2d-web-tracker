#!/usr/bin/env bash
# localhost配信（Safariのsecure context要件対策）。
# 学内PCの環境差を想定し、使えるものを順に試す。
set -e
PORT="${1:-8000}"
cd "$(dirname "$0")/.."

if command -v python3 >/dev/null 2>&1; then
  echo "python3 http.server で起動 (http://localhost:${PORT})"
  exec python3 -m http.server "${PORT}"
elif command -v npx >/dev/null 2>&1; then
  echo "npx http-server で起動 (http://localhost:${PORT})"
  exec npx --yes http-server -p "${PORT}"
elif command -v php >/dev/null 2>&1; then
  echo "php -S で起動 (http://localhost:${PORT})"
  exec php -S "localhost:${PORT}"
else
  echo "python3 / node(npx) / php のいずれも見つかりません。" >&2
  echo "VSCodeのLive Server拡張など、他の方法でこのフォルダをlocalhostで配信してください。" >&2
  exit 1
fi
