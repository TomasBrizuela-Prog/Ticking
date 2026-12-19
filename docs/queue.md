# Virtual queue and rate limiting

A performance on high demand can be sold through a virtual queue: buyers wait for a turn, and
only whoever has one can hold seats, create the order and pay.

## For buyers

1. **Waiting room** (before the sale opens). Everyone who joins gets a random place, decided at
   random among all of them: arriving or refreshing early gives no advantage.
2. **Line** (after the opening). Whoever joins later goes behind, first come, first served. The
   screen shows the position, the people ahead and an estimate.
3. **Turn.** Admission lasts the admission lifetime (15 minutes by default). The time left is
   shown while choosing seats and paying.
4. The turn ends when the purchase is paid, when it expires or when the buyer leaves.

One account has one place per performance, and joining needs a verified e-mail. Reloading or
disconnecting keeps the place for the grace period (5 minutes). When the performance sells out,
everyone waiting is told at once.

## Settings

Admins (every event) and producers (their own events) change them in **Filas virtuales**
(`/admin/queues`, `/producer/queues`), per performance:

| Setting | Default | Meaning |
|---------|---------|---------|
| Enabled | off | Whether buying needs a turn |
| Sale opens at | empty | Before it, buyers are in the waiting room |
| People per batch | 100 | How many are admitted each time |
| Seconds between batches | 10 | The pace of admission |
| Maximum buying at once | 500 | Admission waits while this many hold a turn |
| Minutes to buy | 15 | Lifetime of a turn |

The same screen shows the live figures: people waiting, admitted in the last minute, active
buyers and abandonment (places or turns given up or lost).

Application properties (`ticking.queue.*`):

| Property | Environment variable | Default |
|----------|----------------------|---------|
| `tick-interval` | | `1s` |
| `grace-period` | `TICKING_QUEUE_GRACE_PERIOD` | `5m` |
| `signing-secret` | `TICKING_QUEUE_SIGNING_SECRET` | the JWT secret |

## How it works

- Settings live in PostgreSQL, so the application knows which performances are queued even when
  Redis is down.
- The line, the presence of each buyer and the admissions live in Redis, under
  `queue:{<performanceId>}:*`. Joining, admitting and leaving are Lua scripts, so two requests or
  two instances cannot take the same slot.
- The line is one sorted set. Waiting room buyers get a random score below 1 and later buyers get
  1 plus a sequence number.
- A scheduled pacer runs every tick. For each queued performance whose interval passed, it
  admits up to a batch without exceeding the maximum, and sends every open stream what changed.
- A turn is a signed token bound to the user, the performance and the expiry. Buying sends it in
  the `X-Queue-Token` header; the backend also checks that Redis still holds that admission.
- The browser follows its state by server-sent events (`GET .../stream`) and falls back to
  polling.

### API

| Method and path | What it does |
|-----------------|--------------|
| `GET /api/queues` | Public: the performances sold through a queue |
| `POST /api/queue/{eventId}/{performanceId}` | Join; repeating it answers with the same place |
| `GET /api/queue/{eventId}/{performanceId}` | The current state |
| `GET /api/queue/{eventId}/{performanceId}/stream` | The state as server-sent events |
| `DELETE /api/queue/{eventId}/{performanceId}` | Give up the place or the turn |
| `GET /api/queue-settings` | Settings and figures |
| `PUT /api/queue-settings/{eventId}/{performanceId}` | Change the settings |

Without a valid turn, holding, ordering and paying answer `403` with `code: QUEUE_REQUIRED`.

## Failure modes

| What fails | Queued performances | The rest |
|------------|---------------------|----------|
| Redis down | **Closed**: `503 QUEUE_UNAVAILABLE`, nobody buys | Keep selling; holds fall back to the database |
| Redis restarted empty | The line and the turns are lost: buyers join again | Unaffected |
| Backend restarted | The line stays in Redis; streams reconnect | Unaffected |

A queued performance fails closed because letting everyone in is exactly what the queue exists to
prevent. An admin can switch the queue off while Redis is down to sell without it. The queue
never decides a sale: seats are still decided by PostgreSQL.

## Rate limiting

Buckets live in Redis (Bucket4j), so every instance shares them. A request over a limit answers
`429` with `Retry-After` and an RFC 7807 body with `code: RATE_LIMITED`; the site tells the buyer
how long to wait.

| Rule | Per IP | Per account | Window |
|------|--------|-------------|--------|
| Login | 30 | 10 (by e-mail) | 1 minute |
| Register | 20 | | 1 hour |
| Password reset request | 20 | 3 (by e-mail) | 1 hour |
| Verification e-mail resend | 20 | 3 | 10 minutes |
| Hold creation | 300 | 40 | 1 minute |
| Order creation | 100 | 10 | 1 minute |
| Payment creation | 100 | 10 | 1 minute |
| Ticket transfer | 60 | 10 | 1 hour |

Change them under `ticking.rate-limit.rules` in `application.yml`, or switch the limits off with
`TICKING_RATE_LIMIT_ENABLED=false`.

- Rate limits **fail open**: if Redis is down they are not applied.
- The login limit by e-mail means someone who knows an address can keep it locked for a minute at
  a time. It is the price of slowing password guessing down.
- The IP is the address of the connection. Behind a reverse proxy, set
  `server.forward-headers-strategy` so it is the buyer's.

## Try it locally

1. Start the services, the backend with the `local` profile and the frontend (see the README).
2. As an admin, open **Filas virtuales**, pick a performance, set the opening a few minutes
   ahead, a batch of 1, 20 seconds between batches, and save.
3. Join from two browsers with different accounts: both stay in the waiting room.
4. Fill the line with test users, using the ids in the address of the queue page:

   ```bash
   node tools/queue-flood/flood.mjs <eventId> <performanceId> 500 300
   ```

5. At the opening the order is drawn, and the admin screen shows the figures moving.
6. To see the fail-closed rule, run `docker compose stop redis`, then `docker compose start redis`.

The script creates users `flood-<n>@flood.invalid`, which cannot log in, in the local database. Set
`TICKING_FLOOD_DATABASE` if the backend uses one other than `ticking`.

## Screenshots

| Waiting room | In line |
|--------------|---------|
| ![Waiting room](screenshots/queue/waiting-room.png) | ![Place in the line](screenshots/queue/line.png) |

| Admitted, choosing seats | Admin figures |
|--------------------------|---------------|
| ![Seat selection with the time left](screenshots/queue/admitted-seats.png) | ![Queue settings and figures](screenshots/queue/admin-metrics.png) |
