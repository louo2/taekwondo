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

export const BELT_COLOR_PRESETS = [
  { id: 'auto', label: '依段位', hex: '', stripe: '' },
  { id: 'white', label: '白帶', hex: '#f1f5f9', stripe: '#cbd5e1' },
  { id: 'yellow', label: '黃帶', hex: '#eab308', stripe: '#a16207' },
  { id: 'green', label: '綠帶', hex: '#16a34a', stripe: '#166534' },
  { id: 'blue', label: '藍帶', hex: '#1d4ed8', stripe: '#1e3a8a' },
  { id: 'red', label: '紅帶', hex: '#b91c1c', stripe: '#7f1d1d' },
  { id: 'black', label: '黑帶', hex: '#111318', stripe: '#e3b948' },
];

export function isValidHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

/**
 * Resolves belt fabric and Dan-stripe hex colors from custom belt override or rank label.
 */
export function resolveBeltColors(beltLabel = '黑帶一段', customBeltColor = '') {
  if (isValidHexColor(customBeltColor)) {
    const cleanHex = customBeltColor.trim().toLowerCase();
    const matched = BELT_COLOR_PRESETS.find((p) => p.hex && p.hex.toLowerCase() === cleanHex);
    if (matched) {
      return { beltHex: matched.hex, stripeHex: matched.stripe };
    }
    const r = parseInt(cleanHex.slice(1, 3), 16);
    const g = parseInt(cleanHex.slice(3, 5), 16);
    const b = parseInt(cleanHex.slice(5, 7), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (lum < 0.1) {
      return { beltHex: cleanHex, stripeHex: '#e3b948' };
    }
    const darken = (ch) => Math.max(0, Math.round(ch * 0.72)).toString(16).padStart(2, '0');
    return {
      beltHex: cleanHex,
      stripeHex: `#${darken(r)}${darken(g)}${darken(b)}`,
    };
  }

  const label = String(beltLabel || '');
  if (label.includes('藍')) return { beltHex: '#1d4ed8', stripeHex: '#1e3a8a' };
  if (label.includes('紅')) return { beltHex: '#b91c1c', stripeHex: '#7f1d1d' };
  return { beltHex: '#111318', stripeHex: '#e3b948' };
}

/**
 * Updates belt fabric color and Dan stripes based on career belt rank or custom belt color.
 */
export function setBeltRankStyle(palette, beltLabel = '黑帶一段', customBeltColor = '') {
  const { beltHex, stripeHex } = resolveBeltColors(beltLabel, customBeltColor);
  palette.blackBelt.color.set(beltHex);
  palette.beltGoldStripe.color.set(stripeHex);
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
