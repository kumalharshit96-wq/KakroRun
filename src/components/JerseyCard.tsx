import React from 'react';
import { Award, CheckCircle2 } from 'lucide-react';

interface JerseyCardProps {
  playerName: string;
  onNameChange: (val: string) => void;
  unlocked: boolean;
  playerRank: number;
  metersToTop3: number;
}

export const JerseyCard: React.FC<JerseyCardProps> = ({
  playerName,
  onNameChange,
  unlocked,
  playerRank,
  metersToTop3,
}) => {
  const displayName = (playerName.trim() || 'TAPAI').toUpperCase().slice(0, 12);

  return (
    <div className="rounded-xl border border-amber-400/50 bg-[#1a221d] p-2.5 text-left shadow-md">
      <div className="flex items-center gap-2.5">
        {/* Bespoke SVG Jersey Preview matching reference yellow/green #1 jersey */}
        <div className="relative h-[78px] w-[72px] shrink-0 rounded-lg bg-[#0f1713] p-1">
          <svg viewBox="0 0 100 105" className="h-full w-full" aria-label="Custom #1 Jersey">
            <defs>
              <linearGradient id="jerseyYellow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#eab308" />
              </linearGradient>
            </defs>
            {/* Jersey silhouette */}
            <path
              d="M28,12 L10,24 L4,45 L22,50 L24,40 L24,96 L76,96 L76,40 L78,50 L96,45 L90,24 L72,12 Q50,24 28,12 Z"
              fill="url(#jerseyYellow)"
              stroke="#14532d"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {/* Collar trim */}
            <path
              d="M28,12 Q50,26 72,12"
              fill="none"
              stroke="#15803d"
              strokeWidth="5"
              strokeLinecap="round"
            />
            {/* Sleeve stripes */}
            <path d="M8,36 L22,42" stroke="#15803d" strokeWidth="4" />
            <path d="M92,36 L78,42" stroke="#15803d" strokeWidth="4" />
            {/* Side panels */}
            <rect x="24" y="54" width="6" height="40" fill="#15803d" opacity="0.85" />
            <rect x="70" y="54" width="6" height="40" fill="#15803d" opacity="0.85" />
            {/* Player Name */}
            <text
              x="50"
              y="40"
              textAnchor="middle"
              fill="#14532d"
              fontSize={displayName.length > 8 ? '8.5' : '10.5'}
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
              letterSpacing="0.5"
            >
              {displayName}
            </text>
            {/* Big #1 */}
            <text
              x="50"
              y="79"
              textAnchor="middle"
              fill="#15803d"
              fontSize="38"
              fontWeight="900"
              fontFamily="Barlow Condensed, sans-serif"
            >
              1
            </text>
          </svg>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {unlocked ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Award className="h-4 w-4 shrink-0 text-amber-400" />
            )}
            <span className="font-display text-sm font-black uppercase tracking-wide text-amber-300">
              {unlocked ? `UNLOCKED · RANK #${playerRank}` : 'Free Jersey With Your Name'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-tight text-stone-300">
            {unlocked
              ? 'Top 3 ma pugyo! Afno naam ko jersey ready chha.'
              : `Top 3 ma pugna ${Math.max(1, metersToTop3)}m baki — afnai naam print gara!`}
          </p>
          <input
            type="text"
            value={playerName}
            maxLength={12}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="TAPAIKO NAAM"
            aria-label="Name for jersey"
            className="mt-1.5 w-full rounded-md border border-emerald-500/40 bg-[#0d1410] px-2 py-1 text-xs font-extrabold uppercase tracking-wider text-yellow-200 placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
