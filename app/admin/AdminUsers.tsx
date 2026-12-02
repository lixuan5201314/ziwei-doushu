'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { validatePassword } from '@/lib/auth/validation';
import styles from './admin.module.css';

interface UserItem {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  isSuperAdmin: boolean;
  status: 'active' | 'disabled';
  createdAt: string;
  lastLoginAt: string | null;
}

type AccountChanges = Partial<Pick<UserItem, 'name' | 'role' | 'status'>>;

async function patchUser(id: string, changes: AccountChanges | { password: string }): Promise<UserItem> {
  const response = await fetch(`/api/admin/users/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  }).catch(() => { throw new Error('未能确认修改结果，请检查连接后重试'); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.user) throw new Error(result?.message || '未能确认修改结果，请重新查询');
  return result.user;
}

function PasswordDialog({ user, isSelf, onClose, onSaved }: {
  user: UserItem;
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const close = () => {
    dialogRef.current?.close();
    onClose();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    passwordRef.current?.focus();
    return () => dialog?.close();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const password = passwordRef.current?.value || '';
    const validation = validatePassword(password);
    if (validation) {
      setError(validation);
      passwordRef.current?.focus();
      return;
    }
    if (password !== confirmRef.current?.value) {
      setError('两次输入的密码不一致');
      confirmRef.current?.focus();
      return;
    }
    setError('');
    setSaving(true);
    try {
      await patchUser(user.id, { password });
      dialogRef.current?.close();
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '密码修改失败，请重试');
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialogRef} className={styles.passwordDialog} aria-labelledby="password-title" aria-describedby="password-account password-impact"
      onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}>
      <form className={styles.passwordForm} onSubmit={submit} onChange={() => setError('')}>
        <header><h2 id="password-title">修改密码</h2><p id="password-account">{user.email}</p></header>
        <label><span>新密码</span><input ref={passwordRef} type="password" autoComplete="new-password" maxLength={128} required readOnly={saving} aria-describedby="password-rule" /></label>
        <small id="password-rule" className={styles.passwordHint}>至少 8 位，同时包含字母和数字</small>
        <label><span>确认密码</span><input ref={confirmRef} type="password" autoComplete="new-password" maxLength={128} required readOnly={saving} /></label>
        <p className={styles.passwordImpact} id="password-impact">{isSelf ? '修改后需要使用新密码重新登录。' : '修改后，该账号在所有设备上都需要重新登录。'}</p>
        {error && <p className={styles.dialogError} role="alert">{error}</p>}
        <div className={styles.passwordActions}>
          <button type="button" className={styles.secondaryButton} disabled={saving} onClick={close}>取消</button>
          <button type="submit" disabled={saving}>{saving ? '正在修改…' : '确认修改'}</button>
        </div>
      </form>
    </dialog>
  );
}

export default function AdminUsers({ currentUserId, currentUserName, isSuperAdmin }: { currentUserId: string; currentUserName: string; isSuperAdmin: boolean }) {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, AccountChanges>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState('');
  const [notice, setNotice] = useState({ id: '', text: '' });
  const [passwordUser, setPasswordUser] = useState<UserItem | null>(null);
  const searchRequest = useRef<AbortController | null>(null);

  const loadUsers = useCallback(async (query = '') => {
    searchRequest.current?.abort();
    const request = new AbortController();
    searchRequest.current = request;
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`/api/admin/users?search=${encodeURIComponent(query)}`, { cache: 'no-store', signal: request.signal });
      const result = await response.json();
      if (request.signal.aborted) return;
      if (response.ok) setUsers(result.users);
      else setLoadError(result.message || '账号列表加载失败，请重新搜索');
    } catch {
      if (!request.signal.aborted) setLoadError('账号列表加载失败，请检查连接后重新搜索');
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
    return () => searchRequest.current?.abort();
  }, [loadUsers]);

  const updateDraft = (id: string, change: AccountChanges) => {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...change } }));
    if (notice.id === id) setNotice({ id: '', text: '' });
  };

  const save = async (user: UserItem, changes: AccountChanges) => {
    if (savingId || loading) return;
    setSavingId(user.id);
    setNotice({ id: '', text: '' });
    try {
      const saved = await patchUser(user.id, changes);
      setUsers((current) => current.map((item) => item.id === saved.id ? saved : item));
      setDrafts((current) => {
        const next = { ...current };
        delete next[user.id];
        return next;
      });
      setNotice({ id: user.id, text: '账号信息已保存' });
    } catch (cause) {
      setNotice({ id: user.id, text: cause instanceof Error ? cause.message : '保存失败，请重试' });
    } finally {
      setSavingId('');
    }
  };

  return (
    <main className={styles.page}>
      <aside className={styles.sidebar}>
        <Link className={styles.brand} href="/">紫微研究</Link>
        <nav><Link className={styles.active} href="/admin" aria-current="page">账号管理</Link>{isSuperAdmin && <Link href="/admin/advanced">高级后台</Link>}<Link href="/chart">排盘工具</Link><Link href="/account">我的账号</Link></nav>
        <p>{currentUserName}</p>
      </aside>
      <section className={styles.main}>
        <header><div><p>管理后台</p><h1>账号管理</h1></div><Link href="/">返回网站</Link></header>
        <div className={styles.stats}><div><span>当前列表</span><strong>{users.length}</strong></div><div><span>管理员</span><strong>{users.filter((user) => user.role === 'admin').length}</strong></div><div><span>已停用</span><strong>{users.filter((user) => user.status === 'disabled').length}</strong></div></div>
        <form className={styles.search} role="search" onSubmit={(event) => { event.preventDefault(); if (!savingId) void loadUsers(search); }}>
          <input type="search" aria-label="按邮箱或称呼搜索账号" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索邮箱或称呼" />
          <button type="submit" disabled={Boolean(savingId)}>搜索</button>
        </form>
        {loadError && <p className={styles.message} role="alert">{loadError}</p>}
        <div className={styles.tableWrap}>
          <table aria-label="账号列表" aria-busy={loading} role="table">
            <thead role="rowgroup"><tr role="row"><th scope="col">账号</th><th scope="col">称呼</th><th scope="col">权限</th><th scope="col">状态</th><th scope="col">注册时间</th><th scope="col">最近登录</th><th scope="col">操作</th></tr></thead>
            <tbody role="rowgroup">
              {users.map((user) => {
                const readOnly = user.isSuperAdmin && user.id !== currentUserId;
                const isSaving = savingId === user.id;
                const edit = { ...user, ...drafts[user.id] };
                const changes: AccountChanges = {};
                if (edit.name !== user.name) changes.name = edit.name;
                if (edit.role !== user.role) changes.role = edit.role;
                if (edit.status !== user.status) changes.status = edit.status;
                const dirty = Object.keys(changes).length > 0;
                return <tr key={user.id} className={styles.userRow} role="row">
                  <td className={styles.email} role="cell"><strong>{user.email}</strong>{user.id === currentUserId && <small>当前账号</small>}</td>
                  <td data-label="称呼" role="cell"><input aria-label={`${user.email} 的称呼`} value={edit.name} maxLength={50} disabled={readOnly || isSaving} onChange={(event) => updateDraft(user.id, { name: event.target.value })} /></td>
                  <td data-label="权限" role="cell">{user.isSuperAdmin ? '高级管理员' : <select aria-label={`${user.email} 的权限`} value={edit.role} disabled={isSaving || user.id === currentUserId} onChange={(event) => updateDraft(user.id, { role: event.target.value as UserItem['role'] })}><option value="user">普通用户</option><option value="admin">管理员</option></select>}</td>
                  <td data-label="状态" role="cell"><select aria-label={`${user.email} 的状态`} value={edit.status} disabled={readOnly || isSaving || user.id === currentUserId} onChange={(event) => updateDraft(user.id, { status: event.target.value as UserItem['status'] })}><option value="active">正常</option><option value="disabled">停用</option></select></td>
                  <td data-label="注册时间" role="cell">{new Date(user.createdAt).toLocaleDateString('zh-CN')}</td>
                  <td data-label="最近登录" role="cell">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString('zh-CN') : '未登录'}</td>
                  <td className={styles.actionCell} role="cell">{!readOnly && <>
                    <div className={styles.actions}>
                      <button type="button" onClick={() => void save(user, changes)} disabled={!dirty || loading || Boolean(savingId)}>{isSaving ? '正在保存…' : '保存'}</button>
                      <button className={styles.secondaryButton} type="button" aria-haspopup="dialog" disabled={loading || Boolean(savingId)} onClick={() => setPasswordUser(user)}>修改密码</button>
                    </div>
                    <p className={styles.rowNotice} role="status">{notice.id === user.id ? notice.text : ''}</p>
                  </>}</td>
                </tr>;
              })}
              {!loading && !loadError && users.length === 0 && <tr><td colSpan={7} className={styles.empty}>没有匹配的账号</td></tr>}
            </tbody>
          </table>
          {loading && <p role="status" className={styles.loading}>正在加载账号</p>}
        </div>
      </section>
      {passwordUser && <PasswordDialog user={passwordUser} isSelf={passwordUser.id === currentUserId}
        onClose={() => setPasswordUser(null)}
        onSaved={() => {
          if (passwordUser.id === currentUserId) {
            window.location.assign('/auth?returnTo=/admin');
            return;
          }
          setNotice({ id: passwordUser.id, text: '密码已修改，原有登录已注销' });
          setPasswordUser(null);
        }} />}
    </main>
  );
}
