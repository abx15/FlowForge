import { NextRequest, NextResponse } from 'next/server';

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 });
  const base = apiBase.replace(/\/$/, '');
  const { path } = await context.params;
  const url = new URL(`${base}/api/v1/${path.map(encodeURIComponent).join('/')}`);
  request.nextUrl.searchParams.forEach((value, key) => url.searchParams.set(key, value));
  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;
  const send = (token: string) => {
    const upstreamHeaders = new Headers(headers);
    upstreamHeaders.set('authorization', `Bearer ${token}`);
    return fetch(url, { method: request.method, headers: upstreamHeaders, body, cache: 'no-store' });
  };

  let accessToken = request.cookies.get('flowforge_admin_access')?.value;
  const refreshToken = request.cookies.get('flowforge_admin_refresh')?.value;
  let upstream: Response;
  if (accessToken) upstream = await send(tokens.accessToken);
  else upstream = new Response(JSON.stringify({ message: 'Not authenticated.' }), { status: 401, headers: { 'content-type': 'application/json' } });

  let rotated: { accessToken: string; refreshToken: string } | null = null;
  if (upstream.status === 401 && refreshToken) {
    const refreshResponse = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }), cache: 'no-store',
    }).catch(() => null);
    if (refreshResponse?.ok) {
      const tokens = await refreshResponse.json();
      if (tokens.accessToken && tokens.refreshToken) {
        accessToken = tokens.accessToken;
        rotated = { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
        upstream = await send(accessToken);
      }
    }
  }

  const response = new NextResponse(await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
  });
  if (rotated) {
    const secure = process.env.NODE_ENV === 'production';
    response.cookies.set('flowforge_admin_access', rotated.accessToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 15 * 60 });
    response.cookies.set('flowforge_admin_refresh', rotated.refreshToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
  } else if (upstream.status === 401 && refreshToken) {
    response.cookies.delete('flowforge_admin_access');
    response.cookies.delete('flowforge_admin_refresh');
  }
  return response;
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
