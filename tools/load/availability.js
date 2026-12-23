// Viewers of a large seated event polling the public availability routes, as the seat map does.
//
//   docker run --rm -i -v "$PWD/tools/load:/scripts" -e BASE_URL=http://host.docker.internal:8080 \
//     -e EVENT_ID=<event> -e PERFORMANCE_ID=<performance> -e VUS=200 -e DURATION=60s \
//     grafana/k6 run /scripts/availability.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const base = __ENV.BASE_URL || 'http://host.docker.internal:8080';
const event = __ENV.EVENT_ID;
const performance = __ENV.PERFORMANCE_ID;

export const options = {
  scenarios: {
    viewers: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 200),
      duration: __ENV.DURATION || '60s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    // Listed so the summary shows each route on its own.
    'http_req_duration{route:availability}': ['p(95)<500'],
    'http_req_duration{route:inventory}': ['p(95)<500'],
  },
};

export default function () {
  const availability = http.get(`${base}/api/events/${event}/availability`, { tags: { route: 'availability' } });
  const inventory = http.get(`${base}/api/events/${event}/inventory?performanceId=${performance}`, {
    tags: { route: 'inventory' },
  });
  check(availability, { 'availability 200': (r) => r.status === 200 });
  check(inventory, { 'inventory 200': (r) => r.status === 200 });
  // The seat map asks again every few seconds.
  sleep(2);
}
