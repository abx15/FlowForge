import { NextRequest, NextResponse } from 'next/server';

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
    const refreshResponse = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    }).catch(() => null);
    if (refreshResponse?.ok) {
      const refreshed = await refreshResponse.json();
      accessToken = refreshed.accessToken;
      refreshToken = refreshed.refreshToken;
      rotated = Boolean(accessToken && refreshToken);
      if (rotated) upstream = await send(accessToken!);
    } else {
      clearCookies = true;
    }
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
