import * as THREE from './three.module.js';

/**
 * Creates the full PBR material palette for the reference cybernetic humanoid,
 * Taekwondo dobok uniform, and switchable Red/Blue WT sparring gear.
 */
export function createPalette(initialTeam = 'blue') {
  // Reference humanoid materials (glossy white shell + black mechanical joints + gold chest core)
  const shellWhite = new THREE.MeshPhysicalMaterial({
    name: 'CyberShellWhite',
    color: 0xf1f4f8,
    roughness: 0.16,
    metalness: 0.06,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const shellShadow = new THREE.MeshPhysicalMaterial({
    name: 'CyberShellAccent',
    color: 0xdce2ea,
    roughness: 0.24,
    metalness: 0.1,
    clearcoat: 0.6,
    clearcoatRoughness: 0.18,
  });

  const jointBlack = new THREE.MeshStandardMaterial({
    name: 'MechanicalJointBlack',
    color: 0x161920,
    roughness: 0.42,
    metalness: 0.62,
  });

  const jointGunmetal = new THREE.MeshStandardMaterial({
    name: 'MechanicalGunmetal',
    color: 0x2c323d,
    roughness: 0.35,
    metalness: 0.78,
  });

  const chestGold = new THREE.MeshStandardMaterial({
    name: 'ChestEmblemGold',
    color: 0xd8b246,
    roughness: 0.22,
    metalness: 0.92,
    emissive: 0x3b2c06,
    emissiveIntensity: 0.35,
  });

  // Taekwondo Dobok (heavy cotton weave look, matte with subtle sheen)
  const dobokWhite = new THREE.MeshStandardMaterial({
    name: 'DobokFabricWhite',
    color: 0xf5f6f8,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const dobokTrimBlack = new THREE.MeshStandardMaterial({
    name: 'DobokCollarBlack',
    color: 0x15171c,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const blackBelt = new THREE.MeshStandardMaterial({
    name: 'BlackBeltFabric',
    color: 0x111318,
    roughness: 0.65,
    metalness: 0.08,
  });

  const beltGoldStripe = new THREE.MeshStandardMaterial({
    name: 'BeltDanGold',
    color: 0xe3b948,
    roughness: 0.34,
    metalness: 0.75,
  });

  // Sparring Gear materials (foam / synthetic PU leather)
  const teamPrimary = new THREE.MeshPhysicalMaterial({
    name: 'GearTeamPrimary',
    color: initialTeam === 'red' ? 0xd92638 : 0x1659d9,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    side: THREE.DoubleSide,
  });

  const teamAccent = new THREE.MeshPhysicalMaterial({
    name: 'GearTeamAccent',
    color: initialTeam === 'red' ? 0x991624 : 0x0e3b96,
    roughness: 0.48,
    metalness: 0.06,
    clearcoat: 0.2,
    clearcoatRoughness: 0.4,
    side: THREE.DoubleSide,
  });

  const gearWhitePad = new THREE.MeshPhysicalMaterial({
    name: 'GearWhitePad',
    color: 0xf3f5f8,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.32,
  });

  const gearStrapDark = new THREE.MeshStandardMaterial({
    name: 'GearElasticStrap',
    color: 0x1f242c,
    roughness: 0.78,
    metalness: 0.05,
  });

  const gearBuckle = new THREE.MeshStandardMaterial({
    name: 'GearBucklePlastic',
    color: 0x353b47,
    roughness: 0.45,
    metalness: 0.25,
  });

  const sensorGlow = new THREE.MeshStandardMaterial({
    name: 'ElectronicSensorAccent',
    color: 0x8ad8ff,
    emissive: initialTeam === 'red' ? 0xff4d5e : 0x3aa8ff,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.5,
  });

  return {
    shellWhite,
    shellShadow,
    jointBlack,
    jointGunmetal,
    chestGold,
    dobokWhite,
    dobokTrimBlack,
    blackBelt,
    beltGoldStripe,
    teamPrimary,
    teamAccent,
    gearWhitePad,
    gearStrapDark,
    gearBuckle,
    sensorGlow,
  };
}

/**
 * Updates team color materials between 'blue' (청) and 'red' (홍).
 */
export function setTeamColor(palette, team) {
  const isRed = team === 'red';
  palette.teamPrimary.color.setHex(isRed ? 0xd92638 : 0x1659d9);
  palette.teamAccent.color.setHex(isRed ? 0x991624 : 0x0e3b96);
  palette.sensorGlow.emissive.setHex(isRed ? 0xff4d5e : 0x3aa8ff);
}

/**
 * Updates belt fabric color and Dan stripes based on career belt rank.
 */
export function setBeltRankStyle(palette, beltLabel = '黑帶一段') {
  const isBlueBelt = beltLabel.includes('藍');
  const isRedBelt = beltLabel.includes('紅');
  if (isBlueBelt) {
    palette.blackBelt.color.setHex(0x1d4ed8);
    palette.beltGoldStripe.color.setHex(0x1e3a8a);
  } else if (isRedBelt) {
    palette.blackBelt.color.setHex(0xb91c1c);
    palette.beltGoldStripe.color.setHex(0x7f1d1d);
  } else {
    palette.blackBelt.color.setHex(0x111318);
    palette.beltGoldStripe.color.setHex(0xe3b948);
  }
}

/**
 * Applies a transient white/cyan emissive flash when the fighter takes a hit.
 */
export function setHitFlash(palette, intensity) {
  const flash = Math.max(0, Math.min(1, intensity || 0));
  const c = flash > 0.08 ? 0x7dd3fc : 0x000000;
  const e = flash * 0.85;
  palette.shellWhite.emissive.setHex(c);
  palette.shellWhite.emissiveIntensity = e;
  palette.dobokWhite.emissive.setHex(c);
  palette.dobokWhite.emissiveIntensity = e;
  palette.teamPrimary.emissive.setHex(c);
  palette.teamPrimary.emissiveIntensity = e;
  palette.gearWhitePad.emissive.setHex(c);
  palette.gearWhitePad.emissiveIntensity = e;
}
