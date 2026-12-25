import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { zstdDecompress } from 'node:zlib';
import manifest from './reference-manifest.json';
import { isValidGregorianDate } from './true-solar-time';
import type { ZiweiChart } from './types';

const topics = [
  'overview', 'personality', 'love', 'career', 'wealth', 'health', 'family',
  'children', 'move', 'friends', 'home', 'spirit', 'parents',
] as const;
export type ReferenceTopic = typeof topics[number];
type Readings = Readonly<Record<ReferenceTopic, string>>;
const years: Record<number, { bytes: number; sha256: string }> = manifest;
const release = 'https://github.com/lixuan5201314/ziwei-doushu/releases/download/ziwei-v4-index-1';

// See scripts/pack-reference.py. Recover just one JSON record from the shared
// dictionary. No full-year JSON string or parsed record list is kept in memory.
function unpackRow(buffer: Buffer, year: number, row: number) {
  const uint = (pos: number) => buffer.readUInt32LE(pos);
  const rows = uint(8), pieces = uint(12);
  if (buffer.toString('ascii', 0, 4) !== 'ZWV4' || uint(4) !== year || row < 0 || row >= rows) {
    throw new Error('Invalid reference index');
  }
  const index = 16;
  const dictionary = index + (rows + 1) * 4;
  const ids = dictionary + (pieces + 1) * 4;
  const text = ids + uint(index + 4 * rows) * 4;
  const begin = uint(index + 4 * row), end = uint(index + 4 * (row + 1));
  const blocks: string[] = [];
  for (let i = begin; i < end; i++) {
    const entry = dictionary + 4 * uint(ids + i * 4);
    blocks.push(buffer.toString('utf8', text + uint(entry), text + uint(entry + 4)));
  }
  return JSON.parse(blocks.join('\\n\\n')) as { k: string; ms: string | null; c: Readings };
}

async function readShard(year: number, signal: AbortSignal) {
  // Only the year reaches GitHub. Never send the request's cookies or birth details.
  const response = await fetch(release + '/year-' + year + '.zw.zst', {
    cache: 'no-store', signal,
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Reference download failed');
  }
  const size = years[year].bytes;
  const bytes = Buffer.alloc(size);
  const reader = response.body.getReader();
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw new Error('Oversized reference');
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) throw new Error('Incomplete reference');
  return bytes;
}

async function download(year: number) {
  // Share a time budget across the first attempt and one interrupted transfer.
  const signal = AbortSignal.timeout(10_000);
  try {
    return await readShard(year, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return readShard(year, signal);
  }
}

// Keep at most two decoded years per warm worker. Both sides of a match and
// concurrent follow-ups share an in-flight request, including on cache misses.
export function createReferenceLookup(load: (year: number) => Promise<Buffer>) {
  const cache = new Map<number, Buffer>();
  const pending = new Map<number, Promise<Buffer>>();
  const retryAt = new Map<number, number>();

  async function decode(year: number) {
    const bytes = await load(year);
    const file = years[year];
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      throw new Error('Bad reference checksum');
    }
    const raw = await promisify(zstdDecompress)(bytes, { maxOutputLength: 64 * 1024 * 1024 });
    cache.set(year, raw);
    if (cache.size > 2) cache.delete(cache.keys().next().value!);
    return raw;
  }

  return async (chart: ZiweiChart): Promise<Readings | null> => {
    // birthInfo is already adjusted for solar time and the late Zi day boundary.
    const { year, month, day, hour, gender, unknownTime } = chart.birthInfo;
    if (unknownTime || !isValidGregorianDate(year, month, day) || !years[year] ||
        !Number.isInteger(hour) || hour < 0 || hour > 11 || !['male', 'female'].includes(gender)) return null;
    const ming = chart.palaces.find(palace => palace.isMingGong);
    if (!ming || Date.now() < (retryAt.get(year) ?? 0)) return null;
    try {
      let data = cache.get(year);
      if (data) {
        cache.delete(year);
        cache.set(year, data);
      } else {
        if (!pending.has(year)) {
          if (pending.size >= 3) return null;
          pending.set(year, decode(year).finally(() => pending.delete(year)));
        }
        data = await pending.get(year)!;
      }
      const days = (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000;
      const record = unpackRow(data, year, days * 24 + hour * 2 + Number(gender === 'female'));
      const key = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0'), hour, gender].join('-');
      const major = ming.stars.find(star => star.type === 'major')?.name ?? null;
      if (record.k !== key || record.ms !== major ||
          !topics.every(topic => typeof record.c?.[topic] === 'string' && record.c[topic].trim())) return null;
      return record.c;
    } catch {
      cache.delete(year);
      retryAt.set(year, Date.now() + 30_000);
      console.warn('[reference] v4 shard unavailable, using chart only');
      return null;
    }
  };
}

export const lookupReference = createReferenceLookup(download);
