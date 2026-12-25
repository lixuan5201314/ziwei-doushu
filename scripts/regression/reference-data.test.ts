import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { generateChart } from '../../lib/ziwei/algorithm';
import { createReferenceLookup } from '../../lib/ziwei/reference-data';
import manifest from '../../lib/ziwei/reference-manifest.json';

async function main() {
  assert.deepEqual(Object.keys(manifest).map(Number), Array.from({ length: 77 }, (_, i) => i + 1950));
  const birth = { year: 2000, month: 2, day: 29, gender: 'female' as const, hour: 11 };
  const chart = generateChart(birth);
  let loads = 0;
  const invalid = createReferenceLookup(async () => {
    loads++;
    return Buffer.alloc(manifest[2000].bytes);
  });
  for (const change of [{ year: 1949 }, { year: 2027 }, { hour: 12 }, { unknownTime: true }, { day: 30 }]) {
    assert.equal(await invalid({ ...chart, birthInfo: { ...birth, ...change } }), null);
  }
  assert.equal(loads, 0);
  assert.deepEqual(await Promise.all([invalid(chart), invalid(chart)]), [null, null]);
  assert.equal(await invalid(chart), null);
  assert.equal(loads, 1, 'shared failed download and retry backoff');

  if (!existsSync('.data/reference/manifest.json')) {
    console.log('Reference guards passed. For the full 77-year regression run scripts/pack-reference.py first.');
    return;
  }
  let count = 0;
  const lookup = createReferenceLookup(async year => {
    count++;
    return readFile('.data/reference/year-' + year + '.zw.zst');
  });
  const [a, b] = await Promise.all([lookup(chart), lookup(chart)]);
  assert.ok(a && a.love.length > 100);
  assert.deepEqual(a, b);
  assert.equal(count, 1);
  const changed = chart.palaces.map(p => p.isMingGong
    ? { ...p, stars: [{ type: 'major' as const, name: 'mismatch' }] } : p);
  assert.equal(await lookup({ ...chart, palaces: changed }), null);
  for (const year of Object.keys(manifest).map(Number)) {
    for (const item of [
      { month: 1, day: 1, hour: 0, gender: 'male' as const },
      { month: 12, day: 31, hour: 11, gender: 'female' as const },
    ]) {
      const row = await lookup(generateChart({ ...item, year }));
      assert.ok(row && Object.keys(row).length === 13, String(year));
    }
  }
  assert.equal(count, 78);
  console.log('Verified all 77 shards, 154 boundary charts, leap day, matching and cache guards.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
