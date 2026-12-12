# Payments

TICKING charges through [Mercado Pago Checkout Bricks](https://www.mercadopago.com.ar/developers/es/docs/checkout-bricks/landing):
the checkout renders their card form (the Payment Brick), the card is turned into a one-time token
in the browser and the backend creates the payment with their Java SDK. Card numbers never reach
TICKING.

## Choosing the gateway

`TICKING_PAYMENTS_GATEWAY` selects who takes the money.

| Value | What happens |
|-------|--------------|
| `simulated` | No money and no credentials. Default of the `local` profile, and only available in `local` and `test` |
| `mercadopago` | Real payments, or test payments with test credentials. The backend does not start without an access token and a public key |
| empty | Default outside `local`: nothing can be paid |

With the simulated gateway the checkout offers three buttons: pay, a rejected payment and a
payment in process (approved after 45 seconds).

## Getting test credentials

1. Sign in at <https://www.mercadopago.com.ar/developers> and open "Tus integraciones".
2. Create an application: online payments, Checkout Bricks.
3. In the application, open the **test credentials** and copy the public key and the access token.
4. Put them in `.env` at the repository root (copied from `.env.example`, ignored by git):

```properties
TICKING_PAYMENTS_GATEWAY=mercadopago
TICKING_MERCADOPAGO_PUBLIC_KEY=<test public key>
TICKING_MERCADOPAGO_ACCESS_TOKEN=<test access token>
```

Restart the backend. Never commit or paste these values anywhere else, and never use production
credentials for development.

## Paying with test cards

Checkout Bricks does not work with test users: use Mercado Pago's test cards together with your
test credentials. Do not sign in to Mercado Pago while paying.

| Card | Number | CVV | Expiry |
|------|--------|-----|--------|
| Mastercard credit | 5031 7557 3453 0604 | 123 | 11/30 |
| Visa credit | 4509 9535 6623 3704 | 123 | 11/30 |
| American Express | 3711 803032 57522 | 1234 | 11/30 |
| Mastercard debit | 5287 3383 1025 3304 | 123 | 11/30 |
| Visa debit | 4002 7686 9439 5619 | 123 | 11/30 |

The **cardholder name** chooses the result:

| Name | Result | Document (DNI) |
|------|--------|----------------|
| `APRO` | Approved | 12345678 |
| `OTHE` | Rejected, general error | 12345678 |
| `CONT` | In process | any |
| `CALL` | Rejected, call to authorize | any |
| `FUND` | Rejected, insufficient amount | any |
| `SECU` | Rejected, invalid security code | any |
| `EXPI` | Rejected, expiry date problem | any |
| `FORM` | Rejected, error in the form | any |

The current list is in
[their documentation](https://www.mercadopago.com.ar/developers/es/docs/checkout-bricks/integration-test/test-cards).

## How a payment is followed

Each attempt to pay is an order. The amount is always the order's total, calculated by the backend.

| Order status | Meaning |
|--------------|---------|
| `pending` | Created from a hold, not paid yet |
| `payment_pending` | Sent to the provider and not decided. The hold lasts up to `ticking.payments.pending-limit` (30 minutes) and the buyer cannot change it |
| `paid` | Approved: the seats are sold, the tickets issued and e-mailed |
| `rejected` | Rejected or cancelled. Rejected right away, the hold is kept for another try; after being in process, the seats are released |
| `refund_pending` | Money has to go back: an admin refunded it, or it was approved after the seats were gone |
| `refunded` | The money went back |

Three things report changes and all of them end in the same idempotent transition
(`OrderPayments`), so they can repeat, race or arrive out of order:

1. **The checkout.** After creating the payment the backend reads it back from the Mercado Pago
   API, and keeps checking while the screen waits.
2. **The reconciliation job.** Every minute it re-checks the orders in `payment_pending`, finds
   payments whose answer was lost, cancels the ones past the limit and retries pending refunds.
3. **The webhook**, when there is a public URL.

The first two need no public URL, so everything works on a laptop.

Payments are created with the order id as `X-Idempotency-Key` and as `external_reference`. They
are always a single installment: the price shown is the price paid.

## Receiving webhooks locally (optional)

Mercado Pago can only call a public URL. A
[cloudflared quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)
gives one without an account:

```bash
cloudflared tunnel --url http://localhost:8080
```

1. In your application at "Tus integraciones", configure Webhooks in test mode with
   `https://<your-tunnel>.trycloudflare.com/api/payments/webhooks/mercadopago` and the
   "Payments" event.
2. Copy the secret signature it shows into `TICKING_MERCADOPAGO_WEBHOOK_SECRET`.
3. Optionally set `TICKING_MERCADOPAGO_NOTIFICATION_URL` to the same URL to send it with each
   payment, and restart the backend.

The endpoint answers 401 to anything without a valid `x-signature`, and always to everything
while no secret is configured. It never trusts the body: it takes the payment id, asks the API
for the payment and records each processed `payment id + status` once. The tunnel URL changes
every time it starts.
