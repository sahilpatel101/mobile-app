#!/usr/bin/env bash
# One-time local setup of the ERPNext v16 dev site for the mobile app.
# You are asked ONCE for the MariaDB root password (typed by you, never stored).
# Generated logins are written to ~/benches/erp-mobile-v16/dev-credentials.txt (chmod 600, outside the repo).
set -euo pipefail

BENCH="$HOME/benches/erp-mobile-v16"
SITE="erpmobile.localhost"
CREDS="$BENCH/dev-credentials.txt"

cd "$BENCH"

if [ -d "sites/$SITE" ]; then
  echo "Site $SITE already exists — skipping creation."
else
  ADMIN_PW="$(python3 -c 'import secrets;print(secrets.token_urlsafe(12))')"
  TEST_PW="$(python3 -c 'import secrets;print(secrets.token_urlsafe(12))')"
  umask 077
  printf 'ERPNext desk:   http://%s:8002\nAdministrator:  %s\n\nMobile test users (password: %s)\n  mobile.sales@example.com    Sales User (1 company)\n  mobile.manager@example.com  Sales Manager + Stock User\n  mobile.stock@example.com    Stock User\n  mobile.norole@example.com   no ERPNext roles\n' \
    "$SITE" "$ADMIN_PW" "$TEST_PW" > "$CREDS"
  umask 022

  # Redis is needed while installing; start the bench's own instances temporarily.
  redis-server config/redis_cache.conf --daemonize yes >/dev/null
  redis-server config/redis_queue.conf --daemonize yes >/dev/null
  trap 'redis-cli -p 13002 shutdown nosave >/dev/null 2>&1 || true; redis-cli -p 11002 shutdown nosave >/dev/null 2>&1 || true' EXIT

  echo ">>> Creating site (enter your MariaDB root password when asked)…"
  bench new-site "$SITE" --install-app erpnext --admin-password "$ADMIN_PW"
  bench --site "$SITE" install-app erp_mobile_api
  bench --site "$SITE" set-config developer_mode 1
  bench --site "$SITE" set-config allow_cors '["http://localhost:8081"]' --parse
  bench use "$SITE"
  echo ">>> Loading demo data (company, users, items, customers)…"
  bench --site "$SITE" execute erp_mobile_api.tests.seed.seed --kwargs "{'password': '$TEST_PW'}"
fi

echo
echo "Done. Logins are in: $CREDS"
echo "Tell Claude 'done' — it will start the bench and run the tests."
