import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  const apiBase = process.env.API_BASE_URL;
  const accessToken = request.cookies.get('flowforge_access')?.value;
  if (apiBase && accessToken) {
    await fetch(`${apiBase.replace(/\/$/, '')}/api/v1/auth/logout`, {
      method: 'POST', headers: { authorization: `Bearer ${accessToken}` }, cache: 'no-store',
    }).catch(() => undefined);
  }
  const response = NextResponse.json({ success: true });
  response.cookies.delete('flowforge_access');
  response.cookies.delete('flowforge_refresh');
  return response;
}
