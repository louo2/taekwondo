/**
 * Street Fighter-Inspired Arcade Kyorugi Renderer
 * Features parallax stadium/dojang backdrop, 3D perspective checkered mat,
 * dynamic camera tracking, cel-shaded articulated martial artists with belt physics,
 * ghost kick afterimages, starburst impact sparks, and arcade combo/round callouts.
 */

import { TECHNIQUES, getEffectiveAttackTimings } from './fighterState.js';
import { MAT_BOUNDARY, WARNING_ZONE } from './matchEngine.js';
import { drawHero3DInArena, drawReferee3DInArena } from './hero3dRenderer.js';
import { resolveBeltColors } from './materials.js';

export function renderMatchCanvas(canvas, engine) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const { blue, red } = engine.fighters;

  // Smooth camera pan with steady 1.0x framing (no jarring close-range screen scaling on tablets)
  const camZoom = 1.0;
  const midX = Math.max(-1.6, Math.min(1.6, (blue.x + red.x) * 0.5));
  const parallaxOffset = -midX * 26;

  ctx.save();
  if (engine.screenShake > 0.1) {
    const sx = (Math.random() - 0.5) * engine.screenShake;
    const sy = (Math.random() - 0.5) * engine.screenShake;
    ctx.translate(sx, sy);
  }

  // Apply subtle camera zoom anchored near mat center
  const floorY = h * 0.78;
  ctx.translate(w * 0.5, floorY);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-w * 0.5 - midX * 28, -floorY);

  const pxPerMeter = w / 9.4;
  const toScreenX = (mx) => w * 0.5 + mx * pxPerMeter;

  // 1. Layered Parallax Arena & Dojang Stage Backdrop
  drawArcadeStageBackdrop(ctx, w, h, floorY, parallaxOffset);

  // 2. 3D Perspective Checkered Taekwondo Mat
  drawPerspectiveMat(ctx, w, h, floorY, toScreenX);

  // 3. Referee behind center mark (3D Cybernetic WT Referee matching fighters, with 2D fallback)
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
  ctx.beginPath();
  ctx.ellipse(toScreenX(0), floorY - 31, 24, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const renderedRef3D = drawReferee3DInArena(ctx, w, h, toScreenX, midX, engine);
  if (!renderedRef3D) {
    drawReferee(ctx, toScreenX(0), floorY - 24, engine.phase);
  }

  // 4. Fighters (render attacker in front)
  const sameCharacterId =
    (blue.appearance?.characterId || 'classic') === (red.appearance?.characterId || 'classic') &&
    (blue.appearance?.characterId || 'classic') !== 'classic';
  const drawOrder = red.state === 'attack' && blue.state !== 'attack' ? [blue, red] : [red, blue];
  const camCtx = { w, h, midX, sameCharacterId };
  for (const f of drawOrder) {
    drawFighter(ctx, f, toScreenX, floorY, pxPerMeter, engine.lastHitFlash[f.side], camCtx);
  }

  // 5. Starburst Hit Sparks & Floating Newton Callouts
  drawEffects(ctx, engine.effects, toScreenX, floorY, pxPerMeter);

  ctx.restore();

  // 6. Screen-space Arcade Combo Counters & Referee Callout Banner
  drawComboHUD(ctx, w, h, engine.combo);
  if (engine.refereeCall) {
    drawArcadeBanner(ctx, w, h, engine.refereeCall, engine.refereeSubCall);
  }
}

function drawArcadeStageBackdrop(ctx, w, h, floorY, parallaxX) {
  const matHorizonY = floorY - 58;

  // Deep Slate-Indigo Dojang Arena Wall (high contrast behind white dobok & white cyber armor)
  const bg = ctx.createLinearGradient(-120, 0, -120, matHorizonY);
  bg.addColorStop(0, '#131d31');
  bg.addColorStop(0.65, '#1d2b46');
  bg.addColorStop(1, '#273857');
  ctx.fillStyle = bg;
  ctx.fillRect(-160, -80, w + 320, matHorizonY + 100);

  ctx.save();
  ctx.translate(parallaxX * 0.35, 0);

  // Dark Architectural Ceiling Beam & Gold Arena Trim
  ctx.fillStyle = '#0c1322';
  ctx.fillRect(-160, -40, w + 320, 56);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(-160, 14, w + 320, 4);

  // Three Large Evening-Lit Dojang Windows with Subtle Dusk Glass & Warm Wood Mullions
  const winW = 240;
  const winY = 44;
  const winH = Math.max(170, matHorizonY - 28 - winY);
  const winPositions = [w * 0.5 - 395, w * 0.5 - 120, w * 0.5 + 155];

  for (const wx of winPositions) {
    const winGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
    winGrad.addColorStop(0, '#233554');
    winGrad.addColorStop(1, '#1a2740');
    ctx.fillStyle = winGrad;
    ctx.fillRect(wx, winY, winW, winH);

    // Muted vertical screen slats (keeps contrast dark behind white uniforms)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.10)';
    for (let sx = wx + 18; sx < wx + winW - 12; sx += 38) {
      ctx.fillRect(sx, winY + 8, 22, winH - 16);
    }

    // Warm Dojang cedar window mullions & outer sill
    ctx.strokeStyle = '#6d4c33';
    ctx.lineWidth = 3;
    ctx.strokeRect(wx, winY, winW, winH);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(wx, winY + winH * 0.5);
    ctx.lineTo(wx + winW, winY + winH * 0.5);
    ctx.stroke();
  }

  // Soft Arena Overhead Spotlight Cone (gentle cool-blue glow, never washing out white armor)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
  ctx.beginPath();
  ctx.moveTo(w * 0.25, -40);
  ctx.lineTo(w * 0.42, -40);
  ctx.lineTo(w * 0.58, matHorizonY);
  ctx.lineTo(w * 0.36, matHorizonY);
  ctx.closePath();
  ctx.fill();

  // Center Taeguk / WT Championship Crest Plaque (positioned cleanly in upper gallery zone)
  const crestX = w * 0.5;
  const crestY = 92;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.roundRect(crestX - 106, crestY - 35, 216, 78, 10);
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(crestX - 108, crestY - 38, 216, 76, 10);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(crestX - 103, crestY - 33, 206, 66, 7);
  ctx.stroke();

  ctx.save();
  ctx.translate(crestX, crestY - 7);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, 0, 17, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(-8.5, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(8.5, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 17.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 12px "Microsoft JhengHei", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('世界跆拳道對打錦標賽', crestX, crestY + 26);

  // Side Plaques (Clean corner badges: 藍 / 紅)
  drawSideBanner(ctx, crestX - 208, crestY - 26, '#3b82f6', '藍');
  drawSideBanner(ctx, crestX + 144, crestY - 26, '#ef4444', '紅');

  // Rich Cedar-Mahogany Dojang Wainscoting along mat edge
  ctx.fillStyle = '#6e3b26';
  ctx.fillRect(-160, matHorizonY - 28, w + 320, 28);
  ctx.fillStyle = 'rgba(15, 10, 8, 0.28)';
  for (let px = -140; px < w + 160; px += 64) {
    ctx.fillRect(px, matHorizonY - 26, 2, 24);
  }
  ctx.fillStyle = '#4a2515';
  ctx.fillRect(-160, matHorizonY - 5, w + 320, 5);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.30)';
  ctx.fillRect(-160, matHorizonY - 28, w + 320, 2.5);

  ctx.restore();
}

function drawSideBanner(ctx, x, y, color, label) {
  const bw = 64;
  const bh = 52;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 3, bw, bh, 9);
  ctx.fill();

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 5, bw - 12, 7, 3.5);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px "Microsoft JhengHei", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + bw * 0.5, y + bh * 0.62);
  ctx.textBaseline = 'alphabetic';
}

function drawPerspectiveMat(ctx, w, h, floorY, toScreenX) {
  const matTop = floorY - 58;
  const matBottom = h + 40;
  const vanishX = w * 0.5;
  const vanishY = matTop - 160;

  // Helper to project floor coordinate along perspective ray from vanishing point
  const projX = (xAtFloor, yTarget) => {
    const t = (yTarget - vanishY) / (floorY - vanishY);
    return vanishX + (xAtFloor - vanishX) * t;
  };

  // 1. Outer Arena Floor (bright Olympic crimson surround)
  const outerGrad = ctx.createLinearGradient(0, matTop, 0, matBottom);
  outerGrad.addColorStop(0, '#991b1b');
  outerGrad.addColorStop(0.5, '#b91c1c');
  outerGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(-160, matTop, w + 320, matBottom - matTop);

  const leftBound = toScreenX(-MAT_BOUNDARY);
  const rightBound = toScreenX(MAT_BOUNDARY);
  const leftWarn = toScreenX(-WARNING_ZONE);
  const rightWarn = toScreenX(WARNING_ZONE);

  // 2. Warning Red Octagon Mat Trapezoid
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(projX(leftBound, matTop), matTop);
  ctx.lineTo(projX(rightBound, matTop), matTop);
  ctx.lineTo(projX(rightBound, matBottom), matBottom);
  ctx.lineTo(projX(leftBound, matBottom), matBottom);
  ctx.closePath();
  ctx.fill();

  // 3. Inner Bright Royal Blue Fighting Mat Trapezoid + Broadcast Center Glow
  const blueMatGrad = ctx.createLinearGradient(0, matTop, 0, matBottom);
  blueMatGrad.addColorStop(0, '#3b82f6');
  blueMatGrad.addColorStop(0.45, '#2563eb');
  blueMatGrad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = blueMatGrad;
  ctx.beginPath();
  ctx.moveTo(projX(leftWarn, matTop), matTop);
  ctx.lineTo(projX(rightWarn, matTop), matTop);
  ctx.lineTo(projX(rightWarn, matBottom), matBottom);
  ctx.lineTo(projX(leftWarn, matBottom), matBottom);
  ctx.closePath();
  ctx.fill();

  const spotGrad = ctx.createRadialGradient(vanishX, floorY - 12, 20, vanishX, floorY, 340);
  spotGrad.addColorStop(0, 'rgba(191, 219, 254, 0.22)');
  spotGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = spotGrad;
  ctx.beginPath();
  ctx.moveTo(projX(leftWarn, matTop), matTop);
  ctx.lineTo(projX(rightWarn, matTop), matTop);
  ctx.lineTo(projX(rightWarn, matBottom), matBottom);
  ctx.lineTo(projX(leftWarn, matBottom), matBottom);
  ctx.closePath();
  ctx.fill();

  // 4. 3D Perspective Checkered Tile Grid ("快打旋風方格透視地墊")
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.lineWidth = 1.2;

  // Perspective depth lines converging to vanishing point
  for (let m = -4; m <= 4; m += 0.5) {
    const fx = toScreenX(m);
    ctx.beginPath();
    ctx.moveTo(projX(fx, matTop), matTop);
    ctx.lineTo(projX(fx, matBottom), matBottom);
    ctx.stroke();
  }

  // Horizontal perspective depth rows (spaced foreshortened)
  const rowFracs = [0.08, 0.2, 0.35, 0.53, 0.74, 0.98];
  for (const frac of rowFracs) {
    const ry = matTop + (matBottom - matTop) * frac;
    ctx.beginPath();
    ctx.moveTo(projX(leftBound, ry), ry);
    ctx.lineTo(projX(rightBound, ry), ry);
    ctx.stroke();
  }

  // Alternating subtle EVA tile sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let m = -3; m < 3; m += 1) {
    for (let r = 0; r < rowFracs.length - 1; r++) {
      if ((Math.abs(m) + r) % 2 === 0) {
        const y1 = matTop + (matBottom - matTop) * rowFracs[r];
        const y2 = matTop + (matBottom - matTop) * rowFracs[r + 1];
        const xL = toScreenX(m);
        const xR = toScreenX(m + 1);
        ctx.beginPath();
        ctx.moveTo(projX(xL, y1), y1);
        ctx.lineTo(projX(xR, y1), y1);
        ctx.lineTo(projX(xR, y2), y2);
        ctx.lineTo(projX(xL, y2), y2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // 5. Crisp White Perspective Boundary Lines & Warning Lines
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3.5;
  for (const bx of [leftBound, rightBound]) {
    ctx.beginPath();
    ctx.moveTo(projX(bx, matTop), matTop);
    ctx.lineTo(projX(bx, matBottom), matBottom);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 2;
  for (const wx of [leftWarn, rightWarn]) {
    ctx.beginPath();
    ctx.moveTo(projX(wx, matTop), matTop);
    ctx.lineTo(projX(wx, matBottom), matBottom);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Center Starting Marks (Cheong / Hong)
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(toScreenX(-1.45) - 20, floorY + 6, 40, 5);
  ctx.fillStyle = '#fb7185';
  ctx.fillRect(toScreenX(1.45) - 20, floorY + 6, 40, 5);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 11px "Microsoft JhengHei", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('出界線', leftBound - 28, floorY + 26);
  ctx.fillText('出界線', rightBound + 28, floorY + 26);
}

function drawReferee(ctx, rx, floorY, phase) {
  ctx.save();
  ctx.globalAlpha = 0.90;
  const s = 0.94;
  const y = floorY;
  const hipY = y - 68 * s;
  const shoulderY = hipY - 46 * s;
  const neckY = shoulderY - 5 * s;
  const headY = neckY - 10 * s;

  // Soft floor shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(rx, y + 2, 18 * s, 4.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Dress Shoes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(rx - 7.5 * s, y, 5.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(rx + 7.5 * s, y, 5.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tailored Trousers (natural leg-to-torso ratio)
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rx - 7 * s, y - 1.5 * s);
  ctx.lineTo(rx - 5.5 * s, hipY);
  ctx.moveTo(rx + 7 * s, y - 1.5 * s);
  ctx.lineTo(rx + 5.5 * s, hipY);
  ctx.stroke();

  // Belt waist band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(rx - 10.5 * s, hipY - 3 * s, 21 * s, 4 * s);

  // Tapered White Referee Shirt + V-Collar + Bow Tie
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1e1b18';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rx - 14 * s, shoulderY + 3 * s);
  ctx.quadraticCurveTo(rx, shoulderY - 1.5 * s, rx + 14 * s, shoulderY + 3 * s);
  ctx.lineTo(rx + 10.8 * s, hipY - 2 * s);
  ctx.lineTo(rx - 10.8 * s, hipY - 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle shirt shading on left edge
  ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
  ctx.fillRect(rx - 11.5 * s, shoulderY + 5 * s, 4 * s, 38 * s);

  // Collar V + Bow tie
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(rx - 5.5 * s, shoulderY + 1 * s);
  ctx.lineTo(rx, shoulderY + 10.5 * s);
  ctx.lineTo(rx + 5.5 * s, shoulderY + 1 * s);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(rx - 5 * s, shoulderY + 3.5 * s);
  ctx.lineTo(rx, shoulderY + 6.5 * s);
  ctx.lineTo(rx + 5 * s, shoulderY + 3.5 * s);
  ctx.lineTo(rx + 5 * s, shoulderY + 8.5 * s);
  ctx.lineTo(rx, shoulderY + 6 * s);
  ctx.lineTo(rx - 5 * s, shoulderY + 8.5 * s);
  ctx.closePath();
  ctx.fill();

  // Articulated 2-segment Arms (Call break / ready posture)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const isCalling = phase === 'BREAK' || phase === 'INTRO';
  const leftElbow = isCalling ? { x: rx - 21 * s, y: shoulderY + 18 * s } : { x: rx - 16.5 * s, y: shoulderY + 21 * s };
  const rightElbow = isCalling ? { x: rx + 21 * s, y: shoulderY + 18 * s } : { x: rx + 16.5 * s, y: shoulderY + 21 * s };
  const leftHand = isCalling ? { x: rx - 30 * s, y: shoulderY + 28 * s } : { x: rx - 14.5 * s, y: hipY - 4 * s };
  const rightHand = isCalling ? { x: rx + 30 * s, y: shoulderY + 28 * s } : { x: rx + 14.5 * s, y: hipY - 4 * s };

  ctx.strokeStyle = '#1e1b18';
  ctx.lineWidth = 8.4 * s;
  ctx.beginPath();
  ctx.moveTo(rx - 13 * s, shoulderY + 5 * s);
  ctx.lineTo(leftElbow.x, leftElbow.y);
  ctx.lineTo(leftHand.x, leftHand.y);
  ctx.moveTo(rx + 13 * s, shoulderY + 5 * s);
  ctx.lineTo(rightElbow.x, rightElbow.y);
  ctx.lineTo(rightHand.x, rightHand.y);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5.6 * s;
  ctx.beginPath();
  ctx.moveTo(rx - 13 * s, shoulderY + 5 * s);
  ctx.lineTo(leftElbow.x, leftElbow.y);
  ctx.lineTo(leftHand.x, leftHand.y);
  ctx.moveTo(rx + 13 * s, shoulderY + 5 * s);
  ctx.lineTo(rightElbow.x, rightElbow.y);
  ctx.lineTo(rightHand.x, rightHand.y);
  ctx.stroke();

  for (const hand of [leftHand, rightHand]) {
    ctx.fillStyle = '#e7be9c';
    ctx.strokeStyle = '#1e1b18';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Neck + Proportionally Sized Head + Hair
  ctx.fillStyle = '#dfb594';
  ctx.fillRect(rx - 3.2 * s, neckY - 2 * s, 6.4 * s, 7 * s);

  ctx.fillStyle = '#e7be9c';
  ctx.strokeStyle = '#1e1b18';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(rx, headY, 9.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(rx, headY - 1.8 * s, 9.2 * s, Math.PI * 1.04, Math.PI * 1.96);
  ctx.fill();

  ctx.fillStyle = '#1e1b18';
  ctx.fillRect(rx - 3.6 * s, headY - 0.8 * s, 1.8 * s, 1.8 * s);
  ctx.fillRect(rx + 1.8 * s, headY - 0.8 * s, 1.8 * s, 1.8 * s);
  ctx.restore();
}

function easeOutCubic(x) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
}

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function lerpPt(p1, p2, t) {
  return { x: lerp(p1.x, p2.x, t), y: lerp(p1.y, p2.y, t) };
}

function computeAttackPose(f) {
  const tech = TECHNIQUES[f.attackId];
  const t = getEffectiveAttackTimings(f, tech);
  let phase = 'startup';
  let p = 0;

  if (f.attackElapsed < t.startup) {
    phase = 'startup';
    p = f.attackElapsed / Math.max(0.01, t.startup);
  } else if (f.attackElapsed < t.startup + t.active) {
    phase = 'active';
    p = (f.attackElapsed - t.startup) / Math.max(0.01, t.active);
  } else {
    phase = 'recovery';
    p = Math.min(1, (f.attackElapsed - t.startup - t.active) / Math.max(0.01, t.recovery));
  }

  return { tech, phase, p, e: easeOutCubic(p) };
}

function computeAttackAirborneY(attackPose, state, stateTimer, s) {
  if (state === 'attack' && attackPose) {
    const id = attackPose.tech.id;
    if (id === 'spin_head' || id === 'tornado_body') {
      const totalFrac =
        attackPose.phase === 'startup'
          ? attackPose.p * 0.35
          : attackPose.phase === 'active'
            ? 0.35 + attackPose.p * 0.45
            : 0.8 + attackPose.p * 0.2;
      return -Math.sin(totalFrac * Math.PI) * (id === 'spin_head' ? 28 : 22) * s;
    }
    if (id === 'double_roundhouse') {
      const totalFrac =
        attackPose.phase === 'startup'
          ? attackPose.p * 0.25
          : attackPose.phase === 'active'
            ? 0.25 + attackPose.p * 0.55
            : 0.8 + attackPose.p * 0.2;
      return -Math.sin(totalFrac * Math.PI) * 18 * s;
    }
  } else if (state === 'switch') {
    return -Math.sin((1 - stateTimer / 0.16) * Math.PI) * 12 * s;
  }
  return 0;
}

function drawHeroAttackSlashTrail(ctx, attackPose, s, sideBright) {
  if (!attackPose) return;
  const { tech, phase, p } = attackPose;
  if (!(phase === 'active' || (phase === 'recovery' && p < 0.45))) return;

  // Aligned to 3D Combat Humanoid proportions (~92*s trunk height, ~140*s head height)
  const trunkY = -94 * s;
  const headY = -140 * s;
  let trail = null;
  if (tech.id === 'punch') {
    trail = { type: 'line', x1: 24 * s, y1: -108 * s, x2: 84 * s, y2: -108 * s, color: '#facc15' };
  } else if (tech.id === 'cut_kick') {
    trail = { type: 'line', x1: 22 * s, y1: trunkY, x2: 96 * s, y2: trunkY, color: sideBright };
  } else if (tech.id === 'roundhouse') {
    trail = { type: 'arc', cx: 10 * s, cy: trunkY, r: 86 * s, a1: 0.42, a2: -0.35, color: sideBright };
  } else if (tech.id === 'double_roundhouse') {
    trail =
      p < 0.5
        ? { type: 'arc', cx: 10 * s, cy: trunkY + 4 * s, r: 82 * s, a1: 0.45, a2: -0.25, color: sideBright }
        : { type: 'arc', cx: 12 * s, cy: trunkY - 4 * s, r: 86 * s, a1: 0.35, a2: -0.4, color: '#38bdf8' };
  } else if (tech.id === 'high_kick') {
    trail = { type: 'arc', cx: 6 * s, cy: -112 * s, r: 88 * s, a1: 0.1, a2: -0.95, color: '#38bdf8' };
  } else if (tech.id === 'axe_kick') {
    trail = { type: 'arc', cx: 8 * s, cy: -118 * s, r: 84 * s, a1: -1.25, a2: 0.1, color: '#38bdf8', cw: true };
  } else if (tech.id === 'hook_kick') {
    trail = { type: 'arc', cx: 18 * s, cy: headY, r: 68 * s, a1: -0.25, a2: -1.15, color: '#34d399' };
  } else if (tech.id === 'back_kick') {
    trail = { type: 'line', x1: 12 * s, y1: trunkY, x2: 92 * s, y2: trunkY, color: '#facc15' };
  } else if (tech.id === 'tornado_body') {
    trail = { type: 'arc', cx: 8 * s, cy: trunkY, r: 90 * s, a1: 0.55, a2: -0.55, color: '#facc15' };
  } else if (tech.id === 'spin_head') {
    trail = { type: 'arc', cx: 4 * s, cy: -116 * s, r: 90 * s, a1: 0.35, a2: -1.3, color: '#facc15' };
  }

  if (!trail) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = trail.color;
  ctx.lineWidth = 12 * s;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  if (trail.type === 'arc') {
    ctx.arc(trail.cx, trail.cy, trail.r, trail.a1, trail.a2, !trail.cw);
  } else {
    ctx.moveTo(trail.x1, trail.y1);
    ctx.lineTo(trail.x2, trail.y2);
  }
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4 * s;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  if (trail.type === 'arc') {
    ctx.arc(trail.cx, trail.cy, trail.r, trail.a1, trail.a2, !trail.cw);
  } else {
    ctx.moveTo(trail.x1, trail.y1);
    ctx.lineTo(trail.x2, trail.y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFighter(ctx, f, toScreenX, floorY, pxPerMeter, hitFlash, camCtx) {
  const sx = toScreenX(f.x);
  const s = (f.appearance?.heightScale || 1.0) * (pxPerMeter / 75);
  const dir = f.facing;
  const isBlue = f.side === 'blue';
  const sideColor = isBlue ? '#2563eb' : '#dc2626';
  const sideDark = isBlue ? '#1e3a8a' : '#7f1d1d';
  const sideBright = isBlue ? '#38bdf8' : '#fb7185';

  // Crisp oval mat shadow + spotlight glow under fighter
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(sx, floorY + 5, 38 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  const attackPose = f.state === 'attack' && f.attackId ? computeAttackPose(f) : null;
  const airborneY = computeAttackAirborneY(attackPose, f.state, f.stateTimer, s);

  // Both Blue protagonist and Red opponent render using the 3D Combat Humanoid
  if (camCtx) {
    const rendered3D = drawHero3DInArena(
      ctx,
      camCtx.w,
      camCtx.h,
      f,
      toScreenX,
      camCtx.midX,
      f.state === 'knockdown' ? 0 : airborneY,
      hitFlash,
      Boolean(camCtx.sameCharacterId)
    );
    if (rendered3D) {
      if (f.state !== 'knockdown') {
        if (attackPose) {
          ctx.save();
          ctx.translate(sx, floorY + airborneY);
          ctx.scale(dir, 1);
          drawHeroAttackSlashTrail(ctx, attackPose, s, sideBright);
          ctx.restore();
        }
        drawFighterCalloutTag(ctx, f, sx, floorY - 196 * s, attackPose);
        ctx.save();
        ctx.font = 'bold 11.5px "Microsoft JhengHei", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        const stanceLabel = f.leadLeg === 'left' ? '◀ 左腳前' : '右腳前 ▶';
        ctx.strokeText(stanceLabel, sx, floorY + 21);
        ctx.fillStyle = f.leadLeg === 'left' ? '#e0f2fe' : '#fef08a';
        ctx.fillText(stanceLabel, sx, floorY + 21);
        ctx.restore();
      }
      return;
    }
  }

  if (f.state === 'knockdown') {
    ctx.save();
    ctx.translate(sx, floorY - 12);
    ctx.rotate(-dir * Math.PI * 0.44);
    drawCelShadedFighter(ctx, f, s, sideColor, sideDark, sideBright, hitFlash, null);
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(sx, floorY + airborneY);
  ctx.scale(dir, 1);
  drawCelShadedFighter(ctx, f, s, sideColor, sideDark, sideBright, hitFlash, attackPose, false);
  ctx.restore();

  drawFighterCalloutTag(ctx, f, sx, floorY - 174 * s, attackPose);

  // Crisp lead-leg stance indicator on mat under fighter so switching stance is unmistakably clear!
  ctx.save();
  ctx.font = 'bold 11.5px "Microsoft JhengHei", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  const stanceLabel = f.leadLeg === 'left' ? '◀ 左腳前' : '右腳前 ▶';
  ctx.strokeText(stanceLabel, sx, floorY + 21);
  ctx.fillStyle = f.leadLeg === 'left' ? '#e0f2fe' : '#fef08a';
  ctx.fillText(stanceLabel, sx, floorY + 21);
  ctx.restore();
}

function drawCelShadedFighter(ctx, f, s, sideColor, sideDark, sideBright, hitFlash, attackPose, isGhost = false) {
  const bounce =
    f.state === 'idle' || f.state === 'move' ? Math.sin(f.bouncePhase) * 2.8 * s : 0;

  // Tall, agile ~4.1-heads-tall athletic Taekwondo rig
  let hip = { x: 0, y: -68 * s + bounce };
  let bodyLean = 0;
  let torsoTurn = 1;
  const chestToCamera = (f.facing === 1 && f.leadLeg === 'left') || (f.facing === -1 && f.leadLeg === 'right');

  let plantLeg = {
    knee: { x: -15 * s, y: -34 * s },
    foot: { x: -27 * s, y: 0 },
  };
  let actionLeg = {
    knee: { x: 18 * s, y: -34 * s },
    foot: { x: 26 * s, y: 0 },
  };

  // Authentic WT Taekwondo Ready Guard: both arms held forward!
  let backArm = {
    elbow: { x: 8 * s, y: 15 * s },
    hand: { x: 24 * s, y: -4 * s },
  };
  let frontArm = {
    elbow: { x: 14 * s, y: 17 * s },
    hand: { x: 32 * s, y: 1 * s },
  };

  let motionTrail = null;

  if (f.state === 'move') {
    const stride = Math.sin(f.bouncePhase * 1.4) * 11 * s;
    plantLeg.foot.x -= stride;
    plantLeg.knee.x -= stride * 0.5;
    actionLeg.foot.x += stride;
    actionLeg.knee.x += stride * 0.5;
    bodyLean = 0.08;
  } else if (f.state === 'guard') {
    hip.y += 5 * s;
    bodyLean = 0.1;
    backArm = { elbow: { x: 12 * s, y: 10 * s }, hand: { x: 21 * s, y: -11 * s } };
    frontArm = { elbow: { x: 16 * s, y: 15 * s }, hand: { x: 27 * s, y: -4 * s } };
  } else if (f.state === 'lean_back') {
    hip.x = -8 * s;
    hip.y += 4 * s;
    bodyLean = -0.44;
    actionLeg.foot.x = 18 * s;
    frontArm = { elbow: { x: 7 * s, y: 14 * s }, hand: { x: 19 * s, y: -5 * s } };
  } else if (f.state === 'hitstun') {
    bodyLean = -0.26;
    hip.x = -6 * s;
  } else if (f.state === 'feint') {
    hip.y -= 4 * s;
    bodyLean = -0.08;
    plantLeg = { knee: { x: -6 * s, y: -36 * s }, foot: { x: -10 * s, y: 0 } };
    actionLeg = { knee: { x: 26 * s, y: -74 * s }, foot: { x: 16 * s, y: -36 * s } };
  } else if (f.state === 'switch') {
    const swProg = 1 - f.stateTimer / 0.16;
    const cross = Math.cos(swProg * Math.PI);
    plantLeg = { knee: { x: -12 * cross * s, y: -36 * s }, foot: { x: -20 * cross * s, y: -6 * s } };
    actionLeg = { knee: { x: 14 * cross * s, y: -36 * s }, foot: { x: 20 * cross * s, y: -6 * s } };
    torsoTurn = chestToCamera ? 1 - (1 - swProg) * 0.6 : -1 + (1 - swProg) * 0.6;
  }

  // --- ATTACK POSES ---
  if (attackPose) {
    const { tech, phase, p, e } = attackPose;

    if (tech.id === 'punch') {
      const holdRetract = phase === 'recovery' ? easeOutCubic(Math.max(0, (p - 0.3) / 0.7)) : 0;
      const punchExt = phase === 'startup' ? p * 0.35 : phase === 'active' ? 1 : 1 - holdRetract;
      hip.x = 10 * s * punchExt;
      hip.y = (-68 + 4 * punchExt) * s;
      bodyLean = 0.18 * punchExt;
      plantLeg = {
        knee: { x: (-15 - 6 * punchExt) * s, y: -34 * s },
        foot: { x: (-27 - 8 * punchExt) * s, y: 0 },
      };
      actionLeg = {
        knee: { x: (18 + 8 * punchExt) * s, y: -34 * s },
        foot: { x: (26 + 10 * punchExt) * s, y: 0 },
      };
      backArm = {
        elbow: { x: lerp(8 * s, 22 * s, punchExt), y: lerp(15 * s, 2 * s, punchExt) },
        hand: { x: lerp(24 * s, 46 * s, punchExt), y: lerp(-4 * s, 2 * s, punchExt) },
      };
      frontArm = {
        elbow: { x: lerp(14 * s, -8 * s, punchExt), y: lerp(17 * s, 15 * s, punchExt) },
        hand: { x: lerp(32 * s, 6 * s, punchExt), y: lerp(1 * s, 11 * s, punchExt) },
      };
      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'line', x1: 22 * s, y1: hip.y - 40 * s, x2: 58 * s, y2: hip.y - 40 * s, color: '#facc15' };
      }
    } else if (tech.id === 'cut_kick') {
      const chamberK = { x: 22 * s, y: hip.y - 16 * s };
      const chamberF = { x: 6 * s, y: hip.y + 8 * s };
      const fullK = { x: 48 * s, y: hip.y - 10 * s };
      const fullF = { x: 112 * s, y: hip.y - 10 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));

      let k = chamberK;
      let ft = chamberF;
      let leanAmt = 0;

      if (phase === 'startup') {
        k = lerpPt({ x: 18 * s, y: -34 * s }, chamberK, e);
        ft = lerpPt({ x: 26 * s, y: 0 }, chamberF, e);
        leanAmt = -0.24 * e;
      } else if (phase === 'active') {
        const snap = Math.min(1, p * 2.4);
        k = lerpPt(chamberK, fullK, snap);
        ft = lerpPt(chamberF, fullF, snap);
        leanAmt = -0.45;
      } else {
        k = lerpPt(fullK, { x: 18 * s, y: -34 * s }, holdRetract);
        ft = lerpPt(fullF, { x: 26 * s, y: 0 }, holdRetract);
        leanAmt = -0.45 * (1 - holdRetract);
      }

      bodyLean = leanAmt;
      hip.x = -8 * s;
      plantLeg = { knee: { x: -10 * s, y: -36 * s }, foot: { x: -16 * s, y: 0 } };
      actionLeg = { knee: k, foot: ft };
      frontArm = { elbow: { x: 8 * s, y: 16 * s }, hand: { x: 18 * s, y: -4 * s } };
      backArm = { elbow: { x: -14 * s, y: 20 * s }, hand: { x: -4 * s, y: 4 * s } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'line', x1: 24 * s, y1: hip.y - 10 * s, x2: ft.x + 12 * s, y2: ft.y, color: sideBright };
      }
    } else if (tech.id === 'roundhouse') {
      const chamberK = { x: 38 * s, y: hip.y - 24 * s };
      const chamberF = { x: -16 * s, y: hip.y - 18 * s };
      const fullK = { x: 46 * s, y: hip.y - 18 * s };
      const fullF = { x: 100 * s, y: hip.y - 22 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));

      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, chamberK, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, chamberF, e);
        bodyLean = -0.22 * e;
      } else if (phase === 'active') {
        const whip = easeOutCubic(Math.min(1, p * 2.0));
        actionLeg.knee = lerpPt(chamberK, fullK, whip);
        actionLeg.foot = lerpPt(chamberF, fullF, whip);
        bodyLean = -0.32;
      } else {
        actionLeg.knee = lerpPt(fullK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.32 * (1 - holdRetract);
      }
      plantLeg = { knee: { x: -10 * s, y: -35 * s }, foot: { x: -14 * s, y: 0 } };
      backArm = { elbow: { x: -16 * s, y: 18 * s }, hand: { x: -24 * s, y: 4 * s } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'arc', cx: 12 * s, cy: hip.y - 18 * s, r: 88 * s, a1: 0.55, a2: -0.4, color: sideBright };
      }
    } else if (tech.id === 'double_roundhouse') {
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));
      const fullK1 = { x: 42 * s, y: hip.y - 14 * s };
      const fullF1 = { x: 96 * s, y: hip.y - 16 * s };
      const fullK2 = { x: 46 * s, y: hip.y - 22 * s };
      const fullF2 = { x: 102 * s, y: hip.y - 24 * s };

      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, { x: 34 * s, y: hip.y - 18 * s }, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, { x: -12 * s, y: hip.y - 12 * s }, e);
        bodyLean = -0.22 * e;
      } else if (phase === 'active') {
        bodyLean = -0.3;
        if (p < 0.48) {
          const w1 = easeOutCubic(p / 0.48);
          actionLeg.knee = lerpPt({ x: 34 * s, y: hip.y - 18 * s }, fullK1, w1);
          actionLeg.foot = lerpPt({ x: -12 * s, y: hip.y - 12 * s }, fullF1, w1);
          plantLeg = { knee: { x: -6 * s, y: -32 * s }, foot: { x: -12 * s, y: -12 * s } };
          motionTrail = { type: 'arc', cx: 12 * s, cy: hip.y - 16 * s, r: 82 * s, a1: 0.5, a2: -0.25, color: sideBright };
        } else {
          const w2 = easeOutCubic((p - 0.48) / 0.52);
          torsoTurn = -0.65 + w2 * 1.65;
          actionLeg.knee = lerpPt({ x: 26 * s, y: hip.y - 24 * s }, fullK2, w2);
          actionLeg.foot = lerpPt({ x: -18 * s, y: hip.y - 18 * s }, fullF2, w2);
          plantLeg = { knee: { x: -8 * s, y: -28 * s }, foot: { x: -18 * s, y: -18 * s } };
          motionTrail = { type: 'arc', cx: 14 * s, cy: hip.y - 22 * s, r: 88 * s, a1: 0.4, a2: -0.45, color: '#38bdf8' };
        }
      } else {
        actionLeg.knee = lerpPt(fullK2, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF2, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.3 * (1 - holdRetract);
      }
      backArm = { elbow: { x: -16 * s, y: 18 * s }, hand: { x: -24 * s, y: 4 * s } };
    } else if (tech.id === 'high_kick') {
      const chamberK = { x: 26 * s, y: hip.y - 42 * s };
      const chamberF = { x: -8 * s, y: hip.y - 22 * s };
      const fullK = { x: 40 * s, y: hip.y - 46 * s };
      const fullF = { x: 88 * s, y: hip.y - 82 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));

      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, chamberK, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, chamberF, e);
        bodyLean = -0.36 * e;
      } else if (phase === 'active') {
        const snap = easeOutCubic(Math.min(1, p * 2.0));
        actionLeg.knee = lerpPt(chamberK, fullK, snap);
        actionLeg.foot = lerpPt(chamberF, fullF, snap);
        bodyLean = -0.52;
      } else {
        actionLeg.knee = lerpPt(fullK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.52 * (1 - holdRetract);
      }
      hip.x = -8 * s;
      plantLeg = { knee: { x: -10 * s, y: -34 * s }, foot: { x: -14 * s, y: 0 } };
      backArm = { elbow: { x: -18 * s, y: 18 * s }, hand: { x: -26 * s, y: 4 * s } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.48)) {
        motionTrail = { type: 'arc', cx: 6 * s, cy: hip.y - 32 * s, r: 94 * s, a1: 0.15, a2: -1.1, color: '#38bdf8' };
      }
    } else if (tech.id === 'axe_kick') {
      const peakK = { x: 22 * s, y: hip.y - 54 * s };
      const peakF = { x: 34 * s, y: hip.y - 104 * s };
      const chopK = { x: 42 * s, y: hip.y - 30 * s };
      const chopF = { x: 86 * s, y: hip.y - 52 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.32) / 0.68));

      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, peakK, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, peakF, e);
        bodyLean = -0.44 * e;
      } else if (phase === 'active') {
        const slam = easeOutCubic(Math.min(1, p * 2.0));
        actionLeg.knee = lerpPt(peakK, chopK, slam);
        actionLeg.foot = lerpPt(peakF, chopF, slam);
        bodyLean = lerp(-0.44, -0.22, slam);
      } else {
        actionLeg.knee = lerpPt(chopK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(chopF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.22 * (1 - holdRetract);
      }
      hip.x = -4 * s;
      plantLeg = { knee: { x: -10 * s, y: -34 * s }, foot: { x: -14 * s, y: 0 } };
      backArm = { elbow: { x: -18 * s, y: 18 * s }, hand: { x: -26 * s, y: 4 * s } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'arc', cx: 6 * s, cy: hip.y - 44 * s, r: 88 * s, a1: -1.35, a2: -0.1, color: '#38bdf8', cw: true };
      }
    } else if (tech.id === 'hook_kick') {
      const outK = { x: 44 * s, y: hip.y - 42 * s };
      const outF = { x: 96 * s, y: hip.y - 76 * s };
      const hookK = { x: 28 * s, y: hip.y - 48 * s };
      const hookF = { x: 50 * s, y: hip.y - 82 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));

      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, outK, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, outF, e);
        bodyLean = -0.42 * e;
      } else if (phase === 'active') {
        const snap = easeOutCubic(Math.min(1, p * 1.9));
        actionLeg.knee = lerpPt(outK, hookK, snap);
        actionLeg.foot = lerpPt(outF, hookF, snap);
        bodyLean = -0.48;
      } else {
        actionLeg.knee = lerpPt(hookK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(hookF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.48 * (1 - holdRetract);
      }
      hip.x = -6 * s;
      plantLeg = { knee: { x: -10 * s, y: -34 * s }, foot: { x: -14 * s, y: 0 } };
      backArm = { elbow: { x: -18 * s, y: 18 * s }, hand: { x: -24 * s, y: 4 * s } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'arc', cx: 22 * s, cy: hip.y - 54 * s, r: 74 * s, a1: -0.3, a2: -1.3, color: '#34d399' };
      }
    } else if (tech.id === 'back_kick') {
      const chamberK = { x: 4 * s, y: hip.y + 6 * s };
      const chamberF = { x: -18 * s, y: hip.y + 10 * s };
      const fullK = { x: 48 * s, y: hip.y - 6 * s };
      const fullF = { x: 108 * s, y: hip.y - 8 * s };
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.3) / 0.7));

      if (phase === 'startup') {
        torsoTurn = lerp(1, -1, e);
        actionLeg.knee = lerpPt({ x: -15 * s, y: -34 * s }, chamberK, e);
        actionLeg.foot = lerpPt({ x: -27 * s, y: 0 }, chamberF, e);
        bodyLean = -0.34 * e;
      } else if (phase === 'active') {
        torsoTurn = -1;
        const thrust = easeOutCubic(Math.min(1, p * 2.2));
        actionLeg.knee = lerpPt(chamberK, fullK, thrust);
        actionLeg.foot = lerpPt(chamberF, fullF, thrust);
        bodyLean = -0.48;
      } else {
        torsoTurn = lerp(-1, 1, holdRetract);
        actionLeg.knee = lerpPt(fullK, { x: -15 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF, { x: -27 * s, y: 0 }, holdRetract);
        bodyLean = -0.48 * (1 - holdRetract);
      }

      plantLeg = { knee: { x: -4 * s, y: -35 * s }, foot: { x: -8 * s, y: 0 } };
      frontArm = { elbow: { x: -10 * s, y: 18 * s }, hand: { x: -18 * s, y: 2 * s } };
      backArm = { elbow: { x: 10 * s, y: 18 * s }, hand: { x: 14 * s, y: 0 } };

      if (phase === 'active' || (phase === 'recovery' && p < 0.45)) {
        motionTrail = { type: 'line', x1: 4 * s, y1: hip.y - 8 * s, x2: actionLeg.foot.x + 14 * s, y2: actionLeg.foot.y, color: '#facc15' };
      }
    } else if (tech.id === 'tornado_body') {
      const totalProg = phase === 'startup' ? p * 0.42 : phase === 'active' ? 0.42 + p * 0.36 : 0.78 + p * 0.22;
      torsoTurn = Math.cos(totalProg * Math.PI * 2);
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.32) / 0.68));
      const jumpLift = Math.sin(totalProg * Math.PI);
      plantLeg = {
        knee: { x: -14 * s, y: (-34 - 14 * jumpLift) * s },
        foot: { x: -20 * s, y: -18 * jumpLift * s },
      };

      const fullK = { x: 48 * s, y: hip.y - 16 * s };
      const fullF = { x: 102 * s, y: hip.y - 22 * s };
      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, { x: 30 * s, y: hip.y - 14 * s }, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, { x: -14 * s, y: hip.y - 8 * s }, e);
        bodyLean = -0.2 * e;
      } else if (phase === 'active') {
        const whip = easeOutCubic(Math.min(1, p * 2.0));
        actionLeg.knee = lerpPt({ x: 30 * s, y: hip.y - 14 * s }, fullK, whip);
        actionLeg.foot = lerpPt({ x: -14 * s, y: hip.y - 8 * s }, fullF, whip);
        bodyLean = -0.34;
      } else {
        actionLeg.knee = lerpPt(fullK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.34 * (1 - holdRetract);
      }

      if (phase === 'active' || (phase === 'recovery' && p < 0.48)) {
        motionTrail = { type: 'arc', cx: 8 * s, cy: hip.y - 18 * s, r: 94 * s, a1: 0.65, a2: -0.65, color: '#facc15' };
      }
    } else if (tech.id === 'spin_head') {
      const totalProg = phase === 'startup' ? p * 0.42 : phase === 'active' ? 0.42 + p * 0.36 : 0.78 + p * 0.22;
      torsoTurn = Math.cos(totalProg * Math.PI * 2);
      const holdRetract = easeOutCubic(Math.max(0, (p - 0.32) / 0.68));
      const jumpLift = Math.sin(totalProg * Math.PI);
      plantLeg = {
        knee: { x: -14 * s, y: (-34 - 16 * jumpLift) * s },
        foot: { x: -20 * s, y: -22 * jumpLift * s },
      };

      const fullK = { x: 42 * s, y: hip.y - 46 * s };
      const fullF = { x: 96 * s, y: hip.y - 82 * s };
      if (phase === 'startup') {
        actionLeg.knee = lerpPt({ x: 18 * s, y: -34 * s }, { x: 24 * s, y: hip.y - 34 * s }, e);
        actionLeg.foot = lerpPt({ x: 26 * s, y: 0 }, { x: -16 * s, y: hip.y - 16 * s }, e);
        bodyLean = -0.28 * e;
      } else if (phase === 'active') {
        const whip = easeOutCubic(Math.min(1, p * 2.0));
        actionLeg.knee = lerpPt({ x: 24 * s, y: hip.y - 34 * s }, fullK, whip);
        actionLeg.foot = lerpPt({ x: -16 * s, y: hip.y - 16 * s }, fullF, whip);
        bodyLean = -0.46;
      } else {
        actionLeg.knee = lerpPt(fullK, { x: 18 * s, y: -34 * s }, holdRetract);
        actionLeg.foot = lerpPt(fullF, { x: 26 * s, y: 0 }, holdRetract);
        bodyLean = -0.46 * (1 - holdRetract);
      }

      if (phase === 'active' || (phase === 'recovery' && p < 0.5)) {
        motionTrail = { type: 'arc', cx: 4 * s, cy: hip.y - 36 * s, r: 98 * s, a1: 0.45, a2: -1.55, color: '#facc15' };
      }
    }
  }

  // --- MULTI-TONE ARC SLASH TRAIL ---
  if (motionTrail && !isGhost) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = motionTrail.color;
    ctx.lineWidth = 13 * s;
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    if (motionTrail.type === 'arc') {
      ctx.arc(motionTrail.cx, motionTrail.cy, motionTrail.r, motionTrail.a1, motionTrail.a2, !motionTrail.cw);
    } else {
      ctx.moveTo(motionTrail.x1, motionTrail.y1);
      ctx.lineTo(motionTrail.x2, motionTrail.y2);
    }
    ctx.stroke();

    // Bright white core slash
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5 * s;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    if (motionTrail.type === 'arc') {
      ctx.arc(motionTrail.cx, motionTrail.cy, motionTrail.r, motionTrail.a1, motionTrail.a2, !motionTrail.cw);
    } else {
      ctx.moveTo(motionTrail.x1, motionTrail.y1);
      ctx.lineTo(motionTrail.x2, motionTrail.y2);
    }
    ctx.stroke();
    ctx.restore();
  }

  const shoulderAnchorX = hip.x + Math.sin(bodyLean) * 42 * s;
  const shoulderAnchorY = hip.y - Math.cos(bodyLean) * 42 * s;

  // Determine which leg renders in background vs foreground based on stance (leadLeg)!
  const isAttacking = Boolean(attackPose);
  const swapLegDepth = !isAttacking && !chestToCamera;
  const isKick = Boolean(attackPose && attackPose.tech.id !== 'punch');
  const rawSkin = f.appearance?.skin;
  const skinColor = !rawSkin || rawSkin === '#cbd5e1' ? '#f4c7a5' : rawSkin;
  const skinShadow = '#df9f79';
  const inkStroke = '#2b211c';
  const isBlueSide = f.side === 'blue';
  const gearLight = isBlueSide ? '#60a5fa' : '#f87171';

  // 1. Background Leg (sculpted slim Dobok trousers + padded foot)
  if (swapLegDepth) {
    drawDobokLimb(ctx, hip.x, hip.y, actionLeg.knee.x, actionLeg.knee.y, actionLeg.foot.x, actionLeg.foot.y, 14.5 * s, '#dce5f2', '#b8c6db', inkStroke);
    drawStanceFoot(ctx, actionLeg.foot, s, sideColor, skinColor);
  } else {
    drawDobokLimb(ctx, hip.x, hip.y, plantLeg.knee.x, plantLeg.knee.y, plantLeg.foot.x, plantLeg.foot.y, 14.5 * s, '#dce5f2', '#b8c6db', inkStroke);
    drawStanceFoot(ctx, plantLeg.foot, s, sideColor, skinColor);
  }

  // Back Arm behind torso (draw chambered guard arm during punch so both hands stay visible!)
  const rearArmPose = attackPose?.tech.id === 'punch' ? frontArm : backArm;
  drawDobokLimb(
    ctx,
    shoulderAnchorX,
    shoulderAnchorY,
    shoulderAnchorX + rearArmPose.elbow.x,
    shoulderAnchorY + rearArmPose.elbow.y,
    shoulderAnchorX + rearArmPose.hand.x,
    shoulderAnchorY + rearArmPose.hand.y,
    10 * s,
    '#dce5f2',
    '#b8c6db',
    inkStroke
  );
  drawFistHand(
    ctx,
    shoulderAnchorX + rearArmPose.elbow.x,
    shoulderAnchorY + rearArmPose.elbow.y,
    shoulderAnchorX + rearArmPose.hand.x,
    shoulderAnchorY + rearArmPose.hand.y,
    s,
    skinColor
  );

  // 2. Sculpted Soft-Shaded Torso, WT Electronic Hogu, Black Belt & Headgear Hero Head
  ctx.save();
  ctx.translate(hip.x, hip.y);
  ctx.rotate(bodyLean);

  const effectiveTorsoTurn = isAttacking || f.state === 'switch' ? torsoTurn : chestToCamera ? 1 : -0.88;
  const turnAbs = Math.abs(effectiveTorsoTurn);
  const turnSign = Math.sign(effectiveTorsoTurn || 1);
  // 3D cylinder chest depth stays >= 72% even when side-on (never paper-thin 0.28x!)
  const turnScaleX = (0.72 + 0.28 * turnAbs) * turnSign;
  const hoguBackView = effectiveTorsoTurn < 0;
  const headTurnedAway = isAttacking && torsoTurn < -0.15;

  ctx.save();
  ctx.scale(turnScaleX, 1);

  const shoulderY = -50 * s;

  // Soft-shaded Crisp White Taekwondo Dobok Jacket + Slim Athletic Skirt Hem
  const dobokGrad = ctx.createLinearGradient(-16 * s, shoulderY, 16 * s, 12 * s);
  dobokGrad.addColorStop(0, '#dbe4f0');
  dobokGrad.addColorStop(0.45, '#ffffff');
  dobokGrad.addColorStop(1, '#e8eff7');
  ctx.fillStyle = dobokGrad;
  ctx.strokeStyle = inkStroke;
  ctx.lineWidth = 1.9 * s;
  ctx.beginPath();
  ctx.moveTo(-15.5 * s, shoulderY + 3 * s);
  ctx.quadraticCurveTo(0, shoulderY - 3 * s, 15.5 * s, shoulderY + 3 * s);
  ctx.lineTo(14.5 * s, -2 * s);
  ctx.quadraticCurveTo(17.5 * s, 6 * s, 18 * s, 14 * s);
  ctx.quadraticCurveTo(0, 15.5 * s, -18 * s, 14 * s);
  ctx.quadraticCurveTo(-17 * s, 6 * s, -14.5 * s, -2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (!hoguBackView) {
    // Crisp Taekwondo V-Neck Trim
    ctx.strokeStyle = f.appearance?.dobokTrim || '#1e293b';
    ctx.lineWidth = 2.8 * s;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-7 * s, shoulderY + 0.5 * s);
    ctx.lineTo(2 * s, shoulderY + 13 * s);
    ctx.lineTo(9.5 * s, shoulderY + 0.5 * s);
    ctx.stroke();
  }

  // Fitted Tall 3D-Shaded WT Electronic Hogu
  const hoguGrad = ctx.createLinearGradient(-17 * s, shoulderY + 6 * s, 17 * s, shoulderY + 46 * s);
  if (hitFlash > 0.1) {
    hoguGrad.addColorStop(0, '#ffffff');
    hoguGrad.addColorStop(1, '#e0f2fe');
  } else {
    hoguGrad.addColorStop(0, sideDark);
    hoguGrad.addColorStop(0.38, sideColor);
    hoguGrad.addColorStop(0.75, gearLight);
    hoguGrad.addColorStop(1, sideColor);
  }
  ctx.fillStyle = hoguGrad;
  ctx.strokeStyle = inkStroke;
  ctx.lineWidth = 1.9 * s;
  ctx.beginPath();
  ctx.roundRect(-16 * s, shoulderY + 7 * s, 32 * s, 40 * s, 8 * s);
  ctx.fill();
  ctx.stroke();

  if (hitFlash <= 0.1) {
    // Smooth white WT upper shoulder/collar binding arc
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-14.5 * s, shoulderY + 7.8 * s, 29 * s, 4.5 * s, 2.5 * s);
    ctx.fill();
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    ctx.arc(1.5 * s, shoulderY + 6.5 * s, 7.0 * s, 0, Math.PI);
    ctx.fill();
  }

  if (hoguBackView) {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.3 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6 * s, shoulderY + 14 * s);
    ctx.lineTo(6 * s, shoulderY + 27 * s);
    ctx.moveTo(6 * s, shoulderY + 14 * s);
    ctx.lineTo(-6 * s, shoulderY + 27 * s);
    ctx.moveTo(-6 * s, shoulderY + 29 * s);
    ctx.lineTo(6 * s, shoulderY + 42 * s);
    ctx.stroke();
  } else {
    // Sleek geometric PSS sensor lines + side-wrap strap when turning through 90deg profile
    ctx.strokeStyle = hitFlash > 0.1 ? '#38bdf8' : 'rgba(255, 255, 255, 0.36)';
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.roundRect(-5.5 * s, shoulderY + 16 * s, 19 * s, 24 * s, 4 * s);
    ctx.moveTo(-5.5 * s, shoulderY + 28 * s);
    ctx.lineTo(13.5 * s, shoulderY + 28 * s);
    ctx.moveTo(4 * s, shoulderY + 16 * s);
    ctx.lineTo(4 * s, shoulderY + 40 * s);
    ctx.stroke();

    if (turnAbs < 0.65) {
      // Side armor strap detail visible during mid-spin 3/4 & profile angles
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-15 * s, shoulderY + 16 * s, 3.2 * s, 22 * s);
    }
  }

  // Sculpted Waist Belt Wrap on torso
  const resolvedBelt = resolveBeltColors(f.belt, f.appearance?.beltColor || '');
  const beltDark = resolvedBelt.stripeHex;
  const beltMid = resolvedBelt.beltHex;
  const beltGrad = ctx.createLinearGradient(-15 * s, -7 * s, 15 * s, 0);
  beltGrad.addColorStop(0, beltDark);
  beltGrad.addColorStop(0.5, beltMid);
  beltGrad.addColorStop(1, beltDark);
  ctx.fillStyle = beltGrad;
  ctx.strokeStyle = inkStroke;
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.roundRect(-15.5 * s, -6.5 * s, 31 * s, 6.2 * s, 3 * s);
  ctx.fill();
  ctx.stroke();

  ctx.restore(); // undo turnScaleX on torso so Head stays clean & expressive!

  // 3. Tall Athletic Stylized Head + WT Olympic Sparring Headgear + Black Bangs
  ctx.save();
  // Head/helmet stays spherical (92%..100% width) through spins instead of flattening like paper!
  const headWidthRatio = isAttacking || f.state === 'switch' ? 0.92 + 0.08 * turnAbs : 1;
  const headScaleX = headWidthRatio * (isAttacking || f.state === 'switch' ? turnSign : 1);
  ctx.scale(headScaleX, 1);
  const headY = shoulderY - 21.5 * s;
  const hairColor = '#1c1e24';
  const hairHighlight = '#3f4451';

  // Soft shaded neck
  const neckGrad = ctx.createLinearGradient(0, shoulderY - 6 * s, 0, shoulderY + 3 * s);
  neckGrad.addColorStop(0, skinShadow);
  neckGrad.addColorStop(1, skinColor);
  ctx.fillStyle = neckGrad;
  ctx.strokeStyle = inkStroke;
  ctx.lineWidth = 1.6 * s;
  ctx.fillRect(-5.2 * s, shoulderY - 6 * s, 10.4 * s, 9 * s);
  ctx.strokeRect(-5.2 * s, shoulderY - 6 * s, 10.4 * s, 9 * s);

  if (headTurnedAway) {
    // Back of WT headgear + nape hair when spinning away
    const backHGrad = ctx.createRadialGradient(-4 * s, headY - 8 * s, 4 * s, 0, headY, 26 * s);
    backHGrad.addColorStop(0, gearLight);
    backHGrad.addColorStop(0.55, sideColor);
    backHGrad.addColorStop(1, sideDark);
    ctx.fillStyle = hitFlash > 0.1 ? '#ffffff' : backHGrad;
    ctx.strokeStyle = inkStroke;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.arc(0, headY - 1 * s, 24.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(0, headY + 18 * s, 8 * s, Math.PI, 0, true);
    ctx.fill();
  } else {
    // Volumetric Soft-Shaded Q-Version Face (22.5 * s rounded anime chibi proportions!)
    const faceGrad = ctx.createRadialGradient(7 * s, headY - 3 * s, 3 * s, 2 * s, headY + 2 * s, 24 * s);
    faceGrad.addColorStop(0, '#fde5d2');
    faceGrad.addColorStop(0.65, skinColor);
    faceGrad.addColorStop(1, skinShadow);
    ctx.fillStyle = hitFlash > 0.1 ? '#ffffff' : faceGrad;
    ctx.strokeStyle = inkStroke;
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.ellipse(2.5 * s, headY + 2 * s, 21 * s, 19.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 3/4 Perspective Cute Q-Style Eyes (centered cleanly inside headgear opening)
    const eyes = [
      { ex: 5.0 * s, ey: headY + 2.8 * s, rx: 3.5 * s, ry: 4.0 * s, browX1: 0.6 * s, browX2: 9.0 * s },
      { ex: 16.0 * s, ey: headY + 2.6 * s, rx: 2.8 * s, ry: 3.8 * s, browX1: 12.8 * s, browX2: 19.0 * s },
    ];
    for (const eye of eyes) {
      // Determined Q-style Eyebrow
      ctx.strokeStyle = '#3b2112';
      ctx.lineWidth = 2.2 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eye.browX1, eye.ey - 7.2 * s);
      ctx.quadraticCurveTo((eye.browX1 + eye.browX2) * 0.5, eye.ey - 9.4 * s, eye.browX2, eye.ey - 7.0 * s);
      ctx.stroke();

      // Sclera base
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(eye.ex, eye.ey, eye.rx, eye.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rich Warm Dark-Brown Iris
      const irisGrad = ctx.createRadialGradient(eye.ex + 0.4 * s, eye.ey - 0.4 * s, 0.4 * s, eye.ex + 0.4 * s, eye.ey + 0.2 * s, eye.rx * 0.9);
      irisGrad.addColorStop(0, '#6e3a1e');
      irisGrad.addColorStop(0.65, '#3b1d0d');
      irisGrad.addColorStop(1, '#1e0e06');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(eye.ex + 0.4 * s, eye.ey + 0.3 * s, eye.rx * 0.80, eye.ry * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp Dark Upper Lash Line
      ctx.strokeStyle = '#1f1109';
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.ellipse(eye.ex, eye.ey, eye.rx, eye.ry, 0, Math.PI * 1.1, Math.PI * 1.92);
      ctx.stroke();

      // Dual Anime Catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eye.ex - eye.rx * 0.2, eye.ey - eye.ry * 0.3, eye.rx * 0.32, 0, Math.PI * 2);
      ctx.arc(eye.ex + eye.rx * 0.24, eye.ey + eye.ry * 0.35, eye.rx * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle nose dot & warm confident smile
    ctx.fillStyle = 'rgba(180, 95, 58, 0.42)';
    ctx.beginPath();
    ctx.arc(12.2 * s, headY + 6.4 * s, 1.0 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8.0 * s, headY + 11.0 * s);
    ctx.quadraticCurveTo(11.2 * s, headY + 13.0 * s, 14.2 * s, headY + 10.4 * s);
    ctx.stroke();

    // Clean Swept Chestnut Bangs tucked neatly below the WT Headgear brow
    const hairGrad = ctx.createLinearGradient(-3 * s, headY - 14 * s, 17 * s, headY - 4 * s);
    hairGrad.addColorStop(0, hairColor);
    hairGrad.addColorStop(0.55, hairHighlight);
    hairGrad.addColorStop(1, hairColor);
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = inkStroke;
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(-6 * s, headY - 9.5 * s);
    ctx.quadraticCurveTo(6 * s, headY - 15.5 * s, 19 * s, headY - 8.5 * s);
    ctx.quadraticCurveTo(14.5 * s, headY - 5 * s, 9.5 * s, headY - 8.2 * s);
    ctx.quadraticCurveTo(5 * s, headY - 4 * s, 0.5 * s, headY - 8 * s);
    ctx.quadraticCurveTo(-3 * s, headY - 4.5 * s, -6 * s, headY - 9.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Nape hair peeking neatly under back of headgear
    ctx.fillStyle = hairColor;
    ctx.beginPath();
    ctx.arc(-13.5 * s, headY + 14.5 * s, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sculpted 3D-Shaded WT Olympic Sparring Headgear (Blue/Red Plush Foam Helmet)
    const helmGrad = ctx.createRadialGradient(-3 * s, headY - 11 * s, 4 * s, 0, headY - 2 * s, 26 * s);
    if (hitFlash > 0.1) {
      helmGrad.addColorStop(0, '#ffffff');
      helmGrad.addColorStop(1, '#e0f2fe');
    } else {
      helmGrad.addColorStop(0, gearLight);
      helmGrad.addColorStop(0.55, sideColor);
      helmGrad.addColorStop(1, sideDark);
    }
    ctx.fillStyle = helmGrad;
    ctx.strokeStyle = inkStroke;
    ctx.lineWidth = 2.0 * s;

    ctx.beginPath();
    // Outer headgear dome
    ctx.arc(-0.5 * s, headY - 2 * s, 24 * s, Math.PI * 0.78, Math.PI * 1.94);
    // Smooth brow rim curving over bangs
    ctx.quadraticCurveTo(12 * s, headY - 14.5 * s, -2 * s, headY - 12.5 * s);
    // Cheek protector & ear guard framing the face cleanly
    ctx.quadraticCurveTo(-4 * s, headY - 5 * s, -3 * s, headY + 4 * s);
    ctx.quadraticCurveTo(-2.5 * s, headY + 13.5 * s, -7.5 * s, headY + 16.5 * s);
    ctx.quadraticCurveTo(-18.5 * s, headY + 16.5 * s, -22.5 * s, headY + 8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Contoured Ear-Cup Recess & Cushion Trim
    ctx.fillStyle = hitFlash > 0.1 ? '#cbd5e1' : sideDark;
    ctx.strokeStyle = inkStroke;
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.ellipse(-12.2 * s, headY + 3.5 * s, 5.0 * s, 6.0 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    ctx.ellipse(-12.2 * s, headY + 3.5 * s, 2.4 * s, 3.0 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Top Vent Cutouts & Soft Glossy Foam Highlight
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.beginPath();
    ctx.roundRect(-2 * s, headY - 21.5 * s, 9 * s, 3.2 * s, 1.6 * s);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 2.2 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-1 * s, headY - 3 * s, 19.2 * s, Math.PI * 1.15, Math.PI * 1.62);
    ctx.stroke();

    // Snug chin strap hugging the lower jaw
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(-4.5 * s, headY + 15.5 * s);
    ctx.quadraticCurveTo(2.5 * s, headY + 19.8 * s, 7.5 * s, headY + 19.5 * s);
    ctx.stroke();
  }

  ctx.restore(); // undo headScaleX
  ctx.restore(); // undo hip translate + bodyLean

  // 4. Foreground Leg (Slim Dobok Trousers + Bare Foot with Instep Wrap)
  if (swapLegDepth) {
    drawDobokLimb(ctx, hip.x, hip.y, plantLeg.knee.x, plantLeg.knee.y, plantLeg.foot.x, plantLeg.foot.y, 15.5 * s, '#ffffff', '#dce5f2', inkStroke);
    drawStanceFoot(ctx, plantLeg.foot, s, sideColor, skinColor);
  } else {
    drawDobokLimb(ctx, hip.x, hip.y, actionLeg.knee.x, actionLeg.knee.y, actionLeg.foot.x, actionLeg.foot.y, 15.5 * s, '#ffffff', '#dce5f2', inkStroke);
    if (isKick) {
      drawKickFoot(ctx, actionLeg.knee, actionLeg.foot, attackPose.tech.id, s, sideColor, skinColor);
    } else {
      drawStanceFoot(ctx, actionLeg.foot, s, sideColor, skinColor);
    }
  }

  // Flowing Belt Knot & Dual Curved Tails in front of Dobok trousers
  if (!isGhost) {
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(bodyLean);
    ctx.scale(turnScaleX, 1);
    const tailWave = Math.sin(f.bouncePhase * 1.5) * 2.6 * s - Math.max(-7, Math.min(7, f.vx * 2.2)) * s;
    const beltAnchorX = hoguBackView ? -4 * s : 3.2 * s;
    const tails = hoguBackView
      ? [{ dx: -2 * s, len: 21 * s, w: 4.2 * s }]
      : [
          { dx: -9 * s, len: 24 * s, w: 4.4 * s },
          { dx: 3.5 * s, len: 22 * s, w: 4.3 * s },
        ];
    for (const t of tails) {
      const tailGrad = ctx.createLinearGradient(beltAnchorX, -2 * s, beltAnchorX + t.dx, -2 * s + t.len);
      tailGrad.addColorStop(0, beltDark);
      tailGrad.addColorStop(0.5, beltMid);
      tailGrad.addColorStop(1, beltDark);
      ctx.fillStyle = tailGrad;
      ctx.strokeStyle = inkStroke;
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(beltAnchorX, -2 * s);
      ctx.quadraticCurveTo(beltAnchorX + t.dx * 0.65 + tailWave * 0.45, 7 * s, beltAnchorX + t.dx + tailWave, -2 * s + t.len);
      ctx.lineTo(beltAnchorX + t.dx + t.w + tailWave, -2 * s + t.len);
      ctx.quadraticCurveTo(beltAnchorX + t.dx * 0.65 + t.w * 0.8 + tailWave * 0.45, 7 * s, beltAnchorX + t.w * 0.7, -2 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (!hoguBackView) {
      ctx.fillStyle = beltMid;
      ctx.strokeStyle = inkStroke;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.roundRect(0.2 * s, -7.8 * s, 7.2 * s, 8 * s, 3.2 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Front Arm (or Punching Arm on top) with Tailored Sleeve Cuff & Contoured Fist!
  if (attackPose?.tech.id === 'punch') {
    drawDobokLimb(
      ctx,
      shoulderAnchorX,
      shoulderAnchorY,
      shoulderAnchorX + backArm.elbow.x,
      shoulderAnchorY + backArm.elbow.y,
      shoulderAnchorX + backArm.hand.x,
      shoulderAnchorY + backArm.hand.y,
      11.5 * s,
      '#ffffff',
      '#dce5f2',
      inkStroke
    );
    drawFistHand(
      ctx,
      shoulderAnchorX + backArm.elbow.x,
      shoulderAnchorY + backArm.elbow.y,
      shoulderAnchorX + backArm.hand.x,
      shoulderAnchorY + backArm.hand.y,
      s,
      skinColor,
      true
    );
  } else {
    drawDobokLimb(
      ctx,
      shoulderAnchorX,
      shoulderAnchorY,
      shoulderAnchorX + frontArm.elbow.x,
      shoulderAnchorY + frontArm.elbow.y,
      shoulderAnchorX + frontArm.hand.x,
      shoulderAnchorY + frontArm.hand.y,
      11 * s,
      '#ffffff',
      '#dce5f2',
      inkStroke
    );
    drawFistHand(
      ctx,
      shoulderAnchorX + frontArm.elbow.x,
      shoulderAnchorY + frontArm.elbow.y,
      shoulderAnchorX + frontArm.hand.x,
      shoulderAnchorY + frontArm.hand.y,
      s,
      skinColor
    );
  }
}

function drawDobokLimb(ctx, x0, y0, x1, y1, x2, y2, width, fillColor, shadowColor, inkStroke) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Build one seamless continuous Dobok sleeve/trouser polygon (no twisted arcs or joint circles!)
  const perp = (ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    return { nx: -dy / len, ny: dx / len, ux: dx / len, uy: dy / len };
  };

  const p0 = perp(x0, y0, x1, y1);
  const p1 = perp(x1, y1, x2, y2);
  // Averaged knee/elbow normal for smooth continuous bend
  const knxRaw = p0.nx + p1.nx;
  const knyRaw = p0.ny + p1.ny;
  const kLen = Math.hypot(knxRaw, knyRaw) || 1;
  const knx = knxRaw / kLen;
  const kny = knyRaw / kLen;

  const r0 = width * 0.54;
  const r1 = width * 0.50;
  const r2 = width * 0.48; // tailored cuff flare

  const aOuter = { x: x0 + p0.nx * r0, y: y0 + p0.ny * r0 };
  const aInner = { x: x0 - p0.nx * r0, y: y0 - p0.ny * r0 };
  const kOuter = { x: x1 + knx * r1, y: y1 + kny * r1 };
  const kInner = { x: x1 - knx * r1, y: y1 - kny * r1 };
  const bOuter = { x: x2 + p1.nx * r2, y: y2 + p1.ny * r2 };
  const bInner = { x: x2 - p1.nx * r2, y: y2 - p1.ny * r2 };

  const grad = ctx.createLinearGradient(aOuter.x, aOuter.y, aInner.x, aInner.y);
  grad.addColorStop(0, fillColor);
  grad.addColorStop(0.62, fillColor);
  grad.addColorStop(1, shadowColor);

  ctx.fillStyle = grad;
  ctx.strokeStyle = inkStroke;
  ctx.lineWidth = Math.max(1.5, width * 0.115);

  ctx.beginPath();
  ctx.moveTo(aOuter.x, aOuter.y);
  ctx.lineTo(kOuter.x, kOuter.y);
  ctx.lineTo(bOuter.x, bOuter.y);
  ctx.lineTo(bInner.x, bInner.y);
  ctx.lineTo(kInner.x, kInner.y);
  ctx.lineTo(aInner.x, aInner.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle fabric fold & cuff hem stitch
  const cx = x2 - p1.ux * (width * 0.25);
  const cy = y2 - p1.uy * (width * 0.25);
  ctx.strokeStyle = shadowColor;
  ctx.lineWidth = Math.max(1.1, width * 0.08);
  ctx.beginPath();
  ctx.moveTo(cx + p1.nx * (r2 * 0.85), cy + p1.ny * (r2 * 0.85));
  ctx.lineTo(cx - p1.nx * (r2 * 0.85), cy - p1.ny * (r2 * 0.85));
  ctx.stroke();

  ctx.restore();
}

function drawFistHand(ctx, elbowX, elbowY, handX, handY, s, skinColor, isPunching = false) {
  const angle = Math.atan2(handY - elbowY, handX - elbowX);
  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(angle);
  const fistGrad = ctx.createRadialGradient(2 * s, -2 * s, 1 * s, 2 * s, 0, 8 * s);
  fistGrad.addColorStop(0, isPunching ? '#ffffff' : '#fde5d2');
  fistGrad.addColorStop(0.7, isPunching ? '#fde047' : skinColor);
  fistGrad.addColorStop(1, '#d89b74');
  ctx.fillStyle = fistGrad;
  ctx.strokeStyle = '#2b211c';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.roundRect(-3 * s, -5 * s, 11 * s, 10 * s, 4.2 * s);
  ctx.fill();
  ctx.stroke();
  // Thumb tuck + finger curl groove
  ctx.strokeStyle = 'rgba(124, 45, 18, 0.55)';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(4 * s, -3.5 * s);
  ctx.lineTo(4 * s, 3.5 * s);
  ctx.moveTo(0, 1.8 * s);
  ctx.lineTo(5 * s, 1.8 * s);
  ctx.stroke();
  ctx.restore();
}

function drawStanceFoot(ctx, foot, s, sideColor, skinColor = '#f6c8a8') {
  ctx.save();
  const footGrad = ctx.createLinearGradient(foot.x - 5 * s, foot.y - 6 * s, foot.x + 12 * s, foot.y + 2 * s);
  footGrad.addColorStop(0, skinColor);
  footGrad.addColorStop(1, '#e0a27b');
  ctx.fillStyle = footGrad;
  ctx.strokeStyle = '#2b211c';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(foot.x - 6 * s, foot.y - 1 * s);
  ctx.quadraticCurveTo(foot.x - 5 * s, foot.y - 6.5 * s, foot.x + 1 * s, foot.y - 6 * s);
  ctx.quadraticCurveTo(foot.x + 11 * s, foot.y - 4.5 * s, foot.x + 12.5 * s, foot.y - 0.5 * s);
  ctx.quadraticCurveTo(foot.x + 12.5 * s, foot.y + 2.5 * s, foot.x + 6 * s, foot.y + 2.5 * s);
  ctx.lineTo(foot.x - 4 * s, foot.y + 2.2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sleek WT electronic foot protector instep wrap
  ctx.fillStyle = sideColor;
  ctx.beginPath();
  ctx.roundRect(foot.x - 4.5 * s, foot.y - 6.2 * s, 8.5 * s, 4.2 * s, 2 * s);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawKickFoot(ctx, knee, foot, techId, s, sideColor, skinColor = '#f6c8a8') {
  const angle = Math.atan2(foot.y - knee.y, foot.x - knee.x);
  ctx.save();
  ctx.translate(foot.x, foot.y);
  ctx.rotate(angle);
  ctx.fillStyle = skinColor;
  ctx.strokeStyle = '#2b211c';
  ctx.lineWidth = 1.8 * s;

  if (techId === 'cut_kick' || techId === 'back_kick') {
    ctx.beginPath();
    ctx.roundRect(-4.5 * s, -12 * s, 10.5 * s, 24 * s, 4.5 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    ctx.roundRect(-3.5 * s, -6 * s, 4.5 * s, 12 * s, 2 * s);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.roundRect(-2.5 * s, -5.8 * s, 19.5 * s, 11.6 * s, 5.2 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sideColor;
    ctx.beginPath();
    ctx.roundRect(-1.5 * s, -4.6 * s, 8 * s, 9.2 * s, 3 * s);
    ctx.fill();
  }
  ctx.restore();
}

function drawFighterCalloutTag(ctx, f, sx, topY, attackPose) {
  ctx.save();
  ctx.font = 'italic 900 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';

  let label = null;
  let color = '#e2e8f0';
  if (attackPose) {
    label = attackPose.tech.name;
    color = attackPose.tech.points >= 4 ? '#facc15' : '#38bdf8';
  } else if (f.state === 'guard') {
    label = '防禦中';
  } else if (f.state === 'lean_back') {
    label = '後仰閃避';
    color = '#34d399';
  } else if (f.state === 'feint') {
    label = '假動作';
    color = '#cbd5e1';
  } else if (f.counterWindowTimer > 0) {
    label = '反擊良機！';
    color = '#34d399';
  }

  if (label) {
    ctx.strokeText(label, sx, topY);
    ctx.fillStyle = color;
    ctx.fillText(label, sx, topY);
  }
  ctx.restore();
}

function drawEffects(ctx, effects, toScreenX, floorY, pxPerMeter) {
  for (const ef of effects) {
    const alpha = Math.max(0, ef.life / ef.maxLife);
    const sx = toScreenX(ef.x);
    const sy = floorY - ef.y * pxPerMeter * 0.85;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (ef.type === 'spark') {
      const progress = 1 - alpha;
      const r = progress * 54 + 14;

      // Shockwave ring
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Street Fighter style starburst spikes
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const spikes = 10;
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i * Math.PI) / spikes + progress * 0.5;
        const rad = i % 2 === 0 ? r * 1.15 : r * 0.35;
        const px = sx + Math.cos(ang) * rad;
        const py = sy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (ef.type === 'text') {
      ctx.font = 'italic 900 17px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
      ctx.strokeText(ef.text, sx, sy);
      ctx.fillStyle = ef.color;
      ctx.fillText(ef.text, sx, sy);
    }
    ctx.restore();
  }
}

function drawComboHUD(ctx, w, h, combo) {
  if (!combo) return;
  for (const side of ['blue', 'red']) {
    const c = combo[side];
    if (!c || c.count < 2) continue;
    ctx.save();
    const x = side === 'blue' ? 36 : w - 36;
    const y = h * 0.25;
    ctx.textAlign = side === 'blue' ? 'left' : 'right';
    ctx.font = 'italic 900 30px "Segoe UI", system-ui, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#090d16';
    const text = `${c.count} 連擊！`;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = side === 'blue' ? '#38bdf8' : '#fb7185';
    ctx.fillText(text, x, y);
    ctx.restore();
  }
}

function drawArcadeBanner(ctx, w, h, call, subCall) {
  ctx.save();
  const bw = Math.min(580, w * 0.74);
  const bh = subCall ? 76 : 54;
  const bx = (w - bw) * 0.5;
  const by = h * 0.14;

  // Angled arcade banner ribbon
  ctx.translate(w * 0.5, by + bh * 0.5);
  ctx.transform(1, 0, -0.14, 1, 0, 0);
  ctx.fillStyle = 'rgba(9, 13, 24, 0.9)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, 8);
  ctx.fill();
  ctx.stroke();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  ctx.font = 'italic 900 24px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#020617';
  ctx.strokeText(call, w * 0.5, by + 33);
  ctx.fillStyle = '#facc15';
  ctx.fillText(call, w * 0.5, by + 33);

  if (subCall) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(subCall, w * 0.5, by + 58);
  }
  ctx.restore();
}
