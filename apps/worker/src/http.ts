import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const MAX_RESPONSE_BYTES = 256 * 1024;
const TIMEOUT_MS = 10_000;

const privateV4 = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) privateV4.addSubnet(address, prefix);

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const reservedV6 = new BlockList();
reservedV6.addSubnet('2001::', 32, 'ipv6');
reservedV6.addSubnet('2001:db8::', 32, 'ipv6');
reservedV6.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !privateV4.check(address);
  if (isIP(address) === 6) return globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6');
  return false;
}

const blocked = () => new Error('HTTP_BLOCKED: Requests to private or local addresses are not allowed.');

// Validating inside the socket's own lookup prevents DNS rebinding between check and connect.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4);
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) return callback(blocked(), '', 4);
    if (options.all) return (callback as any)(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

export async function performHttpRequest(input: { url: string; method: string; body?: string; idempotencyKey: string }): Promise<{ status: number; body: unknown }> {
  const url = new URL(input.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Only http and https URLs are supported.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw blocked();
  const method = input.method.toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Error(`Unsupported HTTP method: ${method}`);
  const body = method === 'GET' ? undefined : input.body || undefined;

  const headers: Record<string, string> = { 'user-agent': 'FlowForge', 'idempotency-key': input.idempotencyKey };
  if (body) {
    let json = true;
    try { JSON.parse(body); } catch { json = false; }
    headers['content-type'] = json ? 'application/json' : 'text/plain';
    headers['content-length'] = String(Buffer.byteLength(body));
  }

  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const request = client.request(url, { method, headers, lookup: publicLookup, agent: false, signal: AbortSignal.timeout(TIMEOUT_MS) }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) request.destroy(new Error('HTTP response is larger than 256 KB.'));
        else chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => {
        const status = response.statusCode ?? 0;
        if (status < 200 || status >= 300) return reject(new Error(`HTTP request failed with status ${status}.`));
        const text = Buffer.concat(chunks).toString('utf8');
        try { resolve({ status, body: JSON.parse(text) }); } catch { resolve({ status, body: text }); }
      });
    });
    request.on('error', reject);
    request.end(body);
  });
}
