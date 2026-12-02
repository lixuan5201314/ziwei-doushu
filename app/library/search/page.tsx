import Link from 'next/link';
import { searchClassics, getParagraphById } from '@/lib/classics';
import LibrarySearch from '../LibrarySearch';
import styles from '../LibrarySearch.module.css';

export const metadata = { title: '搜索 · 古籍原典库' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: rawQuery } = await searchParams;
  const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  const hits = query ? searchClassics(query, 50) : [];

  return (
    <main className={styles.resultsPage}>
      <nav className={styles.resultsNav} aria-label="古籍导航">
        <Link href="/library">返回古籍库</Link>
        <Link href="/">首页</Link>
      </nav>
      <div className="max-w-3xl mx-auto px-6 py-12">
        <header className={styles.summary}>
          <h1>古籍搜索</h1>
          {query && <p>「{query}」找到 {hits.length} 条原文匹配{hits.length === 50 ? '，最多显示 50 条' : ''}</p>}
        </header>
        <LibrarySearch key={query} initialQuery={query} />

        {hits.length === 0 ? (
          <p className={styles.empty}>
            {query ? '未找到匹配原文。可以试试较短的关键词，如「化忌」或「紫微」。' : '输入关键词搜索古籍原文。'}
          </p>
        ) : (
          <ul className={styles.results}>
            {hits.map(hit => {
              const chapterIndex = getParagraphById(hit.paragraphId)?.chapterIdx ?? 0;
              return (
                <li key={hit.paragraphId}>
                  <Link className={styles.result} href={`/library/${hit.bookSlug}/${chapterIndex}#${hit.paragraphId}`}>
                    <span>《{hit.bookTitle}》{hit.chapterTitle}</span>
                    <p dangerouslySetInnerHTML={{ __html: hit.snippet }} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
