function referenceLabel(source: string | null | undefined, pair: boolean) {
  if (!pair) return source === 'v4' ? '已参考' : null;
  if (source === 'both') return '双方均参考';
  if (source === 'a') return '仅甲方参考';
  if (source === 'b') return '仅乙方参考';
  return null;
}

/** 未返回来源信息时保留原有标题，避免把未知状态误报为未匹配。 */
export default function AnalysisReference({ source, pair = false }: { source?: string | null; pair?: boolean }) {
  if (source === 'none') return <> · 仅依据盘面</>;
  const label = referenceLabel(source, pair);
  if (!label) return null;

  return (
    <>
      {' · '}{label}
      <a
        href="/terms#dataset"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
        aria-label="查看解读库 v4.0 数据来源（新窗口）"
      >解读库 v4.0</a>
    </>
  );
}
