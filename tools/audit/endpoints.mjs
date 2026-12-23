/**
 * Read-only: lists every HTTP endpoint of the backend with its security rule.
 *
 *   node tools/audit/endpoints.mjs            # markdown table
 *   node tools/audit/endpoints.mjs --json
 *
 * It reads the controllers' annotations (class and method level @PreAuthorize, @RateLimited,
 * @RequestMapping paths) and the URL rules of SecurityConfig. It does not run anything.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../../backend/src/main/java/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const verbs = { GetMapping: 'GET', PostMapping: 'POST', PutMapping: 'PUT', DeleteMapping: 'DELETE', PatchMapping: 'PATCH' };

function* javaFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* javaFiles(path);
    else if (name.endsWith('.java')) yield path;
  }
}

/** The first string literal of an annotation's arguments, or ''. */
function pathOf(args) {
  const match = args?.match(/"([^"]*)"/);
  return match ? match[1] : '';
}

function annotation(text, name) {
  const match = text.match(new RegExp(`@${name}(?:\\(((?:[^()]|\\([^()]*\\))*)\\))?`));
  return match ? (match[1] ?? '') : null;
}

const rows = [];
for (const file of javaFiles(root)) {
  const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  if (!/@(Rest)?Controller\b/.test(source)) continue;
  const classStart = source.search(/\n(public\s+)?(final\s+)?class\s/);
  const header = source.slice(0, classStart);
  const base = pathOf(annotation(header, 'RequestMapping'));
  const classAuth = annotation(header, 'PreAuthorize');
  const body = source.slice(classStart);
  // One chunk per method: annotations up to the opening brace of the signature.
  const chunks = body.split(/\n(?=\s*@(?:Get|Post|Put|Delete|Patch|Request)Mapping)/).slice(1);
  for (const chunk of chunks) {
    const head = chunk.slice(0, chunk.search(/\{\s*\n|;\s*\n/) + 1);
    const verb = Object.keys(verbs).find((name) => head.includes(`@${name}`));
    const method = verb ? verbs[verb] : (head.match(/RequestMethod\.(\w+)/)?.[1] ?? 'ANY');
    const mapping = pathOf(annotation(head, verb ?? 'RequestMapping'));
    const auth = annotation(head, 'PreAuthorize') ?? classAuth;
    const limited = annotation(head, 'RateLimited');
    rows.push({
      method,
      path: `${base}/${mapping}`.replace(/\/+/g, '/').replace(/\/$/, '') || '/',
      auth: auth ? auth.replace(/^"|"$/g, '').replace(/\\"/g, '"') : null,
      rateLimited: limited === null ? null : pathOf(limited),
      file: `${relative(root, file).replace(/\\/g, '/')}`,
    });
  }
}
// Annotation text inside records and comments can look like a mapping: keep real ones only.
for (let i = rows.length - 1; i >= 0; i--) if (rows[i].method === 'ANY') rows.splice(i, 1);
rows.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));

// URL rules of the filter chain.
const config = [...javaFiles(root)].find((f) => f.endsWith('SecurityConfig.java'));
const rules = readFileSync(config, 'utf8')
  .split('\n')
  .filter((line) => /requestMatchers|anyRequest|permitAll|authenticated\(\)/.test(line))
  .map((line) => line.trim());

/** Public when a permitAll rule of SecurityConfig matches; everything else under /api needs a token. */
const permitted = [];
const text = readFileSync(config, 'utf8').replace(/\s+/g, ' ');
for (const match of text.matchAll(/requestMatchers\(\s*(?:HttpMethod\.(\w+),\s*)?((?:"[^"]*"(?:,\s*)?)+)\)\s*\.permitAll/g)) {
  permitted.push({ method: match[1] ?? '*', paths: [...match[2].matchAll(/"([^"]*)"/g)].map((m) => m[1]) });
}
const glob = (pattern) =>
  new RegExp('^' + pattern.replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
for (const row of rows) {
  const concrete = row.path.replace(/\{[^}]+\}/g, 'x');
  const open = permitted.some(
    (rule) => (rule.method === '*' || rule.method === row.method) && rule.paths.some((pattern) => glob(pattern).test(concrete)),
  );
  row.access = open ? 'public' : 'token';
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ rules, endpoints: rows }, null, 2));
} else {
  console.log('| Method | Path | Access | Method security | Rate limit | Controller |');
  console.log('|---|---|---|---|---|---|');
  for (const row of rows) {
    const auth = row.auth ? `\`${row.auth.replace(/\|/g, '\\|')}\`` : '—';
    console.log(`| ${row.method} | \`${row.path}\` | ${row.access} | ${auth} | ${row.rateLimited ?? ''} | ${row.file} |`);
  }
  console.log('\nURL rules in SecurityConfig:\n');
  for (const rule of rules) console.log(`- \`${rule}\``);
}
