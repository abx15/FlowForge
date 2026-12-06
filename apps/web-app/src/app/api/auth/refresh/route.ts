import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const apiBase = process.env.API_BASE_URL;
  const refreshToken = request.cookies.get('flowforge_refresh')?.value;
  if (!apiBase || !refreshToken) return NextResponse.json({ message: 'Session expired. Please sign in again.' }, { status: 401 });
  const upstream = await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/auth/refresh`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }), cache: 'no-store',
  });
  const payload = await upstream.json().catch(() => ({ message: 'Unable to refresh session.' }));
  if (!upstream.ok) {
    const response = NextResponse.json(payload, { status: upstream.status });
    response.cookies.delete('flowforge_access');
    response.cookies.delete('flowforge_refresh');
    return response;
  }
  const response = NextResponse.json({ success: true, user: payload.user, workspaces: payload.workspaces });
  const secure = process.env.NODE_ENV === 'production';
  response.cookies.set('flowforge_access', payload.accessToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 15 * 60 });
  response.cookies.set('flowforge_refresh', payload.refreshToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
  return response;
}
