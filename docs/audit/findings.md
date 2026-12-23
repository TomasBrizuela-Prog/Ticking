# Audit findings (2026-12)

Status meaning: **confirmed** = a test or a run proves it (reproduction under
`backend/src/test/java/com/ticking/audit/`, skipped with the finding id); **suspected** = found by reading
the code, not yet proven. Paths are relative to `backend/src/main/java/com/ticking/` unless stated.
Severity: Critical = wrong money, tickets or a security breach; High = happens in normal use and corrupts
data or blocks sales; Medium; Low. No Critical finding was found; the two High findings marked "confirmed"
were reproduced.

## High

### AUD-001 — payments — Disconnecting (or breaking) a seller's Mercado Pago account strands money
- **Severity / status:** High / suspected → **fixed in Fix PR 1** (reproduced: disconnecting with a payment in process, a pending refund or a queued refund was allowed). The second half (a broken connection loses its token) is **not reproducible**: `SellerConnections.accessToken` already returns the token of a BROKEN connection and only `canSell` blocks new sales.
- **Tests:** `MarketplaceTests.disconnectingIsRefusedWhileAPaymentIsInProcessAndAllowedOnceItIsSettled`, `disconnectingIsRefusedWhileARefundIsPending`, `disconnectingIsRefusedWhileAQueuedRefundIsNotDone`, `aBrokenConnectionKeepsItsTokenForExistingOrdersButStopsNewSales` (regression), `PaymentTests.anOrderWaitingTooLongForItsPaymentIsFlaggedOnceInTheAuditLog`, `aRefundWaitingTooLongIsFlagged`, `aQueuedRefundWaitingTooLongIsFlagged`; frontend `seller-accounts.spec.ts`.
- **Evidence (before the fix):** `payments/domain/SellerConnections.java:122` (`disconnect` deletes the connection);
  `payments/infrastructure/MercadoPagoPaymentGateway.java:102,121` (`tokenOf(sellerId)` throws when there is no connection).
- **Scenario:** an organization has orders in `PAYMENT_PENDING` or `REFUND_PENDING`, then disconnects its account
  (or the token refresh fails until the connection is marked broken). Webhook verification, reconciliation and
  refunds for those orders need the seller token and fail on every retry.
- **Impact:** buyers charged with no ticket, or refunds that never complete, with nothing that surfaces it.
- **Fix:** block disconnecting while the organization has open orders/refunds; keep the last token readable for
  settlement; alert on orders stuck in pending states.
- **Effort:** M

### AUD-002 — reservations — Public seat availability reads every taken seat on each request
- **Severity / status:** High / reproduced as a capacity ceiling (see [load.md](load.md)) → **fixed in Fix PR 2**. Tests: `AvailabilityTests` (`takenSeatsAreKeptUntilThisInstanceChangesThem`, `releasingAHoldIsSeenAtOnce`, `aStaleCacheNeverLetsASeatBeHeldTwice`, `anExpiredClaimNeverBlocksANewHoldEvenBeforeTheJobRuns`, `anExpiredHoldOfTheSameBuyerNeverBlocksTheirNewOne`, `anExpiredStandingPlaceIsTakenAgainBeforeTheJobRuns`, `theJobReleasesExpiredHoldsAndTheirSeats`, `theLayoutOfAVenueIsCachedAndRevalidatedWithAnEtag`), `RateLimitTests.thePublicAvailabilityRoutesAreLimitedByAddress`. Measured: rows read per request ≈ 3,600 → ≈ 116, ceiling ≈ 271 → ≈ 377 req/s, availability p95 at 1000 viewers 2.74 s → 1.31 s.
- **Evidence:** `reservations/domain/HoldService.java:163,182,269` (`holds.takenSeatIds`);
  `reservations/api/InventoryController.java:39`; both `GET /api/events/{id}/inventory|availability` are public.
- **Scenario:** an on-sale of a large venue with thousands of viewers polling the seat map; each call loads all
  taken ids from PostgreSQL, uncached. `releaseExpired(performanceId)` also runs inside each hold creation.
- **Impact:** the database becomes the bottleneck exactly when a sale opens (the queue protects holds, not these reads).
- **Fix:** short server-side cache (1–2 s) or a Redis-backed taken-set; rate limit the public routes; run
  `releaseExpired` from a job.
- **Effort:** M

### AUD-005 — orders — A second approved payment for the same order is ignored, so the buyer is charged twice with no refund
- **Severity / status:** High / confirmed → **fixed in Fix PR 1**. Tests: `PaymentTests.aSecondApprovedPaymentForAPaidOrderIsRefundedAndTheOrderStaysPaid`, `anApprovedPaymentOfAnotherAmountIsRefundedAndTheOrderKeepsWaiting`, `anOverpaymentWhoseRefundFailsIsRetriedByTheQueueWithoutRefundingTwice` (the reproduction moved out of `audit/`).
- **Evidence:** `orders/domain/OrderPayments.java:161-179` (`matches` returns false and only logs
  "Ignored a second payment" / amount mismatch). `refund_tasks` has `order_id` as primary key, so one order cannot
  even queue two refunds.
- **Scenario:** the provider reports a second approved payment (different id, same amount) for an order that already
  has one. Test result: 0 refund tasks, expected 1.
- **Impact:** money taken without a ticket and without a refund. The Mercado Pago idempotency key (the order id)
  makes it unlikely, which is why it is High and not Critical.
- **Fix:** treat a mismatching approved payment as an overpayment: record it and queue a refund keyed by payment id
  (`refund_tasks` keyed by payment, not by order); same for an amount mismatch.
- **Effort:** M

### AUD-006 — auth — Two parallel refreshes with the same cookie log the user out
- **Severity / status:** High / confirmed → **fixed in Fix PR 1**. Tests: `AuthFlowTests.twoParallelRefreshesWithTheSameCookieDoNotEndTheSession`, `reusingARefreshTokenARightAwayGivesANewTokenOfTheSameSession`, `aTokenOfASessionSignedOutAMomentAgoIsNotGivenANewOne`, `reusingARefreshTokenAfterTheGraceWindowRevokesTheWholeFamily` (the old theft test, now aged past the window).
- **Evidence:** `auth/domain/RefreshTokenService.java:47` (`rotate`): reuse of a rotated token revokes the whole family.
  The frontend shares one in-flight refresh per tab (`frontend/src/app/core/auth/auth.service.ts:96-102`), but two tabs share the cookie.
- **Scenario:** two tabs (or a tab and a service worker) refresh at the same moment with the same cookie. Test: not both calls return 200.
- **Impact:** a buyer is signed out in the middle of a purchase.
- **Fix:** a short reuse grace window (for example 10 s) that returns the same successor instead of revoking; keep family revocation for late reuse.
- **Effort:** S

## Medium

### AUD-003 — shared — Scheduled jobs have no leader election
- **Status:** suspected. **Evidence:** `@Scheduled` in `orders/domain/PaymentReconciliation.java:42`, `RefundQueue.java:30`,
  `payments/domain/SellerConnections.java:140`, `queue/domain/QueuePacer.java:25`, `ticketing/domain/TicketTransfers.java:59`,
  `notifications/domain/EmailDispatcher.java:43`.
- **Scenario:** two instances run every job at once. Refunds are protected by `skip locked` and the provider idempotency key
  `refund-<paymentId>`; the pacer, mail dispatch and transfer claims need to be checked for double work.
- **Fix:** ShedLock (or a PostgreSQL advisory lock) per job. **Effort:** S

### AUD-004 — payments — The webhook dedupe row is written even if the payment was ignored
- **Status:** suspected → **fixed in Fix PR 1**. Test: `PaymentTests.aNotificationIgnoredBecauseItsOrderIsUnknownIsProcessedAgainWhenItIsSentAgain` (red against the old code, checked by reverting the fix). **Evidence (before):** `payments/domain/PaymentNotifications.java:27` (`handle`); `payment_notifications (payment_id, status)` primary key.
- **Scenario:** a notification arrives before the order can match (or is ignored by `matches`); the retry with the same status is dropped as a duplicate.
- **Fix:** record the dedupe row only after `apply` actually handled the payment. **Effort:** S

### AUD-007 — auth — Roles live only in the 15-minute access token and users cannot be disabled
- **Status:** suspected. **Evidence:** `auth/infrastructure/TokenConfig` (reads the `roles` claim), `access-token-ttl: 15m`.
- **Scenario:** an admin removes a staff role or wants to ban a user; the access token keeps working up to 15 minutes, there is no disabled flag.
- **Fix:** a `disabled` flag checked in the refresh and a token version, or shorter TTL for privileged roles. **Effort:** M

### AUD-008 — orders — E-mail and provider calls can be abused: resend and verification are not rate limited
- **Status:** suspected → **fixed in Fix PR 2**. Tests: `RateLimitTests.checkingResendingAndRequestingARefundAreLimitedByAccount`, `PaymentTests.theTicketsGoToTheEmailOfTheAccountAndAnotherAddressIsRefused`, `theEmailCanBeLeftOutAndTheAccountOneIsUsed` (the buyer e-mail of a payment is now the verified e-mail of the account; the checkout field is read-only). **Evidence (before):** `orders/api/OrderController.java:80` (`/verification` calls the provider API), `:99` (`/resend`);
  `buyerEmail` of a payment is free text, not tied to the account.
- **Impact:** e-mail bombing of a third party; amplification of Mercado Pago API calls.
- **Fix:** `@RateLimited` on both and on refund-request; validate the e-mail against the account or require verification. **Effort:** S

### AUD-009 — shared — One scheduling pool of 4 threads serves every job; a slow provider stalls the queue pacer
- **Status:** suspected → **fixed in Fix PR 2**. Tests: `SchedulingTests.theQueuePacerAndTheProviderJobsRunOnTheirOwnSchedulers`, `aProviderJobThatNeverAnswersDoesNotDelayThePacer`. **Evidence (before):** `application.yml` `spring.task.scheduling` (pool 4); Mercado Pago SDK timeouts 5 s connect / 20 s read.
- **Fix:** separate pool for provider-bound jobs; keep the pacer on its own thread. **Effort:** S

### AUD-010 — database — No CHECK constraints on amounts; `refund_reason VARCHAR(10)`
- **Status:** suspected (read from migrations, not from a live schema). **Evidence:** `db/migration/V13__payments.sql:16`; orders/holds amount columns have no `>= 0` or `service_fee <= total` checks.
- **Fix:** a migration adding CHECK constraints (amounts non-negative, fee not above total, known refund reasons). **Effort:** S

### AUD-011 — shared — One secret is reused for several purposes and cannot be rotated
- **Status:** suspected. **Evidence:** `application.yml:65,83` (queue and ticket signing secrets default to the JWT secret); `SecretCipher` key also signs the Mercado Pago OAuth state.
- **Fix:** distinct required secrets per purpose and a key id in tokens/ciphertext so keys can rotate. **Effort:** M

### AUD-012 — payments — The webhook `seller` query parameter is not covered by the signature
- **Status:** suspected → **fixed in Fix PR 1** (the `seller` query parameter is no longer read). Test: `PaymentTests.aForgedSellerInTheNotificationChangesNothing`. **Evidence (before):** the signature covers `data.id` and `x-request-id`; `seller` is read from the query string.
- **Impact:** low today because the payment is always re-fetched, but a replay can make the system query another seller's account.
- **Fix:** derive the seller from the stored order, not from the request. **Effort:** S

### AUD-013 — tests — Large parts of the infrastructure code have no test
- **Status:** confirmed by JaCoCo. `catalog.infrastructure` 13 %, `venues.infrastructure` 0 %, `payments.infrastructure` 45 %,
  `auth.infrastructure` 63 %, `notifications.infrastructure` 63 % (instruction coverage). The real Mercado Pago and S3 adapters are barely exercised.
- **Fix:** adapter tests with a stubbed HTTP server and MinIO via Testcontainers. **Effort:** M

## Low

### AUD-014 — orders — Service fee is rounded to whole pesos
`orders/domain/OrderService.java:172` `serviceFeeIncludedIn` = `round(total / 11.0 / 100) * 100`. Consistent in reports (the stored fee is summed), but it differs from an exact cent calculation by up to 50 cents of a peso and is sent as `application_fee`. Suspected. Fix: decide and document the rounding rule, test the boundary values. **Effort:** S

### AUD-015 — payments — Partial refunds and null amounts
`MercadoPagoPaymentGateway.status` leaves a partially refunded payment as "approved", so the order stays PAID; `toPayment` can throw on a null `transaction_amount`. Suspected → **fixed in Fix PR 1**: a new gateway status `PARTIALLY_REFUNDED` records `orders.refunded_amount` and an audit entry (the order stays PAID on purpose, see the PR notes); a null amount counts as not decided. Tests: `MercadoPagoPaymentGatewayTest.aPartlyRefundedPaymentIsNotReportedAsPlainApproved`, `aPaymentWithoutAmountIsNotDecidedYetInsteadOfFailing`, `PaymentTests.aPartialRefundDoneAtTheProviderIsRecordedAndTheTicketsStay`. **Effort:** S

### AUD-016 — frontend — Hold countdown uses the browser clock
`frontend/src/app/shared/countdown/countdown.ts:18` compares `Date.now()` with the server `expiresAt`. A wrong device clock shows a wrong countdown (the server stays authoritative). Suspected. Fix: send the remaining seconds or the server time. **Effort:** S

### AUD-017 — ticketing — Door accepts a bare ticket id and has no time window
`ticketing/domain/TicketCodes.java:44` `read` accepts a UUID without a signature ("typed by hand"), so the QR signature adds nothing beyond ticket-id secrecy; any ticket of the event validates at any time. Suspected. **Effort:** S

### AUD-018 — ticketing — Transfer needs no consent and the reschedule window ignores later orders
A transfer completes at once to any verified account; the reschedule `until` window is not applied to orders paid after the reschedule. Suspected. **Effort:** S

### AUD-019 — auth — Expired refresh tokens are never purged
`auth/domain/RefreshTokenService.java`: the table grows forever. Suspected. **Effort:** S

### AUD-020 — shared — Deployment defaults
No `server.forward-headers-strategy` (rate limits by proxy address behind a load balancer), no `server.shutdown: graceful`, no JSON body size limit (only multipart 3 MB). Suspected → **fixed in Fix PR 2**: `server.shutdown: graceful` (30 s), JSON bodies above 64 KB get 413 (256 KB for `/api/admin/venues/`, whose layout may be 100,000 characters), and forwarded headers are not trusted unless `TICKING_FORWARD_HEADERS` is set (documented in the README). Tests: `BodyLimitTests`, `RateLimitTests.aForwardedForHeaderDoesNotGiveANewAddress`. Graceful shutdown is configuration only, not covered by a test. **Effort:** S

### AUD-021 — frontend — `npm audit`: 7 moderate vulnerabilities
All in `minimatch` through `typescript-eslint` (development tooling, not shipped). Confirmed by `npm audit`. **Effort:** S

### AUD-022 — payments — `GET /api/payments/config` has no method security
Any authenticated user can call it; it returns public configuration only. Suspected harmless, make it explicit with `@PreAuthorize("isAuthenticated()")`. **Effort:** S

### AUD-023 — reservations — A repeated idempotency key of a sold or released hold returns 410
`HoldService.create`: a retry after the hold finished gets 410 instead of the original result. Suspected. **Effort:** S

### AUD-024 — tests — `PublicCatalogTests.theRankingFollowsTheTicketsSoldAndFallsBackToTheNewest` is order-dependent
- **Severity / status:** Low / confirmed by CI (failed twice in the CI of PR #11, passed locally) / **fixed in this PR** (test-only change: the test moves the sales of other events out of the 14-day ranking window and compares only the relative order of the events it controls; verified with two class orders).
- **Evidence:** `backend/src/test/java/com/ticking/catalog/PublicCatalogTests.java:98`: it expects the newest event to appear in `most-searched`,
  but all test classes share one database, so events created by other classes can fill the list first.
- **Impact:** flaky CI; people learn to re-run red builds.
- **Fix:** done here for this test; the root cause (one database shared by all test classes) is in Fix PR 5. **Effort:** S

## Found while reviewing the money paths (Fix PR 1, point 7)

Reviewed by reading: `EventOperations`, `EventChangeOrders`, `RefundQueue`, `OrderService.refund/requestRefund`, `SellerConnections`, `HttpMarketplaceOAuth`, `GoogleSignInConfig`, `AccountService.signInWithGoogle`.
Cancellation and rescheduling: the change and all its refund tasks are written in one transaction (event row locked); refunds run one order per transaction, so a crash in the middle resumes from the remaining tasks, and a refund is never made twice (task state, the order state under lock, and the provider key `refund-<paymentId>`).
Mercado Pago OAuth: state is random, signed, stored hashed, single use, bound to the user and the organization, expires in 10 minutes, and the code exchange uses PKCE; tokens are stored encrypted with the organization as context; provider error bodies are not logged. Google sign-in: Spring's state and nonce checks, verified e-mail required, an existing account is linked only if it is verified.

### AUD-025 — orders — A payment approved while a cancellation is being written can leave a paid order on a cancelled performance
- **Severity / status:** Medium / suspected → **fixed in Fix PR 2**. Tests: `EventOperationsTests.aSaleThatTheCancellationMissedIsSweptIntoTheRefundQueueExactlyOnce` (the race is simulated by writing the cancellation without the sweep; a second sweep queues nothing), `aCancelledPerformanceTakesNoNewHoldsWhileTheOthersKeepSelling`, `aHoldMadeBeforeTheCancellationCannotBecomeAnOrderOrBePaid`
- **Evidence:** `catalog/domain/EventOperations.java` (`cancelPerformance`) publishes the event; `orders/domain/EventChangeOrders.java` queues refunds for the orders `findSoldByPerformance` sees (PAID, PAYMENT_PENDING). `OrderPayments.approve` checks `isCancelled` under the order lock only; the two transactions share no lock.
- **Scenario:** an order goes from PENDING to PAYMENT_PENDING after the cancellation read its list, and is approved before the cancellation commits: it becomes PAID with no refund task.
- **Fix:** after the cancellation commits, sweep PAID orders of cancelled performances that have no task (add it to the stuck check or the refund queue). **Effort:** S

### AUD-026 — payments — Token renewal calls the provider inside a database transaction
- **Severity / status:** Low / suspected
- **Evidence:** `payments/domain/SellerConnections.java` `refreshExpiring` (row locked while `provider.refresh` runs).
- **Scenario:** the process dies after Mercado Pago answered and before the commit: their refresh token is single use, so the new pair is lost and the next renewal is rejected, which marks the connection broken and asks the producer to reconnect.
- **Fix:** keep the lock but store the new pair first in a separate short transaction, or retry with the previous pair if the answer was not saved. **Effort:** M

### AUD-027 — auth — The Google sign-in session cookie has no explicit attributes
- **Severity / status:** Low / suspected
- **Evidence:** no `server.servlet.session.cookie.*` in `application.yml`; the session only holds the OAuth state and is invalidated after sign-in.
- **Fix:** set `secure`, `http-only` and `same-site: lax`. **Effort:** S
