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

See [CLAUDE.md](CLAUDE.md) for the structure, all commands and the project conventions.
