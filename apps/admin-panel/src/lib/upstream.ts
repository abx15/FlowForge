import { NextRequest, NextResponse } from 'next/server';

// Render free instances sleep when idle; a cold start can take close to a minute.
const UPSTREAM_TIMEOUT_MS = 55_000;
export const API_WAKING_MESSAGE = 'Server abhi start ho raha hai. Kuch second baad dobara try karein.';

type UpstreamResult =
  | { ok: true; upstream: Response; payload: any }
  | { ok: false; response: NextResponse };

/** POSTs the request's JSON body to the API with a timeout, error handling and client-IP forwarding. */
export async function postToApi(request: NextRequest, path: string, fallbackMessage: string): Promise<UpstreamResult> {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return { ok: false, response: NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 }) };

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return { ok: false, response: NextResponse.json({ message: 'Invalid request body.' }, { status: 400 }) };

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
