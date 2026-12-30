#!/usr/bin/env bash
# For a private, single-user lab machine with mongod installed but no service.
set -eu
cd -- "$(dirname -- "$0")/.."
command -v mongod >/dev/null || { echo "Install MongoDB Community Server first. See README.md." >&2; exit 1; }
umask 077
mkdir -p .data
echo "Local demo database on 127.0.0.1:27017. Keep this terminal open."
echo "This local option has no database login. Use dummy data on a private machine only."
exec mongod --bind_ip 127.0.0.1 --port 27017 --dbpath "$PWD/.data" --nounixsocket
