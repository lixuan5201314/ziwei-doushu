import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (new URL(request.url).searchParams.get('view') === 'menu') {
    const summary = user && { name: user.name || user.email, role: user.role, isSuperAdmin: user.isSuperAdmin };
    return NextResponse.json({ user: summary }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({ user });
}
