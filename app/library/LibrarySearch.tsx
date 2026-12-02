'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import styles from './LibrarySearch.module.css';

export default function LibrarySearch({ initialQuery = '' }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (!term || isPending) return;
    startTransition(() => router.push(`/library/search?q=${encodeURIComponent(term)}`));
  }

  return (
    <form role="search" action="/library/search" onSubmit={submit} className={styles.form}>
      <input
        type="search"
        name="q"
        aria-label="搜索古籍原文"
        placeholder="例如：七杀朝斗"
        value={query}
        onChange={event => setQuery(event.target.value)}
        required
      />
      <button type="submit" disabled={isPending || !query.trim()} aria-busy={isPending}>
        {isPending ? '搜索中' : '搜索'}
      </button>
    </form>
  );
}
