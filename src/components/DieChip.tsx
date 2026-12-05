import { DIE_COLORS, type DieType } from '../engine/types';

interface DieChipProps {
  type: DieType;
  size?: number;
}

/** Polygon points (in a 0..24 box) that hint at each die's silhouette. */
function polygon(sides: number, rotation = -Math.PI / 2, r = 10.5): string {
  return Array.from({ length: sides }, (_, i) => {
    const a = rotation + (i * 2 * Math.PI) / sides;
    return `${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

const SHAPES: Record<DieType, { outer: string; inner?: string }> = {
  d4: { outer: polygon(3, -Math.PI / 2, 11.5) },
  d6: { outer: '3.5,3.5 20.5,3.5 20.5,20.5 3.5,20.5' },
  d8: { outer: polygon(4, -Math.PI / 2, 11), inner: '1,12 23,12' },
  d12: { outer: polygon(5), inner: polygon(5, Math.PI / 2, 5) },
  d20: { outer: polygon(6), inner: polygon(3, -Math.PI / 2, 6.5) },
};

/** Small coloured die icon used in the settings and result lists. */
export function DieChip({ type, size = 28 }: DieChipProps) {
  const shape = SHAPES[type];
  const color = DIE_COLORS[type];
  return (
    <svg className="die-chip" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <polygon
        points={shape.outer}
        fill={color}
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {shape.inner &&
        (shape.inner.split(' ').length === 2 ? (
          <polyline points={shape.inner} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
        ) : (
          <polygon points={shape.inner} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeLinejoin="round" />
        ))}
    </svg>
  );
}
