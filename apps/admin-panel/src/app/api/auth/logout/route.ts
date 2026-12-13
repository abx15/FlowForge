import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const apiBase = process.env.API_BASE_URL;
  const refreshToken = request.cookies.get('flowforge_admin_refresh')?.value;
  if (apiBase && refreshToken) {
    await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/auth/logout`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }), cache: 'no-store',
    }).catch(() => undefined);
  }
  const response = NextResponse.json({ success: true });
  response.cookies.delete('flowforge_admin_access');
  response.cookies.delete('flowforge_admin_refresh');
  return response;
}
