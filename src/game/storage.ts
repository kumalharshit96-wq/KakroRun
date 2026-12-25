import { GAME_CONSTANTS, LeaderboardEntry, RunnerMatchStats } from './types';

export interface StoredBest {
  meters: number;
  kakra: number;
}

export function computeRunnerScore(meters: number, kakra: number, smashes: number): number {
  return Math.floor(meters) + Math.floor(kakra) * 8 + Math.floor(smashes) * 12;
}

export function formatRunnerSummary(s: {
  kakra: number;
  smashes: number;
  nearMisses: number;
  thokars: number;
  scootyRuns: number;
  helmetRuns: number;
  status: 'alive' | 'ko';
}): string {
  const parts: string[] = [];
  parts.push(`${Math.floor(s.kakra)} Kakra`);
  if (s.smashes > 0) {
    parts.push(`${s.smashes} ${s.smashes === 1 ? 'smash' : 'smashes'}`);
  } else if (s.scootyRuns > 0) {
    parts.push('clutch Scooty run');
  } else if (s.helmetRuns > 0) {
    parts.push('helmet rush');
  }
  if (s.nearMisses > 0) {
    parts.push(`${s.nearMisses} near-miss`);
  }
  if (s.status === 'ko') {
    parts.push(`${Math.max(3, s.thokars)} thokar KO`);
  } else if (s.thokars > 0) {
    parts.push(`${s.thokars} thokar`);
  } else {
    parts.push('clean run');
  }
  return parts.slice(0, 3).join(' • ');
}

export function buildMatchBreakdown(
  runners: Omit<RunnerMatchStats, 'score' | 'summary'>[]
): RunnerMatchStats[] {
  return runners
    .map((r) => {
      const meters = Math.floor(r.meters);
      const kakra = Math.floor(r.kakra);
      return {
        ...r,
        meters,
        kakra,
        score: computeRunnerScore(meters, kakra, r.smashes),
        summary: formatRunnerSummary({ ...r, kakra }),
      };
    })
    .sort((a, b) => b.score - a.score || b.meters - a.meters || b.kakra - a.kakra);
}

export function loadPlayerName(): string {
  try {
    return localStorage.getItem(GAME_CONSTANTS.STORAGE_KEY_NAME) || 'TAPAI';
  } catch {
    return 'TAPAI';
  }
}

export function savePlayerName(name: string): void {
  try {
    const cleaned = name.trim().toUpperCase().slice(0, 14) || 'TAPAI';
    localStorage.setItem(GAME_CONSTANTS.STORAGE_KEY_NAME, cleaned);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadBestScore(): StoredBest {
  try {
    const raw = localStorage.getItem(GAME_CONSTANTS.STORAGE_KEY_BEST);
    if (!raw) return { meters: 0, kakra: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredBest>;
    return {
      meters: typeof parsed.meters === 'number' ? Math.max(0, Math.floor(parsed.meters)) : 0,
      kakra: typeof parsed.kakra === 'number' ? Math.max(0, Math.floor(parsed.kakra)) : 0,
    };
  } catch {
    return { meters: 0, kakra: 0 };
  }
}

export function saveBestScore(meters: number, kakra: number): StoredBest {
  const prev = loadBestScore();
  const next: StoredBest = {
    meters: Math.max(prev.meters, Math.floor(meters)),
    kakra: Math.max(prev.kakra, Math.floor(kakra)),
  };
  try {
    localStorage.setItem(GAME_CONSTANTS.STORAGE_KEY_BEST, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function createMatchLeaderboard(
  playerName: string,
  matchResults: RunnerMatchStats[]
): { entries: LeaderboardEntry[]; playerRank: number; unlockedJersey: boolean } {
  const cleanedName = playerName.trim().toUpperCase().slice(0, 14) || 'TAPAI';
  const sorted = matchResults
    .map((r) => ({
      ...r,
      name: r.isPlayer ? cleanedName : r.name,
    }))
    .sort((a, b) => b.score - a.score || b.meters - a.meters || b.kakra - a.kakra);

  const entries: LeaderboardEntry[] = sorted.map((r) => ({
    id: r.id,
    name: r.name,
    meters: Math.floor(r.meters),
    kakra: Math.floor(r.kakra),
    score: r.score,
    summary: r.summary,
    status: r.status,
    color: r.color,
    botId: r.id === 'player' ? undefined : r.id,
    isPlayer: r.isPlayer,
    isCurrentRun: r.isPlayer,
  }));

  try {
    localStorage.setItem(GAME_CONSTANTS.STORAGE_KEY_LB, JSON.stringify(entries));
  } catch {
    // Ignore storage errors
  }

  const rank = entries.findIndex((e) => e.isPlayer) + 1;
  return {
    entries,
    playerRank: rank || 3,
    unlockedJersey: rank > 0 && rank <= 2,
  };
}

export function updateCurrentRunName(
  entries: LeaderboardEntry[],
  newName: string
): LeaderboardEntry[] {
  const cleaned = newName.trim().toUpperCase().slice(0, 14) || 'TAPAI';
  return entries.map((e) => (e.isCurrentRun ? { ...e, name: cleaned } : e));
}
