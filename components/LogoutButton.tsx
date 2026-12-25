'use client';

import { useState } from 'react';

export default function LogoutButton({ className }: { className?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const logout = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', signal: AbortSignal.timeout(15_000) });
      if (!response.ok || !(await response.json()).ok) throw new Error();
      window.location.replace('/');
    } catch {
      setLoading(false);
      setError('未能确认退出，请检查网络后重试。');
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={logout} disabled={loading}>{loading ? '正在退出' : '退出登录'}</button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
