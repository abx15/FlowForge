import { NextRequest, NextResponse } from 'next/server';
import { postToApi } from '../../../../../lib/upstream';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const result = await postToApi(request, 'auth/verify-email/code', 'Unable to verify email.');
  if (!result.ok) return result.response;
  return NextResponse.json(result.payload, { status: result.upstream.status });
}
