import * as THREE from './three.module.js';
import { RoomEnvironment } from './RoomEnvironment.js';
import { createPalette, setTeamColor, setBeltRankStyle, setHitFlash } from './materials.js';
import { buildCombatHumanoid } from './humanoidRig.js';
import { attachTaekwondoEquipment } from './taekwondoGear.js';
import { createRefereeMaterials, attachRefereeUniform } from './refereeGear.js';
import {
  applyArenaFighterPose,
  applyShowcasePose,
  applyRefereePose,
  getGearVisibilityForMode,
} from './arenaPoses.js';
import {
  ensureCharacterGlbLoaded,
  getCachedCharacterTemplate,
  instantiateGlbFighterEntry,
} from './customGlbFighter.js';
import { TECHNIQUES, getEffectiveAttackTimings } from './fighterState.js';

let ctxState = null;
let initFailed = false;

function buildFighter3DEntry(scene, team) {
  const palette = createPalette(team);
  setTeamColor(palette, team);
  const rig = buildCombatHumanoid(palette);
  const equipment = attachTaekwondoEquipment(rig, palette);
  scene.add(rig.root);
  return { palette, rig, equipment };
}

function buildReferee3DEntry(scene) {
  const palette = createPalette('blue');
  const refMats = createRefereeMaterials();
  const rig = buildCombatHumanoid(palette);
  attachRefereeUniform(rig, palette, refMats);
  scene.add(rig.root);
  return { palette, refMats, rig };
}

function initSharedWebGL(width, height) {
  if (initFailed) return null;
  if (ctxState) return ctxState;

  try {
    const glCanvas = document.createElement('canvas');
    glCanvas.width = width;
    glCanvas.height = height;

    const renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      premultipliedAlpha: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();

    // Subtle studio/dojang IBL so gold emblem & glossy white cyber shell pop
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.78;
      pmrem.dispose();
    } catch {
      // Fallback safely without PMREM if environment generation is unsupported
    }

    // Symmetric 3-point sunlit dojang lighting so both Blue & Red fighters get balanced face shading
    const hemiLight = new THREE.HemisphereLight(0xf8fbff, 0x2563eb, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff9f0, 1.8);
    keyLight.position.set(0, 4.6, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.15);
    rimLight.position.set(0, 2.8, -3.2);
    scene.add(rimLight);

    const fillLeft = new THREE.DirectionalLight(0xffebd6, 0.52);
    fillLeft.position.set(-3.2, 1.8, 2.4);
    scene.add(fillLeft);

    const fillRight = new THREE.DirectionalLight(0xffebd6, 0.52);
    fillRight.position.set(3.2, 1.8, 2.4);
    scene.add(fillRight);

    const fighters3d = {
      blue: buildFighter3DEntry(scene, 'blue'),
      red: buildFighter3DEntry(scene, 'red'),
    };
    const customFighters3d = {
      blue: new Map(),
      red: new Map(),
    };
    const referee3d = buildReferee3DEntry(scene);

    // Preload custom GLB fighter in background so switching characters or fighting them is instant
    ensureCharacterGlbLoaded('black_gold');

    const arenaCam = new THREE.PerspectiveCamera(30, width / height, 0.1, 30);
    const showcaseCam = new THREE.PerspectiveCamera(34, 1, 0.1, 30);

    ctxState = {
      glCanvas,
      renderer,
      scene,
      fighters3d,
      customFighters3d,
      referee3d,
      arenaCam,
      showcaseCam,
      calibratedW: 0,
      calibratedH: 0,
      arenaTargetY: 1.06,
      pxPerUnitAtFloor: 135,
      measuredHeightPx: 244,
    };

    calibrateArenaCamera(ctxState, width, height);
    return ctxState;
  } catch (err) {
    console.warn('WebGL 3D protagonist initialization failed, falling back to 2D:', err);
    initFailed = true;
    return null;
  }
}

function calibrateArenaCamera(state, width, height) {
  if (state.calibratedW === width && state.calibratedH === height) return;

  state.glCanvas.width = width;
  state.glCanvas.height = height;
  state.renderer.setSize(width, height, false);

  const cam = state.arenaCam;
  cam.aspect = width / height;
  cam.updateProjectionMatrix();

  const camY = 1.48;
  const camZ = 7.2;
  // Target NDC Y for floorY = 0.78 * h -> 1 - 2 * 0.78 = -0.56
  const desiredFloorNdc = -0.56;

  // Binary search targetY so world (0, 0, 0) projects cleanly to floorY
  let lo = 0.4;
  let hi = 1.8;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5;
    cam.position.set(0, camY, camZ);
    cam.lookAt(0, mid, 0);
    cam.updateMatrixWorld(true);
    const p = new THREE.Vector3(0, 0, 0).project(cam);
    if (p.y < desiredFloorNdc) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  state.arenaTargetY = (lo + hi) * 0.5;
  cam.position.set(0, camY, camZ);
  cam.lookAt(0, state.arenaTargetY, 0);
  cam.updateMatrixWorld(true);

  const p0 = new THREE.Vector3(0, 0, 0).project(cam);
  const p1 = new THREE.Vector3(1, 0, 0).project(cam);
  const pTop = new THREE.Vector3(0, 1.81, 0).project(cam);

  state.pxPerUnitAtFloor = Math.max(10, (p1.x - p0.x) * 0.5 * width);
  state.measuredHeightPx = Math.max(40, (pTop.y - p0.y) * 0.5 * height);
  state.calibratedW = width;
  state.calibratedH = height;
}

function applyEquipmentLayerVisibility(equipment, gearMode) {
  const vis = getGearVisibilityForMode(gearMode || 'full');
  for (const [key, show] of Object.entries(vis)) {
    const groups = equipment.layers[key] || [];
    for (const g of groups) {
      g.visible = show;
    }
  }
}

function hideAllActors(state) {
  state.fighters3d.blue.rig.root.visible = false;
  state.fighters3d.red.rig.root.visible = false;
  for (const side of ['blue', 'red']) {
    for (const entry of state.customFighters3d[side].values()) {
      entry.rig.root.visible = false;
    }
  }
  state.referee3d.rig.root.visible = false;
}

function resolveFighterEntry(state, side, characterId = 'classic') {
  if (!characterId || characterId === 'classic') {
    return state.fighters3d[side];
  }
  const existing = state.customFighters3d[side].get(characterId);
  if (existing) return existing;

  const template = getCachedCharacterTemplate(characterId);
  if (template) {
    const created = instantiateGlbFighterEntry(state.scene, side, template);
    if (created) {
      state.customFighters3d[side].set(characterId, created);
      return created;
    }
  } else {
    ensureCharacterGlbLoaded(characterId);
  }
  return state.fighters3d[side];
}

function applyEntryHitFlash(entry, intensity) {
  if (typeof entry.setHitFlash === 'function') {
    entry.setHitFlash(intensity);
  } else {
    setHitFlash(entry.palette, intensity);
  }
}

/**
 * Renders either fighter ('blue' protagonist or 'red' opponent) using the 3D Combat Humanoid
 * (or a loaded custom .glb humanoid character) onto the shared offscreen WebGL canvas.
 */
export function drawHero3DInArena(
  ctx,
  canvasWidth,
  canvasHeight,
  fighter,
  toScreenX,
  midX,
  airborneY,
  hitFlash,
  mirrorSameCharacter = false
) {
  const state = initSharedWebGL(canvasWidth, canvasHeight);
  if (!state) return false;

  calibrateArenaCamera(state, canvasWidth, canvasHeight);

  const { renderer, scene, arenaCam, pxPerUnitAtFloor, measuredHeightPx, arenaTargetY } = state;
  const side = fighter.side === 'red' ? 'red' : 'blue';
  const characterId = fighter.appearance?.characterId || 'classic';
  const entry = resolveFighterEntry(state, side, characterId);

  hideAllActors(state);
  entry.rig.root.visible = true;

  // Sync belt rank/custom belt color, mirror contrast, gear mode, and hit flash
  setBeltRankStyle(entry.palette, fighter.belt || '黑帶一段', fighter.appearance?.beltColor || '');
  if (typeof entry.setMirrorCrimsonTint === 'function') {
    entry.setMirrorCrimsonTint(side === 'red' && mirrorSameCharacter);
  }
  applyEntryHitFlash(entry, hitFlash);
  applyEquipmentLayerVisibility(entry.equipment, fighter.appearance?.gearMode || 'full');

  // Apply full articulated Taekwondo pose
  applyArenaFighterPose(entry.rig, entry.equipment, fighter, getEffectiveAttackTimings, TECHNIQUES);

  // Match arena fighter scale (~244px at 520px canvas height for heightScale = 1.0)
  const heightScale = fighter.appearance?.heightScale || 1.0;
  const targetPxHeight = 244 * (canvasHeight / 520) * heightScale;
  const modelScale = targetPxHeight / measuredHeightPx;

  // Align camera X pan with 2D renderer's midX * 28 pan, and place fighter at toScreenX(fighter.x)
  const panWorldX = (midX * 28) / pxPerUnitAtFloor;
  arenaCam.position.set(panWorldX, 1.48, 7.2);
  arenaCam.lookAt(panWorldX, arenaTargetY, 0);
  arenaCam.updateMatrixWorld(true);

  const worldX = (toScreenX(fighter.x) - canvasWidth * 0.5) / pxPerUnitAtFloor;
  const worldY = (-airborneY) / pxPerUnitAtFloor;

  entry.rig.root.position.set(worldX, worldY, 0);
  entry.rig.root.rotation.set(0, fighter.facing >= 0 ? Math.PI / 2 : -Math.PI / 2, 0);
  entry.rig.root.scale.setScalar(modelScale);

  renderer.render(scene, arenaCam);

  // Composite onto 2D canvas (undo 2D midX pan since arenaCam already includes it, while keeping screenShake!)
  ctx.save();
  ctx.drawImage(state.glCanvas, midX * 28, 0);
  ctx.restore();
  return true;
}

/**
 * Renders the 3D WT Referee in the background center of the mat, matching the Cybernetic Humanoid style.
 */
export function drawReferee3DInArena(ctx, canvasWidth, canvasHeight, toScreenX, midX, engine) {
  const state = initSharedWebGL(canvasWidth, canvasHeight);
  if (!state) return false;

  calibrateArenaCamera(state, canvasWidth, canvasHeight);

  const { renderer, scene, referee3d, arenaCam, pxPerUnitAtFloor, measuredHeightPx, arenaTargetY } = state;
  hideAllActors(state);
  referee3d.rig.root.visible = true;

  const winner =
    engine.phase === 'MATCH_END'
      ? engine.rules.winner
      : engine.phase === 'ROUND_END'
        ? engine.rules.roundHistory[engine.rules.roundHistory.length - 1]?.winner
        : null;

  applyRefereePose(referee3d.rig, engine.phase, {
    midX,
    winner,
    time: performance.now() * 0.001,
  });

  const targetPxHeight = 244 * (canvasHeight / 520);
  const modelScale = targetPxHeight / measuredHeightPx;

  const panWorldX = (midX * 28) / pxPerUnitAtFloor;
  arenaCam.position.set(panWorldX, 1.48, 7.2);
  arenaCam.lookAt(panWorldX, arenaTargetY, 0);
  arenaCam.updateMatrixWorld(true);

  const worldX = (toScreenX(0) - canvasWidth * 0.5) / pxPerUnitAtFloor;
  // Place referee slightly behind the fighting line on the perspective mat (z = -1.25 -> ~85% scale & higher horizon feet)
  referee3d.rig.root.position.set(worldX, 0.0, -1.25);
  referee3d.rig.root.rotation.set(0, 0, 0);
  referee3d.rig.root.scale.setScalar(modelScale * 0.96);

  renderer.render(scene, arenaCam);

  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.drawImage(state.glCanvas, midX * 28, 0);
  ctx.restore();
  return true;
}

/**
 * Renders an interactive 3D preview of the protagonist into a target 2D/preview canvas (Profile page).
 */
export function renderHero3DShowcase(
  targetCanvas,
  { characterId = 'classic', gearMode = 'full', poseId = 'fighting', belt = '藍帶 (4級)', beltColor = '', time = 0, yaw = -0.35 } = {}
) {
  if (!targetCanvas) return false;
  const w = targetCanvas.width || 320;
  const h = targetCanvas.height || 300;
  const state = initSharedWebGL(w, h);
  if (!state) return false;

  const { renderer, scene, showcaseCam } = state;
  const entry = resolveFighterEntry(state, 'blue', characterId);
  hideAllActors(state);
  entry.rig.root.visible = true;

  if (state.glCanvas.width !== w || state.glCanvas.height !== h) {
    state.glCanvas.width = w;
    state.glCanvas.height = h;
    renderer.setSize(w, h, false);
    state.calibratedW = 0;
    state.calibratedH = 0;
  }

  showcaseCam.aspect = w / h;
  showcaseCam.position.set(0, 1.24, 3.25);
  showcaseCam.lookAt(0, 0.94, 0);
  showcaseCam.updateProjectionMatrix();

  setBeltRankStyle(entry.palette, belt, beltColor);
  if (typeof entry.setMirrorCrimsonTint === 'function') {
    entry.setMirrorCrimsonTint(false);
  }
  applyEntryHitFlash(entry, 0);
  applyEquipmentLayerVisibility(entry.equipment, gearMode);
  applyShowcasePose(entry.rig, entry.equipment, poseId, time);

  entry.rig.root.position.set(0, 0, 0);
  entry.rig.root.rotation.set(0, yaw, 0);
  entry.rig.root.scale.setScalar(1.0);

  renderer.render(scene, showcaseCam);

  const ctx = targetCanvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(state.glCanvas, 0, 0, w, h);
  }
  return true;
}
