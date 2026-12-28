import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as cloneSkinned } from './SkeletonUtils.js';

export const HERO_CHARACTER_MODELS = [
  {
    id: 'classic',
    label: '白金奧運選手',
    subtitle: '白金裝甲機體＋跆拳道服與電子護具',
    glbUrl: '',
  },
  {
    id: 'black_gold',
    label: '黑金特戰格鬥手',
    subtitle: '黑金特戰機體＋戰術頭盔與近戰護具',
    glbUrl: './黑金特戰_近身格鬥手.glb',
  },
];

export function isValidCharacterId(id) {
  return HERO_CHARACTER_MODELS.some((m) => m.id === id);
}

export function getCharacterModelSpec(characterId = 'classic') {
  return HERO_CHARACTER_MODELS.find((m) => m.id === characterId) || HERO_CHARACTER_MODELS[0];
}

const templateCache = new Map(); // characterId -> THREE.Group
const loadingPromises = new Map(); // characterId -> Promise<THREE.Group | null>

/**
 * Asynchronously loads and caches a GLB character template once in the browser.
 * Safe to call repeatedly per frame; only triggers one network fetch per model.
 */
export function ensureCharacterGlbLoaded(characterId) {
  const spec = getCharacterModelSpec(characterId);
  if (!spec.glbUrl) return Promise.resolve(null);
  if (templateCache.has(spec.id)) return Promise.resolve(templateCache.get(spec.id));
  if (loadingPromises.has(spec.id)) return loadingPromises.get(spec.id);

  const loader = new GLTFLoader();
  const promise = loader
    .loadAsync(encodeURI(spec.glbUrl))
    .then((gltf) => {
      const sceneRoot = gltf.scene || gltf.scenes?.[0] || null;
      if (sceneRoot) {
        templateCache.set(spec.id, sceneRoot);
      }
      return sceneRoot;
    })
    .catch((err) => {
      console.warn(`Failed to load GLB fighter (${spec.glbUrl}):`, err);
      return null;
    });

  loadingPromises.set(spec.id, promise);
  return promise;
}

export function getCachedCharacterTemplate(characterId) {
  return templateCache.get(characterId) || null;
}

/**
 * Wraps a loaded GLB scene matching the CombatHumanoid bone hierarchy into the
 * same `{ root, rig, equipment, palette, setHitFlash, setMirrorTint }` contract used by hero3dRenderer.
 */
export function instantiateGlbFighterEntry(scene, team, templateRoot) {
  const root = cloneSkinned(templateRoot);
  root.name = `GlbFighter_${team}`;
  root.visible = false;

  // Clone materials per fighter instance so belt color, hit flash, and mirror highlights remain independent
  const clonedMaterials = new Map();
  let beltPrimaryMat = null;
  let beltGoldMat = null;
  let sensorGlowMat = null;
  const flashTargets = [];
  const accentMaterials = [];

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const remapMat = (srcMat) => {
      if (!srcMat) return srcMat;
      if (clonedMaterials.has(srcMat)) return clonedMaterials.get(srcMat);

      const mat = srcMat.clone();
      clonedMaterials.set(srcMat, mat);

      if (mat.name === 'BeltFabricPrimary') {
        beltPrimaryMat = mat;
      } else if (mat.name === 'BeltDanGold') {
        beltGoldMat = mat;
      } else if (mat.name === 'ElectronicSensorGlow') {
        sensorGlowMat = mat;
      }

      if (mat.name === 'GearTeamPrimary' || mat.name === 'GearTeamAccent') {
        accentMaterials.push({
          mat,
          baseColor: mat.color ? mat.color.clone() : new THREE.Color(0x111827),
        });
      }

      if (mat.emissive && mat.name !== 'ElectronicSensorGlow') {
        flashTargets.push({
          mat,
          baseEmissive: mat.emissive.clone(),
          baseIntensity: mat.emissiveIntensity || 0,
        });
      }
      return mat;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(remapMat);
    } else if (obj.material) {
      obj.material = remapMat(obj.material);
    }
  });

  const find = (name) => root.getObjectByName(name) || null;
  const rig = {
    root,
    bones: {
      pelvis: find('Bone_Pelvis'),
      spineLower: find('Bone_SpineLower'),
      chest: find('Bone_Chest'),
      neck: find('Bone_Neck'),
      head: find('Bone_Head'),
      armL: {
        shoulder: find('Bone_Shoulder_L'),
        upperArm: find('Bone_UpperArm_L'),
        elbow: find('Bone_Elbow_L'),
        forearm: find('Bone_Forearm_L'),
        wrist: find('Bone_Wrist_L'),
        hand: find('Bone_Hand_L'),
      },
      armR: {
        shoulder: find('Bone_Shoulder_R'),
        upperArm: find('Bone_UpperArm_R'),
        elbow: find('Bone_Elbow_R'),
        forearm: find('Bone_Forearm_R'),
        wrist: find('Bone_Wrist_R'),
        hand: find('Bone_Hand_R'),
      },
      legL: {
        hip: find('Bone_Hip_L'),
        thigh: find('Bone_Thigh_L'),
        knee: find('Bone_Knee_L'),
        shin: find('Bone_Shin_L'),
        ankle: find('Bone_Ankle_L'),
        foot: find('Bone_Foot_L'),
      },
      legR: {
        hip: find('Bone_Hip_R'),
        thigh: find('Bone_Thigh_R'),
        knee: find('Bone_Knee_R'),
        shin: find('Bone_Shin_R'),
        ankle: find('Bone_Ankle_R'),
        foot: find('Bone_Foot_R'),
      },
    },
  };

  const hasAllCoreBones =
    rig.bones.pelvis &&
    rig.bones.spineLower &&
    rig.bones.chest &&
    rig.bones.neck &&
    rig.bones.head &&
    rig.bones.armL.shoulder &&
    rig.bones.armR.shoulder &&
    rig.bones.legL.hip &&
    rig.bones.legL.foot &&
    rig.bones.legR.hip &&
    rig.bones.legR.foot;

  if (!hasAllCoreBones) {
    console.warn('GLB fighter is missing required skeleton bones, falling back to procedural rig.');
    return null;
  }

  const byNames = (names) => names.map((n) => find(n)).filter(Boolean);
  const equipment = {
    beltTailL: find('BeltTail_L'),
    beltTailR: find('BeltTail_R'),
    layers: {
      dobok: byNames([
        'Dobok_JacketChest',
        'Dobok_JacketSkirt',
        'Dobok_Belt',
        'Dobok_UpperSleeve_L',
        'Dobok_LowerSleeve_L',
        'Dobok_UpperSleeve_R',
        'Dobok_LowerSleeve_R',
        'Dobok_ThighPant_L',
        'Dobok_ShinPant_L',
        'Dobok_ThighPant_R',
        'Dobok_ShinPant_R',
        'Back_cape_scarf',
      ]),
      headgear: byNames(['Gear_TacticalHelmet']),
      hogu: [],
      forearmGuards: byNames(['MmaForearmWrap_L', 'MmaForearmWrap_R']),
      gloves: byNames(['Gear_MmaGlove_L', 'Gear_MmaGlove_R']),
      shinGuards: byNames(['Gear_ShinGuard_L', 'Gear_ShinGuard_R']),
      instepGuards: [],
    },
  };

  const fallbackBelt = new THREE.MeshStandardMaterial({ color: 0x111318 });
  const fallbackDan = new THREE.MeshStandardMaterial({ color: 0xe3b948 });
  const palette = {
    blackBelt: beltPrimaryMat || fallbackBelt,
    beltGoldStripe: beltGoldMat || fallbackDan,
  };

  const baseSensorColor = sensorGlowMat?.color ? sensorGlowMat.color.clone() : null;
  const baseSensorEmissive = sensorGlowMat?.emissive ? sensorGlowMat.emissive.clone() : null;

  function setHitFlash(intensity) {
    const flash = Math.max(0, Math.min(1, intensity || 0));
    const active = flash > 0.08;
    for (const item of flashTargets) {
      if (active) {
        item.mat.emissive.setHex(0xfbbf24);
        item.mat.emissiveIntensity = flash * 0.72;
      } else {
        item.mat.emissive.copy(item.baseEmissive);
        item.mat.emissiveIntensity = item.baseIntensity;
      }
    }
  }

  // In a mirror match where both sides pick Black-Gold, tint Red's visor/accents crimson-gold for clarity
  function setMirrorCrimsonTint(enabled) {
    if (sensorGlowMat && baseSensorColor && baseSensorEmissive) {
      if (enabled) {
        sensorGlowMat.color.setHex(0xff7b7b);
        sensorGlowMat.emissive.setHex(0xff2d3d);
      } else {
        sensorGlowMat.color.copy(baseSensorColor);
        sensorGlowMat.emissive.copy(baseSensorEmissive);
      }
    }
    for (const item of accentMaterials) {
      if (enabled) {
        item.mat.color.copy(item.baseColor).lerp(new THREE.Color(0x991b1b), 0.42);
      } else {
        item.mat.color.copy(item.baseColor);
      }
    }
  }

  scene.add(root);
  return { palette, rig, equipment, setHitFlash, setMirrorCrimsonTint };
}
