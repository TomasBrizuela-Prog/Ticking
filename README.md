# Ticking

Event ticketing platform with 3D seat selection. Thesis project, UTN FRC.

## Quick start

Requirements: JDK 21, Node 24, Docker.

```bash
docker compose up -d

# Terminal 1
cd backend
./mvnw spring-boot:run "-Dspring-boot.run.profiles=local"     # Windows: .\mvnw.cmd

# Terminal 2
cd frontend
npm ci
npm start
```

Open http://localhost:4200. The home page shows the backend status.

## Signing in locally

With the `local` profile the backend creates these accounts. They all use the password
`ticking-local`, which exists only for local development.

| Email | Role | Can reach |
|-------|------|-----------|
| `customer@ticking.local` | Customer | My account and tickets |
| `staff@ticking.local` | Staff | Door validator, for the "Bad Bunny" event |
| `producer@ticking.local` | Producer | Producer area (organization "Norte Producciones") |
| `producer2@ticking.local` | Producer | Producer area (organization "Sur Live") |
| `admin@ticking.local` | Admin | Everything |

### Your own accounts

Copy `.env.example` to `.env` and fill in the email and password (8 to 72 characters) of the
admin, staff and producer accounts you want. The backend creates them on startup and keeps
their password and role matching the file. The `local` profile reads `.env` by itself and
links them to the sample organization and event; elsewhere, set them as environment
variables. `.env` is ignored by git.

### Account e-mails

A new account gets a link to verify its address; browsing and signing in work without it, paying
does not. "Olvidé mi contraseña" sends a single-use link to choose a new one. Google sign-in links
to an existing account only if that account is verified. Locally, read those e-mails in Mailpit:
<http://localhost:8025>.

## Publishing a show

1. As an admin, create a venue (`/admin/venues`) and a producer organization with its members
   (`/admin/organizations`). The `local` profile already has sample ones.
2. As a producer, create the show (`/producer/events`), set a price for every zone and publish
   it. It appears on the home page and in search until its last performance starts.
4. As an admin, choose the events of the home carousel and their order at `/admin/home`.
3. Assign door staff from the show's "Personal" link. They find it at `/staff`.

## Buying and getting in

1. Sign in or create an account, choose seats and pay. The seats are held for 10 minutes and
   nobody else can take them. In the `local` profile the payment is simulated unless you
   configure Mercado Pago ([docs/payments.md](docs/payments.md)).
2. The tickets appear in "Mis entradas", each with a signed QR code, and are e-mailed to the
   buyer. Locally every e-mail ends up in Mailpit: <http://localhost:8025>.
3. The door staff scans it (or types the ticket id) at `/staff`. A ticket gets in once.
4. An admin can refund an order from `/admin/orders`: the seats go back on sale and the tickets
   stop working, and the money goes back through Mercado Pago if it was paid there.

Performances on high demand can be sold through a virtual queue, and the sensitive endpoints are
rate limited. See [docs/queue.md](docs/queue.md), which includes how to try it with a flood of
test users.

## Configuration

| Variable | Required | Purpose |
|----------|----------|---------|
| `TICKING_JWT_SECRET` | Outside the `local` profile | Signs access tokens; at least 32 random characters |
| `TICKING_{ADMIN,STAFF,PRODUCER}_{EMAIL,PASSWORD}` | No | Accounts created at startup |
| `TICKING_FRONTEND_URL` | No (`http://localhost:4200`) | Where Google sign-in returns to |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Enable "Continuar con Google" |
| `TICKING_TICKET_SECRET` | No (the JWT secret) | Signs the ticket QR codes; at least 32 random characters |
| `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD` | No | Mail server outside the `local` profile; without one, e-mails wait unsent |
| `TICKING_QUEUE_GRACE_PERIOD` | No (`5m`) | How long a place in a queue is kept for who disconnects |
| `TICKING_QUEUE_SIGNING_SECRET` | No (the JWT secret) | Signs the turns of the queue |
| `TICKING_RATE_LIMIT_ENABLED` | No (`true`) | Rate limits on login, buying and the like |
| `TICKING_FORWARD_HEADERS` | No (`none`) | Set to `native` only behind a reverse proxy you control that overwrites `X-Forwarded-For`; otherwise anyone can pick their own address and escape the rate limits |
| `TICKING_MAIL_FROM` | No (`entradas@ticking.local`) | Sender of the e-mails |
| `TICKING_STORAGE_TYPE` | No (`folder`, `s3` in `local`) | Where flyers are stored |
| `TICKING_STORAGE_FOLDER` | No (`./data/files`) | Folder used by `folder` |
| `TICKING_S3_ENDPOINT`, `TICKING_S3_BUCKET`, `TICKING_S3_ACCESS_KEY`, `TICKING_S3_SECRET_KEY` | With `s3` | An S3-compatible bucket (MinIO in the `local` profile) |

Payments: `TICKING_PAYMENTS_GATEWAY` is `simulated` (only `local`) or `mercadopago`, which needs
`TICKING_MERCADOPAGO_CLIENT_ID`, `TICKING_MERCADOPAGO_CLIENT_SECRET` and `TICKING_ENCRYPTION_KEY`,
and, for webhooks, `TICKING_MERCADOPAGO_WEBHOOK_SECRET` and `TICKING_MERCADOPAGO_NOTIFICATION_URL`.
Each producer connects their own account. Without a gateway, paying is refused. See
[docs/payments.md](docs/payments.md).

`TICKING_RESCHEDULE_REFUND_WINDOW` (default `7d`) is how long a refund can be asked for after a
reschedule. Cancellations, editing rules, purchase limits, transfers and the audit log are
described in [docs/operations.md](docs/operations.md).

### Google sign-in

Without those two variables the application starts normally and the button is hidden. To
enable it, create an OAuth client of type "Web application" in the Google Cloud console, add
`http://localhost:4200/login/oauth2/code/google` as an authorized redirect URI, and set both
variables in the shell that runs the backend.

See [CLAUDE.md](CLAUDE.md) for the structure, all commands and the project conventions.
