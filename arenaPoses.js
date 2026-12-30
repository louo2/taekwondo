import * as THREE from './three.module.js';

const ZERO_POSE = {
  pelvisPos: [0, 0.96, 0],
  pelvisRot: [0, 0, 0],
  spineLower: [0, 0, 0],
  chest: [0, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  shoulderL: [0, 0, 0.14],
  elbowL: [-0.22, 0, 0],
  wristL: [0, 0, 0],
  shoulderR: [0, 0, -0.14],
  elbowR: [-0.22, 0, 0],
  wristR: [0, 0, 0],
  hipL: [0, 0, 0.08],
  kneeL: [0.06, 0, 0],
  ankleL: [-0.04, 0, 0],
  hipR: [0, 0, -0.08],
  kneeR: [0.06, 0, 0],
  ankleR: [-0.04, 0, 0],
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpVec3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function blendPoses(p1, p2, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const out = {};
  for (const key of Object.keys(ZERO_POSE)) {
    out[key] = lerpVec3(p1[key] || ZERO_POSE[key], p2[key] || ZERO_POSE[key], clamped);
  }
  return out;
}

function mirrorEuler([rx, ry, rz]) {
  return [rx, -ry, -rz];
}

function mirrorPose(pose) {
  return {
    pelvisPos: [-pose.pelvisPos[0], pose.pelvisPos[1], pose.pelvisPos[2]],
    pelvisRot: mirrorEuler(pose.pelvisRot),
    spineLower: mirrorEuler(pose.spineLower),
    chest: mirrorEuler(pose.chest),
    neck: mirrorEuler(pose.neck),
    head: mirrorEuler(pose.head),
    shoulderL: mirrorEuler(pose.shoulderR),
    elbowL: mirrorEuler(pose.elbowR),
    wristL: mirrorEuler(pose.wristR),
    shoulderR: mirrorEuler(pose.shoulderL),
    elbowR: mirrorEuler(pose.elbowL),
    wristR: mirrorEuler(pose.wristL),
    hipL: mirrorEuler(pose.hipR),
    kneeL: mirrorEuler(pose.kneeR),
    ankleL: mirrorEuler(pose.ankleR),
    hipR: mirrorEuler(pose.hipL),
    kneeR: mirrorEuler(pose.kneeL),
    ankleR: mirrorEuler(pose.ankleL),
  };
}

// --- CORE STANCES & COMBAT STATES (Left-leg lead base; mirrored automatically when right-leg lead) ---

const FIGHTING_STANCE = {
  pelvisPos: [0, 0.89, 0],
  pelvisRot: [0.04, -0.56, 0],
  spineLower: [0.04, 0.08, 0],
  chest: [0.05, 0.12, 0],
  neck: [-0.04, 0.18, 0],
  head: [-0.04, 0.18, 0],
  // Lead left guard
  shoulderL: [-0.9, 0.14, 0.32],
  elbowL: [-1.42, 0.1, -0.28],
  wristL: [0, 0.18, 0],
  // Rear right guard
  shoulderR: [-0.68, -0.16, -0.26],
  elbowR: [-1.64, -0.08, 0.28],
  wristR: [0, -0.14, 0],
  // Lead left leg planted forward
  hipL: [-0.38, 0.1, 0.12],
  kneeL: [0.54, 0, 0],
  ankleL: [-0.16, 0, 0],
  // Rear right leg poised firmly on ball of foot
  hipR: [0.28, -0.08, -0.14],
  kneeR: [0.16, 0, 0],
  ankleR: [-0.42, 0, 0],
};

const GUARD_POSE = {
  pelvisPos: [0, 0.84, 0],
  pelvisRot: [0.08, -0.42, 0],
  spineLower: [0.08, 0.06, 0],
  chest: [0.1, 0.08, 0],
  neck: [0.04, 0.14, 0],
  head: [0.06, 0.14, 0],
  // Tight double forearm shield protecting trunk and jaw
  shoulderL: [-1.18, 0.24, 0.22],
  elbowL: [-1.88, 0.1, -0.42],
  wristL: [0, 0.2, 0],
  shoulderR: [-1.08, -0.22, -0.18],
  elbowR: [-1.96, -0.12, 0.42],
  wristR: [0, -0.2, 0],
  hipL: [-0.54, 0.08, 0.12],
  kneeL: [0.8, 0, 0],
  ankleL: [-0.28, 0, 0],
  hipR: [0.34, -0.08, -0.14],
  kneeR: [0.4, 0, 0],
  ankleR: [-0.66, 0, 0],
};

const LEAN_BACK_POSE = {
  pelvisPos: [-0.03, 0.85, -0.05],
  pelvisRot: [-0.25, -0.52, 0.1],
  spineLower: [-0.22, 0.06, 0.09],
  chest: [-0.24, 0.08, 0.1],
  neck: [0.36, 0.14, -0.14],
  head: [0.24, 0.14, -0.1],
  // Guard hands stay compact in front of chest/chin while torso pulls back
  shoulderL: [-0.66, 0.16, 0.34],
  elbowL: [-1.52, 0.1, -0.28],
  wristL: [0, 0.14, 0],
  shoulderR: [-0.54, -0.16, -0.28],
  elbowR: [-1.68, -0.08, 0.28],
  wristR: [0, -0.1, 0],
  // Weight shifts onto rear right leg; lead left leg stays grounded forward
  hipL: [-0.22, 0.1, 0.08],
  kneeL: [0.24, 0, 0],
  ankleL: [0.06, 0, 0],
  hipR: [0.3, -0.08, -0.2],
  kneeR: [0.46, 0, 0],
  ankleR: [-0.48, 0, 0],
};

const FEINT_POSE = {
  pelvisPos: [0, 0.92, 0.04],
  pelvisRot: [0.02, -0.62, -0.08],
  spineLower: [0.04, 0.12, 0.04],
  chest: [0.04, 0.16, 0.05],
  neck: [-0.04, 0.2, 0],
  head: [-0.02, 0.18, 0],
  shoulderL: [-0.96, 0.16, 0.36],
  elbowL: [-1.45, 0.1, -0.34],
  wristL: [0, 0.16, 0],
  shoulderR: [-0.68, -0.18, -0.32],
  elbowR: [-1.62, -0.08, 0.34],
  wristR: [0, -0.14, 0],
  // Sharp lead-knee check feint
  hipL: [-1.28, 0.14, 0.24],
  kneeL: [1.72, 0, 0],
  ankleL: [0.22, 0, 0],
  hipR: [0.1, -0.08, 0.04],
  kneeR: [0.24, 0, 0],
  ankleR: [-0.3, 0, 0],
};

const HITSTUN_POSE = {
  pelvisPos: [-0.03, 0.87, -0.05],
  pelvisRot: [-0.16, -0.46, 0.09],
  spineLower: [-0.14, 0.06, 0.08],
  chest: [-0.16, 0.08, 0.09],
  neck: [-0.1, 0.12, 0.05],
  head: [-0.1, 0.12, 0.05],
  shoulderL: [-0.54, 0.22, 0.48],
  elbowL: [-1.05, 0.1, -0.24],
  wristL: [0, 0, 0],
  shoulderR: [-0.46, -0.2, -0.44],
  elbowR: [-1.15, -0.1, 0.24],
  wristR: [0, 0, 0],
  hipL: [-0.36, 0.08, 0.08],
  kneeL: [0.36, 0, 0],
  ankleL: [-0.08, 0, 0],
  hipR: [0.3, -0.08, -0.18],
  kneeR: [0.38, 0, 0],
  ankleR: [-0.46, 0, 0],
};

const KNOCKDOWN_POSE = {
  pelvisPos: [0, 0.16, -0.12],
  pelvisRot: [-1.42, -0.25, 0.08],
  spineLower: [0.1, 0.04, 0],
  chest: [0.12, 0.04, 0],
  neck: [0.16, 0.06, 0],
  head: [0.12, 0.06, 0],
  shoulderL: [-0.26, 0.1, 0.62],
  elbowL: [-0.55, 0, -0.2],
  wristL: [0, 0, 0],
  shoulderR: [-0.2, -0.1, -0.58],
  elbowR: [-0.6, 0, 0.2],
  wristR: [0, 0, 0],
  hipL: [-0.18, 0.08, 0.18],
  kneeL: [0.38, 0, 0],
  ankleL: [0.22, 0, 0],
  hipR: [-0.08, -0.06, -0.16],
  kneeR: [0.24, 0, 0],
  ankleR: [0.28, 0, 0],
};

// --- TECHNIQUE KEYFRAMES ---

const PUNCH_EXTEND = {
  pelvisPos: [0, 0.85, 0.14],
  pelvisRot: [0.06, 0.24, 0],
  spineLower: [0.08, 0.18, 0],
  chest: [0.1, 0.24, 0],
  neck: [-0.08, -0.3, 0],
  head: [-0.06, -0.34, 0],
  // Lead left arm pulls tightly back to guard ribs
  shoulderL: [0.28, 0.15, 0.24],
  elbowL: [-1.82, 0, -0.2],
  wristL: [0, 0, 0],
  // Rear right fist snaps straight into opponent's hogu
  shoulderR: [-1.52, -0.18, -0.06],
  elbowR: [-0.06, 0, 0],
  wristR: [0, 0, 0],
  hipL: [-0.58, 0.06, 0.12],
  kneeL: [0.84, 0, 0],
  ankleL: [-0.28, 0, 0],
  hipR: [0.46, -0.06, -0.14],
  kneeR: [0.26, 0, 0],
  ankleR: [-0.66, 0, 0],
};

// Cut Kick (Front/Lead Left leg chambers high then thrusts straight along +X_world at trunk height)
const CUT_KICK_CHAMBER = {
  pelvisPos: [0, 0.91, 0],
  pelvisRot: [0.02, -1.42, 0.24],
  spineLower: [0.02, 0.12, -0.06],
  chest: [0.02, 0.16, -0.08],
  neck: [0, 0.54, -0.06],
  head: [0, 0.58, -0.06],
  shoulderL: [-0.84, 0.14, 0.36],
  elbowL: [-1.52, 0, -0.28],
  wristL: [0, 0, 0],
  shoulderR: [-0.72, -0.18, -0.34],
  elbowR: [-1.62, 0, 0.28],
  wristR: [0, 0, 0],
  // Lead left leg chambered sideways toward +X_local (opponent)
  hipL: [-0.22, -0.1, 1.05],
  kneeL: [1.85, 0, 0],
  ankleL: [-0.28, 0, 0],
  // Standing right leg vertical
  hipR: [0.06, -0.1, -0.24],
  kneeR: [0.18, 0, 0],
  ankleR: [-0.18, 0, 0],
};

const CUT_KICK_THRUST = {
  pelvisPos: [0, 0.91, 0],
  pelvisRot: [0.02, -1.5, 0.38],
  spineLower: [0.02, 0.12, -0.1],
  chest: [0.02, 0.16, -0.12],
  neck: [0, 0.58, -0.1],
  head: [0, 0.62, -0.1],
  shoulderL: [-0.7, 0.12, 0.42],
  elbowL: [-1.5, 0, -0.26],
  wristL: [0, 0, 0],
  shoulderR: [-0.82, -0.2, -0.38],
  elbowR: [-1.55, 0, 0.26],
  wristR: [0, 0, 0],
  // Straight thrust at chest/hogu height (~1.05m) toward opponent (+X_world)
  hipL: [-0.14, -0.02, 1.24],
  kneeL: [0.06, 0, 0],
  ankleL: [-0.36, 0, 0],
  // Supporting right leg vertical under pelvis
  hipR: [0.05, -0.08, -0.38],
  kneeR: [0.12, 0, 0],
  ankleR: [-0.14, 0, 0],
};

// Rear Right Roundhouse (Body): Pivot standing left foot so Right hip (-X_local) turns toward opponent (+X_world)
const ROUNDHOUSE_CHAMBER = {
  pelvisPos: [0, 0.91, 0],
  pelvisRot: [0.02, 0.95, -0.24],
  spineLower: [0.02, -0.12, 0.08],
  chest: [0.02, -0.16, 0.1],
  neck: [0, -0.36, 0.06],
  head: [0, -0.36, 0.06],
  shoulderL: [-0.88, 0.18, 0.36],
  elbowL: [-1.45, 0, -0.28],
  wristL: [0, 0, 0],
  shoulderR: [-0.76, -0.16, -0.34],
  elbowR: [-1.55, 0, 0.28],
  wristR: [0, 0, 0],
  // Supporting left leg planted vertically
  hipL: [0.08, 0.14, 0.24],
  kneeL: [0.18, 0, 0],
  ankleL: [-0.18, 0, 0],
  // Chambered right leg folded horizontally, aiming toward opponent
  hipR: [-0.46, 0.18, -1.04],
  kneeR: [1.85, 0, 0],
  ankleR: [0.58, 0, 0],
};

const ROUNDHOUSE_SNAP = {
  pelvisPos: [0, 0.92, 0],
  pelvisRot: [0.02, 1.32, -0.36],
  spineLower: [0.02, -0.18, 0.12],
  chest: [0.02, -0.22, 0.14],
  neck: [0, -0.45, 0.08],
  head: [0, -0.45, 0.08],
  shoulderL: [-0.92, 0.22, 0.42],
  elbowL: [-1.48, 0, -0.28],
  wristL: [0, 0, 0],
  shoulderR: [-0.62, -0.22, -0.44],
  elbowR: [-1.35, 0, 0.22],
  wristR: [0, 0, 0],
  // Supporting left leg vertical
  hipL: [0.06, 0.16, 0.36],
  kneeL: [0.1, 0, 0],
  ankleL: [-0.14, 0, 0],
  // Snapped right leg horizontal at hogu height (~1.05m) pointing straight at opponent
  hipR: [-0.18, 0.1, -1.24],
  kneeR: [0.06, 0, 0],
  ankleR: [0.72, 0, 0],
};

// High Head Roundhouse (Head height ~1.55m)
const HIGH_KICK_CHAMBER = {
  ...ROUNDHOUSE_CHAMBER,
  pelvisRot: [0.02, 1.05, -0.36],
  hipL: [0.08, 0.14, 0.36],
  hipR: [-0.46, 0.18, -1.36],
};

const HIGH_KICK_SNAP = {
  ...ROUNDHOUSE_SNAP,
  pelvisRot: [0.02, 1.36, -0.52],
  spineLower: [0.02, -0.18, 0.18],
  chest: [0.02, -0.22, 0.2],
  neck: [0, -0.46, 0.12],
  head: [0, -0.46, 0.12],
  hipL: [0.06, 0.16, 0.52],
  hipR: [-0.16, 0.12, -1.68],
  kneeR: [0.06, 0, 0],
  ankleR: [0.72, 0, 0],
};

// Double Roundhouse (Narae Chagi): Airborne 1st Right kick -> mid-air switch -> 2nd Left kick
const DOUBLE_KICK_1 = {
  ...ROUNDHOUSE_SNAP,
  pelvisPos: [0, 0.94, 0],
  pelvisRot: [0.02, 1.18, -0.28],
  hipL: [-0.35, 0.12, 0.22],
  kneeL: [0.85, 0, 0],
  ankleL: [0.3, 0, 0],
  hipR: [-0.22, 0.12, -1.24],
  kneeR: [0.08, 0, 0],
  ankleR: [0.7, 0, 0],
};

const DOUBLE_KICK_MID_SWITCH = {
  pelvisPos: [0, 0.96, 0],
  pelvisRot: [0.04, 0.0, 0.0],
  spineLower: [0.04, 0, 0],
  chest: [0.04, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  shoulderL: [-0.95, 0.18, 0.42],
  elbowL: [-1.45, 0, -0.3],
  wristL: [0, 0, 0],
  shoulderR: [-0.95, -0.18, -0.42],
  elbowR: [-1.45, 0, 0.3],
  wristR: [0, 0, 0],
  hipL: [-0.95, 0.1, 0.42],
  kneeL: [1.65, 0, 0],
  ankleL: [0.45, 0, 0],
  hipR: [-0.65, -0.1, -0.32],
  kneeR: [1.35, 0, 0],
  ankleR: [0.45, 0, 0],
};

const DOUBLE_KICK_2 = {
  ...mirrorPose(DOUBLE_KICK_1),
  pelvisPos: [0, 0.94, 0],
  pelvisRot: [0.02, -1.44, 0.36],
  spineLower: [0.02, 0.16, -0.1],
  chest: [0.02, 0.2, -0.12],
  neck: [0, 0.56, -0.08],
  head: [0, 0.58, -0.08],
  hipL: [-0.14, 0.04, 1.24],
  kneeL: [0.06, 0, 0],
  ankleL: [0.7, 0, 0],
  hipR: [-0.35, -0.12, -0.28],
  kneeR: [0.95, 0, 0],
  ankleR: [0.3, 0, 0],
};

// Axe Kick (Naeryo Chagi): High vertical raise then downward heel chop
const AXE_KICK_PEAK = {
  pelvisPos: [0, 0.92, 0],
  pelvisRot: [-0.24, -0.08, -0.04],
  spineLower: [-0.14, 0.04, 0.02],
  chest: [-0.16, 0.04, 0.04],
  neck: [0.16, 0.04, 0],
  head: [0.14, 0.04, 0],
  shoulderL: [-0.88, 0.16, 0.42],
  elbowL: [-1.32, 0, -0.25],
  wristL: [0, 0, 0],
  shoulderR: [-0.72, -0.2, -0.38],
  elbowR: [-1.45, 0, 0.25],
  wristR: [0, 0, 0],
  // Supporting left leg vertical despite backward pelvis lean
  hipL: [0.22, 0.04, 0.04],
  kneeL: [0.08, 0, 0],
  ankleL: [-0.08, 0, 0],
  // Right leg lifted high overhead (~1.75m+) straight toward opponent
  hipR: [-2.08, 0.0, 0.1],
  kneeR: [0.06, 0, 0],
  ankleR: [-0.3, 0, 0],
};

const AXE_KICK_CHOP = {
  ...AXE_KICK_PEAK,
  pelvisRot: [-0.06, -0.08, -0.04],
  spineLower: [0.04, 0.04, 0.02],
  chest: [0.06, 0.04, 0.04],
  neck: [0.02, 0.04, 0],
  head: [0.02, 0.04, 0],
  hipL: [0.06, 0.04, 0.06],
  kneeL: [0.1, 0, 0],
  ankleL: [-0.1, 0, 0],
  hipR: [-1.44, 0.0, 0.1],
  kneeR: [0.06, 0, 0],
  ankleR: [-0.4, 0, 0],
};

// Hook Kick (Huryeo Chagi): High extend slightly forward-side, then whip heel across face
const HOOK_KICK_EXTEND = {
  ...HIGH_KICK_SNAP,
  pelvisRot: [0.02, 1.44, -0.52],
  hipR: [-0.42, -0.24, -1.62],
  kneeR: [0.06, 0, 0],
  ankleR: [-0.32, 0, 0],
};

const HOOK_KICK_SWEEP = {
  ...HIGH_KICK_SNAP,
  pelvisRot: [0.02, 1.24, -0.48],
  hipR: [0.16, 0.42, -1.62],
  kneeR: [0.95, 0, 0],
  ankleR: [-0.36, 0, 0],
};

// Turning Back Kick (Dwi Chagi):
// 1. Turn over right shoulder & spot target while tucking right knee tight under body (no side sweep)
// 2. Piston-like linear heel thrust straight backward along z ≈ 0 with knee/toes pointing down
// 3. Fold knee straight back along centerline before unwinding to stance
const BACK_KICK_CHAMBER = {
  pelvisPos: [0, 0.9, 0],
  pelvisRot: [-0.2, -3.28, -0.04],
  spineLower: [-0.08, -0.22, 0],
  chest: [-0.08, -0.28, 0],
  neck: [0.12, -0.56, 0],
  head: [0.1, -0.6, 0],
  shoulderL: [-0.75, 0.14, 0.34],
  elbowL: [-1.62, 0, -0.28],
  wristL: [0, 0, 0],
  shoulderR: [-0.72, -0.14, -0.34],
  elbowR: [-1.65, 0, 0.28],
  wristR: [0, 0, 0],
  // Supporting left leg pivoted 180deg, planted straight under pelvis
  hipL: [-0.24, 0.04, 0.06],
  kneeL: [0.18, 0, 0],
  ankleL: [-0.14, 0, 0],
  // Right knee tucked tightly under torso (shin tucked, toes down)
  hipR: [-0.28, 0.0, -0.04],
  kneeR: [2.05, 0, 0],
  ankleR: [-0.36, 0, 0],
};

const BACK_KICK_THRUST = {
  pelvisPos: [0, 0.89, 0],
  pelvisRot: [-0.34, -3.38, -0.04],
  spineLower: [-0.1, -0.26, 0],
  chest: [-0.1, -0.32, 0],
  neck: [0.16, -0.58, 0],
  head: [0.14, -0.62, 0],
  shoulderL: [-0.68, 0.12, 0.38],
  elbowL: [-1.58, 0, -0.28],
  wristL: [0, 0, 0],
  shoulderR: [-0.66, -0.12, -0.36],
  elbowR: [-1.6, 0, 0.28],
  wristR: [0, 0, 0],
  // Supporting left leg planted straight down on mat
  hipL: [-0.38, 0.04, 0.06],
  kneeL: [0.12, 0, 0],
  ankleL: [-0.12, 0, 0],
  // Linear piston thrust straight back along centerline (heel drives hogu, toes point down)
  hipR: [1.52, -0.06, -0.04],
  kneeR: [0.05, 0, 0],
  ankleR: [-0.42, 0, 0],
};

// Tornado 360 Kick intermediate airborne gather (-0.56 -> -4.96 ≡ +1.32 -> -6.84 ≡ -0.56)
const TORNADO_GATHER = {
  pelvisPos: [0, 0.96, 0],
  pelvisRot: [0.04, -3.2, 0],
  spineLower: [0.04, -0.15, 0],
  chest: [0.04, -0.2, 0],
  neck: [0, -0.28, 0],
  head: [0, -0.28, 0],
  shoulderL: [-1.05, 0.35, 0.35],
  elbowL: [-1.65, 0, -0.3],
  wristL: [0, 0, 0],
  shoulderR: [-1.05, -0.35, -0.35],
  elbowR: [-1.65, 0, 0.3],
  wristR: [0, 0, 0],
  hipL: [-1.18, 0.12, 0.16],
  kneeL: [1.75, 0, 0],
  ankleL: [0.4, 0, 0],
  hipR: [-0.55, -0.1, -0.2],
  kneeR: [1.35, 0, 0],
  ankleR: [0.4, 0, 0],
};

function withPelvisYOffset(pose, yAngle) {
  return {
    ...pose,
    pelvisRot: [pose.pelvisRot[0], yAngle, pose.pelvisRot[2]],
  };
}

function computeAttackPoseData(attackId, attackElapsed, timings) {
  let phase = 'startup';
  let p = 0;
  if (attackElapsed < timings.startup) {
    phase = 'startup';
    p = attackElapsed / Math.max(0.01, timings.startup);
  } else if (attackElapsed < timings.startup + timings.active) {
    phase = 'active';
    p = (attackElapsed - timings.startup) / Math.max(0.01, timings.active);
  } else {
    phase = 'recovery';
    p = Math.min(1, (attackElapsed - timings.startup - timings.active) / Math.max(0.01, timings.recovery));
  }
  const e = 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);

  if (attackId === 'punch') {
    const t = phase === 'startup' ? e * 0.45 : phase === 'active' ? 0.45 + e * 0.55 : 1 - e;
    return blendPoses(FIGHTING_STANCE, PUNCH_EXTEND, t);
  }

  if (attackId === 'cut_kick') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, CUT_KICK_CHAMBER, e);
    if (phase === 'active') return blendPoses(CUT_KICK_CHAMBER, CUT_KICK_THRUST, Math.min(1, p * 2.2));
    return blendPoses(CUT_KICK_THRUST, FIGHTING_STANCE, e);
  }

  if (attackId === 'roundhouse') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, ROUNDHOUSE_CHAMBER, e);
    if (phase === 'active') return blendPoses(ROUNDHOUSE_CHAMBER, ROUNDHOUSE_SNAP, Math.min(1, p * 2.0));
    return blendPoses(ROUNDHOUSE_SNAP, FIGHTING_STANCE, e);
  }

  if (attackId === 'double_roundhouse') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, ROUNDHOUSE_CHAMBER, e);
    if (phase === 'active') {
      if (p < 0.35) {
        return blendPoses(ROUNDHOUSE_CHAMBER, DOUBLE_KICK_1, Math.min(1, (p / 0.35) * 1.6));
      }
      if (p < 0.62) {
        return blendPoses(DOUBLE_KICK_1, DOUBLE_KICK_MID_SWITCH, (p - 0.35) / 0.27);
      }
      return blendPoses(DOUBLE_KICK_MID_SWITCH, DOUBLE_KICK_2, Math.min(1, ((p - 0.62) / 0.38) * 1.8));
    }
    return blendPoses(DOUBLE_KICK_2, FIGHTING_STANCE, e);
  }

  if (attackId === 'high_kick') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, HIGH_KICK_CHAMBER, e);
    if (phase === 'active') return blendPoses(HIGH_KICK_CHAMBER, HIGH_KICK_SNAP, Math.min(1, p * 2.0));
    return blendPoses(HIGH_KICK_SNAP, FIGHTING_STANCE, e);
  }

  if (attackId === 'axe_kick') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, AXE_KICK_PEAK, e);
    if (phase === 'active') return blendPoses(AXE_KICK_PEAK, AXE_KICK_CHOP, Math.min(1, p * 2.0));
    return blendPoses(AXE_KICK_CHOP, FIGHTING_STANCE, e);
  }

  if (attackId === 'hook_kick') {
    if (phase === 'startup') return blendPoses(FIGHTING_STANCE, HOOK_KICK_EXTEND, e);
    if (phase === 'active') return blendPoses(HOOK_KICK_EXTEND, HOOK_KICK_SWEEP, Math.min(1, p * 1.9));
    return blendPoses(HOOK_KICK_SWEEP, FIGHTING_STANCE, e);
  }

  if (attackId === 'back_kick') {
    if (phase === 'startup') {
      // Complete 180deg pivot + knee tuck before thrusting
      return blendPoses(FIGHTING_STANCE, BACK_KICK_CHAMBER, Math.min(1, p * 1.25));
    }
    if (phase === 'active') {
      if (p < 0.72) {
        return blendPoses(BACK_KICK_CHAMBER, BACK_KICK_THRUST, Math.min(1, (p / 0.72) * 1.35));
      }
      return BACK_KICK_THRUST;
    }
    // Fold knee straight back along centerline (0..0.38), then unwind hips cleanly to stance (0.38..1.0)
    if (p < 0.38) {
      return blendPoses(BACK_KICK_THRUST, BACK_KICK_CHAMBER, Math.min(1, p / 0.38));
    }
    const unwind = 1 - Math.pow(1 - Math.min(1, (p - 0.38) / 0.62), 2);
    return blendPoses(BACK_KICK_CHAMBER, FIGHTING_STANCE, unwind);
  }

  if (attackId === 'tornado_body' || attackId === 'spin_head') {
    const isHead = attackId === 'spin_head';
    const targetSnap = withPelvisYOffset(
      isHead ? HIGH_KICK_SNAP : ROUNDHOUSE_SNAP,
      FIGHTING_STANCE.pelvisRot[1] - Math.PI * 2 + 1.88
    ); // -4.96 rad ≡ +1.32 rad
    const endStance = withPelvisYOffset(FIGHTING_STANCE, FIGHTING_STANCE.pelvisRot[1] - Math.PI * 2);

    if (phase === 'startup') {
      return blendPoses(FIGHTING_STANCE, TORNADO_GATHER, e);
    }
    if (phase === 'active') {
      return blendPoses(TORNADO_GATHER, targetSnap, Math.min(1, p * 1.65));
    }
    return blendPoses(targetSnap, endStance, e);
  }

  return FIGHTING_STANCE;
}

const _tmpVec = new THREE.Vector3();
const _tmpBoxPts = [
  new THREE.Vector3(0, -0.09, -0.05),
  new THREE.Vector3(0, -0.09, 0.16),
];

function applyBoneRotations(rig, pose) {
  const { bones } = rig;
  bones.pelvis.position.set(...pose.pelvisPos);
  bones.pelvis.rotation.set(...pose.pelvisRot);
  bones.spineLower.rotation.set(...pose.spineLower);
  bones.chest.rotation.set(...pose.chest);
  bones.neck.rotation.set(...pose.neck);
  bones.head.rotation.set(...pose.head);

  bones.armL.shoulder.rotation.set(...pose.shoulderL);
  bones.armL.elbow.rotation.set(...pose.elbowL);
  bones.armL.wrist.rotation.set(...pose.wristL);

  bones.armR.shoulder.rotation.set(...pose.shoulderR);
  bones.armR.elbow.rotation.set(...pose.elbowR);
  bones.armR.wrist.rotation.set(...pose.wristR);

  bones.legL.hip.rotation.set(...pose.hipL);
  bones.legL.knee.rotation.set(...pose.kneeL);
  bones.legL.ankle.rotation.set(...pose.ankleL);

  bones.legR.hip.rotation.set(...pose.hipR);
  bones.legR.knee.rotation.set(...pose.kneeR);
  bones.legR.ankle.rotation.set(...pose.ankleR);
}

/**
 * Computes exact lowest foot Y in root-local coordinates and snaps pelvis.position.y
 * so the planted foot rests cleanly on the mat (y = 0) without floating or sinking.
 */
function snapPlantedFootToMat(rig, isAirborne, isKnockdown) {
  if (isAirborne || isKnockdown) return;
  const savedPos = rig.root.position.clone();
  const savedRot = rig.root.rotation.clone();
  const savedScale = rig.root.scale.clone();

  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.root.scale.set(1, 1, 1);
  rig.root.updateMatrixWorld(true);

  let minFootY = Infinity;
  for (const foot of [rig.bones.legL.foot, rig.bones.legR.foot]) {
    for (const pt of _tmpBoxPts) {
      _tmpVec.copy(pt).applyMatrix4(foot.matrixWorld);
      if (_tmpVec.y < minFootY) minFootY = _tmpVec.y;
    }
  }

  if (Number.isFinite(minFootY)) {
    rig.bones.pelvis.position.y -= minFootY;
  }

  rig.root.position.copy(savedPos);
  rig.root.rotation.copy(savedRot);
  rig.root.scale.copy(savedScale);
}

export function applyArenaFighterPose(rig, beltTails, fighter, getEffectiveTimingsFn, techniquesMap) {
  let pose = FIGHTING_STANCE;
  let isAirborne = false;
  let isKnockdown = false;

  if (fighter.state === 'knockdown') {
    pose = KNOCKDOWN_POSE;
    isKnockdown = true;
  } else if (fighter.state === 'hitstun') {
    pose = HITSTUN_POSE;
  } else if (fighter.state === 'guard') {
    pose = GUARD_POSE;
  } else if (fighter.state === 'lean_back') {
    const prog = Math.max(0, Math.min(1, 1 - (fighter.stateTimer || 0) / 0.26));
    const amt =
      prog < 0.25
        ? THREE.MathUtils.smoothstep(prog, 0, 0.25)
        : prog < 0.7
          ? 1
          : 1 - THREE.MathUtils.smoothstep(prog, 0.7, 1.0);
    pose = blendPoses(FIGHTING_STANCE, LEAN_BACK_POSE, amt);
  } else if (fighter.state === 'feint') {
    pose = FEINT_POSE;
  } else if (fighter.state === 'switch') {
    isAirborne = true;
    const swProg = Math.max(0, Math.min(1, 1 - fighter.stateTimer / 0.16));
    const midHop = {
      ...FIGHTING_STANCE,
      pelvisPos: [0, 0.94, 0],
      pelvisRot: [0.02, 0, 0],
      hipL: [-0.24, 0.05, 0.12],
      kneeL: [0.5, 0, 0],
      hipR: [-0.24, -0.05, -0.12],
      kneeR: [0.5, 0, 0],
    };
    if (swProg < 0.5) {
      pose = blendPoses(mirrorPose(FIGHTING_STANCE), midHop, swProg * 2);
    } else {
      pose = blendPoses(midHop, FIGHTING_STANCE, (swProg - 0.5) * 2);
    }
  } else if (fighter.state === 'attack' && fighter.attackId && techniquesMap[fighter.attackId]) {
    const tech = techniquesMap[fighter.attackId];
    const timings = getEffectiveTimingsFn(fighter, tech);
    pose = computeAttackPoseData(fighter.attackId, fighter.attackElapsed, timings);
    isAirborne =
      tech.id === 'double_roundhouse' || tech.id === 'tornado_body' || tech.id === 'spin_head';
  } else if (fighter.state === 'move') {
    const stride = Math.sin(fighter.bouncePhase * 1.4) * 0.22;
    const bounce = Math.abs(Math.cos(fighter.bouncePhase * 1.4)) * 0.022;
    pose = {
      ...FIGHTING_STANCE,
      pelvisPos: [0, FIGHTING_STANCE.pelvisPos[1] + bounce, 0],
      hipL: [FIGHTING_STANCE.hipL[0] - stride, FIGHTING_STANCE.hipL[1], FIGHTING_STANCE.hipL[2]],
      hipR: [FIGHTING_STANCE.hipR[0] + stride, FIGHTING_STANCE.hipR[1], FIGHTING_STANCE.hipR[2]],
      shoulderL: [
        FIGHTING_STANCE.shoulderL[0] + stride * 0.3,
        FIGHTING_STANCE.shoulderL[1],
        FIGHTING_STANCE.shoulderL[2],
      ],
      shoulderR: [
        FIGHTING_STANCE.shoulderR[0] - stride * 0.3,
        FIGHTING_STANCE.shoulderR[1],
        FIGHTING_STANCE.shoulderR[2],
      ],
    };
  } else {
    const bounce = Math.sin(fighter.bouncePhase) * 0.018;
    const breath = Math.sin(fighter.bouncePhase * 0.7) * 0.035;
    pose = {
      ...FIGHTING_STANCE,
      pelvisPos: [0, FIGHTING_STANCE.pelvisPos[1] + bounce, 0],
      shoulderL: [FIGHTING_STANCE.shoulderL[0] + breath, FIGHTING_STANCE.shoulderL[1], FIGHTING_STANCE.shoulderL[2]],
      shoulderR: [FIGHTING_STANCE.shoulderR[0] - breath, FIGHTING_STANCE.shoulderR[1], FIGHTING_STANCE.shoulderR[2]],
    };
  }

  const finalPose = fighter.leadLeg === 'right' ? mirrorPose(pose) : pose;
  applyBoneRotations(rig, finalPose);

  // Keep standing/moving/guard head subtly angled toward the camera so the white face remains clearly visible across the arena
  const turnHeadToCamera =
    fighter.state === 'idle' ||
    fighter.state === 'ready' ||
    fighter.state === 'move' ||
    fighter.state === 'guard' ||
    fighter.state === 'lean_back' ||
    fighter.state === 'feint';
  if (turnHeadToCamera) {
    const camSideSign = fighter.facing >= 0 ? -1 : 1;
    rig.bones.neck.rotation.y += camSideSign * 0.08;
    rig.bones.head.rotation.y += camSideSign * 0.16;
  }

  snapPlantedFootToMat(rig, isAirborne, isKnockdown);

  if (beltTails?.beltTailL && beltTails?.beltTailR) {
    const sway = Math.sin(fighter.bouncePhase * 0.9) * 0.08;
    const velLag = THREE.MathUtils.clamp((fighter.vx || 0) * fighter.facing * 0.08, -0.35, 0.35);
    const kickLift = Math.max(0, -finalPose.hipR[0] - 0.4, -finalPose.hipL[0] - 0.4) * 0.22;
    beltTails.beltTailL.rotation.x = -0.24 - kickLift + sway * 0.7 - velLag;
    beltTails.beltTailR.rotation.x = -0.24 - kickLift * 1.15 - sway * 0.7 - velLag;
  }
}

export const HERO_GEAR_MODES = [
  { id: 'full', label: '全套比賽護具' },
  { id: 'noHeadgear', label: '露機械頭（無護頭）' },
  { id: 'dobok', label: '純道服＋段位帶' },
  { id: 'base', label: '3D 戰鬥人形本體' },
];

export function getGearVisibilityForMode(gearMode = 'full') {
  switch (gearMode) {
    case 'base':
      return { dobok: false, headgear: false, hogu: false, forearmGuards: false, gloves: false, shinGuards: false, instepGuards: false };
    case 'dobok':
      return { dobok: true, headgear: false, hogu: false, forearmGuards: false, gloves: false, shinGuards: false, instepGuards: false };
    case 'noHeadgear':
      return { dobok: true, headgear: false, hogu: true, forearmGuards: true, gloves: true, shinGuards: true, instepGuards: true };
    case 'full':
    default:
      return { dobok: true, headgear: true, hogu: true, forearmGuards: true, gloves: true, shinGuards: true, instepGuards: true };
  }
}

export function applyShowcasePose(rig, beltTails, poseId, time) {
  let pose = FIGHTING_STANCE;
  if (poseId === 'roundhouse') {
    const c = (time * 0.7) % 1;
    if (c < 0.25) pose = blendPoses(FIGHTING_STANCE, ROUNDHOUSE_CHAMBER, THREE.MathUtils.smoothstep(c, 0, 0.25));
    else if (c < 0.52) pose = blendPoses(ROUNDHOUSE_CHAMBER, ROUNDHOUSE_SNAP, THREE.MathUtils.smoothstep(c, 0.25, 0.52));
    else if (c < 0.74) pose = blendPoses(ROUNDHOUSE_SNAP, ROUNDHOUSE_CHAMBER, THREE.MathUtils.smoothstep(c, 0.52, 0.74));
    else pose = blendPoses(ROUNDHOUSE_CHAMBER, FIGHTING_STANCE, THREE.MathUtils.smoothstep(c, 0.74, 1.0));
  } else if (poseId === 'cut_kick') {
    const c = (time * 0.65) % 1;
    if (c < 0.26) pose = blendPoses(FIGHTING_STANCE, CUT_KICK_CHAMBER, THREE.MathUtils.smoothstep(c, 0, 0.26));
    else if (c < 0.54) pose = blendPoses(CUT_KICK_CHAMBER, CUT_KICK_THRUST, THREE.MathUtils.smoothstep(c, 0.26, 0.54));
    else if (c < 0.76) pose = blendPoses(CUT_KICK_THRUST, CUT_KICK_CHAMBER, THREE.MathUtils.smoothstep(c, 0.54, 0.76));
    else pose = blendPoses(CUT_KICK_CHAMBER, FIGHTING_STANCE, THREE.MathUtils.smoothstep(c, 0.76, 1.0));
  } else if (poseId === 'axe_kick') {
    const c = (time * 0.6) % 1;
    if (c < 0.45) pose = blendPoses(FIGHTING_STANCE, AXE_KICK_PEAK, THREE.MathUtils.smoothstep(c, 0, 0.45));
    else if (c < 0.7) pose = blendPoses(AXE_KICK_PEAK, AXE_KICK_CHOP, THREE.MathUtils.smoothstep(c, 0.45, 0.7));
    else pose = blendPoses(AXE_KICK_CHOP, FIGHTING_STANCE, THREE.MathUtils.smoothstep(c, 0.7, 1.0));
  } else {
    const breath = Math.sin(time * 4.8) * 0.035;
    const bounce = Math.sin(time * 5.2) * 0.015;
    pose = {
      ...FIGHTING_STANCE,
      pelvisPos: [0, FIGHTING_STANCE.pelvisPos[1] + bounce, 0],
      shoulderL: [FIGHTING_STANCE.shoulderL[0] + breath, FIGHTING_STANCE.shoulderL[1], FIGHTING_STANCE.shoulderL[2]],
      shoulderR: [FIGHTING_STANCE.shoulderR[0] - breath, FIGHTING_STANCE.shoulderR[1], FIGHTING_STANCE.shoulderR[2]],
    };
  }

  applyBoneRotations(rig, pose);
  snapPlantedFootToMat(rig, false, false);

  if (beltTails?.beltTailL && beltTails?.beltTailR) {
    const sway = Math.sin(time * 4.6) * 0.08;
    const kickLift = Math.max(0, -pose.hipR[0] - 0.4, -pose.hipL[0] - 0.4) * 0.22;
    beltTails.beltTailL.rotation.x = -0.24 - kickLift + sway * 0.7;
    beltTails.beltTailR.rotation.x = -0.24 - kickLift * 1.15 - sway * 0.7;
  }
}

const REFEREE_WATCH_POSE = {
  ...ZERO_POSE,
  pelvisPos: [0, 0.94, 0],
  pelvisRot: [0.02, 0, 0],
  spineLower: [0.02, 0, 0],
  chest: [0.02, 0, 0],
  shoulderL: [-0.22, 0.06, 0.22],
  elbowL: [-0.62, 0, -0.18],
  shoulderR: [-0.22, -0.06, -0.22],
  elbowR: [-0.62, 0, 0.18],
  hipL: [-0.04, 0.04, 0.11],
  kneeL: [0.1, 0, 0],
  ankleL: [-0.06, 0, 0],
  hipR: [-0.04, -0.04, -0.11],
  kneeR: [0.1, 0, 0],
  ankleR: [-0.06, 0, 0],
};

const REFEREE_BREAK_POSE = {
  ...REFEREE_WATCH_POSE,
  pelvisRot: [0.04, 0.08, 0],
  // Official WT Gal-yeo (Break!) flat knife-hand signal forward between fighters
  shoulderR: [-1.32, -0.06, -0.08],
  elbowR: [-0.12, 0, 0],
  shoulderL: [-0.26, 0.06, 0.24],
  elbowL: [-0.85, 0, -0.18],
};

const REFEREE_INTRO_POSE = {
  ...REFEREE_WATCH_POSE,
  shoulderL: [-0.1, 0, 0.18],
  elbowL: [-0.3, 0, -0.08],
  shoulderR: [-0.82, -0.12, -0.22],
  elbowR: [-0.32, 0, 0.12],
};

/**
 * Animates the 3D WT Referee based on match phase, action focus (midX), and round/match winner.
 */
export function applyRefereePose(rig, phase, { midX = 0, winner = null, time = 0 } = {}) {
  let pose = REFEREE_WATCH_POSE;
  const lookYaw = THREE.MathUtils.clamp(midX * 0.24, -0.42, 0.42);
  const breath = Math.sin(time * 2.6) * 0.015;

  if (phase === 'INTRO') {
    pose = {
      ...REFEREE_INTRO_POSE,
      shoulderR: [REFEREE_INTRO_POSE.shoulderR[0] + breath, REFEREE_INTRO_POSE.shoulderR[1], REFEREE_INTRO_POSE.shoulderR[2]],
    };
  } else if (phase === 'BREAK') {
    pose = REFEREE_BREAK_POSE;
  } else if ((phase === 'ROUND_END' || phase === 'MATCH_END') && winner) {
    // Raise winning side's arm (facing camera: -X is Blue on left, +X is Red on right)
    pose = {
      ...REFEREE_WATCH_POSE,
      head: [0, winner === 'blue' ? -0.2 : 0.2, 0],
      neck: [0, winner === 'blue' ? -0.14 : 0.14, 0],
      ...(winner === 'blue'
        ? { shoulderR: [-2.35, 0.05, -0.32], elbowR: [-0.18, 0, 0] }
        : { shoulderL: [-2.35, -0.05, 0.32], elbowL: [-0.18, 0, 0] }),
    };
  } else {
    pose = {
      ...REFEREE_WATCH_POSE,
      neck: [0, lookYaw * 0.45, 0],
      head: [0.02, lookYaw * 0.55, 0],
      shoulderL: [REFEREE_WATCH_POSE.shoulderL[0] + breath, REFEREE_WATCH_POSE.shoulderL[1], REFEREE_WATCH_POSE.shoulderL[2]],
      shoulderR: [REFEREE_WATCH_POSE.shoulderR[0] + breath, REFEREE_WATCH_POSE.shoulderR[1], REFEREE_WATCH_POSE.shoulderR[2]],
    };
  }

  applyBoneRotations(rig, pose);
  snapPlantedFootToMat(rig, false, false);
}
