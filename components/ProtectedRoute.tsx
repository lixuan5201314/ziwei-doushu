import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';

export async function requireSignIn(returnTo: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/auth?returnTo=${encodeURIComponent(returnTo)}`);
}

export default async function ProtectedRoute({
  children,
  returnTo,
}: {
  children: ReactNode;
  returnTo: string;
}) {
  await requireSignIn(returnTo);
  return <>{children}</>;
}
