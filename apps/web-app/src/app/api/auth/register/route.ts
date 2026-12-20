import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 });
  const body = await request.json();
  const upstream = await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  });
  const payload = await upstream.json().catch(() => ({ message: 'Authentication service returned an invalid response.' }));
  if (!upstream.ok) return NextResponse.json(payload, { status: upstream.status });
  const response = NextResponse.json({
    user: payload.user, workspaces: payload.workspaces,
    emailVerified: payload.emailVerified, verificationRequired: payload.verificationRequired,
  });
  if (!payload.verificationRequired) {
    const secure = process.env.NODE_ENV === 'production';
    response.cookies.set('flowforge_access', payload.accessToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 15 * 60 });
    response.cookies.set('flowforge_refresh', payload.refreshToken, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
  }
  return response;
}
