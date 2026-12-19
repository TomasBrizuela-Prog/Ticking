/**
 * Fills the virtual queue of one performance with test buyers, to watch it work locally.
 *
 *   node tools/queue-flood/flood.mjs <eventId> <performanceId> [users] [seconds]
 *
 * It only works against the local profile: it creates the users straight in the local database
 * and signs their access tokens with the local development secret, so it neither needs their
 * passwords nor runs into the rate limits of registering and logging in.
 */
import { spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

const [eventId, performanceId, usersArg = '500', secondsArg = '120'] = process.argv.slice(2);
const users = Number(usersArg);
const seconds = Number(secondsArg);
const api = process.env.TICKING_API_URL ?? 'http://localhost:8080';
const secret = process.env.TICKING_JWT_SECRET ?? 'local-development-secret-not-for-production';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONCURRENCY = 50;
const POLL_EVERY_MS = 10_000;

if (!UUID.test(eventId ?? '') || !UUID.test(performanceId ?? '') || !(users > 0 && users <= 20000)) {
  console.error('Usage: node tools/queue-flood/flood.mjs <eventId> <performanceId> [users] [seconds]');
  process.exit(1);
}
if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname)) {
  console.error('This script only runs against a local backend.');
  process.exit(1);
}

function sql(statements) {
  const psql = ['compose', 'exec', '-T', 'postgres', 'psql', '-v', 'ON_ERROR_STOP=1', '-q'];
  const result = spawnSync('docker', [...psql, '-U', 'ticking', '-d', database()], {
    input: statements,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || String(result.error));
  }
}

function database() {
  return process.env.TICKING_FLOOD_DATABASE ?? 'ticking';
}

/** The same users on every run, so the database does not keep growing. */
function createUsers() {
  const ids = Array.from({ length: users }, (_, index) => {
    const tail = String(index + 1).padStart(12, '0');
    return `f100d000-0000-4000-8000-${tail}`;
  });
  const rows = ids.map(
    (id, index) =>
      `('${id}', 'flood-${index + 1}@flood.invalid', 'Flood ${index + 1}', 'no-login', now(), now())`,
  );
  sql(`INSERT INTO users (id, email, display_name, password_hash, created_at, email_verified_at)
       VALUES ${rows.join(',\n')} ON CONFLICT DO NOTHING;`);
  return ids;
}

function accessToken(userId) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: 'ticking',
    sub: userId,
    iat: now,
    exp: now + 3600,
    jti: randomUUID(),
    roles: ['CUSTOMER'],
  };
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

async function call(method, token) {
  const response = await fetch(`${api}/api/queue/${eventId}/${performanceId}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new Error(`${method} answered ${response.status}: ${await response.text()}`);
  }
  return response.json();
}

async function all(tokens, method) {
  const states = [];
  for (let from = 0; from < tokens.length; from += CONCURRENCY) {
    const batch = tokens.slice(from, from + CONCURRENCY);
    states.push(...(await Promise.all(batch.map((token) => call(method, token)))));
  }
  return states;
}

function summary(states) {
  const counts = {};
  for (const { status } of states) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([status, count]) => `${status} ${count}`)
    .join(', ');
}

const tokens = createUsers().map(accessToken);
console.log(`Joining with ${users} test users...`);
console.log(summary(await all(tokens, 'POST')));

const end = Date.now() + seconds * 1000;
while (Date.now() < end) {
  await new Promise((resolve) => setTimeout(resolve, POLL_EVERY_MS));
  // Asking also keeps each place: whoever stops asking loses it after the grace period.
  console.log(summary(await all(tokens, 'GET')));
}
console.log('Done. The test users stay in the database for the next run.');
