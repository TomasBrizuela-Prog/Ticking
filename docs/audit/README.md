# TICKING independent audit — December 2026

Review only: no production code changed. Findings: [findings.md](findings.md). Reproductions: `backend/src/test/java/com/ticking/audit/`
(skipped with the finding id). Endpoint list: `node tools/audit/endpoints.mjs`.

## Executive summary

The code base is in better shape than its speed of construction suggests: the money and seat rules that CLAUDE.md calls non-negotiable
hold up under reading and under the existing tests (database constraints for seats, idempotency keys, webhook re-fetch with signature
check, row locks around every order change, no cross-module imports of `domain`/`infrastructure`). No Critical finding was found. Four
High findings remain: two are confirmed by a reproduction (a duplicate approved payment is ignored without a refund; two parallel refreshes
sign the user out) and two are suspected (a seller disconnecting strands pending refunds; the public seat availability endpoints read all
taken seats on each call). The weak spots are operational rather than logical: no leader election for scheduled jobs, one small scheduling pool
shared with the queue pacer, shared signing secrets, unthrottled provider-calling endpoints, and adapters with little or no test coverage
(Mercado Pago, S3, venues storage). Counts: 0 Critical, 4 High, 9 Medium, 11 Low (24 total; 5 confirmed, 19 suspected).

**Status after Fix PR 1:** AUD-001, 004, 005, 006, 012 and 015 are fixed, each with a test. Three findings were added by its review of the money paths (AUD-025 Medium, AUD-026 and AUD-027 Low). Open: 1 High (AUD-002), 9 Medium, 11 Low. The orders and payments modules stay amber until the remaining Medium findings are fixed.

**Status after Fix PR 2:** AUD-002, 008, 009, 020 and 025 are fixed (load numbers in [load.md](load.md)). No High finding is open; the Medium and Low ones remain in findings.md.

## Scorecard

| Module | Rating | Why |
|---|---|---|
| auth | Amber | Solid token, cookie, reset and verification design; AUD-006 (parallel refresh), AUD-007 (roles only in JWT), AUD-019 |
| catalog | Green | Flyer upload is decoded and re-encoded with size, pixel and format limits, hashed names, path check; adapters untested (AUD-013) |
| venues | Green | Generator well tested; storage adapter has 0 % coverage |
| reservations | Amber | Seats guarded by DB constraints and advisory locks; AUD-002 on public reads |
| orders | Red | AUD-005 (money taken, no refund), AUD-004, AUD-014; state changes themselves are correctly locked |
| payments | Red | AUD-001 (stranded money), AUD-012, AUD-015; webhook signature and re-fetch are correct |
| ticketing | Amber | Atomic door use and unique seat index; AUD-017, AUD-018 |
| notifications | Green | Outbox with retry, no PII in logs found; infrastructure 63 % coverage |
| queue | Amber | Not deeply reviewed (see "Not reviewed"); shares the 4-thread pool (AUD-009) |
| admin | Green | Every route has an explicit permission; audit log reviewed superficially |
| shared | Amber | Error handler returns no internals; AUD-003, AUD-009, AUD-011, AUD-020 |
| Flyway schema | Amber | Good unique and partial indexes; no amount CHECK constraints (AUD-010) |
| frontend (money/auth/holds) | Green | Access token only in memory, shared refresh, pay guarded by state, server-computed totals; AUD-016, AUD-021 |

## Top 10 findings

1. AUD-005 High, confirmed: duplicate approved payment ignored, no refund.
2. AUD-006 High, confirmed: parallel refresh revokes the whole session.
3. AUD-001 High, suspected: seller disconnect strands refunds and verification.
4. AUD-002 High, suspected: public availability reads all taken seats per request.
5. AUD-003 Medium: scheduled jobs on every instance.
6. AUD-004 Medium: webhook dedupe recorded for ignored payments.
7. AUD-008 Medium: unthrottled resend and verification, free-text buyer e-mail.
8. AUD-007 Medium: roles only in the 15-minute token, no disabled flag.
9. AUD-011 Medium: shared secrets, no rotation.
10. AUD-013 Medium, confirmed: infrastructure adapters with 0–63 % coverage.

## Test run baseline

| Suite | Result | Time |
|---|---|---|
| Backend `./mvnw verify` (with JaCoCo) | 193 tests, 0 failures, 0 skipped (plus 2 skipped audit reproductions afterwards) | 3 min 44 s |
| Frontend `npm test -- --watch=false` | 39 files, 163 tests passed | 5.4 s of tests, 17 s wall |
| `npm audit` | 7 moderate (dev tooling, `minimatch`) | — |

Slowest backend classes: AccountSecurityTests 30.8 s, QueueTests 26.8 s, QueueRushTests 17.4 s, MarketplaceTests 15.8 s, PurchaseTests 15.2 s
(each boots a Spring context against Testcontainers). One order-dependent test failed in CI (AUD-024); fixed in this PR.

### Coverage baseline (JaCoCo, instruction / branch, report only, no threshold)

Total 88.0 % / 71.6 %.

| Package | Instr. | Branch | Package | Instr. | Branch |
|---|---|---|---|---|---|
| admin.api | 88 | 50 | payments.api | 92 | 64 |
| auth.api | 93 | 100 | payments.domain | 89 | 59 |
| auth.domain | 93 | 77 | payments.infrastructure | 45 | 49 |
| auth.infrastructure | 63 | 46 | queue.api | 86 | 50 |
| catalog.api | 94 | 86 | queue.domain | 91 | 79 |
| catalog.domain | 91 | 80 | reservations.api | 98 | 75 |
| catalog.infrastructure | 13 | 5 | reservations.domain | 98 | 86 |
| notifications.domain | 95 | 88 | shared.infrastructure | 90 | 71 |
| notifications.infrastructure | 63 | 50 | ticketing.api | 96 | 84 |
| orders.api | 94 | 86 | ticketing.domain | 92 | 74 |
| orders.domain | 96 | 76 | venues.api | 94 | 65 |
| venues.domain | 96 | 91 | venues.infrastructure | 0 | 0 |

Critical rules with a test: seat uniqueness and hold races (PurchaseTests), payment webhook/reconciliation race, late approval refund, signature
refusal (PaymentTests), refresh reuse (AuthFlowTests), rate limits (RateLimitTests). Rules with no test: second payment for one order (AUD-005),
parallel refresh (AUD-006), seller disconnect with open orders (AUD-001), two instances running a job, amount CHECK constraints.

## State machines as implemented

### Order
```mermaid
stateDiagram-v2
    [*] --> PENDING: create from hold
    PENDING --> PAYMENT_PENDING: markPaymentStarted
    PAYMENT_PENDING --> PAYMENT_PENDING: markAwaiting (provider pending)
    PAYMENT_PENDING --> PAID: approved
    PAYMENT_PENDING --> REJECTED: rejected / cancelled / abandoned
    PAYMENT_PENDING --> REFUND_PENDING: approved after hold lost
    PAID --> REFUND_PENDING: admin refund / cancellation
    PAID --> REFUNDED: provider refund event
    REFUND_PENDING --> REFUNDED: refund settled
    REJECTED --> [*]
    REFUNDED --> [*]
```
Illegal or unhandled cases the code allows: a second approved payment is dropped silently (AUD-005); a partially refunded payment keeps the order PAID
(AUD-015); the status column has a CHECK on values but no rule on transitions, they exist only in `OrderStore`/`OrderPayments` under row lock.

### Hold
```mermaid
stateDiagram-v2
    [*] --> ACTIVE: create (unique per user+performance while active)
    ACTIVE --> RELEASED: user release / expiry job
    ACTIVE --> SOLD: order paid
    RELEASED --> [*]
    SOLD --> [*]
```
`in_payment` flag stops expiry while a payment is open. Seats are in `seat_claims` with a primary key on `(performance_id, seat_id)`.

### Payment (provider status mapped by the gateway)
```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> APPROVED
    PENDING --> REJECTED
    PENDING --> CANCELLED
    APPROVED --> REFUNDED
```
Older statuses arriving late change nothing (test `anOlderStatusArrivingLateChangesNothing`).

### Ticket and Transfer
```mermaid
stateDiagram-v2
    [*] --> VALID: order paid
    VALID --> USED: door validation (atomic update)
    VALID --> VOIDED: refund / cancellation
    USED --> VOIDED: provider refund or chargeback (admin refund refuses used tickets)
    VALID --> VALID: transfer completes (owner changes)
```
```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> COMPLETED
    PENDING --> CANCELLED
```
Transfers complete without recipient consent (AUD-018). A transfer racing a door scan reports "used" instead of "invalid" (wrong message only).

### Performance and Event
Performance and event publication states were read only through the catalog code paths used by sales and rescheduling; no illegal transition
that affects money was found, but this diagram was not drawn from a full read of `EventOperations` (see below).

## Endpoint security matrix

Generated by `node tools/audit/endpoints.mjs` from the controllers and `SecurityConfig`. "public" = `permitAll`; "token" = any valid access token,
then the method rule. Ownership checks use `@ownership.*` expressions or the `UserScope`; they were read for orders, holds, tickets, transfers,
producer events and door, not exercised against every route.

| Method | Path | Access | Method security | Rate limit | Controller |
|---|---|---|---|---|---|
| GET | `/api/admin/audit` | token | `hasAuthority('audit:read')` |  | com/ticking/admin/api/AuditController.java |
| GET | `/api/admin/home/featured` | token | `hasAuthority('home:curate')` |  | com/ticking/catalog/api/HomeCurationController.java |
| PUT | `/api/admin/home/featured` | token | `hasAuthority('home:curate')` |  | com/ticking/catalog/api/HomeCurationController.java |
| GET | `/api/admin/orders` | token | `hasAuthority('report:read:all')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| POST | `/api/admin/orders/{id}/refund` | token | `hasAuthority('order:refund')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| GET | `/api/admin/organizations` | token | `hasAuthority('user:manage')` |  | com/ticking/auth/api/AdminOrganizationController.java |
| PUT | `/api/admin/organizations/{id}` | token | `hasAuthority('user:manage')` |  | com/ticking/auth/api/AdminOrganizationController.java |
| PUT | `/api/admin/organizations/{id}/members` | token | `hasAuthority('user:manage')` |  | com/ticking/auth/api/AdminOrganizationController.java |
| DELETE | `/api/admin/organizations/{id}/members/{userId}` | token | `hasAuthority('user:manage')` |  | com/ticking/auth/api/AdminOrganizationController.java |
| GET | `/api/admin/sales` | token | `hasAuthority('report:read:all')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| GET | `/api/admin/users` | token | `hasAuthority('user:manage')` |  | com/ticking/auth/api/AdminUserController.java |
| PATCH | `/api/admin/users/{id}` | token | `hasAuthority('role:assign')` |  | com/ticking/auth/api/AdminUserController.java |
| PUT | `/api/admin/venues/{id}` | token | `hasAuthority('venue:manage')` |  | com/ticking/venues/api/VenueController.java |
| POST | `/api/auth/login` | public | — | login | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/logout` | public | — |  | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/password-reset` | public | — | password-reset | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/password-reset/confirm` | public | — |  | com/ticking/auth/api/AuthController.java |
| GET | `/api/auth/providers` | public | — |  | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/refresh` | public | — |  | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/register` | public | — | register | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/verification/confirm` | public | — |  | com/ticking/auth/api/AuthController.java |
| POST | `/api/auth/verification/resend` | token | `hasAuthority('account:manage:own')` | verification-resend | com/ticking/auth/api/AuthController.java |
| GET | `/api/events` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/{eventId}/availability` | public | — |  | com/ticking/reservations/api/InventoryController.java |
| GET | `/api/events/{eventId}/inventory` | public | — |  | com/ticking/reservations/api/InventoryController.java |
| GET | `/api/events/{id}` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/categories` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/featured` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/most-searched` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/movies` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/events/this-week` | public | — |  | com/ticking/catalog/api/PublicEventController.java |
| GET | `/api/files/flyers/{name}` | public | — |  | com/ticking/catalog/api/FlyerController.java |
| GET | `/api/health` | public | — |  | com/ticking/shared/api/HealthController.java |
| POST | `/api/holds` | token | `hasAuthority('order:create')` | hold | com/ticking/reservations/api/HoldController.java |
| DELETE | `/api/holds/{id}` | token | `hasAuthority('order:create')` |  | com/ticking/reservations/api/HoldController.java |
| GET | `/api/holds/active` | token | `hasAuthority('order:create')` |  | com/ticking/reservations/api/HoldController.java |
| GET | `/api/me` | token | `hasAuthority('account:manage:own')` |  | com/ticking/auth/api/MeController.java |
| POST | `/api/orders` | token | `hasAuthority('order:create')` | order | com/ticking/orders/api/OrderController.java |
| GET | `/api/orders/{id}` | token | `hasAuthority('order:create')` |  | com/ticking/orders/api/OrderController.java |
| POST | `/api/orders/{id}/payment` | token | `hasAuthority('order:create')` | payment | com/ticking/orders/api/OrderController.java |
| POST | `/api/orders/{id}/refund-request` | token | `hasAuthority('order:create')` |  | com/ticking/orders/api/OrderController.java |
| POST | `/api/orders/{id}/resend` | token | `hasAuthority('order:create')` |  | com/ticking/orders/api/OrderController.java |
| POST | `/api/orders/{id}/verification` | token | `hasAuthority('order:create')` |  | com/ticking/orders/api/OrderController.java |
| GET | `/api/orders/mine` | token | `hasAuthority('order:create')` |  | com/ticking/orders/api/OrderController.java |
| GET | `/api/payments/config` | token | — |  | com/ticking/payments/api/PaymentsController.java |
| POST | `/api/payments/webhooks/mercadopago` | public | — |  | com/ticking/payments/api/MercadoPagoWebhookController.java |
| GET | `/api/producer/events` | token | `hasAuthority('event:update:own')` |  | com/ticking/catalog/api/ProducerEventController.java |
| GET | `/api/producer/events/{eventId}/impact` | token | `hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #eventId)` |  | com/ticking/orders/api/BackofficeOrderController.java |
| GET | `/api/producer/events/{id}` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/ProducerEventController.java |
| PATCH | `/api/producer/events/{id}` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/ProducerEventController.java |
| PUT | `/api/producer/events/{id}` | token | `hasAuthority('event:create') and hasAuthority('event:update:own')` |  | com/ticking/catalog/api/ProducerEventController.java |
| POST | `/api/producer/events/{id}/cancellation` | token | `hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/ProducerEventController.java |
| GET | `/api/producer/events/{id}/locks` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/ProducerEventController.java |
| POST | `/api/producer/events/{id}/performances/{performanceId}/reschedule` | token | `hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/ProducerEventController.java |
| GET | `/api/producer/events/{id}/staff` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/EventStaffController.java |
| PUT | `/api/producer/events/{id}/staff` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/EventStaffController.java |
| DELETE | `/api/producer/events/{id}/staff/{userId}` | token | `hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)` |  | com/ticking/catalog/api/EventStaffController.java |
| POST | `/api/producer/flyers` | token | `hasAuthority('event:create')` |  | com/ticking/catalog/api/FlyerController.java |
| GET | `/api/producer/orders` | token | `hasAuthority('order:read:own')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| POST | `/api/producer/orders/{id}/resend` | token | `hasAuthority('order:resend:own')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| POST | `/api/producer/payments/callback` | token | `hasAuthority('payment:connect:own')` |  | com/ticking/payments/api/SellerController.java |
| GET | `/api/producer/payments/sellers` | token | `hasAuthority('payment:connect:own')` |  | com/ticking/payments/api/SellerController.java |
| DELETE | `/api/producer/payments/sellers/{organizationId}` | token | `hasAuthority('payment:connect:own')` |  | com/ticking/payments/api/SellerController.java |
| POST | `/api/producer/payments/sellers/{organizationId}/authorization` | token | `hasAuthority('payment:connect:own')` |  | com/ticking/payments/api/SellerController.java |
| GET | `/api/producer/sales` | token | `hasAuthority('report:read:own')` |  | com/ticking/orders/api/BackofficeOrderController.java |
| GET | `/api/queue-settings` | token | `hasAuthority('performance:manage:own')` |  | com/ticking/queue/api/QueueManagementController.java |
| PUT | `/api/queue-settings/{eventId}/{performanceId}` | token | `hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #eventId)` |  | com/ticking/queue/api/QueueManagementController.java |
| DELETE | `/api/queue/{eventId}/{performanceId}` | token | `hasAuthority('order:create')` |  | com/ticking/queue/api/QueueController.java |
| GET | `/api/queue/{eventId}/{performanceId}` | token | `hasAuthority('order:create')` |  | com/ticking/queue/api/QueueController.java |
| POST | `/api/queue/{eventId}/{performanceId}` | token | `hasAuthority('order:create')` |  | com/ticking/queue/api/QueueController.java |
| GET | `/api/queue/{eventId}/{performanceId}/stream` | token | `hasAuthority('order:create')` |  | com/ticking/queue/api/QueueController.java |
| GET | `/api/queues` | public | — |  | com/ticking/queue/api/QueueCatalogController.java |
| GET | `/api/staff/events` | token | `hasAuthority('ticket:validate')` |  | com/ticking/catalog/api/StaffEventController.java |
| GET | `/api/staff/events/{eventId}` | token | `hasAuthority('ticket:validate') and @ownership.canValidateEvent(authentication, #eventId)` |  | com/ticking/catalog/api/StaffEventController.java |
| POST | `/api/staff/events/{eventId}/validations` | token | `hasAuthority('ticket:validate') and @ownership.canValidateEvent(authentication, #eventId)` |  | com/ticking/ticketing/api/DoorController.java |
| DELETE | `/api/tickets/{id}/transfer` | token | `hasAuthority('ticket:read:own')` |  | com/ticking/ticketing/api/TicketController.java |
| POST | `/api/tickets/{id}/transfer` | token | `hasAuthority('ticket:read:own')` | transfer | com/ticking/ticketing/api/TicketController.java |
| GET | `/api/tickets/mine` | token | `hasAuthority('ticket:read:own')` |  | com/ticking/ticketing/api/TicketController.java |
| GET | `/api/venues` | public | — |  | com/ticking/venues/api/VenueController.java |
| GET | `/api/venues/{id}` | public | — |  | com/ticking/venues/api/VenueController.java |

URL rules in SecurityConfig:

- `.requestMatchers(HttpMethod.GET, "/api/health", "/actuator/health", "/actuator/health/**")`
- `.permitAll()`
- `.permitAll()`
- `.requestMatchers(HttpMethod.GET, "/api/queues")`
- `.permitAll()`
- `.requestMatchers(HttpMethod.GET, "/api/auth/providers")`
- `.permitAll()`
- `.requestMatchers(HttpMethod.GET, "/api/events", "/api/events/*", "/api/events/*/inventory", "/api/events/*/availability", "/api/venues", "/api/venues/*", "/api/files/**")`
- `.permitAll()`
- `.requestMatchers(`
- `.permitAll()`
- `.requestMatchers(HttpMethod.POST, "/api/payments/webhooks/mercadopago")`
- `.permitAll()`
- `.requestMatchers("/error")`
- `.permitAll()`
- `.requestMatchers("/api/**")`
- `.authenticated()`
- `.anyRequest()`

## Not reviewed

- Backend dependency vulnerabilities (OWASP dependency-check needs the NVD database; not run).
- Live database schema (constraints and indexes were read from the migrations, not from a migrated instance) and query plans.
- Queue internals (Lua scripts, admission tokens), `EventOperations`/`EventEditor` internals, venues editor, `JdbcAuditLog`, `AccountService`,
  Google sign-in state handling, `HttpMarketplaceOAuth`, `S3FileStorage`.
- Performance of any endpoint under load; Redis-down and S3-down behavior at runtime; a crash in the middle of a purchase or refund batch (read, not killed).
- Time-zone handling of "this week" and sale opening against Argentina local time.
- Frontend outside money, auth and holds; accessibility and UI rules.
- Mercado Pago real sandbox behavior (only the fake and simulated gateways were run).

## Module boundaries

Scan: no module imports another module's `domain` or `infrastructure` package (grep of every `import com.ticking.<other>.(domain|infrastructure)`).
Proposed rules, which the current code should pass (to be added in a fix PR, not now): ArchUnit `slices().matching("com.ticking.(*)..").should().notDependOnEachOther()`
restricted to `..domain..` and `..infrastructure..`; `shared` must not depend on any module; no cycles between module `api` packages; `domain` must not depend on `infrastructure`.
Spring Modulith `ApplicationModules.of(TickingApplication.class).verify()` is the alternative and would also flag events and table access.

## Fix plan

1. **Fix PR 1 — money and sessions: DONE.** AUD-005, AUD-004, AUD-006, AUD-001, AUD-012 and AUD-015 (moved here from PRs 3 and 4). The two audit reproductions became regular tests. New findings from its review: AUD-025 (moved to PR 2), AUD-026 and AUD-027 (PR 3).
2. **Fix PR 2 — load and abuse: DONE.** AUD-025 (cancellation sweep), AUD-002 cache and rate limit public reads, AUD-008 rate limits and e-mail checks, AUD-009 separate pool, AUD-020 forwarded headers, graceful shutdown, body limit.
3. **Fix PR 3 — multi-instance and secrets (M):** AUD-003 ShedLock, AUD-011 distinct keys with key ids, AUD-007 disabled flag and token version, AUD-026 renewal outside the transaction, AUD-027 session cookie attributes.
4. **Fix PR 4 — schema and small rules (S):** AUD-010 CHECK constraints, AUD-014 fee rule, AUD-017 to AUD-019, AUD-022 to AUD-024, AUD-016 server time, AUD-021 dependency update.
5. **Fix PR 5 — tests and guardrails (M):** isolate test data per class (a shared database is the root cause of AUD-024: global endpoints such as the ranking see the data of every earlier class), AUD-013 adapter tests, ArchUnit/Modulith rules, JaCoCo threshold once the baseline is raised.

Feature freeze lifted: no Critical or High finding is open (Fix PR 1 and Fix PR 2 are done).
