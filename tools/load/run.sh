#!/usr/bin/env sh
# Runs the availability load test against a local backend started on the load database (see seed.mjs)
# and prints what it cost the database. Usage: sh tools/load/run.sh [vus] [duration]
set -e
cd "$(dirname "$0")/../.."
read EVENT PERFORMANCE < tools/load/.event
VUS="${1:-200}"
DURATION="${2:-60s}"
stats() {
  docker compose exec -T postgres psql -U ticking -d postgres -tAc \
    "select xact_commit + xact_rollback, tup_returned from pg_stat_database where datname = 'ticking_load'"
}
BEFORE=$(stats)
MSYS_NO_PATHCONV=1 docker run --rm -i -v "$PWD/tools/load:/scripts" \
  -e BASE_URL=http://host.docker.internal:8080 -e EVENT_ID="$EVENT" -e PERFORMANCE_ID="$PERFORMANCE" \
  -e VUS="$VUS" -e DURATION="$DURATION" grafana/k6 run --quiet /scripts/availability.js || true
AFTER=$(stats)
echo "database transactions and rows read before: $BEFORE"
echo "database transactions and rows read after:  $AFTER"
