import { NextRequest, NextResponse } from 'next/server';
import { postToApi, setSessionCookies } from '../../../../lib/upstream';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const result = await postToApi(request, 'auth/register', 'Authentication service returned an invalid response.');
  if (!result.ok) return result.response;
  const { upstream, payload } = result;
  if (!upstream.ok) return NextResponse.json(payload, { status: upstream.status });
  const response = NextResponse.json({
    user: payload.user, workspaces: payload.workspaces,
    emailVerified: payload.emailVerified, verificationRequired: payload.verificationRequired,
  });
  if (!payload.verificationRequired) setSessionCookies(response, payload);
  return response;
}
