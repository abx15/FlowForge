import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { executeSandboxedCode, isCodeExecutionAllowed } from './sandbox';

function loadLocalEnv(): void {
  try {
    process.loadEnvFile?.();
  } catch {
    // Environment variables may already be injected by the runtime.
  }
}

loadLocalEnv();

const executeSchema = z.object({
  code: z.string().min(1).max(16_384),
  input: z.record(z.string(), z.unknown()).optional(),
  timeoutMs: z.number().int().min(50).max(5000).optional(),
});

function isAuthorized(headerValue: string | string[] | undefined): boolean {
  const expected = process.env.INTERNAL_SERVICE_SECRET;
  if (!expected) {
    return process.env.NODE_ENV !== 'production';
  }
  const provided = Array.isArray(headerValue) ? headerValue[0] ?? '' : headerValue ?? '';
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(provided);
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

function sendJson(res: http.ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req: http.IncomingMessage, maxBytes = 65_536): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url?.split('?')[0] ?? '/';

  if (req.method === 'GET' && url === '/health') {
    const memoryRssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 100) / 100;
    sendJson(res, 200, {
      status: 'ok',
      service: '@flowforge/private-service',
      uptimeSeconds: Math.round(process.uptime()),
      memoryRssMb,
    });
    return;
  }

  if (req.method === 'POST' && url === '/internal/sandbox/execute') {
    if (!isCodeExecutionAllowed()) {
      sendJson(res, 503, { message: 'Code execution is disabled in production until an OS-isolated runtime is configured.' });
      return;
    }
    if (!isAuthorized(req.headers['x-internal-secret'])) {
      sendJson(res, 401, { message: 'Unauthorized internal request.' });
      return;
    }

    let rawBody: unknown;
    try {
      rawBody = await readJsonBody(req);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { message: 'Request payload exceeds 64KB limit.' });
      } else {
        sendJson(res, 400, { message: 'Invalid JSON request body.' });
      }
      return;
    }

    const parsed = executeSchema.safeParse(rawBody);
    if (!parsed.success) {
      sendJson(res, 400, {
        message: 'Invalid sandbox execution request.',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }

    const result = executeSandboxedCode(parsed.data);
    sendJson(res, result.ok ? 200 : 422, result);
    return;
  }

  sendJson(res, 404, { message: 'Route not found.' });
});

const port = Number(process.env.PRIVATE_SERVICE_PORT ?? process.env.PORT ?? 4010);
server.listen(port, '0.0.0.0', () => {
  console.info(JSON.stringify({ service: '@flowforge/private-service', status: 'listening', port }));
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
