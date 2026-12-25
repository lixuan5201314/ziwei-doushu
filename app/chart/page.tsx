'use client';
import { useEffect, useRef, useState } from 'react';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import ChartBoard from '@/components/ChartBoard';
import ChartDownloads from './ChartDownloads';
import dynamic from 'next/dynamic';
import { formToBirthInfo, getBirthTime } from '@/lib/ziwei/share';
import { BRANCHES } from '@/lib/ziwei/constants';
import type { BirthInfo, ZiweiChart, Palace } from '@/lib/ziwei/types';
import Link from 'next/link';
import styles from './chart.module.css';

const InsightPanel = dynamic(() => import('@/components/InsightPanel'), {
  loading: () => <p role="status">正在加载解读…</p>,
});

interface SavedChartItem {
  id: string;
  label: string;
  birthData: BirthFormState;
  updatedAt: string;
}

export default function ChartPage() {
  const [chart, setChart] = useState<ZiweiChart | null>(null);
  const [selectedPalace, setSelectedPalace] = useState<Palace | null>(null);
  const [currentForm, setCurrentForm] = useState<BirthFormState | null>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const editHeadingRef = useRef<HTMLHeadingElement>(null);
  const returningToForm = useRef(false);
  const [savedCharts, setSavedCharts] = useState<SavedChartItem[]>([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    void fetch('/api/charts', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!active) return;
        if (!response.ok || !Array.isArray(result.charts)) {
          setLoadError(result.message || '保存记录暂时无法加载');
          return;
        }
        // A save can finish before the initial list request returns.
        setSavedCharts((items) => {
          const known = new Set(items.map((item) => item.id));
          return [...items, ...result.charts.filter((item: SavedChartItem) => !known.has(item.id))].slice(0, 50);
        });
      })
      .catch(() => { if (active) setLoadError('保存记录暂时无法加载，请刷新重试'); })
      .finally(() => {
        window.clearTimeout(timeout);
        if (active) setSavedLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const startChart = async (birth: BirthInfo, form: BirthFormState, label?: string) => {
    if (generating) return;
    setGenerating(true);
    let result: ZiweiChart | undefined;
    try {
      const { generateChart } = await import('@/lib/ziwei/algorithm');
      result = generateChart(birth);
      setCurrentForm(form);
      setChart(result);
      setSaveMessage(label ? `已载入：${label}` : '');
    } catch {
      setSaveMessage('命盘生成失败，请检查网络和出生资料后重试。');
    } finally {
      setGenerating(false);
      const summary = result && `${result.wuxingJuName} · 命宫在${BRANCHES[result.mingGongBranch]} · 身宫在${BRANCHES[result.shenGongBranch]}`;
      const { name: _name, longitude: _longitude, ...birthDetails } = birth;
      void fetch('/api/query-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          status: result ? 'success' : 'failed',
          birth: birthDetails,
          result: summary,
        }),
      }).catch(() => {});
    }
  };

  const deleteSaved = async (id: string) => {
    if (deleting || !window.confirm('确认删除这条保存记录吗？')) return;
    setDeleting(id);
    setSaveMessage('');
    try {
      const response = await fetch(`/api/charts/${id}`, { method: 'DELETE', signal: AbortSignal.timeout(15_000) });
      if (response.ok || response.status === 404) {
        setSavedCharts((items) => items.filter((item) => item.id !== id));
      } else {
        setSaveMessage((await response.json()).message || '删除失败');
      }
    } catch {
      setSaveMessage('未能确认删除，请刷新后查看保存记录');
    } finally {
      setDeleting('');
    }
  };

  const saveCurrentChart = async () => {
    if (!currentForm || saving) return;
    setSaving(true);
    setSaveMessage('');
    try {
      const response = await fetch('/api/charts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthData: currentForm }),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json() as { chart?: SavedChartItem; message?: string };
      if (response.ok && result.chart) {
        const savedChart = result.chart;
        setSavedCharts((items) => [savedChart, ...items.filter((item) => item.id !== savedChart.id)].slice(0, 50));
        setSaveMessage('命盘已保存到当前账号');
      } else {
        setSaveMessage(result.message || '保存失败，请稍后重试');
      }
    } catch {
      setSaveMessage('未能确认保存，请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const target = chart ? workspaceRef.current : returningToForm.current ? editHeadingRef.current : null;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
    returningToForm.current = false;
  }, [chart]);

  // ── 未起盘：展示出生信息表单 ──
  if (!chart) {
    return (
      <main className={styles.entry}>
        <Link className={styles.backLink} href="/">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          返回首页
        </Link>
        <header className={styles.intro}>
          <p>紫微斗数排盘</p>
          <h1>建立命盘</h1>
          <span>填写出生日期、时间与地点，系统将按规则生成完整十二宫命盘。</span>
        </header>
        <section className={styles.savedSection}>
          <div className={styles.savedHeader}><div><p>账号记录</p><h2>已保存命盘</h2></div><span>{savedCharts.length} 条</span></div>
          {loadError && <p role="alert" className={styles.savedEmpty}>{loadError}</p>}
          {savedLoading && <p className={styles.savedEmpty}>正在加载</p>}
          {!savedLoading && !loadError && savedCharts.length === 0 && <p className={styles.savedEmpty}>还没有保存记录。生成命盘后可保存到当前账号。</p>}
          {!savedLoading && savedCharts.length > 0 && (
            <div className={styles.savedList}>
              {savedCharts.map((item) => {
                const timeLabel = item.birthData.unknownTime ? '时间不详' : getBirthTime(item.birthData).corrected ? '真太阳时' : '钟表时间';
                return (
                  <div className={styles.savedItem} key={item.id}>
                    <div><strong>{item.label}</strong><span>{new Date(item.updatedAt).toLocaleDateString('zh-CN')} · {timeLabel}</span></div>
                    <div>
                      <button type="button" disabled={generating || !!deleting} onClick={() => void startChart(formToBirthInfo(item.birthData), item.birthData, item.label)}>载入</button>
                      <button className={styles.deleteButton} type="button" disabled={generating || !!deleting} onClick={() => void deleteSaved(item.id)}>{deleting === item.id ? '删除中' : '删除'}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        {saveMessage && <p className={styles.saveMessage} role="status">{saveMessage}</p>}
        <BirthForm headingRef={editHeadingRef} initialData={currentForm ?? undefined} loading={generating} onSubmit={startChart} />
      </main>
    );
  }

  // ── 已起盘：命盘 + 解读 ──
  return (
    <main ref={workspaceRef} tabIndex={-1} aria-label="命盘结果" className={styles.workspace}>
      <div className={styles.toolbar}>
        <button type="button" disabled={saving} onClick={() => { returningToForm.current = true; setChart(null); setSelectedPalace(null); setSaveMessage(''); }} className={styles.resetButton}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          修改出生资料
        </button>
        <div className={styles.exportActions}>
          <button type="button" onClick={() => void saveCurrentChart()} disabled={saving || !currentForm}>{saving ? '正在保存' : '保存命盘'}</button>
          <ChartDownloads chart={chart} target={exportRef} />
          <button type="button" onClick={() => window.print()}>打印或 PDF</button>
        </div>
      </div>

      {saveMessage && <p className={styles.saveMessage} role="status">{saveMessage}</p>}

      <div className={styles.chartGrid} ref={exportRef}>
        <ChartBoard chart={chart} onPalaceSelect={setSelectedPalace} />
        <InsightPanel chart={chart} selectedPalace={selectedPalace} />
      </div>
    </main>
  );
}
