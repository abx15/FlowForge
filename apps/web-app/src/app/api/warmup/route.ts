import { NextResponse } from 'next/server';

export const maxDuration = 60;

// Fire-and-forget: the login page calls this so a sleeping API starts booting before the user submits.
export async function GET() {
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ status: 'unconfigured' }, { status: 503 });
  try {
    const res = await fetch(`${apiBase.replace(/\/$/, '')}/health`, { cache: 'no-store', signal: AbortSignal.timeout(55_000) });
    return NextResponse.json({ status: res.ok ? 'ready' : 'degraded' });
  } catch {
    return NextResponse.json({ status: 'waking' });
  }
}
