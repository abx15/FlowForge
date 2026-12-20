import { NextRequest, NextResponse } from 'next/server';
import { refreshCoordinator } from '../../../../lib/refresh-coordinator';

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 });
  const base = apiBase.replace(/\/$/, '');
  const { path } = await context.params;
  const url = new URL(`${base}/api/v1/${path.map(encodeURIComponent).join('/')}`);
  request.nextUrl.searchParams.forEach((value, key) => url.searchParams.set(key, value));
  const headers = new Headers();
  const workspaceId = request.headers.get('x-workspace-id');
  if (workspaceId) headers.set('x-workspace-id', workspaceId);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;
  const send = (token: string) => {
    const upstreamHeaders = new Headers(headers);
    upstreamHeaders.set('authorization', `Bearer ${token}`);
    return fetch(url, { method: request.method, headers: upstreamHeaders, body, cache: 'no-store' });
  };

  let accessToken = request.cookies.get('flowforge_access')?.value;
  let refreshToken = request.cookies.get('flowforge_refresh')?.value;
  let rotated = false;
  let clearCookies = false;
  let upstream: Response;

  if (accessToken) {
    upstream = await send(accessToken);
  } else {
    upstream = new Response(JSON.stringify({ message: 'Not authenticated.' }), { status: 401, headers: { 'content-type': 'application/json' } });
  }

  if (upstream.status === 401 && refreshToken) {
    // Concurrent requests share one refresh (tokens rotate, so only the first exchange can succeed).
    let refreshStatus = 0; // 0 = network error / timeout
    const refreshed = await refreshCoordinator.refresh(refreshToken, async () => {
      const res = await fetch(`${base}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(55_000),
      }).catch(() => null);
      refreshStatus = res?.status ?? 0;
      if (!res?.ok) return null;
      const json = await res.json().catch(() => null);
      return json?.accessToken && json?.refreshToken ? { accessToken: json.accessToken as string, refreshToken: json.refreshToken as string } : null;
    });
    if (refreshed) {
      accessToken = refreshed.accessToken;
      refreshToken = refreshed.refreshToken;
      rotated = true;
      upstream = await send(accessToken);
    } else if (refreshStatus >= 400 && refreshStatus < 500) {
      // The API said the refresh token is invalid/expired: the session is really over.
      clearCookies = true;
    }
    // Network errors / 5xx (e.g. a sleeping Render instance) must NOT sign the user out.
  }

  const responseBody = await upstream.arrayBuffer();
  const response = new NextResponse(responseBody, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
  if (rotated) {
    const secure = process.env.NODE_ENV === 'production';
    response.cookies.set('flowforge_access', accessToken!, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 15 * 60 });
    response.cookies.set('flowforge_refresh', refreshToken!, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
  }
  if (clearCookies) {
    response.cookies.delete('flowforge_access');
    response.cookies.delete('flowforge_refresh');
  }
  return response;
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
