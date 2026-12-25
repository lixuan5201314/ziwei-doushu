'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './AccountMenu.module.css';

interface UserSummary { name: string; role: 'user' | 'admin'; isSuperAdmin?: boolean }

export default function AccountMenu() {
  const [user, setUser] = useState<UserSummary | null | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/auth/me?view=menu', { cache: 'no-store', signal: controller.signal });
        const result = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setUser(result?.user ?? null);
      } catch {
        if (!controller.signal.aborted) setUser(null);
      }
    };
    queueMicrotask(() => { if (!controller.signal.aborted) void load(); });
    return () => controller.abort();
  }, []);

  if (user === undefined) return <span className={styles.placeholder} aria-hidden="true" />;
  if (!user) return <Link className={styles.login} href="/auth">登录</Link>;

  return (
    <div className={styles.links}>
      {user.isSuperAdmin ? <Link href="/admin/advanced">高级后台</Link> : user.role === 'admin' && <Link href="/admin">后台</Link>}
      <Link className={styles.account} href="/account" title={user.name}>{user.name}</Link>
    </div>
  );
}
