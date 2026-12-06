import { NextRequest, NextResponse } from 'next/server';

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const token = request.cookies.get('flowforge_access')?.value;
  if (!token) return NextResponse.json({ message: 'Not authenticated.' }, { status: 401 });
  const apiBase = process.env.API_BASE_URL;
  if (!apiBase) return NextResponse.json({ message: 'API_BASE_URL is not configured.' }, { status: 503 });
  const { path } = await context.params;
  const url = new URL(`${apiBase.replace(/\/$/, '')}/api/v1/${path.map(encodeURIComponent).join('/')}`);
  request.nextUrl.searchParams.forEach((value, key) => url.searchParams.set(key, value));
  const headers = new Headers();
  headers.set('authorization', `Bearer ${token}`);
  const workspaceId = request.headers.get('x-workspace-id');
  if (workspaceId) headers.set('x-workspace-id', workspaceId);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const upstream = await fetch(url, { method: request.method, headers, body: hasBody ? await request.arrayBuffer() : undefined, cache: 'no-store' });
  const body = await upstream.arrayBuffer();
  return new NextResponse(body, { status: upstream.status, headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' } });
}
export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
