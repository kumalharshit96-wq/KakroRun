import React from 'react';

interface CrackedGlassProps {
  variant: 0 | 1 | 2;
  opacity?: number;
  className?: string;
}

const CRACK_ORIGINS: Record<0 | 1 | 2, Array<{ cx: number; cy: number; scale: number; rot: number }>> = {
  0: [
    { cx: 74, cy: 36, scale: 1.05, rot: 12 },
    { cx: 22, cy: 76, scale: 0.72, rot: -20 },
  ],
  1: [
    { cx: 24, cy: 40, scale: 1.0, rot: -15 },
    { cx: 78, cy: 62, scale: 0.92, rot: 25 },
  ],
  2: [
    { cx: 52, cy: 28, scale: 1.1, rot: 5 },
    { cx: 18, cy: 58, scale: 0.75, rot: 40 },
    { cx: 82, cy: 24, scale: 0.65, rot: -35 },
  ],
};

function SpiderCrack({ cx, cy, scale, rot }: { cx: number; cy: number; scale: number; rot: number }) {
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${rot}) scale(${scale})`} strokeLinecap="round">
      {/* Main radial fracture lines */}
      <path
        d="M0,0 L-14,-22 M0,0 L4,-28 M0,0 L21,-14 M0,0 L26,6 M0,0 L16,22 M0,0 L-4,26 M0,0 L-22,12 M0,0 L-25,-5"
        stroke="rgba(255,255,255,0.92)"
        strokeWidth="0.65"
        fill="none"
      />
      {/* Shadow edge for crisp legibility over bright sky */}
      <path
        d="M0,0 L-14,-22 M0,0 L4,-28 M0,0 L21,-14 M0,0 L26,6 M0,0 L16,22 M0,0 L-4,26 M0,0 L-22,12 M0,0 L-25,-5"
        stroke="rgba(15,23,42,0.55)"
        strokeWidth="1.15"
        fill="none"
        opacity="0.45"
      />
      {/* Concentric fracture rings */}
      <polygon
        points="-4,-6 1,-7 6,-3 7,2 4,6 -1,7 -6,3 -6,-2"
        fill="none"
        stroke="rgba(255,255,255,0.88)"
        strokeWidth="0.45"
      />
      <polygon
        points="-9,-13 2,-16 12,-8 15,3 9,13 -2,15 -13,7 -14,-3"
        fill="none"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="0.4"
      />
      <polygon
        points="-12,-18 3,-22 17,-11 20,5 13,18 -3,21 -18,10 -20,-4"
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="0.32"
      />
      {/* Bright impact center */}
      <circle cx="0" cy="0" r="1.4" fill="rgba(255,255,255,0.95)" />
    </g>
  );
}

export const CrackedGlassSvg: React.FC<CrackedGlassProps> = ({
  variant,
  opacity = 0.86,
  className = '',
}) => {
  const clusters = CRACK_ORIGINS[variant];
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none select-none ${className}`}
      style={{ opacity }}
      aria-hidden="true"
    >
      {clusters.map((c, idx) => (
        <SpiderCrack key={idx} cx={c.cx} cy={c.cy} scale={c.scale} rot={c.rot} />
      ))}
    </svg>
  );
};
