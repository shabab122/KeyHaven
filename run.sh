#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "$0")"
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Install Node.js 24 LTS with npm, then try again." >&2
  exit 1
fi
node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<22||(major===22&&minor<14)){console.error("Use Node 22.14+ or Node 24 LTS.");process.exit(1)}'
case "${1:-}" in
  session) export AUTH_MODE="session" ;;
  "") ;;
  *) echo "Usage: bash run.sh [session]" >&2; exit 2 ;;
esac
node scripts/setup.js
if [ ! -x node_modules/.bin/esbuild ] || [ ! -f node_modules/.keyhaven-lock ] || ! cmp -s package-lock.json node_modules/.keyhaven-lock; then
  npm ci --include=dev --no-fund --no-audit
  cp package-lock.json node_modules/.keyhaven-lock
fi
npm run build
exec node --env-file=.env server/index.js
