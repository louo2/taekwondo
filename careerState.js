/**
 * Career Progression, Player Profile, Dojo Records & Tournament Bracket System
 */

import { getOpponentById } from './fighters.js';

const STORAGE_KEY = 'wt_kyorugi_career_v1';

export const BELT_RANKS = [
  { minRank: 0, label: '藍帶 (4級)' },
  { minRank: 60, label: '紅帶 (2級)' },
  { minRank: 140, label: '黑帶一段' },
  { minRank: 260, label: '黑帶二段' },
  { minRank: 420, label: '黑帶三段' },
  { minRank: 620, label: '黑帶四段' },
  { minRank: 900, label: '黑帶五段 (大師)' },
];

export function createDefaultCareer() {
  return {
    player: {
      id: 'player',
      name: '林軒',
      title: '新生代對打選手',
      country: '台灣',
      belt: '藍帶 (4級)',
      level: 1,
      xp: 0,
      xpToNext: 100,
      statPoints: 2,
      rankPoints: 0,
      stats: {
        speed: 62,
        power: 62,
        flexibility: 60,
        stamina: 64,
        balance: 62,
      },
      appearance: {
        skin: '#f4cbb0',
        hair: '#1c1e24',
        dobokTrim: '#1e293b',
        heightScale: 1.0,
        characterId: 'classic',
        gearMode: 'full',
        beltColor: '',
      },
    },
    wins: 0,
    losses: 0,
    defeatedOpponents: {}, // { [opponentId]: { wins, losses } }
    medals: [], // { tournamentId, title, grade, placement, date }
    activeTournament: null,
  };
}

export function loadCareer() {
  try {
    const defaults = createDefaultCareer();
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const mergedPlayer = {
      ...defaults.player,
      ...(parsed.player || {}),
      stats: { ...defaults.player.stats, ...(parsed.player?.stats || {}) },
      appearance: { ...defaults.player.appearance, ...(parsed.player?.appearance || {}) },
    };
    return { ...defaults, ...parsed, player: mergedPlayer };
  } catch {
    return createDefaultCareer();
  }
}

export function saveCareer(career) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(career));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getBeltForRankPoints(rankPoints) {
  let chosen = BELT_RANKS[0].label;
  for (const b of BELT_RANKS) {
    if (rankPoints >= b.minRank) chosen = b.label;
  }
  return chosen;
}

export function grantMatchRewards(career, { won, xpEarned, rankEarned, opponentId }) {
  const p = career.player;
  if (won) career.wins += 1;
  else career.losses += 1;

  if (opponentId) {
    if (!career.defeatedOpponents[opponentId]) {
      career.defeatedOpponents[opponentId] = { wins: 0, losses: 0 };
    }
    if (won) career.defeatedOpponents[opponentId].wins += 1;
    else career.defeatedOpponents[opponentId].losses += 1;
  }

  p.xp += xpEarned;
  p.rankPoints += rankEarned;

  let leveledUp = false;
  while (p.xp >= p.xpToNext) {
    p.xp -= p.xpToNext;
    p.level += 1;
    p.statPoints += 2;
    p.xpToNext = Math.round(p.xpToNext * 1.28);
    leveledUp = true;
  }

  p.belt = getBeltForRankPoints(p.rankPoints);
  saveCareer(career);
  return { leveledUp };
}

export function upgradePlayerStat(career, statKey) {
  const p = career.player;
  if (p.statPoints <= 0) return false;
  if (!(statKey in p.stats) || p.stats[statKey] >= 99) return false;
  p.stats[statKey] += 1;
  p.statPoints -= 1;
  saveCareer(career);
  return true;
}

/**
 * Create a 4-fighter or 8-fighter single-elimination Open Tournament Bracket.
 */
export function createTournamentBracket(tournament, playerProfile) {
  const size = tournament.bracketSize;
  const neededOpponents = size - 1;
  const pool = [...tournament.seedPool];
  // Shuffle seeds slightly while keeping variety
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const selectedIds = pool.slice(0, neededOpponents);
  const participants = [
    { id: 'player', name: playerProfile.name, isPlayer: true, seed: 1, country: playerProfile.country, belt: playerProfile.belt },
    ...selectedIds.map((oid, idx) => {
      const opp = getOpponentById(oid);
      return {
        id: opp.id,
        name: opp.name,
        isPlayer: false,
        seed: idx + 2,
        country: opp.country,
        belt: opp.belt,
      };
    }),
  ];

  // Build rounds array: rounds[0] = opening round, ..., rounds[last] = Final
  const totalRounds = Math.log2(size);
  const rounds = [];

  const firstRoundMatches = [];
  for (let i = 0; i < size; i += 2) {
    firstRoundMatches.push({
      matchIndex: i / 2,
      blue: participants[i],
      red: participants[i + 1],
      winner: null,
      scoreSummary: null,
    });
  }
  rounds.push(firstRoundMatches);

  let matchCount = firstRoundMatches.length / 2;
  for (let r = 1; r < totalRounds; r++) {
    const roundMatches = [];
    for (let m = 0; m < matchCount; m++) {
      roundMatches.push({
        matchIndex: m,
        blue: null,
        red: null,
        winner: null,
        scoreSummary: null,
      });
    }
    rounds.push(roundMatches);
    matchCount /= 2;
  }

  return {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    grade: tournament.grade,
    rulesConfig: tournament.rulesConfig,
    rewards: tournament.rewards,
    currentRoundIndex: 0,
    status: 'IN_PROGRESS', // 'IN_PROGRESS' | 'ELIMINATED' | 'CHAMPION'
    rounds,
  };
}

/**
 * Find the player's current pending match in the bracket, if any.
 */
export function getPlayerCurrentMatch(bracket) {
  if (!bracket || bracket.status !== 'IN_PROGRESS') return null;
  const round = bracket.rounds[bracket.currentRoundIndex];
  if (!round) return null;
  for (const m of round) {
    if (!m.winner && (m.blue?.isPlayer || m.red?.isPlayer)) {
      return { roundIndex: bracket.currentRoundIndex, match: m };
    }
  }
  return null;
}

/**
 * Record the player's match result, simulate all other AI vs AI matches in the current round,
 * and advance winners into the next bracket round.
 */
export function resolveTournamentRound(bracket, playerWon, scoreSummary = '2:0') {
  const rIdx = bracket.currentRoundIndex;
  const currentRound = bracket.rounds[rIdx];

  for (const m of currentRound) {
    if (m.winner) continue;
    if (m.blue?.isPlayer || m.red?.isPlayer) {
      const playerSide = m.blue?.isPlayer ? m.blue : m.red;
      const oppSide = m.blue?.isPlayer ? m.red : m.blue;
      m.winner = playerWon ? playerSide : oppSide;
      m.scoreSummary = scoreSummary;
    } else {
      // Simulate AI vs AI match weighted by overall stat ratings
      const bStats = getOpponentById(m.blue.id).stats;
      const rStats = getOpponentById(m.red.id).stats;
      const bPower = Object.values(bStats).reduce((a, b) => a + b, 0);
      const rPower = Object.values(rStats).reduce((a, b) => a + b, 0);
      const probBlue = 1 / (1 + Math.exp(-(bPower - rPower) * 0.04));
      const blueWins = Math.random() < probBlue;
      m.winner = blueWins ? m.blue : m.red;
      m.scoreSummary = Math.random() < 0.65 ? '2:0' : '2:1';
    }
  }

  if (!playerWon) {
    bracket.status = 'ELIMINATED';
    return bracket;
  }

  // Check if this was the Finals
  if (rIdx >= bracket.rounds.length - 1) {
    bracket.status = 'CHAMPION';
    return bracket;
  }

  // Populate next round
  const nextRound = bracket.rounds[rIdx + 1];
  for (let i = 0; i < currentRound.length; i += 2) {
    nextRound[i / 2].blue = currentRound[i].winner;
    nextRound[i / 2].red = currentRound[i + 1].winner;
  }
  bracket.currentRoundIndex += 1;
  return bracket;
}
