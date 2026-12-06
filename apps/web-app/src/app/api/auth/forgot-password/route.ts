import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 });
  const body = await request.json();
  const upstream = await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/auth/forgot-password`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  });
  const payload = await upstream.json().catch(() => ({ message: 'Unable to request password reset.' }));
  return NextResponse.json(payload, { status: upstream.status });
}
