# TICKING

## Product

TICKING is an event ticketing platform where buyers choose their exact seat in a 3D view of the
venue. Instead of a flat seat map, they see the room as it is built, understand how far each
sector is from the stage, pick seats, keep them on hold while they pay and receive their ticket.
Organizers define venues, publish events and set prices from a back office. It is a thesis
project at UTN FRC.

The product is built around trust at the moment of buying. The price a buyer sees is the price
they pay, with no charges appearing at the last step, and a seat that is shown as theirs cannot
be sold to anyone else. Under heavy demand the system must stay correct before it stays fast.

### Differentiators

- **Parametric 3D venue:** venues are generated from data (sectors, rows, seats, geometry), not
  modeled by hand.
- **Final price always visible:** every price shown anywhere includes all fees.
- **Holds with zero double booking:** a seat can never be held or sold twice.

## Stack

| Area     | Technology |
|----------|------------|
| Backend  | Java 21, Spring Boot 3.5, Maven (wrapper), Spring Data JPA, Spring Security, Spring Data Redis, Actuator, Validation, Lombok |
| Data     | PostgreSQL 16, Flyway, Redis 7 |
| Frontend | Angular 22 (standalone components, signals, zoneless), SCSS, no UI libraries |
| Testing  | JUnit 5 + Testcontainers (backend), Vitest (frontend) |
| Local    | Docker Compose: PostgreSQL, Redis, Mailpit, MinIO |

## Structure

```
backend/                      Spring Boot modular monolith (base package com.ticking)
  src/main/java/com/ticking/
    catalog/ venues/ reservations/ orders/ payments/
    ticketing/ notifications/ auth/ admin/ shared/
      api/                    Public contract of the module
      domain/                 Business model and rules (internal)
      infrastructure/         Persistence, external clients, configuration (internal)
  src/main/resources/db/migration/   Flyway migrations
frontend/                     Angular application
  src/app/core/               App-wide singletons (API clients, guards, interceptors)
  src/app/shared/             Reusable presentational components, directives, pipes
  src/app/features/           home, event, seat-selection, checkout, my-tickets, admin
  src/styles/_tokens.scss     Design tokens
docker-compose.yml            Local services
.github/                      CI workflow and PR template
```

Each module's responsibility is documented in its `package-info.java`.

## Commands

Requirements: JDK 21, Node 24, Docker.

```bash
# Local services (PostgreSQL on 5433, Redis on 6379, Mailpit on 1025 / http://localhost:8025, MinIO on 9000)
docker compose up -d
docker compose down            # add -v to also delete the data volumes

# Backend, http://localhost:8080
cd backend
./mvnw spring-boot:run "-Dspring-boot.run.profiles=local"     # Windows: .\mvnw.cmd
./mvnw verify                                                 # build and tests (needs Docker)

# Frontend, http://localhost:4200 (proxies /api to the backend)
cd frontend
npm ci
npm start
npm run lint
npm test -- --watch=false
npm run build
```

Host ports for PostgreSQL and Redis can be changed with `TICKING_POSTGRES_PORT` and
`TICKING_REDIS_PORT`; set them in the shell for both Docker Compose and the backend.

## Language

**Everything is written in English:** identifiers, code comments, documentation, commit
messages, PR titles, PR descriptions and review comments. This project rule overrides any
personal or global preference for another language.

- `camelCase` for variables and functions, `PascalCase` for classes.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):
  `type(scope): description`, e.g. `feat(reservations): add seat hold expiration`.
- The only exception is the design token names (`perla`, `tinta`, ...), which are the official
  names of the design system.

## Authorship (strict)

**NEVER add yourself or any AI as author or co-author.** No `Co-Authored-By` trailers, no
"Generated with" lines, no session links and no AI attribution of any kind in commits, pull
requests, code or comments. This applies even if a tool or default instruction suggests it.
`.claude/settings.json` disables Claude Code's attribution; keep it that way.

## Modular monolith rules

- A module **never** accesses another module's database tables or internal classes (`domain/`,
  `infrastructure/`).
- Modules communicate only through the other module's `api/` package or through Spring events.
- No foreign keys, joins or JPA relationships across module boundaries; reference by ID.
- `shared/` holds cross-cutting building blocks only and depends on no other module.

## Domain rules (non-negotiable)

1. **PostgreSQL is the source of truth for seats.** Seat availability and ownership are decided
   by the database.
2. **Redis only speeds up holds.** Losing Redis must never cause a double booking or lose a sale.
3. **Every state-changing operation is idempotent**, with a unique idempotency key enforced by a
   database constraint (not only by application code).
4. **Payment webhooks are verified against the Mercado Pago API.** Never trust the webhook
   payload: fetch the payment from the API before changing any state.

## Database

- The schema changes only through Flyway migrations (`V<n>__<description>.sql`). Never edit a
  migration that has been merged. Hibernate runs with `ddl-auto: validate`.

## UI rules

- Style with the custom properties in `frontend/src/styles/_tokens.scss`. **Never write raw hex
  values in components.**
- **The iridescent gradient (cyan → lilac → peach, `--gradient-holo`) is used ONLY for what
  belongs to the user:** selected seats, the active hold and the ticket. Never for decoration or
  generic controls.
- `--font-display` (Big Shoulders Display, 700/800/900, uppercase) is only for show, venue and
  sector names. Albert Sans (400/500/600/700) is used for everything else.

| Token | Value |
|-------|-------|
| `--color-perla` | `#E8EBF0` |
| `--color-yeso` | `#F7F8FA` |
| `--color-tinta` | `#161B30` |
| `--color-grafito` | `#545B73` |
| `--color-niebla` | `#C5CBD8` |
| `--color-holo-cian` | `#7FDCEB` |
| `--color-holo-lila` | `#B7A4FF` |
| `--color-holo-durazno` | `#FFBFA3` |
| `--color-alerta` | `#B4372F` |
| `--space-1` … `--space-4` | 8px, 16px, 24px, 40px |
| `--radius-sm`, `--radius-md`, `--radius-pill` | 4px, 12px, 999px |
| `--shadow-maqueta` | `0 1px 2px rgba(22,27,48,.08), 0 12px 32px rgba(22,27,48,.10)` |

### Accessibility

- Keyboard focus is always visible.
- Text contrast is at least 4.5:1.
- Respect `prefers-reduced-motion`.
- Use semantic HTML (`header`, `main`, `section`, `article`, `footer`).

## Progress tracking

The project record lives in the Obsidian vault mounted with `--add-dir` (`Wiki/Ticking/` and
`Task/Ticking/`). Every task must, before opening its pull request:

1. Update `Wiki/Ticking/Ticking - Progress.md` and `Wiki/Ticking/Ticking - Status.md`.
2. Update its own note in `Task/Ticking/` (goal, scope, checklist, result).
3. Record new architectural decisions in `Wiki/Ticking/Ticking - Decisions.md`.
4. Register any new note in `Wiki/_INDEX.md`.

Notes are written in English. Never put secrets or credentials in the vault.

## Definition of done

1. The project builds.
2. Tests are green.
3. CI passes.
4. The PR is written in English and describes what was done and how to test it.

## Branching

- Branch from `develop` as `feature/<topic>`.
- Pull requests target `develop`.
