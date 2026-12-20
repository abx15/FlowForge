import { NextRequest, NextResponse } from 'next/server';
import { postToApi, setSessionCookies } from '../../../../lib/upstream';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const result = await postToApi(request, 'auth/login', 'Authentication service returned an invalid response.');
  if (!result.ok) return result.response;
  const { upstream, payload } = result;
  if (!upstream.ok) return NextResponse.json(payload, { status: upstream.status });
  const response = NextResponse.json({ user: payload.user });
  setSessionCookies(response, payload, { access: 'flowforge_admin_access', refresh: 'flowforge_admin_refresh' });
  return response;
}
