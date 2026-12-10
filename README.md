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

## Configuration

| Variable | Required | Purpose |
|----------|----------|---------|
| `TICKING_JWT_SECRET` | Outside the `local` profile | Signs access tokens; at least 32 random characters |
| `TICKING_FRONTEND_URL` | No (`http://localhost:4200`) | Where Google sign-in returns to |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Enable "Continuar con Google" |

### Google sign-in

Without those two variables the application starts normally and the button is hidden. To
enable it, create an OAuth client of type "Web application" in the Google Cloud console, add
`http://localhost:4200/login/oauth2/code/google` as an authorized redirect URI, and set both
variables in the shell that runs the backend.

See [CLAUDE.md](CLAUDE.md) for the structure, all commands and the project conventions.
