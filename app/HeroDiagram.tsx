import type { CSSProperties } from 'react';
import styles from './HeroDiagram.module.css';

const WIDTH = 440;
const HEIGHT = 220;

const stars = [
  { name: '摇光', x: 22, y: 143 },
  { name: '开阳', x: 64, y: 105 },
  { name: '玉衡', x: 104, y: 88 },
  { name: '天权', x: 143, y: 95 },
  { name: '天玑', x: 160, y: 146 },
  { name: '天璇', x: 223, y: 130 },
  { name: '天枢', x: 211, y: 77 },
] as const;

const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];

// 后天八卦，北朝上，顺时针。每卦从上爻到初爻，0 表示阴爻。
const trigrams = [
  ['坎', '010'], ['艮', '100'], ['震', '001'], ['巽', '110'],
  ['离', '101'], ['坤', '000'], ['兑', '011'], ['乾', '111'],
] as const;

function percent(value: number, total: number) {
  return `${Number((value / total * 100).toFixed(2))}%`;
}

export default function HeroDiagram() {
  return (
    <div className={styles.diagram} aria-hidden="true">
      <div className={styles.dipper}>
        {edges.map(([from, to]) => {
          const start = stars[from];
          const end = stars[to];
          const dx = end.x - start.x;
          const dy = end.y - start.y;
          const rotation = Number(Math.atan2(dy, dx).toFixed(4));
          return (
            <span
              key={`${from}-${to}`}
              className={styles.link}
              style={{
                left: percent(start.x, WIDTH),
                top: percent(start.y, HEIGHT),
                width: percent(Math.hypot(dx, dy), WIDTH),
                transform: `rotate(${rotation}rad)`,
              }}
            />
          );
        })}
        {stars.map(star => (
          <span key={star.name} className={styles.star}
            style={{ left: percent(star.x, WIDTH), top: percent(star.y, HEIGHT) }}
          />
        ))}
      </div>
      <div className={styles.bagua}>
        <div className={styles.taiji}>
          <span className={styles.lightLobe} />
          <span className={styles.darkLobe} />
        </div>
        {trigrams.map(([name, lines], index) => {
          const angle = index * Math.PI / 4;
          return (
            <div
              key={name}
              className={styles.trigram}
              style={{
                left: percent(50 + 38 * Math.sin(angle), 100),
                top: percent(50 - 38 * Math.cos(angle), 100),
                '--angle': `${index * 45}deg`,
              } as CSSProperties}
            >
              {[...lines].map((line, row) => (
                <span key={row} className={line === '1' ? styles.yang : styles.yin} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
