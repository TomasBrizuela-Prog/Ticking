# Payments

TICKING charges through [Mercado Pago Checkout Bricks](https://www.mercadopago.com.ar/developers/es/docs/checkout-bricks/landing):
the checkout renders their card form (the Payment Brick), the card is turned into a one-time token
in the browser and the backend creates the payment with their Java SDK. Card numbers never reach
TICKING.

TICKING is a **marketplace** (Split de Pagos 1:1): every producer connects their own Mercado Pago
account, each sale is charged to that account and TICKING's service fee is taken from it as
`application_fee`. TICKING never holds money that belongs to somebody else.

## Split de Pagos: what their documentation says

Checked on 2026-12-19 against the Argentine developer site
([split payments](https://www.mercadopago.com.ar/developers/es/docs/split-payments/landing),
[OAuth](https://www.mercadopago.com.ar/developers/es/docs/security/oauth)). Where it is silent or
contradicts itself, it says so here: confirm those points with test credentials before going live.

| Topic | What is documented | Open point |
|-------|--------------------|------------|
| Payment methods | The integration page says split 1:1 only takes payments with **account money** between Mercado Pago accounts, and no external bank transfers | The same page shows a card-token example and test cards. No list of accepted card brands or limits. **Try a card payment with a test seller before launch** |
| Fee | `application_fee` on `POST /v1/payments`, created with the seller's access token. Mercado Pago takes its own commission from the seller first, then the marketplace fee from the rest | |
| Refunds | `POST /v1/payments/{id}/refunds` with `X-Idempotency-Key`; omitting the amount refunds everything. A split payment's refund is taken from the seller and the marketplace **in proportion**, so a full refund gives the fee back. Allowed for 180 days. A marketplace cannot refund in full if the seller lacks the money | It does not say which token must refund, nor show the returned fee as a separate object. TICKING refunds with the seller's token |
| Token lifetime | The access token lasts 180 days (`expires_in` 15552000). Refresh with `grant_type=refresh_token`; it needs the `offline_access` scope and **returns a new refresh token** that replaces the old one. A code is single use and lasts 10 minutes. A password change, a revocation or deleting the application invalidates tokens | One page says seller credentials last 6 months and then need a new authorization |
| PKCE | Optional, enabled in the application's details; `S256` with a verifier of 43 to 128 characters | The text calls the parameter `code_method`, the example URL `code_challenge_method`. TICKING sends `code_challenge_method` |
| Redirect URL | Static, registered in the application and identical in every request; extra data travels in `state` | **It does not say whether `http://localhost` is accepted.** If it is rejected, use an HTTPS tunnel (below) |
| Public key in the Brick | The token response includes the seller's `public_key` | The split integration page says to use the marketplace's own public key in the frontend. TICKING uses the **seller's**, so the card token and the payment belong to the same account. If card tokens are rejected in testing, this is the first thing to check |
| Test accounts | Up to 15 test users per application; `test_token=true` on the token endpoint returns sandbox credentials | OAuth with test users is not documented |

## Choosing the gateway

`TICKING_PAYMENTS_GATEWAY` selects who takes the money.

| Value | What happens |
|-------|--------------|
| `simulated` | No money and no credentials. Default of the `local` profile, and only available in `local` and `test` |
| `mercadopago` | Real payments, or test payments with test credentials. The backend does not start without the application's client id and secret and an encryption key |
| empty | Default outside `local`: nothing can be paid |

With the simulated gateway the checkout offers three buttons: pay, a rejected payment and a
payment in process (approved after 45 seconds). Connecting a Mercado Pago account is simulated
too, and events can be published without one.

## Setting up the marketplace application

1. Sign in at <https://www.mercadopago.com.ar/developers> with the account that will receive the
   service fee, open "Tus integraciones" and create an application: online payments, Checkout API
   (or Checkout Bricks), **marketplace** integration model.
2. In the application's details, enable **PKCE** (authorization code flow with PKCE).
3. Under "Redirect URL" enter the frontend's callback, exactly:
   `http://localhost:4200/producer/payments/callback`. If the form refuses `http`, use a tunnel:

   ```bash
   cloudflared tunnel --url http://localhost:4200
   ```

   register `https://<your-tunnel>.trycloudflare.com/producer/payments/callback`, set the same
   value in `TICKING_MERCADOPAGO_REDIRECT_URI` and **use the application through the tunnel URL**,
   signing in there: the session on `localhost` does not exist on the tunnel's domain. The
   development server has to accept that host: `npm start -- --allowed-hosts=.trycloudflare.com`.
4. Copy the application's **client id** and **client secret**.
5. Create the key that encrypts seller tokens and put everything in `.env` at the repository root
   (copied from `.env.example`, ignored by git):

   ```bash
   openssl rand -base64 32
   ```

   ```properties
   TICKING_PAYMENTS_GATEWAY=mercadopago
   TICKING_MERCADOPAGO_CLIENT_ID=<client id>
   TICKING_MERCADOPAGO_CLIENT_SECRET=<client secret>
   TICKING_MERCADOPAGO_REDIRECT_URI=http://localhost:4200/producer/payments/callback
   TICKING_ENCRYPTION_KEY=<the 32 bytes in base64>
   # Sandbox credentials for connected accounts. false in production.
   TICKING_MERCADOPAGO_TEST_TOKEN=true
   ```

Never commit or paste these values anywhere else. Losing `TICKING_ENCRYPTION_KEY` means every
producer has to connect again.

## Connecting a producer

Any member of a producer organization opens "Cobros" in the producer area and presses "Conectar
Mercado Pago". They authorize the application at Mercado Pago and come back to TICKING, which
exchanges the code for the seller's tokens.

- The `state` sent with them is signed, expires after 10 minutes, works once and only for the user
  who started. PKCE (`S256`) is always sent.
- Access and refresh tokens are stored encrypted with AES-256-GCM, bound to their organization.
- A job refreshes tokens 30 days before they expire. If Mercado Pago rejects the refresh the
  connection is marked broken, the organization's members are e-mailed and nothing new can be
  published or sold until they connect again.
- "Desconectar" deletes the tokens. Payments of that account can no longer be verified or
  refunded by TICKING until it is connected again.

For testing, create two test users in the application (a seller and a buyer) and connect the
seller while signed in to Mercado Pago as that user. OAuth with test users is not documented by
them: if it fails, connect a second real account with test credentials off and do not pay with it.

## What changes for production

- The application's production credentials, a real HTTPS domain as Redirect URL and webhook URL,
  and `TICKING_MERCADOPAGO_TEST_TOKEN=false`.
- Each producer needs a Mercado Pago account with its identity verified, and must connect again:
  sandbox connections do not carry over.
- Keep `TICKING_ENCRYPTION_KEY` in a secrets manager, different from development's.

## Paying with test cards

Checkout Bricks does not work with test users: use Mercado Pago's test cards against a connected
test seller. Do not sign in to Mercado Pago while paying.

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
are always a single installment: the price shown is the price paid. They are created, read,
cancelled and refunded with the access token of the organization that sells the event, which is
stored on the order; a payment read from one account never changes an order of another.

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
