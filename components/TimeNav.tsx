'use client';
import styles from './TimeNav.module.css';
import { STEMS, SI_HUA_TABLE } from '@/lib/ziwei/constants';
import type { ZiweiChart } from '@/lib/ziwei/types';

export type TimeView = 'mingpan' | 'daxian' | 'liunian';

interface TimeNavProps {
  chart: ZiweiChart;
  view: TimeView;
  liunianYear: number;
  onViewChange: (view: TimeView) => void;
  onYearChange: (year: number) => void;
}

/** 由年份计算天干索引 (0-9) */
export function getYearStemIndex(year: number): number {
  return ((year - 4) % 10 + 10) % 10;
}

/** 根据天干索引返回四化映射：starName → SiHua */
export function buildSiHuaOverlay(stemIndex: number): Record<string, string> {
  const stars = SI_HUA_TABLE[stemIndex];
  if (!stars) return {};
  return {
    [stars[0]]: '禄',
    [stars[1]]: '权',
    [stars[2]]: '科',
    [stars[3]]: '忌',
  };
}

const SIHUA_COLORS: Record<string, string> = {
  '禄': 'var(--lu)',
  '权': 'var(--quan)',
  '科': 'var(--ke)',
  '忌': 'var(--ji)',
};

export default function TimeNav({
  chart,
  view,
  liunianYear,
  onViewChange,
  onYearChange,
}: TimeNavProps) {
  const currentDx = chart.daXians[chart.currentDaXianIndex];

  // 计算当前叠加四化信息
  const getOverlayInfo = (): { stemName: string; overlay: Record<string, string> } | null => {
    if (view === 'mingpan') return null;

    if (view === 'daxian' && currentDx) {
      const dxPalace = chart.palaces.find(p => p.branch === currentDx.palaceBranch);
      if (!dxPalace) return null;
      const stemIndex = dxPalace.stem;
      return {
        stemName: STEMS[stemIndex],
        overlay: buildSiHuaOverlay(stemIndex),
      };
    }

    if (view === 'liunian') {
      const stemIndex = getYearStemIndex(liunianYear);
      return {
        stemName: STEMS[stemIndex],
        overlay: buildSiHuaOverlay(stemIndex),
      };
    }

    return null;
  };

  const overlayInfo = getOverlayInfo();

  const changeYear = (offset: number) => {
    onYearChange(liunianYear + offset);
    onViewChange('liunian');
  };

  return (
    <div className={styles.navigation}>
      <div className={styles.bar} role="group" aria-label="命盘时间范围">
        <button type="button" aria-pressed={view === 'mingpan'} onClick={() => onViewChange('mingpan')}>本命</button>
        <button type="button" aria-pressed={view === 'daxian'} onClick={() => onViewChange('daxian')}>
          {currentDx ? `大限 ${currentDx.startAge}–${currentDx.endAge}` : '大限'}
        </button>
        <div className={styles.year} data-active={view === 'liunian'}>
          <button type="button" aria-pressed={view === 'liunian'} onClick={() => onViewChange('liunian')}>流年 {liunianYear}</button>
          {[-1, 1].map(offset => (
            <button className={styles.step} key={offset} type="button"
              aria-label={offset < 0 ? '上一年' : '下一年'} onClick={() => changeYear(offset)}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d={offset < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
              </svg>
            </button>
          ))}
        </div>
      </div>
      {overlayInfo && (
        <div className={styles.overlay} key={view}>
          <span>{view === 'daxian' ? '大限' : `${liunianYear}`} · {overlayInfo.stemName}年四化</span>
          {(['禄', '权', '科', '忌'] as const).map(sh => {
            const starName = Object.keys(overlayInfo.overlay).find(k => overlayInfo.overlay[k] === sh);
            return starName ? <span key={sh} style={{ color: SIHUA_COLORS[sh] }}>{starName}化{sh}</span> : null;
          })}
        </div>
      )}
    </div>
  );
}