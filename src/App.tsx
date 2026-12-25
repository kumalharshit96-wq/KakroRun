import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Bike,
  Check,
  Copy,
  Gamepad2,
  Heart,
  Home,
  Music,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { createGameEngine } from './game/engine';
import { RunnerController } from './game/fallback2d';
import {
  GAME_CONSTANTS,
  GraphicsPreset,
  HudSnapshot,
  LeaderboardEntry,
  RunnerMatchStats,
} from './game/types';
import { loadGraphicsPreset, resolveQuality } from './game/perf';
import { INTRO_TRAP_COPY } from './game/memeEvents';
import { soundEngine } from './game/audio';
import {
  createMatchLeaderboard,
  loadBestScore,
  loadPlayerName,
  savePlayerName,
  updateCurrentRunName,
} from './game/storage';
import { CrackedGlassSvg } from './components/CrackedGlassSvg';
import { JerseyCard } from './components/JerseyCard';

const GRAPHICS_OPTIONS: { value: GraphicsPreset; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
];

const INITIAL_PRESET = loadGraphicsPreset();

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  meters: 0,
  kakra: 0,
  lives: GAME_CONSTANTS.MAX_LIVES,
  maxLives: GAME_CONSTANTS.MAX_LIVES,
  combo: 0,
  speedKmh: 36,
  helmetActive: false,
  helmetRemainingSec: 0,
  helmetDurationSec: GAME_CONSTANTS.HELMET_DURATION,
  scootyActive: false,
  scootyRemainingSec: 0,
  scootyDurationSec: GAME_CONSTANTS.SCOOTY_DURATION,
  smashCount: 0,
  bestMeters: 0,
  bestKakra: 0,
  activeMeme: null,
  hitFlash: 0,
  damageToken: 0,
  chaosActive: false,
  rendererMode: 'webgl',
  shadowsEnabled: true,
  graphicsPreset: INITIAL_PRESET,
  effectiveQuality: resolveQuality(INITIAL_PRESET),
  autoSteppedDown: false,
  showFps: false,
  muted: false,
  volume: 0.85,
  bgmMuted: false,
  bgmVolume: 0.18,
  activeAudioKey: null,
  lanePromptDir: 0,
  matchResults: [],
};

function KakraIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
      <path
        d="M17.5,3 C20.5,4.2 21.8,9 19.6,15 C17.5,21 12.2,25.5 8.5,24.4 C5.4,23.5 4.8,19 7.2,13.2 C9.6,7.4 14.5,1.8 17.5,3 Z"
        fill="#65c428"
        stroke="#14532d"
        strokeWidth="2.2"
      />
      <path
        d="M16.2,6.4 C15.2,9.8 12.4,15 9.2,20.2"
        stroke="#bbf7d0"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path d="M18.5,3.5 L20.8,1.5" stroke="#78350f" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RunnerController | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeConsumedRef = useRef<boolean>(false);

  // Cached DOM refs mutated directly inside RAF (zero React re-renders during steady runs)
  const metersElRef = useRef<HTMLSpanElement | null>(null);
  const kakraElRef = useRef<HTMLSpanElement | null>(null);
  const comboBadgeRef = useRef<HTMLDivElement | null>(null);
  const comboTextRef = useRef<HTMLSpanElement | null>(null);
  const kkStatusRef = useRef<HTMLSpanElement | null>(null);
  const bkStatusRef = useRef<HTMLSpanElement | null>(null);
  const helmetBadgeRef = useRef<HTMLDivElement | null>(null);
  const helmetTimeRef = useRef<HTMLSpanElement | null>(null);
  const scootyBadgeRef = useRef<HTMLDivElement | null>(null);
  const scootyTimeRef = useRef<HTMLSpanElement | null>(null);
  const hitFlashRef = useRef<HTMLDivElement | null>(null);
  const fpsElRef = useRef<HTMLDivElement | null>(null);
  const popupRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const best = loadBestScore();
    const preset = loadGraphicsPreset();
    return {
      ...INITIAL_HUD,
      bestMeters: best.meters,
      bestKakra: best.kakra,
      graphicsPreset: preset,
      effectiveQuality: resolveQuality(preset),
      muted: soundEngine.isMuted(),
      volume: soundEngine.getVolume(),
      bgmMuted: soundEngine.isBgmMuted(),
      bgmVolume: soundEngine.getBgmVolume(),
    };
  });
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [matchEntries, setMatchEntries] = useState<LeaderboardEntry[]>([]);
  const [playerRank, setPlayerRank] = useState<number>(3);
  const [unlockedJersey, setUnlockedJersey] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [showControlsModal, setShowControlsModal] = useState<boolean>(false);
  const [lastRunMeters, setLastRunMeters] = useState<number>(0);
  const [lastRunKakra, setLastRunKakra] = useState<number>(0);
  const [lastTestedClip, setLastTestedClip] = useState<string | null>(null);

  const nameRef = useRef(playerName);
  nameRef.current = playerName;

  const bindDirectHudRefs = useCallback(() => {
    engineRef.current?.setDirectHudRefs({
      metersEl: metersElRef.current,
      kakraEl: kakraElRef.current,
      comboBadgeEl: comboBadgeRef.current,
      comboTextEl: comboTextRef.current,
      kkStatusEl: kkStatusRef.current,
      bkStatusEl: bkStatusRef.current,
      helmetBadgeEl: helmetBadgeRef.current,
      helmetTimeEl: helmetTimeRef.current,
      scootyBadgeEl: scootyBadgeRef.current,
      scootyTimeEl: scootyTimeRef.current,
      hitFlashEl: hitFlashRef.current,
      fpsEl: fpsElRef.current,
      popupEls: popupRefs.current,
    });
  }, []);

  const handleGameOver = useCallback(
    (meters: number, kakra: number, matchResults: RunnerMatchStats[]) => {
      setLastRunMeters(meters);
      setLastRunKakra(kakra);
      const res = createMatchLeaderboard(nameRef.current, matchResults);
      setMatchEntries(res.entries);
      setPlayerRank(res.playerRank);
      setUnlockedJersey(res.unlockedJersey);
    },
    []
  );

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = createGameEngine(mount);
    engineRef.current = engine;
    bindDirectHudRefs();
    engine.setCallbacks(
      (snapshot) => setHud(snapshot),
      (m, k, results) => handleGameOver(m, k, results)
    );
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleGameOver, bindDirectHudRefs]);

  // Re-bind cached DOM refs whenever conditional HUD / FPS nodes mount or unmount
  useEffect(() => {
    bindDirectHudRefs();
  }, [hud.phase, hud.showFps, bindDirectHudRefs]);

  // Keyboard controls (Arrows / WASD / Space / Esc / P / M)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const engine = engineRef.current;
      if (!engine) return;

      const key = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) {
        e.preventDefault();
      }

      if (showControlsModal && key === 'escape') {
        setShowControlsModal(false);
        return;
      }

      if (hud.phase === 'title' && (key === 'enter' || key === ' ')) {
        engine.start();
        return;
      }
      if (hud.phase === 'gameover' && (key === 'enter' || key === 'r')) {
        engine.retry();
        return;
      }
      if (key === 'escape' || key === 'p') {
        engine.togglePause();
        return;
      }
      if (key === 'arrowleft' || key === 'a') {
        engine.shiftLane(-1);
      } else if (key === 'arrowright' || key === 'd') {
        engine.shiftLane(1);
      } else if (key === 'arrowup' || key === 'w' || key === ' ') {
        engine.jump();
      } else if (key === 'arrowdown' || key === 's') {
        engine.slide();
      } else if (key === 'm') {
        engine.toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.phase, showControlsModal]);

  const dispatchSwipeDelta = (dx: number, dy: number, minDist: number) => {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < minDist) return false;
    if (absX > absY) {
      engineRef.current?.shiftLane(dx > 0 ? 1 : -1);
    } else {
      if (dy < 0) engineRef.current?.jump();
      else engineRef.current?.slide();
    }
    return true;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (hud.phase !== 'playing') return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    const t = e.touches[0];
    if (!t) return;
    swipeStartRef.current = { x: t.clientX, y: t.clientY };
    swipeConsumedRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || swipeConsumedRef.current || hud.phase !== 'playing') return;
    const t = e.touches[0];
    if (!t) return;
    const fired = dispatchSwipeDelta(
      t.clientX - swipeStartRef.current.x,
      t.clientY - swipeStartRef.current.y,
      18
    );
    if (fired) {
      swipeConsumedRef.current = true;
    }
  };

  const handleTouchEnd = () => {
    swipeStartRef.current = null;
    swipeConsumedRef.current = false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (hud.phase !== 'playing') return;
    if ((e.target as HTMLElement).closest('button, input')) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    swipeConsumedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!swipeStartRef.current || swipeConsumedRef.current || hud.phase !== 'playing') return;
    const fired = dispatchSwipeDelta(
      e.clientX - swipeStartRef.current.x,
      e.clientY - swipeStartRef.current.y,
      20
    );
    if (fired) {
      swipeConsumedRef.current = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!swipeStartRef.current || hud.phase !== 'playing') return;
    if (!swipeConsumedRef.current) {
      dispatchSwipeDelta(
        e.clientX - swipeStartRef.current.x,
        e.clientY - swipeStartRef.current.y,
        18
      );
    }
    swipeStartRef.current = null;
    swipeConsumedRef.current = false;
  };

  const handleNameChange = (val: string) => {
    const cleaned = val.toUpperCase().slice(0, 12);
    setPlayerName(cleaned);
    savePlayerName(cleaned);
    setMatchEntries((prev) => updateCurrentRunName(prev, cleaned));
  };

  const handleCopyChallenge = async () => {
    const lines = matchEntries.map(
      (entry, idx) =>
        `#${idx + 1} ${entry.name}: ${entry.meters}m · ${entry.kakra} Kakra (${entry.summary || (entry.status === 'ko' ? 'KO' : 'Alive')})`
    );
    const text =
      lines.length > 0
        ? `Aunxa game banauna malai babu!! — Kisne Kya Kiya:\n${lines.join('\n')}\nTimi harauna sakchhau?`
        : `Aunxa game banauna malai babu!! maile ${lastRunMeters}m bhaagera ${lastRunKakra} Kakra jamma gare! Timi bachaauna sakchhau?`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleTestAudio = () => {
    const key = engineRef.current?.testAudio() ?? null;
    if (key) {
      setLastTestedClip(key);
      window.setTimeout(() => setLastTestedClip((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const leaderMeters = matchEntries[0]?.meters ?? 200;
  const metersToBeat = Math.max(1, leaderMeters - lastRunMeters + 1);

  return (
    <div className="relative flex h-[100dvh] w-screen items-center justify-center overflow-hidden bg-[#181411]">
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #4a3728 0%, #1d1713 52%, #0e0b09 100%)',
        }}
      />

      {/* Vertical 9:16 Game Viewport */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handleTouchEnd}
        className={`game-viewport relative h-[100dvh] w-full max-w-[calc(100dvh*9/16)] overflow-hidden bg-[#5a94c9] shadow-[0_0_60px_rgba(0,0,0,0.8)] sm:h-[calc(100dvh-16px)] sm:rounded-[28px] sm:border-[5px] sm:border-[#24201c] ${
          hud.phase === 'ko' ? 'animate-ko-shake' : ''
        }`}
      >
        {/* Isolated WebGL / 2D Fallback Canvas Mount */}
        <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

        {/* Always-mounted damage flash mutated directly by RAF */}
        <div
          ref={hitFlashRef}
          className="pointer-events-none absolute inset-0 z-20"
          style={{
            background:
              'radial-gradient(circle at center, rgba(220,38,38,0) 40%, rgba(220,38,38,0.68) 100%)',
            opacity: 0,
          }}
        />

        {/* Pre-allocated floating popup pool (max 4 DOM nodes, zero allocation in RAF) */}
        {[0, 1, 2, 3].map((slotIdx) => (
          <div
            key={slotIdx}
            ref={(el) => {
              popupRefs.current[slotIdx] = el;
            }}
            style={{ display: 'none' }}
            className="pointer-events-none absolute top-[44%] z-30 whitespace-nowrap font-comic comic-stroke-sm text-2xl"
          />
        ))}

        {/* Optional live FPS / frame-time readout (toggleable in Pause) */}
        {hud.showFps && (
          <div
            ref={fpsElRef}
            className="pointer-events-none absolute left-2 top-16 z-30 rounded bg-[#0f172a]/88 px-1.5 py-0.5 font-mono text-[10px] font-bold text-lime-300 tabular-nums"
          >
            -- FPS · {hud.effectiveQuality.toUpperCase()}
          </div>
        )}

        {/* Active Meme Beat Overlay: Cracked Glass + Comic Caption */}
        {hud.activeMeme && (
          <div key={hud.activeMeme.token} className="pointer-events-none absolute inset-0 z-30">
            <CrackedGlassSvg
              variant={hud.activeMeme.crackVariant}
              className="animate-crack-flash absolute inset-0 h-full w-full"
            />
            <div className="flex h-full flex-col items-center justify-start px-4 pt-20 text-center">
              <div className="animate-meme-pop max-w-[92%]">
                <div
                  className="mb-1 inline-block rounded-full border-2 border-[#0f172a] px-3 py-0.5 font-display text-xs font-black uppercase tracking-widest text-[#0f172a] shadow-md"
                  style={{ backgroundColor: hud.activeMeme.accent }}
                >
                  {hud.activeMeme.badge}
                </div>
                <div className="font-comic comic-stroke text-4xl leading-[0.95] text-[#fef08a] sm:text-[42px]">
                  {hud.activeMeme.headline}
                </div>
                <div
                  className="font-comic comic-stroke mt-0.5 text-3xl leading-[0.98] sm:text-4xl"
                  style={{ color: hud.activeMeme.accent === '#ef4444' ? '#fca5a5' : '#ffffff' }}
                >
                  {hud.activeMeme.subline}
                </div>
                {hud.activeMeme.promptHint && (
                  <div className="mt-2 inline-block rounded-lg border-2 border-[#0f172a] bg-[#0f172a]/90 px-3 py-1 font-display text-sm font-extrabold uppercase tracking-wide text-amber-300">
                    {hud.activeMeme.promptHint}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Lane-switch prompt during "BATO BANDA!" */}
        {hud.phase === 'playing' && hud.lanePromptDir !== 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-[46%] z-20 flex justify-center">
            <div className="flex items-center gap-2 rounded-full border-2 border-[#0f172a] bg-amber-400 px-4 py-1.5 font-display text-lg font-black uppercase text-[#0f172a] shadow-lg">
              {hud.lanePromptDir < 0 ? (
                <>
                  <ArrowLeft className="h-6 w-6" />
                  <span>BAYA!</span>
                </>
              ) : (
                <>
                  <span>DAYA!</span>
                  <ArrowRight className="h-6 w-6" />
                </>
              )}
            </div>
          </div>
        )}

        {/* ========================= MAIN MENU (TITLE SCREEN) ========================= */}
        {hud.phase === 'title' && (
          <div className="absolute inset-0 z-40 flex flex-col justify-between p-4 pb-5 pt-4">
            <CrackedGlassSvg variant={0} opacity={0.72} className="absolute inset-0 h-full w-full" />

            {/* Title Header */}
            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-[#0f172a] bg-amber-400 px-3 py-0.5 font-display text-[11px] font-black uppercase tracking-widest text-[#0f172a] shadow">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{INTRO_TRAP_COPY.badge}</span>
              </div>

              <h1 className="font-comic comic-stroke max-w-[330px] text-[33px] leading-[0.98] text-[#facc15] sm:text-[37px]">
                Aunxa game banauna
                <br />
                <span className="text-white">malai babu!!</span>
              </h1>
              <p className="font-comic comic-stroke-sm mt-1 text-xl text-[#fde047]">
                {INTRO_TRAP_COPY.subline}
              </p>

              <div className="mt-2 rounded-full border border-amber-300/60 bg-[#14110f]/86 px-3.5 py-0.5 font-display text-xs font-extrabold uppercase tracking-wider text-amber-300 tabular-nums">
                Best Score: {hud.bestMeters}m · {hud.bestKakra} Kakra
              </div>
            </div>

            {/* Center intentionally clear to frame live 3D runner */}

            {/* Menu Actions & Audio Controls */}
            <div className="relative z-10 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.start()}
                className="flex w-full max-w-[270px] cursor-pointer items-center justify-center gap-2 rounded-2xl border-[3px] border-[#0f172a] bg-gradient-to-b from-[#4ade80] to-[#16a34a] px-6 py-3 font-display text-2xl font-black uppercase tracking-wide text-[#052e16] shadow-[0_5px_0_#0f172a] transition-transform active:translate-y-1 active:shadow-[0_1px_0_#0f172a]"
              >
                <Play className="h-6 w-6 fill-current" />
                <span>Play</span>
              </button>

              <div className="flex w-full max-w-[270px] gap-2">
                <button
                  type="button"
                  onClick={() => setShowControlsModal(true)}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f172a] bg-[#0f172a]/90 py-2 font-display text-sm font-black uppercase tracking-wide text-stone-100"
                >
                  <Gamepad2 className="h-4 w-4 text-amber-300" />
                  <span>Controls</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestAudio}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f172a] bg-amber-400 py-2 font-display text-sm font-black uppercase tracking-wide text-[#0f172a]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>{lastTestedClip ? 'Playing!' : 'Test Audio'}</span>
                </button>
              </div>

              {/* Dual Audio Controls (BGM + SFX/Meme) + Shadows Toggle */}
              <div className="flex w-full max-w-[276px] flex-col gap-1.5 rounded-xl border border-white/20 bg-[#0f172a]/88 px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleBgmMute()}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white"
                    title="Mute / Unmute BGM"
                    aria-label="Toggle BGM Mute"
                  >
                    {hud.bgmMuted || hud.bgmVolume <= 0 ? (
                      <Music className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Music className="h-3.5 w-3.5 text-cyan-300" />
                    )}
                  </button>
                  <span className="w-7 shrink-0 font-display text-[10px] font-black uppercase tracking-wider text-cyan-200">
                    BGM
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hud.bgmMuted ? 0 : Math.round(hud.bgmVolume * 100)}
                    onChange={(e) => engineRef.current?.setBgmVolume(Number(e.target.value) / 100)}
                    aria-label="BGM Volume"
                    className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                  />
                  <span className="w-8 shrink-0 text-right font-display text-[10px] font-bold text-stone-300 tabular-nums">
                    {hud.bgmMuted ? 0 : Math.round(hud.bgmVolume * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white"
                    title="Mute / Unmute SFX & Meme Voices"
                    aria-label="Toggle SFX Mute"
                  >
                    {hud.muted || hud.volume <= 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>
                  <span className="w-7 shrink-0 font-display text-[10px] font-black uppercase tracking-wider text-amber-200">
                    SFX
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hud.muted ? 0 : Math.round(hud.volume * 100)}
                    onChange={(e) => engineRef.current?.setVolume(Number(e.target.value) / 100)}
                    aria-label="SFX and Meme Volume"
                    className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                  />
                  <span className="w-8 shrink-0 text-right font-display text-[10px] font-bold text-stone-300 tabular-nums">
                    {hud.muted ? 0 : Math.round(hud.volume * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                  <span className="shrink-0 font-display text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Quality{hud.graphicsPreset === 'auto' ? ` (${hud.effectiveQuality})` : ''}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {GRAPHICS_OPTIONS.map((opt) => {
                      const active = hud.graphicsPreset === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => engineRef.current?.setGraphicsPreset(opt.value)}
                          className={`cursor-pointer rounded px-1.5 py-0.5 font-display text-[10px] font-black uppercase transition-colors ${
                            active
                              ? 'bg-amber-400 text-[#0f172a]'
                              : 'bg-white/10 text-stone-300 hover:bg-white/20'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================= CONTROLS MODAL ========================= */}
        {showControlsModal && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0f172a]/84 p-5">
            <div className="w-full max-w-[300px] rounded-2xl border-[3px] border-[#0f172a] bg-[#1c1917] p-4 text-left shadow-[0_8px_0_#0f172a]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-comic text-3xl tracking-wide text-amber-300">CONTROLS</h2>
                <button
                  type="button"
                  onClick={() => setShowControlsModal(false)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-stone-800 text-stone-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-2 text-xs text-stone-200">
                <div className="flex items-center gap-2.5 rounded-lg bg-stone-800/80 p-2">
                  <div className="flex items-center text-amber-300">
                    <ArrowLeft className="h-4 w-4" />
                    <ArrowRight className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-display text-sm font-black uppercase text-white">
                      Switch Lanes
                    </div>
                    <div className="text-[11px] text-stone-300">Swipe Left/Right or A / D / Arrows</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-stone-800/80 p-2">
                  <ArrowUp className="h-5 w-5 text-emerald-400" />
                  <div>
                    <div className="font-display text-sm font-black uppercase text-white">Jump</div>
                    <div className="text-[11px] text-stone-300">Swipe Up, W, Space, or ↑ over crates/cones</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg bg-stone-800/80 p-2">
                  <ArrowDown className="h-5 w-5 text-sky-400" />
                  <div>
                    <div className="font-display text-sm font-black uppercase text-white">Slide</div>
                    <div className="text-[11px] text-stone-300">Swipe Down, S, or ↓ under SLIDE gantries</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2">
                  <Shield className="h-5 w-5 text-amber-300" />
                  <div>
                    <div className="font-display text-sm font-black uppercase text-amber-300">
                      Helmet Pickup (6s)
                    </div>
                    <div className="text-[11px] text-stone-200">
                      Not equipped at start — grab it on the road to smash obstacles!
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 p-2">
                  <Bike className="h-5 w-5 text-cyan-300" />
                  <div>
                    <div className="font-display text-sm font-black uppercase text-cyan-300">
                      Scooty Pickup (6.5s)
                    </div>
                    <div className="text-[11px] text-stone-200">
                      Grab on the road for turbo speed, Kakra magnet & 1-hit bumper shield!
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowControlsModal(false)}
                className="mt-3 w-full cursor-pointer rounded-xl border-2 border-[#0f172a] bg-emerald-500 py-2 font-display text-base font-black uppercase text-[#052e16]"
              >
                Got It
              </button>
            </div>
          </div>
        )}

        {/* ========================= PLAYING HUD ========================= */}
        {(hud.phase === 'playing' || hud.phase === 'paused' || hud.phase === 'ko') && (
          <>
            {/* Top perimeter status clusters */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-3">
              <div className="rounded-xl border-2 border-[#0f172a] bg-[#0f172a]/88 px-3 py-1.5 shadow">
                <div className="font-display text-[10px] font-extrabold uppercase leading-none tracking-widest text-amber-300">
                  Distance
                </div>
                <div className="font-display text-2xl font-black leading-tight text-white tabular-nums">
                  <span ref={metersElRef}>{hud.meters}</span>
                  <span className="ml-0.5 text-sm text-stone-300">m</span>
                </div>
              </div>

              {/* Active Grounded Power-Up Badges & Live Bot Distances (direct DOM refs) */}
              <div className="flex flex-col items-center gap-1 pt-0.5">
                <div className="max-w-[165px] truncate rounded-full border border-[#0f172a] bg-[#0f172a]/78 px-2.5 py-0.5 font-display text-[10px] font-black uppercase tracking-wider text-amber-300">
                  Aunxa game banauna malai babu!!
                </div>
                <div
                  ref={helmetBadgeRef}
                  style={{ display: 'none' }}
                  className="items-center gap-1 rounded-full border-2 border-[#0f172a] bg-amber-400 px-2.5 py-0.5 font-display text-xs font-black uppercase tracking-wider text-[#0f172a] tabular-nums shadow"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span ref={helmetTimeRef}>HELMET 6.0s</span>
                </div>
                <div
                  ref={scootyBadgeRef}
                  style={{ display: 'none' }}
                  className="items-center gap-1 rounded-full border-2 border-[#0f172a] bg-cyan-400 px-2.5 py-0.5 font-display text-xs font-black uppercase tracking-wider text-[#083344] tabular-nums shadow"
                >
                  <Bike className="h-3.5 w-3.5" />
                  <span ref={scootyTimeRef}>SCOOTY 6.5s</span>
                </div>
                <div
                  ref={comboBadgeRef}
                  style={{ display: 'none' }}
                  className="rounded-full border-2 border-[#0f172a] bg-emerald-400 px-2.5 py-0.5 font-display text-xs font-black uppercase tracking-wider text-[#052e16] tabular-nums"
                >
                  <span ref={comboTextRef}>3x COMBO</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="flex items-center gap-1 rounded-full border border-[#0f172a] bg-[#0f172a]/82 px-1.5 py-0.5 font-display text-[9px] font-black uppercase text-white tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
                    <span>KK</span>
                    <span ref={kkStatusRef} className="text-amber-300">
                      0m
                    </span>
                  </div>
                  <div className="flex items-center gap-1 rounded-full border border-[#0f172a] bg-[#0f172a]/82 px-1.5 py-0.5 font-display text-[9px] font-black uppercase text-white tabular-nums">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#f97316]" />
                    <span>BK</span>
                    <span ref={bkStatusRef} className="text-amber-300">
                      0m
                    </span>
                  </div>
                </div>
              </div>

              {/* Kakra + 3 Hearts */}
              <div className="flex items-center gap-2 rounded-xl border-2 border-[#0f172a] bg-[#0f172a]/88 px-2.5 py-1.5 shadow">
                <div className="flex items-center gap-1">
                  <KakraIcon className="h-5 w-5" />
                  <span
                    ref={kakraElRef}
                    className="font-display text-xl font-black leading-none text-lime-300 tabular-nums"
                  >
                    {hud.kakra}
                  </span>
                </div>
                <div className="h-4 w-px bg-white/20" />
                <div className="flex items-center gap-0.5" aria-label={`${hud.lives} lives remaining`}>
                  {Array.from({ length: hud.maxLives }).map((_, idx) => {
                    const alive = idx < hud.lives;
                    return (
                      <Heart
                        key={`${idx}-${hud.damageToken}`}
                        className={`h-4 w-4 ${
                          alive
                            ? 'fill-rose-500 text-rose-600'
                            : 'animate-heart-break fill-stone-700 text-stone-500 opacity-55'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Compact bottom utility dock */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-1.5 p-2 pb-2.5">
              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setControlsOpen((o) => !o)}
                  className="flex h-8 shrink-0 cursor-pointer items-center gap-0.5 rounded-full border border-white/25 bg-[#0f172a]/85 px-2 text-[10px] font-extrabold uppercase tracking-wider text-stone-100"
                >
                  {controlsOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                  <span>HUD</span>
                </button>

                {controlsOpen && (
                  <>
                    <div className="flex h-8 items-center gap-1 rounded-full border border-white/25 bg-[#0f172a]/85 px-1.5">
                      <button
                        type="button"
                        onClick={() => engineRef.current?.toggleBgmMute()}
                        className="flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center text-white"
                        title="Mute / Unmute BGM"
                        aria-label="Toggle BGM Mute"
                      >
                        <Music
                          className={`h-3.5 w-3.5 ${
                            hud.bgmMuted || hud.bgmVolume <= 0 ? 'text-rose-400' : 'text-cyan-300'
                          }`}
                        />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={hud.bgmMuted ? 0 : Math.round(hud.bgmVolume * 100)}
                        onChange={(e) => engineRef.current?.setBgmVolume(Number(e.target.value) / 100)}
                        aria-label="BGM Volume"
                        className="h-1 w-11 cursor-pointer accent-cyan-400"
                      />
                    </div>

                    <div className="flex h-8 items-center gap-1 rounded-full border border-white/25 bg-[#0f172a]/85 px-1.5">
                      <button
                        type="button"
                        onClick={() => engineRef.current?.toggleMute()}
                        className="flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center text-white"
                        title="Mute / Unmute SFX & Meme Voices"
                        aria-label="Toggle SFX Mute"
                      >
                        {hud.muted || hud.volume <= 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={hud.muted ? 0 : Math.round(hud.volume * 100)}
                        onChange={(e) => engineRef.current?.setVolume(Number(e.target.value) / 100)}
                        aria-label="SFX and Meme Volume"
                        className="h-1 w-11 cursor-pointer accent-amber-400"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => engineRef.current?.toggleShadows()}
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-[#0f172a]/85 text-white"
                      title={`Shadows ${hud.shadowsEnabled ? 'On' : 'Off'}`}
                    >
                      <Sun
                        className={`h-3.5 w-3.5 ${hud.shadowsEnabled ? 'text-amber-300' : 'text-stone-500'}`}
                      />
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="pointer-events-auto flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-[#0f172a] bg-[#0f172a]/88 text-white shadow"
                title="Pause"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </>
        )}

        {/* ========================= PAUSE MODAL ========================= */}
        {hud.phase === 'paused' && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0f172a]/76 p-6">
            <div className="w-full max-w-[275px] rounded-2xl border-[3px] border-[#0f172a] bg-[#1c1917] p-5 text-center shadow-[0_8px_0_#0f172a]">
              <div className="font-display text-[11px] font-black uppercase tracking-wider text-stone-400">
                Aunxa game banauna malai babu!!
              </div>
              <h2 className="font-comic text-4xl tracking-wide text-amber-300">PAUSED</h2>
              <p className="mt-1 font-display text-sm font-bold uppercase text-stone-300 tabular-nums">
                {hud.meters}m · {hud.kakra} Kakra
              </p>

              {/* Dual audio sliders inside Pause */}
              <div className="mt-3 flex flex-col gap-2 rounded-xl bg-stone-800/90 px-2.5 py-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleBgmMute()}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white"
                    aria-label="Toggle BGM Mute"
                    title="Mute / Unmute BGM"
                  >
                    <Music
                      className={`h-3.5 w-3.5 ${
                        hud.bgmMuted || hud.bgmVolume <= 0 ? 'text-rose-400' : 'text-cyan-300'
                      }`}
                    />
                  </button>
                  <span className="w-7 shrink-0 text-left font-display text-[10px] font-black uppercase tracking-wider text-cyan-200">
                    BGM
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hud.bgmMuted ? 0 : Math.round(hud.bgmVolume * 100)}
                    onChange={(e) => engineRef.current?.setBgmVolume(Number(e.target.value) / 100)}
                    aria-label="BGM Volume"
                    className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                  />
                  <span className="w-8 shrink-0 text-right font-display text-[10px] font-bold text-stone-300 tabular-nums">
                    {hud.bgmMuted ? 0 : Math.round(hud.bgmVolume * 100)}%
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white"
                    aria-label="Toggle SFX Mute"
                    title="Mute / Unmute SFX & Meme Voices"
                  >
                    {hud.muted || hud.volume <= 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>
                  <span className="w-7 shrink-0 text-left font-display text-[10px] font-black uppercase tracking-wider text-amber-200">
                    SFX
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={hud.muted ? 0 : Math.round(hud.volume * 100)}
                    onChange={(e) => engineRef.current?.setVolume(Number(e.target.value) / 100)}
                    aria-label="SFX and Meme Volume"
                    className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                  />
                  <span className="w-8 shrink-0 text-right font-display text-[10px] font-bold text-stone-300 tabular-nums">
                    {hud.muted ? 0 : Math.round(hud.volume * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                  <span className="shrink-0 font-display text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Quality{hud.graphicsPreset === 'auto' ? ` (${hud.effectiveQuality})` : ''}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {GRAPHICS_OPTIONS.map((opt) => {
                      const active = hud.graphicsPreset === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => engineRef.current?.setGraphicsPreset(opt.value)}
                          className={`cursor-pointer rounded px-1.5 py-0.5 font-display text-[10px] font-black uppercase ${
                            active ? 'bg-amber-400 text-[#0f172a]' : 'bg-white/10 text-stone-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-1.5">
                  <span className="font-display text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    FPS Monitor{hud.autoSteppedDown ? ' · Auto↓' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleFps()}
                    className={`flex h-5 cursor-pointer items-center gap-1 rounded-full px-2 text-[10px] font-extrabold uppercase ${
                      hud.showFps ? 'bg-lime-400 text-[#052e16]' : 'bg-white/10 text-stone-200'
                    }`}
                  >
                    <Activity className="h-3 w-3" />
                    <span>{hud.showFps ? 'On' : 'Off'}</span>
                  </button>
                </div>
              </div>

              <div className="mt-3.5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-[#0f172a] bg-emerald-500 py-2.5 font-display text-lg font-black uppercase text-[#052e16] shadow-[0_3px_0_#0f172a]"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>Resume</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.retry()}
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-[#0f172a] bg-stone-700 py-2 font-display text-base font-extrabold uppercase text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Restart</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToMenu()}
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-stone-600 bg-stone-800 py-2 font-display text-base font-extrabold uppercase text-amber-300"
                >
                  <Home className="h-4 w-4" />
                  <span>Main Menu</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================= GAME OVER / END SCREEN ========================= */}
        {hud.phase === 'gameover' && (
          <div className="absolute inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-[#0f120e]/90 p-4">
            <div className="flex flex-col gap-2.5">
              <div className="text-center">
                <span className="inline-block rounded-full border-2 border-[#0f172a] bg-rose-500 px-3 py-0.5 font-display text-[11px] font-black uppercase tracking-widest text-white">
                  Aunxa game banauna malai babu!!
                </span>
                <h2 className="font-comic comic-stroke mt-1 text-4xl leading-none text-amber-300">
                  LEVEL MILENA!
                </h2>
                <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
                  3 Choti Thokiyo · Khattam
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-stone-700 bg-[#1a1816] p-2 text-center">
                  <div className="font-display text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                    Meters
                  </div>
                  <div className="font-display text-2xl font-black text-white tabular-nums">
                    {lastRunMeters}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-700 bg-[#1a1816] p-2 text-center">
                  <div className="font-display text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                    Kakra
                  </div>
                  <div className="flex items-center justify-center gap-1 font-display text-2xl font-black text-lime-400 tabular-nums">
                    <KakraIcon className="h-4 w-4" />
                    <span>{lastRunKakra}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-stone-700 bg-[#1a1816] p-2 text-center">
                  <div className="font-display text-[10px] font-extrabold uppercase tracking-wider text-stone-400">
                    Best
                  </div>
                  <div className="font-display text-2xl font-black text-amber-300 tabular-nums">
                    {hud.bestMeters}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-stone-700/90 bg-[#181614] p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-display text-xs font-black uppercase tracking-wider text-amber-300">
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Kisne Kya Kiya</span>
                  </div>
                  <span className="font-display text-[10px] font-bold uppercase text-stone-400 tabular-nums">
                    3 Runners · Rank #{playerRank}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {matchEntries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className={`rounded-lg px-2.5 py-1.5 ${
                        entry.isCurrentRun
                          ? 'border border-amber-400/75 bg-amber-400/15 text-amber-100'
                          : 'border border-stone-700/60 bg-stone-800/75 text-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-display text-xs font-black ${
                              idx === 0
                                ? 'bg-amber-400 text-[#0f172a]'
                                : idx === 1
                                  ? 'bg-stone-300 text-[#0f172a]'
                                  : 'bg-amber-700 text-white'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#0f172a]"
                            style={{ backgroundColor: entry.color || (entry.isCurrentRun ? '#38bdf8' : '#22c55e') }}
                          />
                          <span className="truncate font-extrabold uppercase tracking-wide">
                            {entry.name}
                          </span>
                          <span
                            className={`shrink-0 rounded px-1 py-0.5 font-display text-[9px] font-black uppercase leading-none ${
                              entry.status === 'ko'
                                ? 'bg-rose-500/25 text-rose-300'
                                : 'bg-emerald-500/25 text-emerald-300'
                            }`}
                          >
                            {entry.status === 'ko' ? 'KO' : 'Alive'}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-display text-sm font-black tabular-nums">
                          <span className="text-lime-300">{entry.kakra} K</span>
                          <span className="text-white">{entry.meters}m</span>
                        </div>
                      </div>
                      {entry.summary && (
                        <div className="mt-0.5 pl-[26px] text-[10px] font-semibold leading-tight text-stone-300">
                          {entry.summary}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <JerseyCard
                playerName={playerName}
                onNameChange={handleNameChange}
                unlocked={unlockedJersey}
                playerRank={playerRank}
                metersToTop3={metersToBeat}
              />
            </div>

            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.retry()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-[3px] border-[#0f172a] bg-gradient-to-b from-[#4ade80] to-[#16a34a] py-2.5 font-display text-xl font-black uppercase tracking-wide text-[#052e16] shadow-[0_4px_0_#0f172a] active:translate-y-0.5"
              >
                <RotateCcw className="h-5 w-5" />
                <span>Retry</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyChallenge}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-[#0f172a] bg-amber-400 py-2 font-display text-sm font-black uppercase text-[#0f172a] shadow-[0_3px_0_#0f172a] active:translate-y-0.5"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Copied!' : 'Copy Challenge'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToMenu()}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border-2 border-stone-600 bg-stone-800 px-3 py-2 font-display text-sm font-black uppercase text-stone-100"
                >
                  <Home className="h-4 w-4 text-amber-300" />
                  <span>Menu</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
