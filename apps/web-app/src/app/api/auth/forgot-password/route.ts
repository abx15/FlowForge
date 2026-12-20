import { NextRequest, NextResponse } from 'next/server';
import { postToApi } from '../../../../lib/upstream';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const result = await postToApi(request, 'auth/forgot-password', 'Unable to request password reset.');
  if (!result.ok) return result.response;
  return NextResponse.json(result.payload, { status: result.upstream.status });
}
