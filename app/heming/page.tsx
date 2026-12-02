'use client';
import { useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import { formToBirthInfo } from '@/lib/ziwei/share';
import { generateChart } from '@/lib/ziwei/algorithm';
import { isValidGregorianDate } from '@/lib/ziwei/true-solar-time';
import styles from './heming.module.css';

// ─── AiContent 渲染器（与 InsightPanel 一致）────────────────
function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div className={styles.reading}>
      {lines.map((line, i) => {
        const sectionMatch = line.match(/^\*\*【(.+?)】\*\*$/);
        if (sectionMatch) return <h3 key={i}>{sectionMatch[1]}</h3>;
        if (!line.trim()) return null;
        const parts = line.split(/\*\*(.+?)\*\*/);
        return (
          <p key={i}>
            {parts.map((part, j) =>
              j % 2 === 0
                ? part
                : <strong key={j}>{part}</strong>
            )}
          </p>
        );
      })}
      {streaming && <span className={styles.cursor} aria-hidden="true" />}
    </div>
  );
}

export default function HemingPage() {
  const firstForm = useRef<HTMLFormElement>(null);
  const secondForm = useRef<HTMLFormElement>(null);

  const [formA, setFormA] = useState<BirthFormState | null>(null);
  const [formB, setFormB] = useState<BirthFormState | null>(null);

  // ─── AI 合盘分析状态 ─────────────────────────────────────
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [question, setQuestion] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [submittedQuestion, setSubmittedQuestion] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const analysisRef = useRef<HTMLHeadingElement>(null);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => { activeRequest.current?.abort(); }, []);

  const clearAnalysis = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setAnalyzing(false);
    setAnalysis('');
    setQuestion('');
    setAnalysisError('');
    setSubmittedQuestion('');
    setFormError(null);
  }, []);

  const updateFormA = useCallback((data: BirthFormState) => {
    setFormA(data);
    clearAnalysis();
  }, [clearAnalysis]);
  const updateFormB = useCallback((data: BirthFormState) => {
    setFormB(data);
    clearAnalysis();
  }, [clearAnalysis]);

  const runAnalysis = async (q?: string) => {
    if (activeRequest.current) return;
    setFormError(null);
    for (const [data, ref, label] of [[formA, firstForm, '甲方'], [formB, secondForm, '乙方']] as const) {
      if (!data || !data.year || !data.month || !data.day || !isValidGregorianDate(Number(data.year), Number(data.month), Number(data.day))) {
        setFormError(`请检查${label}的出生日期`);
        ref.current?.requestSubmit();
        return;
      }
    }
    if (!formA || !formB) return;
    const request = new AbortController();
    activeRequest.current = request;
    setAnalyzing(true);
    setSubmittedQuestion(q || '');
    analysisRef.current?.focus({ preventScroll: true });
    analysisRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    setAnalysis('');
    setAnalysisError('');

    try {
      const chartA = generateChart(formToBirthInfo(formA));
      const chartB = generateChart(formToBirthInfo(formB));

      const res = await fetch('/api/heming', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chartA, chartB, question: q }),
        signal: request.signal,
      });
      if (!res.ok) {
        const result = await res.json().catch(() => null) as { message?: string } | null;
        throw new Error(result?.message || `分析请求失败（${res.status}）`);
      }
      if (!res.body) throw new Error('AI 服务没有返回分析内容');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = '';
      let buffer = '';
      let finished = false;

      while (!finished) {
        const { done, value } = await reader.read();
        if (request.signal.aborted) return;
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') { finished = true; break; }
          try {
            const delta = JSON.parse(data).delta?.text ?? '';
            text += delta;
            setAnalysis(text);
          } catch { /* skip */ }
        }
      }
      if (!text.trim()) throw new Error('AI 服务没有返回分析内容');
    } catch (error) {
      if (!request.signal.aborted) {
        setAnalysisError(error instanceof Error && error.message ? error.message : '分析暂时不可用，请稍后重试。');
      }
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null;
        setAnalyzing(false);
      }
    }
  };

  return (
    <main className={styles.page}>
      <Link href="/" className={styles.back}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        返回首页
      </Link>
      <header className={styles.header}>
        <h1>紫微合盘</h1>
        <p>分别填写两个人的出生资料，生成双方命盘的对照解读。</p>
      </header>

      <div className={styles.forms}>
        <BirthForm formRef={firstForm} title="甲方出生资料" hideSubmit onSubmit={() => {}} onFormSave={updateFormA} />
        <BirthForm formRef={secondForm} title="乙方出生资料" hideSubmit onSubmit={() => {}} onFormSave={updateFormB} />
      </div>

      <section className={styles.analysis} aria-labelledby="analysis-title">
        <h2 id="analysis-title" tabIndex={-1} ref={analysisRef}>合盘分析</h2>
        {submittedQuestion && <p className={styles.question}>{submittedQuestion}</p>}
        <p role="status" className={styles.status}>
          {analyzing ? (analysis ? '正在生成解读…' : '正在对比双方命盘…') : analysis && !analysisError ? '解读已完成' : ''}
        </p>
        {analysis && <AiContent text={analysis} streaming={analyzing} />}
        {analysisError && <p role="alert" className={styles.error}>{analysisError}</p>}
        {formError && <p role="alert" className={styles.error}>{formError}</p>}
        {!analyzing && (!analysis || analysisError) && (
          <button type="button" className={styles.primary} onClick={() => void runAnalysis(submittedQuestion || undefined)}>
            {analysisError ? '重新分析' : '开始合盘分析'}
          </button>
        )}
      </section>

      {(analysis || submittedQuestion) && (
        <section className={styles.followup} aria-labelledby="followup-title">
          <h2 id="followup-title">继续追问</h2>
          <div className={styles.questions}>
            {['感情匹配度如何？', '适合合伙创业吗？', '两人结婚是否合适？', '哪方面最容易产生矛盾？', '财运是否互补？'].map(q => (
              <button key={q} type="button" disabled={analyzing} onClick={() => { setQuestion(q); void runAnalysis(q); }}>{q}</button>
            ))}
          </div>
          <form className={styles.ask} onSubmit={event => {
            event.preventDefault();
            if (question.trim() && !analyzing) void runAnalysis(question.trim());
          }}>
            <input aria-label="追问内容" value={question} onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }}
              disabled={analyzing} placeholder="输入你想进一步了解的问题" />
            <button className={styles.primary} disabled={analyzing || !question.trim()}>提交追问</button>
          </form>
        </section>
      )}
    </main>
  );
}