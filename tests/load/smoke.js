import http from 'k6/http';
import { check, sleep } from 'k6';
import { fail } from 'k6';

const baseUrl = (__ENV.BASE_URL || '').replace(/\/$/, '');
if (!baseUrl) fail('Set BASE_URL to a non-production staging API URL.');
if (__ENV.LOAD_TEST_CONFIRMATION !== 'yes') fail('Set LOAD_TEST_CONFIRMATION=yes after confirming this is a staging target.');
if (/production|onrender\.com/i.test(baseUrl)) fail('This smoke test refuses production hostnames.');

export const options = {
  vus: 5,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800'],
  },
};

export default function () {
  const response = http.get(`${baseUrl}/health`);
  check(response, {
    'health endpoint returns 200': (r) => r.status === 200,
    'health response is JSON': (r) => (r.headers['Content-Type'] || '').includes('application/json'),
  });
  sleep(1);
}
