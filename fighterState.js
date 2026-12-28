/**
 * Fighter Physics, Stance, Technique Frame Data, and PSS Impact Calculator
 */

export const TECHNIQUES = Object.freeze({
  punch: {
    id: 'punch',
    name: '正拳直擊',
    enName: 'Straight Punch',
    ruleType: 'punch',
    points: 1,
    target: 'trunk',
    isTurning: false,
    startup: 0.09,
    active: 0.09,
    recovery: 0.15,
    reach: 1.08,
    minRange: 0.35,
    sweetSpot: 0.85,
    staminaCost: 5,
    powerBase: 28,
    knockback: 0.35,
    forwardStep: 0.22,
  },
  cut_kick: {
    id: 'cut_kick',
    name: '前腳截擊',
    enName: 'Cut / Side Kick',
    ruleType: 'trunk_kick',
    points: 2,
    target: 'trunk',
    isTurning: false,
    startup: 0.13,
    active: 0.17,
    recovery: 0.21,
    reach: 1.76,
    minRange: 0.65,
    sweetSpot: 1.38,
    staminaCost: 11,
    powerBase: 35,
    knockback: 0.95,
    forwardStep: 0.14,
  },
  roundhouse: {
    id: 'roundhouse',
    name: '中端旋踢',
    enName: 'Body Roundhouse',
    ruleType: 'trunk_kick',
    points: 2,
    target: 'trunk',
    isTurning: false,
    startup: 0.12,
    active: 0.11,
    recovery: 0.19,
    reach: 1.56,
    minRange: 0.55,
    sweetSpot: 1.24,
    staminaCost: 10,
    powerBase: 38,
    knockback: 0.52,
    forwardStep: 0.20,
  },
  high_kick: {
    id: 'high_kick',
    name: '上端旋踢',
    enName: 'Head Roundhouse',
    ruleType: 'head_kick',
    points: 3,
    target: 'head',
    isTurning: false,
    startup: 0.18,
    active: 0.12,
    recovery: 0.25,
    reach: 1.58,
    minRange: 0.58,
    sweetSpot: 1.28,
    staminaCost: 15,
    powerBase: 27,
    knockback: 0.58,
    forwardStep: 0.18,
  },
  double_roundhouse: {
    id: 'double_roundhouse',
    name: '雙飛連踢',
    enName: 'Narae Double Kick',
    ruleType: 'trunk_kick',
    points: 2,
    multiHits: 2,
    target: 'trunk',
    isTurning: false,
    startup: 0.13,
    active: 0.24,
    recovery: 0.24,
    reach: 1.58,
    minRange: 0.55,
    sweetSpot: 1.24,
    staminaCost: 17,
    powerBase: 35,
    knockback: 0.34,
    forwardStep: 0.34,
  },
  axe_kick: {
    id: 'axe_kick',
    name: '上端下劈',
    enName: 'Axe Kick (Naeryo)',
    ruleType: 'head_kick',
    points: 3,
    target: 'head',
    isTurning: false,
    startup: 0.21,
    active: 0.12,
    recovery: 0.26,
    reach: 1.52,
    minRange: 0.45,
    sweetSpot: 1.18,
    staminaCost: 16,
    powerBase: 30,
    knockback: 0.48,
    forwardStep: 0.20,
  },
  hook_kick: {
    id: 'hook_kick',
    name: '上端勾踢',
    enName: 'Hook Kick (Huryeo)',
    ruleType: 'head_kick',
    points: 3,
    target: 'head',
    isTurning: false,
    startup: 0.17,
    active: 0.13,
    recovery: 0.25,
    reach: 1.50,
    minRange: 0.42,
    sweetSpot: 1.16,
    staminaCost: 15,
    powerBase: 28,
    knockback: 0.52,
    forwardStep: 0.15,
  },
  back_kick: {
    id: 'back_kick',
    name: '轉身後踢',
    enName: 'Turning Back Kick',
    ruleType: 'turning_trunk_kick',
    points: 4,
    target: 'trunk',
    isTurning: true,
    startup: 0.21,
    active: 0.13,
    recovery: 0.28,
    reach: 1.62,
    minRange: 0.55,
    sweetSpot: 1.25,
    staminaCost: 18,
    powerBase: 46,
    knockback: 1.15,
    forwardStep: 0.10,
  },
  tornado_body: {
    id: 'tornado_body',
    name: '360旋風中端',
    enName: 'Tornado Trunk Kick',
    ruleType: 'turning_trunk_kick',
    points: 4,
    target: 'trunk',
    isTurning: true,
    startup: 0.24,
    active: 0.13,
    recovery: 0.29,
    reach: 1.64,
    minRange: 0.58,
    sweetSpot: 1.30,
    staminaCost: 20,
    powerBase: 42,
    knockback: 0.85,
    forwardStep: 0.28,
  },
  spin_head: {
    id: 'spin_head',
    name: '後旋 / 360旋風頭',
    enName: 'Spinning Hook / 360',
    ruleType: 'turning_head_kick',
    points: 5,
    target: 'head',
    isTurning: true,
    startup: 0.27,
    active: 0.14,
    recovery: 0.34,
    reach: 1.66,
    minRange: 0.62,
    sweetSpot: 1.32,
    staminaCost: 23,
    powerBase: 36,
    knockback: 0.90,
    forwardStep: 0.22,
  },
});

export function createFighter(profile, side) {
  const stats = profile.stats || {
    speed: 65,
    power: 65,
    flexibility: 65,
    stamina: 65,
    balance: 65,
  };

  const maxStamina = 85 + stats.stamina * 0.45;
  const maxPoise = 70 + stats.balance * 0.45;

  return {
    id: profile.id,
    name: profile.name,
    title: profile.title || '',
    side, // 'blue' (left) or 'red' (right)
    belt: profile.belt || '黑帶一段',
    appearance: profile.appearance || {
      skin: '#e8bfa0',
      hair: '#1e2430',
      dobokTrim: '#111827',
      heightScale: 1.0,
    },
    stats,
    aiProfile: profile.aiProfile || null,

    // Spatial physics (meters on mat: -4.2 to +4.2)
    x: side === 'blue' ? -1.45 : 1.45,
    vx: 0,
    facing: side === 'blue' ? 1 : -1, // 1 = facing right, -1 = facing left
    leadLeg: side === 'blue' ? 'left' : 'right', // open/closed stance dynamics

    // Combat state machine: 'idle' | 'move' | 'guard' | 'lean_back' | 'feint' | 'switch' | 'attack' | 'hitstun' | 'knockdown' | 'clinch'
    state: 'idle',
    stateTimer: 0,
    attackId: null,
    attackElapsed: 0,
    attackHasHit: false,
    attackHitsDone: 0,
    attackSeq: 0,
    attackHistory: [],
    lastAttackId: null,
    repeatAttackCount: 0,
    activeStaleMult: 1.0,
    activeStaleLevel: 0,
    guardZone: 'mid', // 'high' | 'mid'
    leanDodgeTimer: 0,
    counterWindowTimer: 0,
    clinchTimer: 0,
    passiveTimer: 0,

    // Resources
    stamina: maxStamina,
    maxStamina,
    poise: maxPoise,
    maxPoise,
    bouncePhase: side === 'blue' ? 0 : Math.PI,
  };
}

export function resetFighterPosition(fighter, xPos) {
  fighter.x = xPos;
  fighter.vx = 0;
  fighter.state = 'idle';
  fighter.stateTimer = 0;
  fighter.attackId = null;
  fighter.attackElapsed = 0;
  fighter.attackHasHit = false;
  fighter.attackHitsDone = 0;
  fighter.clinchTimer = 0;
  fighter.passiveTimer = 0;
  fighter.leanDodgeTimer = 0;
}

export function resetFighterRoundHistory(fighter) {
  fighter.attackHistory = [];
  fighter.lastAttackId = null;
  fighter.repeatAttackCount = 0;
  fighter.activeStaleMult = 1.0;
  fighter.activeStaleLevel = 0;
}

/**
 * Evaluates tactical repetition penalty when throwing the same technique consecutively
 * or over-concentrating it within the last 6 attacks of the current round.
 */
export function computeStaleMoveMetrics(fighter, techId) {
  const history = fighter.attackHistory || [];
  const consecutiveCount = fighter.lastAttackId === techId ? (fighter.repeatAttackCount || 0) + 1 : 1;
  const recentSlice = history.slice(-5);
  const windowCount = recentSlice.filter((id) => id === techId).length + 1;
  const repScore = Math.max(consecutiveCount - 1, Math.max(0, windowCount - 2));

  if (repScore <= 0) {
    return { consecutiveCount, windowCount, repScore: 0, powerMult: 1.0, staminaMult: 1.0, speedMult: 1.0 };
  }
  if (repScore === 1) {
    return { consecutiveCount, windowCount, repScore: 1, powerMult: 0.91, staminaMult: 1.15, speedMult: 0.97 };
  }
  if (repScore === 2) {
    return { consecutiveCount, windowCount, repScore: 2, powerMult: 0.74, staminaMult: 1.45, speedMult: 0.91 };
  }
  if (repScore === 3) {
    return { consecutiveCount, windowCount, repScore: 3, powerMult: 0.56, staminaMult: 1.8, speedMult: 0.85 };
  }
  return {
    consecutiveCount,
    windowCount,
    repScore,
    powerMult: Math.max(0.42, 0.56 - (repScore - 3) * 0.08),
    staminaMult: 2.1,
    speedMult: 0.8,
  };
}

export function getEffectiveAttackTimings(fighter, tech) {
  const speedMod = 1 + (fighter.stats.speed - 65) * 0.0045;
  const staminaFactor = fighter.stamina < 20 ? 0.82 : 1.0;
  const staleSpeedFactor =
    fighter.state === 'attack' && (fighter.activeStaleLevel || 0) >= 1
      ? Math.max(0.8, 1 - fighter.activeStaleLevel * 0.05)
      : 1.0;
  const mult = Math.max(0.7, Math.min(1.25, speedMod * staminaFactor * staleSpeedFactor));
  return {
    startup: tech.startup / mult,
    active: tech.active,
    recovery: tech.recovery / mult,
  };
}

export function startTechnique(fighter, techId, options = {}) {
  const tech = TECHNIQUES[techId];
  if (!tech) return false;
  if (fighter.state === 'hitstun' || fighter.state === 'knockdown' || fighter.state === 'attack') {
    return false;
  }

  const metrics = options.ignoreStale
    ? { consecutiveCount: 1, windowCount: 1, repScore: 0, powerMult: 1.0, staminaMult: 1.0, speedMult: 1.0 }
    : computeStaleMoveMetrics(fighter, techId);
  const staminaCost = tech.staminaCost * metrics.staminaMult;

  if (fighter.stamina < Math.max(4, staminaCost * 0.55)) {
    return false;
  }

  fighter.state = 'attack';
  fighter.attackId = techId;
  fighter.attackElapsed = 0;
  fighter.attackHasHit = false;
  fighter.attackHitsDone = 0;
  fighter.attackSeq = (fighter.attackSeq || 0) + 1;

  if (options.ignoreStale) {
    fighter.activeStaleMult = 1.0;
    fighter.activeStaleLevel = 0;
  } else {
    fighter.lastAttackId = techId;
    fighter.repeatAttackCount = metrics.consecutiveCount;
    fighter.activeStaleMult = metrics.powerMult;
    fighter.activeStaleLevel = metrics.repScore;
    if (!Array.isArray(fighter.attackHistory)) fighter.attackHistory = [];
    fighter.attackHistory.push(techId);
    if (fighter.attackHistory.length > 6) {
      fighter.attackHistory.shift();
    }
  }

  fighter.stamina = Math.max(0, fighter.stamina - staminaCost);

  // Forward burst momentum
  fighter.vx = fighter.facing * (tech.forwardStep / Math.max(0.12, tech.startup));
  return true;
}

export function startUtilityAction(fighter, actionType) {
  if (fighter.state === 'hitstun' || fighter.state === 'knockdown' || fighter.state === 'attack') {
    return false;
  }
  if (actionType === 'feint') {
    if (fighter.stamina < 4) return false;
    fighter.state = 'feint';
    fighter.stateTimer = 0.18;
    fighter.stamina -= 3;
    fighter.vx = fighter.facing * 2.4;
    fighter.lastAttackId = null;
    fighter.repeatAttackCount = 0;
    if (Array.isArray(fighter.attackHistory) && fighter.attackHistory.length > 0) {
      fighter.attackHistory.shift();
    }
    return true;
  }
  if (actionType === 'switch') {
    fighter.state = 'switch';
    fighter.stateTimer = 0.16;
    fighter.leadLeg = fighter.leadLeg === 'left' ? 'right' : 'left';
    fighter.lastAttackId = null;
    fighter.repeatAttackCount = 0;
    if (Array.isArray(fighter.attackHistory) && fighter.attackHistory.length > 0) {
      fighter.attackHistory.shift();
    }
    return true;
  }
  if (actionType === 'lean_back') {
    if (fighter.stamina < 6) return false;
    fighter.state = 'lean_back';
    fighter.stateTimer = 0.26;
    fighter.leanDodgeTimer = 0.22;
    fighter.stamina -= 5;
    fighter.vx = -fighter.facing * 2.1;
    return true;
  }
  return false;
}

export function updateFighterPhysics(fighter, opponent, dt, moveDir = 0, isGuarding = false) {
  fighter.bouncePhase += dt * 7.5;
  fighter.facing = opponent.x >= fighter.x ? 1 : -1;

  if (fighter.counterWindowTimer > 0) {
    fighter.counterWindowTimer = Math.max(0, fighter.counterWindowTimer - dt);
  }
  if (fighter.leanDodgeTimer > 0) {
    fighter.leanDodgeTimer = Math.max(0, fighter.leanDodgeTimer - dt);
  }

  // Passive stamina regeneration when not attacking
  const regenRate = fighter.state === 'idle' || fighter.state === 'move' ? 11.5 : fighter.state === 'guard' ? 6.5 : 1.5;
  fighter.stamina = Math.min(fighter.maxStamina, fighter.stamina + regenRate * dt);
  fighter.poise = Math.min(fighter.maxPoise, fighter.poise + 12 * dt);

  if (fighter.state === 'attack') {
    const tech = TECHNIQUES[fighter.attackId];
    const timings = getEffectiveAttackTimings(fighter, tech);
    fighter.attackElapsed += dt;

    // Decelerate forward step during active/recovery
    if (fighter.attackElapsed > timings.startup) {
      fighter.vx *= Math.pow(0.05, dt);
    }

    const totalDuration = timings.startup + timings.active + timings.recovery;
    if (fighter.attackElapsed >= totalDuration) {
      fighter.state = 'idle';
      fighter.attackId = null;
      fighter.attackElapsed = 0;
    }
  } else if (
    fighter.state === 'hitstun' ||
    fighter.state === 'knockdown' ||
    fighter.state === 'feint' ||
    fighter.state === 'switch' ||
    fighter.state === 'lean_back'
  ) {
    fighter.stateTimer -= dt;
    fighter.vx *= Math.pow(0.02, dt);
    if (fighter.stateTimer <= 0) {
      fighter.state = 'idle';
    }
  } else if (isGuarding) {
    fighter.state = 'guard';
    fighter.vx = moveDir * 1.1; // slow guard shuffle
  } else if (Math.abs(moveDir) > 0.05) {
    fighter.state = 'move';
    const baseSpeed = 2.45 + (fighter.stats.speed - 65) * 0.022;
    const isForward = Math.sign(moveDir) === fighter.facing;
    const dirSpeed = isForward ? baseSpeed : baseSpeed * 0.88;
    fighter.vx = moveDir * dirSpeed;
  } else {
    fighter.state = 'idle';
    fighter.vx *= Math.pow(0.001, dt);
  }

  fighter.x += fighter.vx * dt;

  // Track passive retreat/inactivity timer (for WT Gam-jeom avoidance rule)
  const dist = Math.abs(opponent.x - fighter.x);
  const movingAway = Math.sign(fighter.vx) === -fighter.facing && Math.abs(fighter.vx) > 0.5;
  if (dist > 2.55 && (movingAway || fighter.state === 'idle')) {
    fighter.passiveTimer += dt;
  } else if (dist < 2.2 || fighter.state === 'attack') {
    fighter.passiveTimer = Math.max(0, fighter.passiveTimer - dt * 2.2);
  }
}

/**
 * Compute authentic PSS impact force based on distance sweet spot, stance, counter-timing, and fighter power.
 */
export function computeStrikeImpact(attacker, defender, tech) {
  const dist = Math.abs(defender.x - attacker.x);
  const reachBonus = tech.target === 'head' ? (attacker.stats.flexibility - 65) * 0.004 : 0;
  const maxReach = tech.reach + reachBonus;

  if (dist > maxReach || dist < tech.minRange * 0.65) {
    return { inRange: false, impact: 0, isBlocked: false, isDodged: false };
  }

  // Lean-back dodge evades head kicks cleanly!
  if (tech.target === 'head' && defender.leanDodgeTimer > 0) {
    return { inRange: true, impact: 0, isBlocked: false, isDodged: true };
  }

  // Sweet spot factor: jammed kicks (too close) or tip grazes (too far) lose significant PSS Newton force
  const sweetDist = Math.abs(dist - tech.sweetSpot);
  const sweetFactor = Math.max(0.55, 1.12 - sweetDist * 0.62);

  // Power stat multiplier
  const powerMult = 0.85 + attacker.stats.power * 0.0038;

  // Counter-hit bonus (hitting an opponent who is mid-startup or charging forward)
  const defenderAdvancing = Math.sign(defender.vx) === defender.facing && Math.abs(defender.vx) > 0.8;
  const isCounter = defender.state === 'attack' || defenderAdvancing || attacker.counterWindowTimer > 0;
  const counterMult = isCounter ? (tech.id === 'back_kick' || tech.id === 'cut_kick' ? 1.32 : 1.18) : 1.0;

  // Open vs Closed stance check (opposite lead legs = open stance)
  const isOpenStance = attacker.leadLeg !== defender.leadLeg;
  const stanceMult =
    tech.id === 'roundhouse' && isOpenStance
      ? 1.08
      : tech.id === 'back_kick' && !isOpenStance
        ? 1.08
        : 1.0;

  // Random micro-variance for authentic electronic sensor feel
  const variance = 0.93 + Math.random() * 0.14;

  const isBlocked = defender.state === 'guard';
  const staleMult = attacker.activeStaleMult ?? 1.0;
  const staleLevel = attacker.activeStaleLevel || 0;
  const impact = tech.powerBase * sweetFactor * powerMult * counterMult * stanceMult * staleMult * variance;

  return {
    inRange: true,
    impact,
    isBlocked,
    isDodged: false,
    isCounter,
    staleLevel,
    staleMult,
  };
}
