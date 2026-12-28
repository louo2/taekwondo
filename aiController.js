/**
 * Tactical WT Kyorugi AI Controller
 * Adapts spacing, guard/lean-back reactions, counter-kicks, boundary awareness,
 * and score-based urgency according to each opponent's fighting style.
 */

import { TECHNIQUES, getEffectiveAttackTimings, startTechnique, startUtilityAction } from './fighterState.js';

export function createAIController(aiProfile = {}) {
  return {
    profile: {
      difficulty: 0.6,
      style: 'balanced_tactician',
      aggression: 0.55,
      defense: 0.55,
      headBias: 0.4,
      spinBias: 0.25,
      feintRate: 0.25,
      ...aiProfile,
    },
    decisionCooldown: 0.15,
    desiredDist: 1.4,
    moveIntent: 0,
    guardIntent: false,
    lastReactionTime: 0,
    reactedOppSeq: 0,
    followupTech: null,
    calloutCooldown: 0,
  };
}

function pickAdaptedCounterPlan(oppTechId, stamina) {
  if (oppTechId === 'high_kick' || oppTechId === 'axe_kick' || oppTechId === 'hook_kick' || oppTechId === 'spin_head') {
    return { action: 'lean_back', followup: stamina > 18 ? 'back_kick' : 'roundhouse', label: '識破上端！後仰閃躲' };
  }
  if (oppTechId === 'cut_kick') {
    return {
      action: 'tech',
      techId: stamina > 20 ? 'axe_kick' : 'roundhouse',
      label: '識破截擊！高位反攻',
    };
  }
  if (oppTechId === 'punch') {
    return {
      action: 'tech',
      techId: stamina > 20 ? 'back_kick' : 'cut_kick',
      label: '看穿正拳！拉距反擊',
    };
  }
  return {
    action: 'tech',
    techId: stamina > 20 ? 'back_kick' : 'cut_kick',
    label: '識破連續踢！後踢反擊',
  };
}

export function updateAI(ai, self, opponent, matchRules, dt) {
  ai.decisionCooldown -= dt;
  ai.calloutCooldown = Math.max(0, (ai.calloutCooldown || 0) - dt);
  const p = ai.profile;
  const dist = Math.abs(opponent.x - self.x);
  const toOpp = Math.sign(opponent.x - self.x) || 1;

  // --- SOLO TRAINING DUMMY BEHAVIORS ---
  if (p.trainingMode) {
    if (Math.abs(self.x) > 3.2) {
      return { moveDir: -Math.sign(self.x) * 0.8, isGuarding: false };
    }
    if (p.trainingMode === 'static') {
      return { moveDir: 0, isGuarding: false };
    }
    if (p.trainingMode === 'guard') {
      // Drop guard when player feints so player can practice baiting!
      if (opponent.state === 'feint') {
        ai.guardIntent = false;
        ai.decisionCooldown = 1.1;
      } else if (ai.decisionCooldown <= 0) {
        ai.guardIntent = !ai.guardIntent;
        ai.decisionCooldown = ai.guardIntent ? 1.6 : 1.3;
      }
      return { moveDir: 0, isGuarding: ai.guardIntent };
    }
    if (p.trainingMode === 'counter') {
      if (dist > 1.72) ai.moveIntent = toOpp * 0.7;
      else if (dist < 1.15) ai.moveIntent = -toOpp * 0.65;
      else ai.moveIntent = 0;

      if (ai.decisionCooldown <= 0 && self.state !== 'attack' && dist <= 1.65) {
        ai.decisionCooldown = 2.3;
        startTechnique(self, Math.random() < 0.6 ? 'high_kick' : 'roundhouse');
        return { moveDir: 0, isGuarding: false };
      }
      return { moveDir: ai.moveIntent, isGuarding: false };
    }
  }

  // Immediate follow-up kick after AI dodges a spammed head kick
  if (ai.followupTech && self.state === 'idle' && self.counterWindowTimer > 0 && dist <= 1.68) {
    const followId = ai.followupTech;
    ai.followupTech = null;
    if (startTechnique(self, followId)) {
      ai.moveIntent = 0;
      ai.decisionCooldown = 0.45;
      return { moveDir: 0, isGuarding: false };
    }
  }

  // Genuine feints bait AI out of guard / read lock!
  if (opponent.state === 'feint' && dist < 2.2) {
    ai.guardIntent = false;
    ai.followupTech = null;
    if (ai.decisionCooldown < 0.22) ai.decisionCooldown = 0.22;
  }

  const rs = matchRules.roundState;

  const myScore = rs.scores[self.side];
  const oppScore = rs.scores[opponent.side];
  const scoreDiff = myScore - oppScore;
  const lateGame = rs.timeRemaining < 18;

  // Dynamic score awareness: protect lead late, or hunt big kicks when trailing
  let effectiveAggression = p.aggression;
  if (lateGame && scoreDiff >= 2) {
    effectiveAggression *= 0.68;
  } else if (lateGame && scoreDiff <= -2) {
    effectiveAggression = Math.min(0.95, effectiveAggression + 0.28);
  }

  // Boundary safety: never walk yourself out of bounds
  if (Math.abs(self.x) > 3.25) {
    const towardCenter = -Math.sign(self.x);
    ai.moveIntent = towardCenter;
    ai.guardIntent = false;
    // Try a pivot/cut kick to escape corner pressure
    if (dist < 1.45 && ai.decisionCooldown <= 0 && self.state !== 'attack') {
      ai.decisionCooldown = 0.35;
      if (Math.random() < 0.65) {
        startTechnique(self, 'cut_kick');
      } else {
        startTechnique(self, 'roundhouse');
      }
    }
    return { moveDir: ai.moveIntent, isGuarding: ai.guardIntent };
  }

  // Reactive defense & anti-spam adaptation against opponent's active attack
  if (opponent.state === 'attack' && opponent.attackId && self.state !== 'attack') {
    const oppTech = TECHNIQUES[opponent.attackId];
    const oppTimings = getEffectiveAttackTimings(opponent, oppTech);
    const inDangerRange = dist <= oppTech.reach + 0.18;
    const staleLevel = opponent.activeStaleLevel || 0;
    const oppWindowHits = (opponent.attackHistory || []).filter((id) => id === opponent.attackId).length;
    const spamRead = Math.max(staleLevel, Math.max(0, oppWindowHits - 2));
    const isEarlyStartup = opponent.attackElapsed < oppTimings.startup * (spamRead >= 1 ? 0.88 : 0.68);
    const seq = opponent.attackSeq || 0;

    if (inDangerRange && isEarlyStartup && ai.reactedOppSeq !== seq && (spamRead >= 1 || ai.decisionCooldown <= 0.04)) {
      ai.reactedOppSeq = seq;
      const counterChance =
        spamRead >= 1 ? Math.min(0.88, 0.22 + spamRead * 0.24 + p.difficulty * 0.18) : p.difficulty * 0.28;
      const guardChance =
        spamRead >= 1
          ? Math.min(0.95, 0.36 + spamRead * 0.24 + p.defense * 0.18)
          : p.defense * 0.55 + p.difficulty * 0.12;

      const reactRoll = Math.random();
      let callout = null;
      const emitCallout = (txt) => {
        if (ai.calloutCooldown <= 0) {
          ai.calloutCooldown = 1.8;
          callout = txt;
        }
      };

      if (reactRoll < counterChance) {
        if (spamRead >= 1) {
          const plan = pickAdaptedCounterPlan(opponent.attackId, self.stamina);
          if (plan.action === 'lean_back') {
            if (startUtilityAction(self, 'lean_back')) {
              ai.followupTech = plan.followup;
              ai.decisionCooldown = 0.24;
              emitCallout(plan.label);
              return { moveDir: 0, isGuarding: false, callout };
            }
          } else if (startTechnique(self, plan.techId)) {
            ai.decisionCooldown = 0.48;
            emitCallout(plan.label);
            return { moveDir: 0, isGuarding: false, callout };
          }
        }

        // Standard counter-attack or evade
        if (oppTech.target === 'head' && Math.random() < 0.45) {
          startUtilityAction(self, 'lean_back');
          ai.decisionCooldown = 0.48;
          return { moveDir: 0, isGuarding: false };
        }
        if (p.style === 'counter_spin' && Math.random() < 0.45) {
          startTechnique(self, 'back_kick');
          ai.decisionCooldown = 0.62;
          return { moveDir: 0, isGuarding: false };
        }
        if (Math.random() < 0.42) {
          startTechnique(self, 'cut_kick');
          ai.decisionCooldown = 0.58;
          return { moveDir: 0, isGuarding: false };
        }
      }
      if (reactRoll < guardChance) {
        ai.guardIntent = true;
        ai.moveIntent = -toOpp * 0.45;
        ai.decisionCooldown = 0.36;
        if (spamRead >= 2) emitCallout('識破出招！穩固防禦');
        return { moveDir: ai.moveIntent, isGuarding: true, callout };
      }
    }
  }

  if (ai.decisionCooldown > 0) {
    return { moveDir: ai.moveIntent, isGuarding: ai.guardIntent };
  }

  // Periodic tactical decision (relaxed cadence so players have clear openings)
  const baseThinkTime = 0.52 - p.difficulty * 0.22; // 0.38s..0.52s
  ai.decisionCooldown = baseThinkTime * (0.8 + Math.random() * 0.45);
  ai.guardIntent = false;

  // Choose preferred engagement distance by fighting style
  if (p.style === 'pressure_brawler') ai.desiredDist = 0.88;
  else if (p.style === 'cut_zoning') ai.desiredDist = 1.52;
  else if (p.style === 'head_hunter') ai.desiredDist = 1.36;
  else if (p.style === 'counter_spin') ai.desiredDist = 1.46;
  else ai.desiredDist = 1.28;

  // Low stamina recovery phase
  if (self.stamina < 18) {
    ai.moveIntent = dist < 1.8 ? -toOpp : 0;
    ai.guardIntent = dist < 1.65;
    return { moveDir: ai.moveIntent, isGuarding: ai.guardIntent };
  }

  // Movement intent toward desired spacing
  if (dist > ai.desiredDist + 0.28) {
    ai.moveIntent = toOpp;
  } else if (dist < ai.desiredDist - 0.32) {
    ai.moveIntent = Math.random() < effectiveAggression ? 0 : -toOpp;
  } else {
    // Micro-footwork bounce
    const r = Math.random();
    ai.moveIntent = r < 0.35 ? toOpp * 0.7 : r < 0.6 ? -toOpp * 0.7 : 0;
  }

  // Occasional stance switch or feint to bait player
  if (dist > 1.3 && dist < 2.2 && Math.random() < p.feintRate * 0.45) {
    startUtilityAction(self, Math.random() < 0.65 ? 'feint' : 'switch');
    return { moveDir: ai.moveIntent, isGuarding: false };
  }

  // Attack selection when in range
  if (dist <= 1.82 && Math.random() < effectiveAggression) {
    const techChoice = pickAttackForDistance(dist, p, scoreDiff, lateGame, self.stamina);
    if (techChoice) {
      startTechnique(self, techChoice);
      ai.moveIntent = 0;
      ai.decisionCooldown = 0.55 - p.difficulty * 0.18;
      return { moveDir: 0, isGuarding: false };
    }
  }

  // Guard occasionally at mid-range
  if (dist < 1.55 && Math.random() < p.defense * 0.38) {
    ai.guardIntent = true;
  }

  return { moveDir: ai.moveIntent, isGuarding: ai.guardIntent };
}

function pickAttackForDistance(dist, profile, scoreDiff, lateGame, stamina) {
  const candidates = [];

  if (dist <= 1.05) {
    candidates.push({ id: 'punch', weight: profile.style === 'pressure_brawler' ? 40 : 18 });
    candidates.push({ id: 'roundhouse', weight: 22 });
    candidates.push({ id: 'hook_kick', weight: 10 + profile.headBias * 24 });
    if (stamina > 22) {
      candidates.push({ id: 'double_roundhouse', weight: profile.style === 'pressure_brawler' ? 28 : 14 });
      candidates.push({ id: 'back_kick', weight: 15 + profile.spinBias * 25 });
    }
  } else if (dist <= 1.56) {
    candidates.push({ id: 'roundhouse', weight: 30 });
    candidates.push({ id: 'cut_kick', weight: profile.style === 'cut_zoning' ? 46 : 22 });
    candidates.push({ id: 'high_kick', weight: 14 + profile.headBias * 26 });
    candidates.push({ id: 'axe_kick', weight: 10 + profile.headBias * 26 });
    candidates.push({ id: 'hook_kick', weight: 8 + profile.headBias * 18 });
    if (stamina > 24) {
      candidates.push({ id: 'double_roundhouse', weight: 16 + profile.aggression * 18 });
      candidates.push({ id: 'back_kick', weight: 10 + profile.spinBias * 30 });
      candidates.push({ id: 'tornado_body', weight: 8 + profile.spinBias * 26 });
      candidates.push({
        id: 'spin_head',
        weight: (lateGame && scoreDiff < 0 ? 28 : 8) + profile.spinBias * 24,
      });
    }
  } else if (dist <= 1.78) {
    candidates.push({ id: 'cut_kick', weight: 52 });
    candidates.push({ id: 'high_kick', weight: 16 + profile.headBias * 18 });
    candidates.push({ id: 'tornado_body', weight: 6 + profile.spinBias * 14 });
  }

  if (candidates.length === 0) return null;
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let r = Math.random() * total;
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) return c.id;
  }
  return candidates[0].id;
}
