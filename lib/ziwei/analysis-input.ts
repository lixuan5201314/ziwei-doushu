import type { ZiweiChart } from './types';
import { isValidGregorianDate } from './true-solar-time';

export function palaceLabel(name: string) {
  return name.endsWith('宫') ? name : `${name}宫`;
}

/** Check the fields read by both analysis formatters before constructing a prompt. */
export function isAnalysisChart(value: unknown): value is ZiweiChart {
  if (!value || typeof value !== 'object') return false;
  const chart = value as Partial<ZiweiChart>;
  const birth = chart.birthInfo;
  if (!birth || !isValidGregorianDate(birth.year, birth.month, birth.day) ||
      !Number.isInteger(birth.hour) || birth.hour < 0 || birth.hour > 11 ||
      (birth.gender !== 'male' && birth.gender !== 'female')) return false;
  const pillars = chart.lunarInfo?.fourPillars;
  if (pillars && !Array.isArray(pillars)) return false;
  if (chart.daXians && (!Array.isArray(chart.daXians) ||
      !chart.daXians.every(period => typeof period?.palaceName === 'string'))) return false;
  return Array.isArray(chart.palaces) && chart.palaces.length === 12 && chart.palaces.every(palace =>
    typeof palace?.name === 'string' && Array.isArray(palace.stars) &&
    palace.stars.every(star => typeof star?.name === 'string') &&
    (!palace.borrowedFromName || typeof palace.borrowedFromName === 'string') &&
    (!palace.borrowedStars || Array.isArray(palace.borrowedStars)) &&
    (!palace.selfSihua || (Array.isArray(palace.selfSihua) && palace.selfSihua.every(mark => mark?.starName)))
  );
}
