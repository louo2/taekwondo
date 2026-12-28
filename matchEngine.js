/**
 * Real-Time Kyorugi Match Engine
 * Coordinates physics, WT rules enforcement, referee calls, clinch breaks,
 * PSS electronic hit detection, floating events, and sound cues.
 */

import {
  createMatchRulesState,
  registerStrike,
  awardGamJeom,
  resolveRoundOnTimeOut,
  advanceToNextRound,
  resolveVideoReplay,
  getOpponent,
} from './wtRules.js';
import {
  TECHNIQUES,
  createFighter,
  resetFighterPosition,
  resetFighterRoundHistory,
  getEffectiveAttackTimings,
  updateFighterPhysics,
  computeStrikeImpact,
  startTechnique,
  startUtilityAction,
} from './fighterState.js';
import { createAIController, updateAI } from './aiController.js';

export const MAT_BOUNDARY = 4.2;
export const WARNING_ZONE = 3.4;

export function createMatchEngine({
  blueProfile,
  redProfile,
  rulesConfig = {},
  sound = null,
  isTraining = false,
  infiniteStamina = true,
  redControl = 'ai', // 'ai' | 'local_p2' | 'remote_p2'
}) {
  const effectiveRules = isTraining
    ? { roundDurationSec: 9999, pointGap: 9999, maxGamJeomPerRound: 9999, ...rulesConfig }
    : rulesConfig;
  const rules = createMatchRulesState(effectiveRules);
  const blue = createFighter(blueProfile, 'blue');
  const red = createFighter(redProfile, 'red');
  const redAI = redControl === 'ai' ? createAIController(redProfile.aiProfile || {}) : null;

  const inputs = {
    blue: { left: false, right: false, guard: false },
    red: { left: false, right: false, guard: false },
  };

  function queueSoundEvent(engine, kind, args = []) {
    engine.netSoundEvents.push([kind, ...args]);
    if (engine.netSoundEvents.length > 24) {
      engine.netSoundEvents.shift();
    }
    engine.sound?.[kind]?.(...args);
  }

  const engine = {
    rules,
    fighters: { blue, red },
    ai: { red: redAI },
    redControl,
    sound,
    isTraining,
    infiniteStamina: isTraining ? infiniteStamina : false,
    lastStrikeTelemetry: null,
    netSoundEvents: [],

    // Referee / Flow State: 'INTRO' | 'FIGHTING' | 'BREAK' | 'ROUND_END' | 'MATCH_END'
    phase: isTraining ? 'FIGHTING' : 'INTRO',
    phaseTimer: isTraining ? 0 : 1.5,
    refereeCall: isTraining ? '' : '立正・敬禮・預備',
    refereeSubCall: isTraining ? '' : '敬禮後開始第一回合',

    // Visual effects queue consumed by renderer
    effects: [],
    lastHitFlash: { blue: 0, red: 0 },
    screenShake: 0,
    hitstopTimer: 0,
    combo: {
      blue: { count: 0, timer: 0 },
      red: { count: 0, timer: 0 },
    },

    // Dual-player input state (input remains alias to inputs.blue for compatibility)
    inputs,
    input: inputs.blue,

    playCue(kind, ...args) {
      queueSoundEvent(engine, kind, args);
    },

    triggerFighterTechnique(side, techId) {
      if (engine.phase !== 'FIGHTING') return false;
      const fighter = engine.fighters[side];
      if (!fighter || !TECHNIQUES[techId]) return false;
      const ok = startTechnique(fighter, techId, { ignoreStale: engine.isTraining });
      if (ok) {
        engine.rules.roundState.stats[side].attacksAttempted += 1;
        engine.playCue('playWhoosh', Boolean(TECHNIQUES[techId].isTurning));
        if (!engine.isTraining && fighter.activeStaleLevel >= 2) {
          const pct = Math.round((1 - fighter.activeStaleMult) * 100);
          engine.addFloatingText(
            fighter.x,
            2.18,
            fighter.activeStaleLevel >= 3 ? `⚠ 同招重複疲勞 (威力-${pct}%)` : `⚠ 連出同招 (威力-${pct}%)`,
            fighter.activeStaleLevel >= 3 ? '#f97316' : '#facc15',
            0.95
          );
        }
      }
      return ok;
    },

    triggerFighterUtility(side, action) {
      if (engine.phase !== 'FIGHTING') return false;
      const fighter = engine.fighters[side];
      if (!fighter) return false;
      const ok = startUtilityAction(fighter, action);
      if (ok) {
        engine.playCue('playStep');
        if (action === 'switch') {
          const otherSide = side === 'blue' ? 'red' : 'blue';
          const isOpen = fighter.leadLeg !== engine.fighters[otherSide].leadLeg;
          engine.addFloatingText(
            fighter.x,
            1.85,
            isOpen ? '換腳！開放站位 (旋踢+8%)' : '換腳！閉合站位 (後踢+8%)',
            isOpen ? '#38bdf8' : '#facc15',
            0.95
          );
        }
      }
      return ok;
    },

    // Backwards-compatible aliases for Blue / 1P
    triggerPlayerTechnique(techId) {
      return engine.triggerFighterTechnique('blue', techId);
    },

    triggerPlayerUtility(action) {
      return engine.triggerFighterUtility('blue', action);
    },

    challengeVideoReplay(side = 'blue') {
      if (engine.phase !== 'FIGHTING' && engine.phase !== 'BREAK' && engine.phase !== 'ROUND_END') {
        return { ok: false, message: '目前無法提出申訴' };
      }
      const res = resolveVideoReplay(engine.rules, side);
      if (res.ok) {
        engine.addFloatingText(0, 2.35, res.upheld ? '影像申訴成功！' : '影像申訴駁回', res.upheld ? '#38bdf8' : '#f87171', 1.7);
        engine.playCue('playPssBeep', res.upheld ? 3 : 1);
      }
      return res;
    },

    startNextRoundIfReady() {
      if (engine.phase !== 'ROUND_END') return false;
      const advanced = advanceToNextRound(engine.rules);
      if (!advanced) return false;
      resetFighterPosition(engine.fighters.blue, -1.45);
      resetFighterPosition(engine.fighters.red, 1.45);
      resetFighterRoundHistory(engine.fighters.blue);
      resetFighterRoundHistory(engine.fighters.red);
      engine.phase = 'INTRO';
      engine.phaseTimer = 1.25;
      engine.refereeCall = `第 ${engine.rules.currentRound} 回合 預備`;
      engine.refereeSubCall = '準備開始！';
      return true;
    },

    addFloatingText(x, y, text, color = '#ffffff', life = 1.1) {
      engine.effects.push({ type: 'text', x, y, text, color, life, maxLife: life });
    },

    addHitSpark(x, y, color = '#38bdf8', power = 30) {
      engine.effects.push({ type: 'spark', x, y, color, power, life: 0.32, maxLife: 0.32 });
    },

    setTrainingMode(mode) {
      if (!engine.isTraining) return;
      engine.ai.red.profile.trainingMode = mode;
      engine.ai.red.guardIntent = false;
      engine.ai.red.decisionCooldown = 0.4;
      resetFighterPosition(engine.fighters.blue, -1.2);
      resetFighterPosition(engine.fighters.red, 1.2);
    },

    resetTrainingStats() {
      if (!engine.isTraining) return;
      engine.rules.roundState.scores.blue = 0;
      engine.rules.roundState.scores.red = 0;
      engine.rules.roundState.stats.blue.pssHits = 0;
      engine.rules.roundState.stats.blue.attacksAttempted = 0;
      engine.rules.roundState.stats.blue.maxImpact = 0;
      engine.lastStrikeTelemetry = null;
      resetFighterPosition(engine.fighters.blue, -1.2);
      resetFighterPosition(engine.fighters.red, 1.2);
    },
  };

  if (!isTraining) engine.playCue('playRefereeWhistle');
  return engine;
}

export function stepMatchEngine(engine, dt) {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const { fighters, rules } = engine;
  const { blue, red } = fighters;

  // Decay visual flashes & effects
  engine.lastHitFlash.blue = Math.max(0, engine.lastHitFlash.blue - clampedDt * 3);
  engine.lastHitFlash.red = Math.max(0, engine.lastHitFlash.red - clampedDt * 3);
  engine.screenShake = Math.max(0, engine.screenShake - clampedDt * 25);

  for (const side of ['blue', 'red']) {
    if (engine.combo[side].timer > 0) {
      engine.combo[side].timer = Math.max(0, engine.combo[side].timer - clampedDt);
      if (engine.combo[side].timer <= 0) engine.combo[side].count = 0;
    }
  }

  if (engine.hitstopTimer > 0) {
    engine.hitstopTimer = Math.max(0, engine.hitstopTimer - clampedDt);
    return;
  }

  for (let i = engine.effects.length - 1; i >= 0; i--) {
    engine.effects[i].life -= clampedDt;
    if (engine.effects[i].type === 'text') {
      engine.effects[i].y += clampedDt * 0.55;
    }
    if (engine.effects[i].life <= 0) {
      engine.effects.splice(i, 1);
    }
  }

  if (engine.phase === 'INTRO') {
    engine.phaseTimer -= clampedDt;
    if (engine.phaseTimer <= 0.45 && engine.refereeCall.includes('預備')) {
      engine.refereeCall = '開始！';
      engine.refereeSubCall = '比賽進行中';
      engine.playCue('playStartGong');
    }
    if (engine.phaseTimer <= 0) {
      engine.phase = 'FIGHTING';
      engine.refereeCall = '';
      engine.refereeSubCall = '';
    }
    return;
  }

  if (engine.phase === 'BREAK') {
    engine.phaseTimer -= clampedDt;
    if (engine.phaseTimer <= 0) {
      if (rules.roundState.finished) {
        handleRoundOrMatchFinished(engine);
      } else {
        // Re-center slightly away from boundary after break
        const midX = Math.max(-2.2, Math.min(2.2, (blue.x + red.x) * 0.5));
        resetFighterPosition(blue, midX - 1.15);
        resetFighterPosition(red, midX + 1.15);
        engine.phase = 'FIGHTING';
        engine.refereeCall = '';
        engine.refereeSubCall = '';
        engine.addFloatingText(midX, 2.1, '繼續比賽！', '#fbbf24', 0.9);
        engine.playCue('playRefereeWhistle');
      }
    }
    return;
  }

  if (engine.phase === 'ROUND_END' || engine.phase === 'MATCH_END') {
    return;
  }

  // FIGHTING PHASE
  const rs = rules.roundState;
  if (!engine.isTraining) {
    rs.timeRemaining = Math.max(0, rs.timeRemaining - clampedDt);
  }

  // Blue Player movement (1P)
  const playerMoveDir = (engine.inputs.blue.right ? 1 : 0) - (engine.inputs.blue.left ? 1 : 0);
  updateFighterPhysics(blue, red, clampedDt, playerMoveDir, engine.inputs.blue.guard);
  if (engine.isTraining && engine.infiniteStamina) {
    blue.stamina = blue.maxStamina;
  }

  // Red side movement (AI or Local 2P / Remote 2P)
  if (engine.redControl === 'ai' && engine.ai.red) {
    const aiControl = updateAI(engine.ai.red, red, blue, rules, clampedDt);
    if (aiControl.callout) {
      engine.addFloatingText(red.x, 2.08, aiControl.callout, '#fbbf24', 1.05);
    }
    if (red.state === 'attack' && red.attackElapsed === 0) {
      rs.stats.red.attacksAttempted += 1;
      engine.playCue('playWhoosh', Boolean(TECHNIQUES[red.attackId]?.isTurning));
    }
    updateFighterPhysics(red, blue, clampedDt, aiControl.moveDir, aiControl.isGuarding);
  } else {
    const redMoveDir = (engine.inputs.red.right ? 1 : 0) - (engine.inputs.red.left ? 1 : 0);
    updateFighterPhysics(red, blue, clampedDt, redMoveDir, engine.inputs.red.guard);
  }

  // Prevent fighters from overlapping cleanly (clinch separation)
  resolveBodyCollisionAndClinch(engine, clampedDt);

  // Check active attack hitboxes
  checkActiveStrike(engine, blue, red);
  checkActiveStrike(engine, red, blue);

  // Check WT Fouls: Out of bounds & Passivity
  if (engine.phase === 'FIGHTING') {
    if (engine.isTraining) {
      blue.x = Math.max(-MAT_BOUNDARY, Math.min(MAT_BOUNDARY, blue.x));
      red.x = Math.max(-MAT_BOUNDARY, Math.min(MAT_BOUNDARY, red.x));
    } else {
      checkBoundaryAndPassivity(engine);
    }
  }

  // Check round finish (PTG / Gam-jeom)
  if (!engine.isTraining && rs.finished && engine.phase === 'FIGHTING') {
    handleRoundOrMatchFinished(engine);
    return;
  }

  // Check time expiration
  if (!engine.isTraining && rs.timeRemaining <= 0 && engine.phase === 'FIGHTING') {
    resolveRoundOnTimeOut(rules);
    engine.playCue('playRoundBell');
    handleRoundOrMatchFinished(engine);
  }
}

function resolveBodyCollisionAndClinch(engine, dt) {
  const { blue, red } = engine.fighters;
  const minSep = 0.52;
  const delta = red.x - blue.x;
  const dist = Math.abs(delta);

  if (dist < minSep) {
    const pushDir = delta >= 0 ? 1 : -1;
    const overlap = (minSep - dist) * 0.5;
    blue.x -= pushDir * overlap;
    red.x += pushDir * overlap;

    blue.clinchTimer += dt;
    red.clinchTimer += dt;

    // Referee breaks clinch after 1.6s of chest-to-chest stalling
    if (blue.clinchTimer >= 1.65) {
      triggerRefereeBreak(engine, '分開！', '近身纏抱，裁判分開雙方', 0.85);
    }
  } else {
    blue.clinchTimer = Math.max(0, blue.clinchTimer - dt * 2);
    red.clinchTimer = Math.max(0, red.clinchTimer - dt * 2);
  }
}

function checkActiveStrike(engine, attacker, defender) {
  if (attacker.state !== 'attack' || attacker.attackHasHit || !attacker.attackId) return;

  const tech = TECHNIQUES[attacker.attackId];
  const timings = getEffectiveAttackTimings(attacker, tech);
  const totalHits = tech.multiHits || 1;

  if (attacker.attackElapsed < timings.startup || attacker.attackElapsed > timings.startup + timings.active) {
    return;
  }

  // For multi-hit combos (e.g. Double Roundhouse), gate each hit to its time slice
  if (totalHits > 1) {
    const activeRel = (attacker.attackElapsed - timings.startup) / Math.max(0.01, timings.active);
    const currentSlice = Math.min(totalHits - 1, Math.floor(activeRel * totalHits));
    if (attacker.attackHitsDone > currentSlice) {
      return;
    }
    attacker.attackHitsDone = currentSlice;
  }

  const impactInfo = computeStrikeImpact(attacker, defender, tech);
  if (!impactInfo.inRange) return;

  attacker.attackHitsDone += 1;
  if (attacker.attackHitsDone >= totalHits) {
    attacker.attackHasHit = true;
  }

  if (impactInfo.isDodged) {
    defender.counterWindowTimer = 0.55;
    engine.addFloatingText(defender.x, 2.05, '成功閃避！', '#34d399', 0.85);
    engine.playCue('playWhoosh', false);
    return;
  }

  // Knockback & hitstun
  const pushSign = Math.sign(defender.x - attacker.x) || attacker.facing;
  const kbFactor = impactInfo.isBlocked ? 0.45 : 1.0;
  defender.vx += pushSign * tech.knockback * 3.1 * kbFactor;

  const result = registerStrike(engine.rules, {
    attacker: attacker.side,
    techniqueType: tech.ruleType,
    impact: impactInfo.impact,
    isBlocked: impactInfo.isBlocked,
    isTargetLegal: true,
  });

  if (attacker.side === 'blue') {
    engine.lastStrikeTelemetry = {
      techName: tech.name,
      scored: result.scored,
      points: result.points,
      impact: result.impact ?? Math.round(impactInfo.impact),
      threshold: result.threshold ?? engine.rules.config.trunkPssThreshold,
      isBlocked: impactInfo.isBlocked,
      isCounter: Boolean(impactInfo.isCounter),
      distance: Math.abs(defender.x - attacker.x).toFixed(2),
    };
  }

  const hitY = tech.target === 'head' ? 1.68 : 1.15;
  const hitX = (attacker.x + defender.x) * 0.5 + pushSign * 0.15;

  if (result.scored) {
    engine.lastHitFlash[defender.side] = 1.0;
    engine.screenShake = Math.min(10, tech.points * 2.0);
    if (result.points >= 3) {
      engine.hitstopTimer = 0.042;
    }
    engine.combo[attacker.side].count += 1;
    engine.combo[attacker.side].timer = 2.0;

    const sideColor = attacker.side === 'blue' ? '#38bdf8' : '#fb7185';
    const label = `+${result.points} ${tech.name}${impactInfo.isCounter ? ' 反擊!' : ''} (${result.impact}N)`;
    engine.addFloatingText(hitX, hitY + 0.35, label, sideColor, 1.25);
    engine.addHitSpark(hitX, hitY, sideColor, result.impact);

    // Hitstun and chance of falling if defender was mid-spin or poise broke
    defender.poise -= impactInfo.impact * 0.9;
    if (defender.state === 'attack' && TECHNIQUES[defender.attackId]?.isTurning && impactInfo.impact > 24) {
      // Knocked off balance mid-spin -> Falling Gam-jeom!
      defender.state = 'knockdown';
      defender.stateTimer = 0.65;
      engine.playCue('playImpact', tech.target === 'head', true);
      engine.playCue('playPssBeep', result.points);
      const gj = awardGamJeom(engine.rules, defender.side, 'FALLING');
      if (gj.applied) {
        triggerRefereeBreak(engine, '倒地減分', `${defender.name} 轉身失衡倒地，對手 +1 分`, 1.15);
      }
      return;
    }

    defender.state = 'hitstun';
    defender.stateTimer = tech.points >= 4 ? 0.34 : 0.22;
    defender.attackId = null;

    engine.playCue('playImpact', tech.target === 'head', true);
    engine.playCue('playPssBeep', result.points);
  } else {
    // Blocked or insufficient Newton force
    const isStaleFail = !impactInfo.isBlocked && (impactInfo.staleLevel || 0) >= 2;
    const msg = impactInfo.isBlocked
      ? `格擋擋下 (${result.impact || 0}N)`
      : isStaleFail
        ? `同招疲勞威力不足 ${result.impact || 0}/${result.threshold || 32}N`
        : `力量不足 ${result.impact || 0}/${result.threshold || 32}N`;
    engine.addFloatingText(hitX, hitY + 0.2, msg, isStaleFail ? '#fb923c' : '#94a3b8', 0.9);
    engine.addHitSpark(hitX, hitY, '#cbd5e1', 15);
    engine.playCue('playImpact', false, false);
  }
}

function checkBoundaryAndPassivity(engine) {
  const { blue, red } = engine.fighters;

  for (const fighter of [blue, red]) {
    if (Math.abs(fighter.x) > MAT_BOUNDARY) {
      fighter.x = Math.sign(fighter.x) * MAT_BOUNDARY;
      const gj = awardGamJeom(engine.rules, fighter.side, 'OUT_OF_BOUNDS');
      if (gj.applied) {
        engine.addFloatingText(fighter.x, 1.9, '出界減分！', '#facc15', 1.2);
        engine.playCue('playRefereeWhistle');
        triggerRefereeBreak(engine, '出界減分', `${fighter.name} 踏出警戒線外，對手 +1 分`, 1.15);
        return;
      }
    }

    if (fighter.passiveTimer >= 6.8) {
      fighter.passiveTimer = 0;
      const gj = awardGamJeom(engine.rules, fighter.side, 'PASSIVITY');
      if (gj.applied) {
        engine.addFloatingText(fighter.x, 1.9, '消極減分！', '#facc15', 1.2);
        engine.playCue('playRefereeWhistle');
        triggerRefereeBreak(engine, '消極減分', `${fighter.name} 消極避戰，對手 +1 分`, 1.05);
        return;
      }
    }
  }
}

function triggerRefereeBreak(engine, call, subCall, duration = 1.0) {
  if (engine.rules.roundState.finished) {
    handleRoundOrMatchFinished(engine);
    return;
  }
  engine.fighters.blue.clinchTimer = 0;
  engine.fighters.red.clinchTimer = 0;
  engine.phase = 'BREAK';
  engine.phaseTimer = duration;
  engine.refereeCall = call;
  engine.refereeSubCall = subCall;
}

function handleRoundOrMatchFinished(engine) {
  const { rules } = engine;
  const rs = rules.roundState;
  const winnerSide = rs.winner;
  const winnerName = winnerSide ? engine.fighters[winnerSide].name : '';

  const reasonLabelMap = {
    PTG: '12分差提前結束',
    GAM_JEOM: '累計5次減分判負',
    SCORE: '回合分數領先勝',
    SUPERIORITY: '平手優勢判定勝',
    KO: '擊倒勝',
  };

  const reasonText = reasonLabelMap[rs.winReason] || rs.winReason;

  if (rules.matchWinner) {
    engine.phase = 'MATCH_END';
    engine.refereeCall = `比賽結束！${engine.fighters[rules.matchWinner].name} 獲勝`;
    engine.refereeSubCall = `${reasonText} | 回合比數 ${rules.roundWins.blue} : ${rules.roundWins.red}`;
    engine.playCue('playMatchVictory');
  } else {
    engine.phase = 'ROUND_END';
    engine.refereeCall = `第 ${rs.roundNumber} 回合結束 — ${winnerName} 勝`;
    engine.refereeSubCall = reasonText;
    engine.playCue('playRoundBell');
  }
}

function serializeFighterState(f) {
  return {
    x: Number(f.x.toFixed(4)),
    vx: Number(f.vx.toFixed(3)),
    facing: f.facing,
    leadLeg: f.leadLeg,
    state: f.state,
    stateTimer: Number(f.stateTimer.toFixed(3)),
    attackId: f.attackId,
    attackElapsed: Number(f.attackElapsed.toFixed(4)),
    attackHasHit: f.attackHasHit,
    attackHitsDone: f.attackHitsDone,
    guardZone: f.guardZone,
    leanDodgeTimer: Number(f.leanDodgeTimer.toFixed(3)),
    counterWindowTimer: Number(f.counterWindowTimer.toFixed(3)),
    stamina: Number(f.stamina.toFixed(2)),
    poise: Number(f.poise.toFixed(2)),
    bouncePhase: Number(f.bouncePhase.toFixed(3)),
  };
}

export function exportMatchSnapshot(engine) {
  const cues = engine.netSoundEvents.splice(0, engine.netSoundEvents.length);
  const rs = engine.rules.roundState;
  return {
    t: Date.now(),
    phase: engine.phase,
    phaseTimer: Number(engine.phaseTimer.toFixed(3)),
    refereeCall: engine.refereeCall,
    refereeSubCall: engine.refereeSubCall,
    screenShake: Number(engine.screenShake.toFixed(2)),
    hitstopTimer: Number(engine.hitstopTimer.toFixed(3)),
    lastHitFlash: { ...engine.lastHitFlash },
    combo: {
      blue: { ...engine.combo.blue },
      red: { ...engine.combo.red },
    },
    effects: engine.effects.map((e) => ({ ...e })),
    fighters: {
      blue: serializeFighterState(engine.fighters.blue),
      red: serializeFighterState(engine.fighters.red),
    },
    rules: {
      currentRound: engine.rules.currentRound,
      roundWins: { ...engine.rules.roundWins },
      replayCards: { ...engine.rules.replayCards },
      matchWinner: engine.rules.matchWinner,
      matchEndReason: engine.rules.matchEndReason,
      roundHistory: engine.rules.roundHistory,
      roundState: {
        roundNumber: rs.roundNumber,
        timeRemaining: Number(rs.timeRemaining.toFixed(2)),
        scores: { ...rs.scores },
        gamJeoms: { ...rs.gamJeoms },
        finished: rs.finished,
        winner: rs.winner,
        winReason: rs.winReason,
        stats: rs.stats,
      },
    },
    cues,
  };
}

const FIGHTER_SNAPSHOT_KEYS = [
  'x', 'vx', 'facing', 'leadLeg', 'state', 'stateTimer', 'attackId',
  'attackElapsed', 'attackHasHit', 'attackHitsDone', 'guardZone',
  'leanDodgeTimer', 'counterWindowTimer', 'stamina', 'poise', 'bouncePhase',
];

const ROUND_STATE_SNAPSHOT_KEYS = [
  'roundNumber', 'timeRemaining', 'scores', 'gamJeoms', 'finished', 'winner', 'winReason', 'stats',
];

const ALLOWED_SOUND_CUES = new Set([
  'playWhoosh', 'playStep', 'playStartGong', 'playRefereeWhistle',
  'playPssBeep', 'playImpact', 'playRoundBell', 'playMatchVictory',
]);

export function applyMatchSnapshot(engine, snap) {
  if (!snap || typeof snap !== 'object' || !engine) return;
  if (typeof snap.phase === 'string') engine.phase = snap.phase;
  if (Number.isFinite(snap.phaseTimer)) engine.phaseTimer = snap.phaseTimer;
  if (typeof snap.refereeCall === 'string') engine.refereeCall = snap.refereeCall.slice(0, 120);
  if (typeof snap.refereeSubCall === 'string') engine.refereeSubCall = snap.refereeSubCall.slice(0, 160);
  engine.screenShake = Number.isFinite(snap.screenShake) ? snap.screenShake : 0;
  engine.hitstopTimer = Number.isFinite(snap.hitstopTimer) ? snap.hitstopTimer : 0;
  if (snap.lastHitFlash && typeof snap.lastHitFlash === 'object') {
    engine.lastHitFlash = {
      blue: Number(snap.lastHitFlash.blue) || 0,
      red: Number(snap.lastHitFlash.red) || 0,
    };
  }
  if (snap.combo && typeof snap.combo === 'object') engine.combo = snap.combo;
  if (Array.isArray(snap.effects)) engine.effects = snap.effects;

  for (const side of ['blue', 'red']) {
    const incoming = snap.fighters?.[side];
    const target = engine.fighters[side];
    if (incoming && typeof incoming === 'object' && target) {
      for (const k of FIGHTER_SNAPSHOT_KEYS) {
        if (Object.prototype.hasOwnProperty.call(incoming, k)) {
          target[k] = incoming[k];
        }
      }
    }
  }

  if (snap.rules && typeof snap.rules === 'object') {
    if (Number.isFinite(snap.rules.currentRound)) engine.rules.currentRound = snap.rules.currentRound;
    if (snap.rules.roundWins && typeof snap.rules.roundWins === 'object') engine.rules.roundWins = snap.rules.roundWins;
    if (snap.rules.replayCards && typeof snap.rules.replayCards === 'object') engine.rules.replayCards = snap.rules.replayCards;
    engine.rules.matchWinner = snap.rules.matchWinner ?? null;
    engine.rules.matchEndReason = snap.rules.matchEndReason ?? null;
    if (Array.isArray(snap.rules.roundHistory)) {
      engine.rules.roundHistory = snap.rules.roundHistory;
    }
    if (snap.rules.roundState && typeof snap.rules.roundState === 'object') {
      for (const k of ROUND_STATE_SNAPSHOT_KEYS) {
        if (Object.prototype.hasOwnProperty.call(snap.rules.roundState, k)) {
          engine.rules.roundState[k] = snap.rules.roundState[k];
        }
      }
    }
  }

  if (Array.isArray(snap.cues)) {
    for (const cue of snap.cues) {
      if (Array.isArray(cue) && typeof cue[0] === 'string' && ALLOWED_SOUND_CUES.has(cue[0])) {
        engine.sound?.[cue[0]]?.(...cue.slice(1));
      }
    }
  }
}
