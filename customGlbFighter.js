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
  {
    id: 'yu_geshou',
    label: '余0手',
    subtitle: '三甲戰隊・光翼武士機體與飛翼組件',
    glbUrl: './余0手.glb',
  },
  {
    id: 'kong_weian',
    label: '孔0安',
    subtitle: '三甲戰隊・武士兜鍪雙刀機體',
    glbUrl: './孔0安.glb',
  },
  {
    id: 'pan_kemi',
    label: '潘0宓',
    subtitle: '三甲戰隊・重拳推進器道服機體',
    glbUrl: './潘0宓.glb',
  },
  {
    id: 'zhong_enning',
    label: '鍾0甯',
    subtitle: '三甲戰隊・迅捷雙刃近戰機體',
    glbUrl: './鍾0甯.glb',
  },
  {
    id: 'ruan_yunhan',
    label: '阮0涵',
    subtitle: '三甲戰隊・疾風披風戰鬥人形',
    glbUrl: './阮0涵.glb',
  },
  {
    id: 'chen_yale',
    label: '陳0勒',
    subtitle: '三甲戰隊・頭帶重拳雙刀手',
    glbUrl: './陳0勒.glb',
  },
  {
    id: 'huang_jingxuan',
    label: '黃0軒',
    subtitle: '三甲戰隊・全武裝電子護具雙刀師',
    glbUrl: './黃0軒.glb',
  },
  {
    id: 'li_chenwei',
    label: '李0瑋',
    subtitle: '四甲戰隊・賽博重裝護胸與披風機體',
    glbUrl: './李0瑋.glb',
  },
  {
    id: 'pan_guanyi',
    label: '潘0邑',
    subtitle: '四甲戰隊・道服雙刀實戰機體',
    glbUrl: './潘0邑.glb',
  },
  {
    id: 'pan_yikai',
    label: '潘0愷',
    subtitle: '四甲戰隊・賽博光環雙刀武神',
    glbUrl: './潘0愷.glb',
  },
  {
    id: 'zheng_kexin',
    label: '鄭0欣',
    subtitle: '四甲戰隊・武士護脛靈動踢手',
    glbUrl: './鄭0欣.glb',
  },
  {
    id: 'chen_yuxiang',
    label: '陳0翔',
    subtitle: '四甲戰隊・飛翼動力拳套特戰手',
    glbUrl: './陳0翔.glb',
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
      ]),
      headgear: byNames([
        'Gear_TacticalHelmet',
        'Gear_Headgear',
        'Gear_SamuraiKabuto',
        'Gear_CyberHalo',
        'Gear_Headband',
      ]),
      hogu: byNames([
        'Gear_Hogu',
        'Gear_CyberChestArmor',
        'Gear_SamuraiKusazuri',
        'Back_cape_scarf',
        'Back_dual_katanas',
        'Back_cyber_wings',
        'Back_thruster_pack',
      ]),
      forearmGuards: byNames([
        'Gear_ForearmGuard_L',
        'Gear_ForearmGuard_R',
        'MmaForearmWrap_L',
        'MmaForearmWrap_R',
      ]),
      gloves: byNames([
        'Gear_Glove_L',
        'Gear_Glove_R',
        'Gear_MmaGlove_L',
        'Gear_MmaGlove_R',
        'Gear_HeavyBoxingGlove_L',
        'Gear_HeavyBoxingGlove_R',
        'Gear_CyberGauntlet_L',
        'Gear_CyberGauntlet_R',
        'Weapon_PowerGauntlet_L',
        'Weapon_PowerGauntlet_R',
      ]),
      shinGuards: byNames([
        'Gear_ShinGuard_L',
        'Gear_ShinGuard_R',
        'Gear_CyberGreave_L',
        'Gear_CyberGreave_R',
      ]),
      instepGuards: byNames(['Gear_InstepGuard_L', 'Gear_InstepGuard_R']),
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
