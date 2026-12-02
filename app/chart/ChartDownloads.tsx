'use client';

import { type RefObject, useState } from 'react';
import type { ZiweiChart } from '@/lib/ziwei/types';
import styles from './chart.module.css';

function startDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default function ChartDownloads({ chart, target }: { chart: ZiweiChart; target: RefObject<HTMLDivElement> }) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const filename = chart.birthInfo.name?.trim().replace(/[\\/:*?"<>|]/g, '-') || '紫微命盘';

  const downloadImage = async () => {
    const node = target.current;
    if (!node || exporting) return;
    setExporting(true);
    setMessage('');
    try {
      const html2canvas = (await import('html2canvas')).default;
      if (target.current !== node) return;
      const canvas = await html2canvas(node, {
        backgroundColor: getComputedStyle(node).getPropertyValue('--bg-0').trim() || '#f7f7f5',
        scale: Math.min(window.devicePixelRatio || 1, 2),
        useCORS: true,
        logging: false,
      });
      if (target.current !== node) return;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (target.current !== node) return;
      if (!blob) throw new Error('PNG encoding failed');
      startDownload(blob, `${filename}.png`);
      setMessage('已开始下载 PNG 图片。');
    } catch {
      if (target.current === node) setMessage('图片导出失败。请再点一次「导出图片」，也可以选择「打印或 PDF」。');
    } finally {
      if (target.current === node) setExporting(false);
    }
  };

  const downloadData = () => {
    try {
      const blob = new Blob([JSON.stringify(chart, null, 2)], { type: 'application/json;charset=utf-8' });
      startDownload(blob, `${filename}.json`);
      setMessage('已开始下载 JSON 数据。');
    } catch {
      setMessage('数据导出失败，请再点一次「导出数据」。');
    }
  };

  return (
    <>
      <button type="button" onClick={downloadImage} disabled={exporting} aria-busy={exporting}>
        {exporting ? '生成图片中' : '导出图片'}
      </button>
      <button type="button" onClick={downloadData}>导出数据</button>
      <span className={styles.downloadStatus} role="status">{message}</span>
    </>
  );
}
