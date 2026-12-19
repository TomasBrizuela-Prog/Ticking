# Operating events

What can be done to an event once people have bought, and the rules the backend enforces. The
screens only reflect them: every rule holds for a direct API call too.

## Who can do what

| Action | Who | Where |
|--------|-----|-------|
| Cancel or reschedule | The producer of the event, or an admin | `/producer/events` → "Funciones" |
| Connect Mercado Pago | A member of the organization | `/producer/payments` (see [payments.md](payments.md)) |
| Transfer a ticket | The account that holds it | "Mis entradas" |
| Read the audit log | An admin | `/admin/audit` |

## Cancelling a performance or an event

The confirm step shows what will be given back: orders, tickets and amount, plus the payments
still in process.

Once confirmed:

1. The performance (or every upcoming one) is marked cancelled. It stays on the public site,
   labelled as cancelled, and nothing of it can be held or bought.
2. Active holds are released.
3. One refund task is queued per paid order, and each buyer gets an e-mail. Whoever was passed a
   ticket is told too.
4. A scheduled job (`ticking.payments.refund-interval`, 5 s) processes the tasks. For each order,
   in its own transaction, it voids the tickets, frees the seats and marks the money as due back;
   then it asks the payment provider for the refund with the seller's token.

A failure only delays its own order, which is retried. The job can stop at any point and carry on
later, and a repeated cancellation queues nothing twice (one task per order, enforced by the
database). A payment that was still in process is refunded if it ends up approved.

Refunds go to whoever paid, even when some of the tickets were transferred.

## Rescheduling a performance

The new date must be in the future. Tickets stay valid and every buyer gets an e-mail with the
old and the new date, and so does whoever was passed a ticket.

Buyers may ask for their money back from their ticket until the refund window closes:
`TICKING_RESCHEDULE_REFUND_WINDOW` (default `7d`), or the new start if that comes first. The
request joins the same refund queue. It is rejected if any ticket of the order was already used,
transferred or is waiting to be transferred.

## Editing after sales

Once a place is sold or held:

| Cannot change | Still allowed |
|---------------|---------------|
| The venue of the event | Description, flyer and practical information |
| The price of a zone with sales, or removing it | The price of zones without sales |
| Removing or moving a performance with sales (reschedule or cancel it instead) | Adding performances |
| Removing or moving sold places in the venue editor | Adding capacity to the venue |

The API answers `409` with the reason, and the wizard disables those fields and says why.

## Purchase limit

An account may buy up to 8 tickets per performance. Each event can set its own limit, from 1
to 20, in the first step of the wizard.

The limit counts paid orders, payments in process and the hold being made (which replaces the
previous one of that performance). It is checked under a lock per account, so concurrent requests
cannot add up past it. Going over it answers `409` with `"code": "PURCHASE_LIMIT"`. Transferring a
ticket does not give the quota back.

## Transferring a ticket

The owner types the e-mail of another person.

- If that address has a verified account, the ticket changes hands at once: the old one is voided,
  so its QR code stops working, and a new one is issued for the same seat.
- If not, the invitation waits and the ticket stays with its owner, who can cancel it. It is
  handed over once the account exists and is verified (checked every
  `ticking.ticketing.transfer-claim-interval`, and whenever that account opens "Mis entradas").

Both people get an e-mail and the history is kept. A ticket cannot be transferred once it was
used, after the event starts, or when the performance is cancelled.

## Audit log

Records who did what and when: refunds and refund requests, cancellations, reschedules, role
changes, Mercado Pago connections (connected, disconnected, broken) and ticket transfers.
`/admin/audit` filters by action, actor e-mail and dates (days in Argentina).
