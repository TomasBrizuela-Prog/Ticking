# Load measurement: public seat availability (AUD-002)

Measured on 2026-12-23 on one development machine: the backend (`local` profile), PostgreSQL 16 and
Redis in Docker, and k6 (`grafana/k6` image) all on the same host, so absolute numbers are only useful to
compare the two runs. Rate limits were turned off for both runs (`TICKING_RATE_LIMIT_ENABLED=false`) so that
the load measures the read path and not the limiter.

**Scenario.** One venue of 8,000 numbered seats (80 rows of 100) with 3,200 taken (40%), one performance.
Every virtual viewer loops `GET /api/events/{id}/availability` and `GET /api/events/{id}/inventory`
every 2 seconds (the polling of the seat map). The inventory response lists every taken seat (about 98 KB).

## Results

| | Before | After |
|---|---|---|
| **200 viewers, 60 s** (≈ 187 req/s) | | |
| availability p95 | 70.3 ms | 36.6 ms |
| inventory p95 | 143.1 ms | 138.8 ms |
| error rate | 0 % | 0 % |
| database transactions per request | 1.0 | 1.0 |
| database rows read per request | ≈ 3,600 | ≈ 116 |
| **1000 viewers, 60 s** (beyond capacity) | | |
| requests served | 17,956 (≈ 271 req/s) | 24,274 (≈ 377 req/s) |
| availability p95 | 2.74 s | 1.31 s |
| inventory p95 | 5.97 s | 4.66 s |
| error rate | 0 % | 0 % |
| database rows read per request | not recorded | ≈ 110 |

## Reading

- The finding was real: before the fix every call read all taken seats (≈ 3,600 rows per request, 41.7 M
  rows in 60 s at 200 viewers) and the service topped out near 270 req/s on this machine.
- After the fix the database reads about 30 times fewer rows. The transactions per request did not drop
  (the event and its prices are still read in each call; they are small).
- The throughput ceiling moved from ≈ 271 to ≈ 377 req/s and the availability latency halved, but the
  inventory route stays slow under overload: it builds and serializes a ≈ 98 KB body on each call, and on a
  single host that CPU work competes with k6. A further step, if the real traffic needs it, is to serve a
  compact encoding of the taken set or to push changes to the clients instead of polling (the queue already
  has a stream); it was not done because the database is no longer the bottleneck.
- Correctness does not depend on the cache: it only feeds what viewers see. Holding a seat is decided by the
  database claim, and the decisions inside `HoldService` read the database directly (tests in
  `AvailabilityTests`).

## How to run it again

```bash
docker compose up -d postgres redis
cd backend
# 1. Start the backend on its own database (the first seed run creates it) with the rate limits off
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5433/ticking_load TICKING_RATE_LIMIT_ENABLED=false \
  ./mvnw spring-boot:run "-Dspring-boot.run.profiles=local"
# 2. In another terminal, from the repository root: create the venue, the event and the taken seats
node tools/load/seed.mjs
# 3. Run k6 in Docker (no install) and print what it cost the database: [viewers] [duration]
sh tools/load/run.sh 200 60s
sh tools/load/run.sh 1000 60s
```

`seed.mjs` refuses to run against anything but localhost and never touches the `ticking` database. To compare
with the old code, check out the commit before `fix(reservations): cache the taken seats briefly…`.
