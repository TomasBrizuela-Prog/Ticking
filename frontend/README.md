# Ticking frontend

Angular application. Run `npm ci` and then `npm start` to serve it on http://localhost:4200;
requests to `/api` are proxied to the backend on port 8080 (`proxy.conf.json`).

| Command | Purpose |
|---------|---------|
| `npm run lint` | ESLint |
| `npm test -- --watch=false` | Unit tests (Vitest) |
| `npm run build` | Production build |

Design tokens live in `src/styles/_tokens.scss`. The holographic gradient is only for what
belongs to the user (selected seats, hold, ticket). See the root `CLAUDE.md` for all UI rules.
