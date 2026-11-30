#!/usr/bin/env bash
# Start the local dev stack after a reboot: private MariaDB (3307) + ERPNext bench (8002) + Expo web (8081).
set -euo pipefail
BENCH="$HOME/benches/erp-mobile-v16"
DB="$BENCH/mariadb"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! mariadb --defaults-file="$DB/my.cnf" -e "select 1" >/dev/null 2>&1; then
  nohup /usr/sbin/mariadbd --defaults-file="$DB/my.cnf" >/dev/null 2>&1 &
  for _ in $(seq 1 20); do mariadb --defaults-file="$DB/my.cnf" -e "select 1" >/dev/null 2>&1 && break; sleep 1; done
fi
echo "MariaDB (3307) up"

(cd "$ROOT/mobile" && BROWSER=none npx expo start --web --port 8081 >/tmp/expo-web.log 2>&1 &)
echo "Mobile app:  http://localhost:8081   (server: http://erpmobile.localhost:8002)"
echo "ERPNext:     http://erpmobile.localhost:8002"
echo "Logins:      $BENCH/dev-credentials.txt"
cd "$BENCH" && exec bench start
