import { NextResponse } from 'next/server';
import { waitForApiReady } from '../../../../lib/upstream';

export const maxDuration = 50;

export async function GET() {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ status: 'unconfigured' }, { status: 503 });

  const ready = await waitForApiReady(apiBase);
  if (!ready) {
    return NextResponse.json(
      { status: 'waking', retryable: true },
      { status: 503, headers: { 'retry-after': '10' } },
    );
  }

  return NextResponse.json({ status: 'ready' });
}
