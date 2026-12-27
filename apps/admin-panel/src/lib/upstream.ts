import { NextRequest, NextResponse } from 'next/server';

// Render free instances sleep when idle; a cold start can take close to a minute.
const UPSTREAM_TIMEOUT_MS = 20_000;
export const API_WAKING_MESSAGE = 'Server abhi start ho raha hai. Kuch second baad dobara try karein.';


const API_READY_TIMEOUT_MS = 35_000;
const API_HEALTH_TIMEOUT_MS = 5_000;

// Retry readiness checks while a free Render instance is waking up.
export async function waitForApiReady(apiBase: string): Promise<boolean> {
  const deadline = Date.now() + API_READY_TIMEOUT_MS;
  const healthUrl = `${apiBase.replace(/\/$/, '')}/health/ready`;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    try {
      const response = await fetch(healthUrl, {
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.min(API_HEALTH_TIMEOUT_MS, remaining)),
      });
      if (response.ok) return true;
    } catch {
      // The sleeping instance may refuse or time out on its first requests.
    }
    const delay = Math.min(1_500, deadline - Date.now());
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return false;
}

type UpstreamResult =
  | { ok: true; upstream: Response; payload: any }
  | { ok: false; response: NextResponse };

/** POSTs the request's JSON body to the API with a timeout, error handling and client-IP forwarding. */
export async function postToApi(request: NextRequest, path: string, fallbackMessage: string): Promise<UpstreamResult> {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return { ok: false, response: NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 }) };

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return { ok: false, response: NextResponse.json({ message: 'Invalid request body.' }, { status: 400 }) };

  const ready = await waitForApiReady(apiBase);
  if (!ready) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: API_WAKING_MESSAGE, retryable: true },
        { status: 503, headers: { 'retry-after': '10' } },
      ),
    };
  }

  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (clientIp) headers['x-forwarded-for'] = clientIp;

  try {
    const upstream = await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/${path}`, {
      method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const payload = await upstream.json().catch(() => ({ message: fallbackMessage }));
    // Render returns an HTML 502/503 page while an instance is waking up.
    if (upstream.status === 502 || upstream.status === 503 || upstream.status === 504) {
      return { ok: false, response: NextResponse.json({ message: API_WAKING_MESSAGE }, { status: 503 }) };
    }
    return { ok: true, upstream, payload };
  } catch {
    return { ok: false, response: NextResponse.json({ message: API_WAKING_MESSAGE }, { status: 503 }) };
  }
}

export function setSessionCookies(response: NextResponse, tokens: { accessToken: string; refreshToken: string }, names = { access: 'flowforge_access', refresh: 'flowforge_refresh' }) {
  const secure = process.env.NODE_ENV === 'production';
  response.cookies.set(names.access, tokens.accessToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 15 * 60 });
  response.cookies.set(names.refresh, tokens.refreshToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
}
