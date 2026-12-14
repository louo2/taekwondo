/**
 * World Taekwondo (WT) Authentic Kyorugi Rules Engine
 * Implements Best-of-3 Rounds system, PSS impact thresholds, 1-5pt scoring,
 * 12-point Point Gap (PTG), 5 Gam-jeom forfeit, tie-break superiority, and IVR cards.
 */

export const POINT_VALUES = Object.freeze({
  punch: 1,
  trunk_kick: 2,
  head_kick: 3,
  turning_trunk_kick: 4,
  turning_head_kick: 5,
});

export const GAM_JEOM_REASONS = Object.freeze({
  OUT_OF_BOUNDS: '出界 (Stepping Out of Boundary)',
  FALLING: '倒地 (Falling Down)',
  PASSIVITY: '消極避戰 (Avoiding the Match)',
  GRABBING_PUSHING: '抓抱推人 (Grabbing / Holding / Pushing)',
  LOW_ATTACK: '攻擊腰部以下 (Attack Below Waist)',
  ILLEGAL_BLOCK: '舉膝阻擋 (Blocking with Knee)',
});

export const DEFAULT_RULES_CONFIG = Object.freeze({
  roundDurationSec: 90,
  totalRounds: 3,
  roundsToWin: 2,
  pointGap: 12,
  maxGamJeomPerRound: 5,
  trunkPssThreshold: 32,
  headPssThreshold: 20,
  punchThreshold: 26,
});

function createEmptyFighterRoundStats() {
  return {
    punch: 0,
    trunk_kick: 0,
    head_kick: 0,
    turning_trunk_kick: 0,
    turning_head_kick: 0,
    pssHits: 0,
    blockedHits: 0,
    maxImpact: 0,
    attacksAttempted: 0,
  };
}

export function createMatchRulesState(config = {}) {
  const cfg = { ...DEFAULT_RULES_CONFIG, ...config };
  return {
    config: cfg,
    currentRound: 1,
    roundWins: { blue: 0, red: 0 },
    replayCards: { blue: 1, red: 1 },
    roundHistory: [],
    matchWinner: null,
    matchEndReason: null,
    roundState: createRoundState(1, cfg),
    lastDisputedEvent: null,
  };
}

export function createRoundState(roundNumber, cfg) {
  return {
    roundNumber,
    timeRemaining: cfg.roundDurationSec,
    scores: { blue: 0, red: 0 },
    gamJeoms: { blue: 0, red: 0 },
    gamJeomLog: [],
    stats: {
      blue: createEmptyFighterRoundStats(),
      red: createEmptyFighterRoundStats(),
    },
    winner: null,
    winReason: null,
    finished: false,
  };
}

export function getOpponent(side) {
  return side === 'blue' ? 'red' : 'blue';
}

/**
 * Evaluate a landed strike against WT PSS rules.
 * @param {object} matchState
 * @param {{ attacker: 'blue'|'red', techniqueType: keyof typeof POINT_VALUES, impact: number, isBlocked?: boolean, isTargetLegal?: boolean }} strike
 */
export function registerStrike(matchState, strike) {
  const rs = matchState.roundState;
  if (rs.finished || matchState.matchWinner) {
    return { scored: false, points: 0, reason: 'ROUND_FINISHED' };
  }

  const { attacker, techniqueType, impact, isBlocked = false, isTargetLegal = true } = strike;
  const defender = getOpponent(attacker);
  const cfg = matchState.config;

  if (!isTargetLegal) {
    // Attacking below waist or illegal target triggers Gam-jeom on attacker
    const gj = awardGamJeom(matchState, attacker, 'LOW_ATTACK');
    return { scored: false, points: 0, reason: 'ILLEGAL_TARGET', gamJeomResult: gj };
  }

  const stat = rs.stats[attacker];
  stat.maxImpact = Math.max(stat.maxImpact, Math.round(impact));

  let threshold = cfg.trunkPssThreshold;
  if (techniqueType === 'head_kick' || techniqueType === 'turning_head_kick') {
    threshold = cfg.headPssThreshold;
  } else if (techniqueType === 'punch') {
    threshold = cfg.punchThreshold;
  }

  // Blocking raises effective PSS threshold significantly
  const effectiveThreshold = isBlocked ? threshold * 1.55 : threshold;

  if (impact < effectiveThreshold) {
    stat.blockedHits += 1;
    // Near-miss head kick creates an IVR-challengeable disputed event
    const isNearHeadTouch =
      (techniqueType === 'head_kick' || techniqueType === 'turning_head_kick') &&
      !isBlocked &&
      impact >= threshold * 0.72;

    if (isNearHeadTouch) {
      matchState.lastDisputedEvent = {
        type: 'MISSED_HEAD_SENSOR',
        round: rs.roundNumber,
        side: attacker,
        techniqueType,
        points: POINT_VALUES[techniqueType],
        impact,
        threshold: effectiveThreshold,
        upheldChance: 0.68,
      };
    }

    return {
      scored: false,
      points: 0,
      impact: Math.round(impact),
      threshold: Math.round(effectiveThreshold),
      reason: isBlocked ? 'BLOCKED' : 'BELOW_PSS_THRESHOLD',
      disputed: isNearHeadTouch,
    };
  }

  const points = POINT_VALUES[techniqueType] ?? 0;
  if (points <= 0) {
    return { scored: false, points: 0, reason: 'INVALID_TECHNIQUE' };
  }

  rs.scores[attacker] += points;
  stat[techniqueType] += 1;
  stat.pssHits += 1;

  // Check Point Gap (PTG = 12)
  const diff = rs.scores[attacker] - rs.scores[defender];
  let roundEnded = false;
  if (diff >= cfg.pointGap) {
    finishRound(matchState, attacker, 'PTG');
    roundEnded = true;
  }

  return {
    scored: true,
    points,
    techniqueType,
    impact: Math.round(impact),
    threshold: Math.round(effectiveThreshold),
    roundEnded,
    winReason: roundEnded ? 'PTG' : null,
  };
}

/**
 * Award a Gam-jeom penalty to the offending side (+1 pt to opponent; 5 loses round).
 */
export function awardGamJeom(matchState, offender, reasonKey) {
  const rs = matchState.roundState;
  if (rs.finished || matchState.matchWinner) {
    return { applied: false };
  }

  const beneficiary = getOpponent(offender);
  rs.gamJeoms[offender] += 1;
  rs.scores[beneficiary] += 1;
  rs.gamJeomLog.push({
    offender,
    reasonKey,
    reasonText: GAM_JEOM_REASONS[reasonKey] || reasonKey,
    timeRemaining: rs.timeRemaining,
  });

  if (reasonKey === 'OUT_OF_BOUNDS' || reasonKey === 'FALLING') {
    matchState.lastDisputedEvent = {
      type: 'DISPUTED_GAM_JEOM',
      round: rs.roundNumber,
      side: offender,
      reasonKey,
      upheldChance: 0.45,
    };
  }

  let roundEnded = false;
  let winReason = null;

  if (rs.gamJeoms[offender] >= matchState.config.maxGamJeomPerRound) {
    finishRound(matchState, beneficiary, 'GAM_JEOM');
    roundEnded = true;
    winReason = 'GAM_JEOM';
  } else if (rs.scores[beneficiary] - rs.scores[offender] >= matchState.config.pointGap) {
    finishRound(matchState, beneficiary, 'PTG');
    roundEnded = true;
    winReason = 'PTG';
  }

  return {
    applied: true,
    offender,
    beneficiary,
    count: rs.gamJeoms[offender],
    reasonKey,
    reasonText: GAM_JEOM_REASONS[reasonKey] || reasonKey,
    roundEnded,
    winReason,
  };
}

/**
 * Resolve Instant Video Replay (IVR) challenge.
 * Returns { ok, upheld, message, cardRemaining }
 */
export function resolveVideoReplay(matchState, challenger, forceOutcome = null) {
  if (matchState.replayCards[challenger] <= 0) {
    return { ok: false, upheld: false, message: '已無影像申訴卡 (No Replay Card Left)' };
  }
  const event = matchState.lastDisputedEvent;
  if (!event || event.round !== matchState.roundState.roundNumber) {
    return { ok: false, upheld: false, message: '目前沒有可申訴的爭議判決 (No Disputed Action)' };
  }

  const rs = matchState.roundState;
  const upheld = forceOutcome !== null ? Boolean(forceOutcome) : Math.random() < event.upheldChance;

  // Clear disputed event so it cannot be replayed twice
  matchState.lastDisputedEvent = null;

  if (!upheld) {
    matchState.replayCards[challenger] -= 1;
    return {
      ok: true,
      upheld: false,
      message: '申訴駁回！維持原判，沒收申訴卡 (Replay Rejected - Card Lost)',
      cardRemaining: matchState.replayCards[challenger],
    };
  }

  // Upheld: keep card and apply correction
  if (event.type === 'MISSED_HEAD_SENSOR' && event.side === challenger) {
    rs.scores[challenger] += event.points;
    rs.stats[challenger][event.techniqueType] += 1;
    rs.stats[challenger].pssHits += 1;
    const defender = getOpponent(challenger);
    if (rs.scores[challenger] - rs.scores[defender] >= matchState.config.pointGap) {
      finishRound(matchState, challenger, 'PTG');
    }
    return {
      ok: true,
      upheld: true,
      message: `申訴成功！補記上端得分 +${event.points}，保留申訴卡 (Upheld +${event.points} pts!)`,
      cardRemaining: matchState.replayCards[challenger],
    };
  }

  if (event.type === 'DISPUTED_GAM_JEOM' && event.side === challenger && rs.gamJeoms[challenger] > 0) {
    const opp = getOpponent(challenger);
    rs.gamJeoms[challenger] -= 1;
    rs.scores[opp] = Math.max(0, rs.scores[opp] - 1);
    return {
      ok: true,
      upheld: true,
      message: '申訴成功！撤銷一次減分並扣回對手 1 分，保留申訴卡 (Gam-jeom Cancelled!)',
      cardRemaining: matchState.replayCards[challenger],
    };
  }

  // Generic upheld if opponent's foul wasn't caught or vice versa
  matchState.replayCards[challenger] -= 1;
  return {
    ok: true,
    upheld: false,
    message: '經審視無誤，維持原判 (Original Call Confirmed)',
    cardRemaining: matchState.replayCards[challenger],
  };
}

/**
 * Resolve round when timer expires (timeRemaining <= 0).
 */
export function resolveRoundOnTimeOut(matchState) {
  const rs = matchState.roundState;
  if (rs.finished) return rs;

  const { blue, red } = rs.scores;
  if (blue > red) {
    finishRound(matchState, 'blue', 'SCORE');
    return rs;
  }
  if (red > blue) {
    finishRound(matchState, 'red', 'SCORE');
    return rs;
  }

  // Tie-breaker order per WT Best-of-3 rules
  const winner = computeTieBreakerWinner(rs);
  finishRound(matchState, winner, 'SUPERIORITY');
  return rs;
}

export function computeTieBreakerWinner(rs) {
  const b = rs.stats.blue;
  const r = rs.stats.red;

  // 1. Most points from turning kicks
  const bSpinPts = b.turning_trunk_kick * 4 + b.turning_head_kick * 5;
  const rSpinPts = r.turning_trunk_kick * 4 + r.turning_head_kick * 5;
  if (bSpinPts !== rSpinPts) return bSpinPts > rSpinPts ? 'blue' : 'red';

  // 2. Higher-value techniques in descending order: 5pt > 4pt > 3pt > 2pt > 1pt
  const order = ['turning_head_kick', 'turning_trunk_kick', 'head_kick', 'trunk_kick', 'punch'];
  for (const key of order) {
    if (b[key] !== r[key]) return b[key] > r[key] ? 'blue' : 'red';
  }

  // 3. Most electronic PSS hits registered
  if (b.pssHits !== r.pssHits) return b.pssHits > r.pssHits ? 'blue' : 'red';

  // 4. Fewer Gam-jeoms, then active attacks attempted (Superiority / Woo-se-girok)
  if (rs.gamJeoms.blue !== rs.gamJeoms.red) {
    return rs.gamJeoms.blue < rs.gamJeoms.red ? 'blue' : 'red';
  }
  if (b.attacksAttempted !== r.attacksAttempted) {
    return b.attacksAttempted >= r.attacksAttempted ? 'blue' : 'red';
  }
  return 'blue';
}

export function finishRound(matchState, winner, reason) {
  const rs = matchState.roundState;
  if (rs.finished) return;

  rs.finished = true;
  rs.winner = winner;
  rs.winReason = reason;
  matchState.roundWins[winner] += 1;
  matchState.roundHistory.push({
    roundNumber: rs.roundNumber,
    scores: { ...rs.scores },
    gamJeoms: { ...rs.gamJeoms },
    winner,
    winReason: reason,
    stats: {
      blue: { ...rs.stats.blue },
      red: { ...rs.stats.red },
    },
  });

  if (matchState.roundWins[winner] >= matchState.config.roundsToWin) {
    matchState.matchWinner = winner;
    matchState.matchEndReason = reason;
  }
}

export function finishMatchByKO(matchState, winner, reason = 'KO') {
  const rs = matchState.roundState;
  if (!rs.finished) {
    rs.finished = true;
    rs.winner = winner;
    rs.winReason = reason;
    matchState.roundHistory.push({
      roundNumber: rs.roundNumber,
      scores: { ...rs.scores },
      gamJeoms: { ...rs.gamJeoms },
      winner,
      winReason: reason,
      stats: {
        blue: { ...rs.stats.blue },
        red: { ...rs.stats.red },
      },
    });
  }
  matchState.roundWins[winner] = Math.max(matchState.roundWins[winner], matchState.config.roundsToWin);
  matchState.matchWinner = winner;
  matchState.matchEndReason = reason;
}

export function advanceToNextRound(matchState) {
  if (matchState.matchWinner) return false;
  if (!matchState.roundState.finished) return false;

  const nextRoundNum = matchState.currentRound + 1;
  if (nextRoundNum > matchState.config.totalRounds) return false;

  matchState.currentRound = nextRoundNum;
  matchState.roundState = createRoundState(nextRoundNum, matchState.config);
  matchState.lastDisputedEvent = null;
  return true;
}
