/**
 * Builds the data of the availability load test in a separate local database: a seated venue of
 * 8,000 places, one published event with one performance, and 3,200 of those places sold.
 *
 *   node tools/load/seed.mjs
 *
 * It uses its own database (default "ticking_load") so the data of local development is never
 * touched, and it only runs against a local backend. Start the backend against that database:
 *
 *   SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5433/ticking_load TICKING_RATE_LIMIT_ENABLED=false \
 *     ./mvnw spring-boot:run "-Dspring-boot.run.profiles=local"
 *
 * The event id is printed; it is also written to tools/load/.event (ignored by git).
 */
import { spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const api = process.env.TICKING_API_URL ?? 'http://localhost:8080';
const database = process.env.TICKING_LOAD_DATABASE ?? 'ticking_load';
const secret = process.env.TICKING_JWT_SECRET ?? 'local-development-secret-not-for-production';
const ROWS = 80;
const SEATS_PER_ROW = 100;
const TAKEN_SHARE = 0.4;
const VENUE = 'load-arena';

if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname)) {
  console.error('This script only runs against a local backend.');
  process.exit(1);
}

function psql(statements, db = database) {
  const args = ['compose', 'exec', '-T', 'postgres', 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', 'ticking', '-d', db];
  const result = spawnSync('docker', args, { input: statements, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) {
    throw new Error(result.stderr || String(result.error));
  }
  return result.stdout;
}

function accessToken(userId, roles) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'ticking', sub: userId, iat: now, exp: now + 3600, jti: randomUUID(), roles };
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

async function call(method, path, token, body) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
}

const rowNames = Array.from({ length: ROWS }, (_, index) => `R${String(index + 1).padStart(2, '0')}`);
const half = ROWS / 2;
const spec = {
  id: VENUE,
  name: 'Load Arena',
  generator: 'cinema',
  zones: [
    { id: 'general', name: 'General', referencePrice: 980000 },
    { id: 'preferencial', name: 'Preferencial', referencePrice: 1250000 },
  ],
  front: { label: 'Escenario', width: 480, height: 150, depth: 14, distance: 140 },
  rows: rowNames,
  seatsPerRow: SEATS_PER_ROW,
  aisleAfter: [20, 80],
  seatSpacing: 34,
  rowSpacing: 46,
  rowRise: 12,
  curve: 0,
  bestRowDepth: 0.65,
  sectors: [
    { id: 'general', name: 'General', zoneId: 'general', gate: '1', rows: rowNames.slice(half) },
    { id: 'preferencial', name: 'Preferencial', zoneId: 'preferencial', gate: '1', rows: rowNames.slice(0, half) },
  ],
  patch: { removed: [], wheelchair: [] },
};

const exists = spawnSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'ticking', '-d', 'postgres', '-tAc',
  `select 1 from pg_database where datname = '${database}'`], { encoding: 'utf8' }).stdout.trim();
if (!exists) {
  psql(`create database ${database}`, 'postgres');
  console.log(`Created database ${database}. Start the backend against it, then run this again.`);
  process.exit(0);
}

const adminId = randomUUID();
const organizationId = randomUUID();
psql(`insert into users (id, email, display_name, password_hash, created_at, email_verified_at)
      values ('${adminId}', 'load-admin-${adminId}@load.invalid', 'Load admin', 'no-login', now(), now());
      insert into organizations (id, name) values ('${organizationId}', 'Load organization ${organizationId}');
      insert into organization_members (organization_id, user_id) values ('${organizationId}', '${adminId}');`);
const admin = accessToken(adminId, ['ADMIN']);

await call('PUT', `/api/admin/venues/${VENUE}`, admin, { city: 'Córdoba', spec });
const eventId = randomUUID();
await call('PUT', `/api/producer/events/${eventId}`, admin, {
  organizationId,
  name: 'Load test show',
  category: 'recitales',
  description: '',
  performances: [{ date: '2027-09-01', time: '21:00' }],
  venueId: VENUE,
  prices: [
    { zoneId: 'general', basePrice: 1_000_000 },
    { zoneId: 'preferencial', basePrice: 1_500_000 },
  ],
  status: 'published',
});
const shown = await (await fetch(`${api}/api/events/${eventId}`)).json();
const performanceId = shown.performances[0].id;

const seats = [];
for (const [rowIndex, row] of rowNames.entries()) {
  const sector = rowIndex < half ? 'preferencial' : 'general';
  for (let number = 1; number <= SEATS_PER_ROW; number++) {
    seats.push({ id: `${VENUE}:${sector}:${row}:${number}`, sector, row, number });
  }
}
// A fixed pattern, so every run measures the same thing.
const taken = seats.filter((_, index) => (index * 2654435761) % 1000 < TAKEN_SHARE * 1000);
const holdSize = 10;
const statements = [];
for (let from = 0; from < taken.length; from += holdSize) {
  const holdId = randomUUID();
  const buyer = randomUUID();
  statements.push(`insert into holds (id, user_id, event_id, performance_id, idempotency_key, status, expires_at)
    values ('${holdId}', '${buyer}', '${eventId}', '${performanceId}', 'load-${holdId}', 'SOLD', now() + interval '1 day');`);
  const rows = taken.slice(from, from + holdSize).map(
    (seat) => `('${eventId}', '${performanceId}', '${seat.id}', '${holdId}', '${seat.sector}', '${seat.sector}',
      '${seat.sector}', '${seat.row}', ${seat.number}, '1', 1000000)`);
  statements.push(`insert into seat_claims (event_id, performance_id, seat_id, hold_id, sector_id, zone_id,
    sector_name, row_label, seat_number, gate, price) values ${rows.join(',')};`);
}
psql(statements.join('\n'));
writeFileSync(new URL('./.event', import.meta.url), `${eventId} ${performanceId}\n`);
console.log(`Event ${eventId}, performance ${performanceId}: ${seats.length} places, ${taken.length} taken.`);
