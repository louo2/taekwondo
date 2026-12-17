import * as THREE from './three.module.js';

function makeMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates PBR materials for the WT Official Referee uniform.
 */
export function createRefereeMaterials() {
  return {
    blazerNavy: new THREE.MeshStandardMaterial({
      name: 'RefereeBlazerNavy',
      color: 0x1b2b4b,
      roughness: 0.72,
      metalness: 0.08,
    }),
    blazerLapel: new THREE.MeshStandardMaterial({
      name: 'RefereeBlazerLapel',
      color: 0x132038,
      roughness: 0.68,
      metalness: 0.1,
    }),
    shirtWhite: new THREE.MeshStandardMaterial({
      name: 'RefereeShirtWhite',
      color: 0xf8fafc,
      roughness: 0.78,
      metalness: 0.02,
    }),
    tieDark: new THREE.MeshStandardMaterial({
      name: 'RefereeTieBlack',
      color: 0x111827,
      roughness: 0.55,
      metalness: 0.12,
    }),
    trouserCharcoal: new THREE.MeshStandardMaterial({
      name: 'RefereeTrouserCharcoal',
      color: 0x1e293b,
      roughness: 0.76,
      metalness: 0.06,
    }),
    shoeBlack: new THREE.MeshPhysicalMaterial({
      name: 'RefereeDressShoe',
      color: 0x0f172a,
      roughness: 0.25,
      metalness: 0.15,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    }),
    visorAccent: new THREE.MeshStandardMaterial({
      name: 'RefereeVisorAccent',
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.6,
    }),
  };
}

/**
 * Attaches an official WT Taekwondo Referee uniform (navy blazer, crisp white shirt,
 * black bow tie, gold WT referee crest, tailored trousers, dress shoes, and subtle visor strip)
 * onto the 3D Combat Humanoid rig so it shares the exact aesthetic of the fighters.
 */
export function attachRefereeUniform(rig, palette, refMats) {
  const { bones } = rig;

  // --- Head: Sleek referee brow band + temple communicator ---
  const browStrip = makeMesh(
    new THREE.TorusGeometry(0.084, 0.008, 8, 22, Math.PI * 0.9),
    refMats.blazerNavy,
    'RefereeHeadband'
  );
  browStrip.rotation.x = Math.PI / 2 + 0.08;
  browStrip.rotation.z = -Math.PI * 0.05;
  browStrip.position.set(0, 0.152, 0.008);
  bones.head.add(browStrip);

  const visorLine = makeMesh(
    new THREE.BoxGeometry(0.088, 0.012, 0.018),
    refMats.visorAccent,
    'RefereeVisorLine'
  );
  visorLine.position.set(0, 0.118, 0.088);
  bones.head.add(visorLine);

  // --- Chest: Crisp White Shirt + Bow Tie + Tailored Navy Blazer ---
  const shirtChest = makeMesh(
    new THREE.CylinderGeometry(0.178, 0.158, 0.27, 26),
    refMats.shirtWhite,
    'RefereeShirtTorso'
  );
  shirtChest.scale.set(1.18, 1, 0.8);
  shirtChest.position.set(0, 0.11, 0);
  bones.chest.add(shirtChest);

  // Crisp Shirt Collar & Black Bow Tie
  const collarRing = makeMesh(
    new THREE.CylinderGeometry(0.072, 0.082, 0.042, 18),
    refMats.shirtWhite,
    'RefereeCollar'
  );
  collarRing.position.set(0, 0.25, 0.005);
  bones.chest.add(collarRing);

  const bowKnot = makeMesh(
    new THREE.BoxGeometry(0.022, 0.02, 0.02),
    refMats.tieDark,
    'RefereeBowTieCenter'
  );
  bowKnot.position.set(0, 0.222, 0.118);
  bones.chest.add(bowKnot);

  [-1, 1].forEach((s) => {
    const wing = makeMesh(
      new THREE.BoxGeometry(0.036, 0.026, 0.014),
      refMats.tieDark,
      `RefereeBowWing_${s > 0 ? 'L' : 'R'}`
    );
    wing.position.set(s * 0.024, 0.222, 0.118);
    wing.rotation.z = s * 0.18;
    bones.chest.add(wing);
  });

  // Navy Blazer Panels (left & right jacket sides leaving clean center V opening)
  [-1, 1].forEach((s) => {
    const blazerSide = makeMesh(
      new THREE.BoxGeometry(0.135, 0.28, 0.24),
      refMats.blazerNavy,
      `RefereeBlazerSide_${s > 0 ? 'L' : 'R'}`
    );
    blazerSide.position.set(s * 0.135, 0.11, -0.004);
    blazerSide.rotation.y = s * -0.14;
    bones.chest.add(blazerSide);

    const lapel = makeMesh(
      new THREE.BoxGeometry(0.036, 0.21, 0.024),
      refMats.blazerLapel,
      `RefereeLapel_${s > 0 ? 'L' : 'R'}`
    );
    lapel.position.set(s * 0.058, 0.148, 0.132);
    lapel.rotation.z = s * -0.32;
    lapel.rotation.y = s * 0.2;
    bones.chest.add(lapel);

    const shoulderPad = makeMesh(
      new THREE.SphereGeometry(0.084, 16, 12),
      refMats.blazerNavy,
      `RefereeShoulder_${s > 0 ? 'L' : 'R'}`
    );
    shoulderPad.scale.set(1.08, 0.78, 0.94);
    shoulderPad.position.set(s * 0.19, 0.215, 0);
    bones.chest.add(shoulderPad);
  });

  // Blazer Back Panel
  const blazerBack = makeMesh(
    new THREE.BoxGeometry(0.32, 0.28, 0.08),
    refMats.blazerNavy,
    'RefereeBlazerBack'
  );
  blazerBack.position.set(0, 0.11, -0.105);
  bones.chest.add(blazerBack);

  // Gold WT Referee Crest on left chest
  const crest = makeMesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.008, 20),
    palette.chestGold,
    'RefereeGoldCrest'
  );
  crest.rotation.x = Math.PI / 2;
  crest.position.set(0.112, 0.16, 0.128);
  bones.chest.add(crest);

  // --- Lower Spine / Waist & Blazer Hem ---
  const waistShirt = makeMesh(
    new THREE.CylinderGeometry(0.156, 0.152, 0.18, 24),
    refMats.shirtWhite,
    'RefereeWaistShirt'
  );
  waistShirt.scale.set(1.16, 1, 0.8);
  waistShirt.position.set(0, 0.085, 0);
  bones.spineLower.add(waistShirt);

  [-1, 1].forEach((s) => {
    const blazerLower = makeMesh(
      new THREE.BoxGeometry(0.135, 0.2, 0.23),
      refMats.blazerNavy,
      `RefereeBlazerLower_${s > 0 ? 'L' : 'R'}`
    );
    blazerLower.position.set(s * 0.122, 0.055, -0.006);
    bones.spineLower.add(blazerLower);
  });

  const beltBand = makeMesh(
    new THREE.CylinderGeometry(0.158, 0.162, 0.038, 24),
    refMats.tieDark,
    'RefereeBelt'
  );
  beltBand.scale.set(1.18, 1, 0.84);
  beltBand.position.set(0, 0.008, 0);
  bones.spineLower.add(beltBand);

  const beltBuckle = makeMesh(
    new THREE.BoxGeometry(0.042, 0.036, 0.02),
    palette.chestGold,
    'RefereeBeltBuckle'
  );
  beltBuckle.position.set(0, 0.008, 0.138);
  bones.spineLower.add(beltBuckle);

  // --- Blazer Sleeves ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const sign = suffix === 'L' ? 1 : -1;

    const upperSleeve = makeMesh(
      new THREE.CylinderGeometry(0.068, 0.064, 0.27, 18),
      refMats.blazerNavy,
      `RefereeUpperSleeve_${suffix}`
    );
    upperSleeve.position.set(sign * 0.01, -0.145, 0);
    arm.upperArm.add(upperSleeve);

    const lowerSleeve = makeMesh(
      new THREE.CylinderGeometry(0.062, 0.05, 0.22, 18),
      refMats.blazerNavy,
      `RefereeLowerSleeve_${suffix}`
    );
    lowerSleeve.position.set(0, -0.11, 0);
    arm.forearm.add(lowerSleeve);

    const cuff = makeMesh(
      new THREE.CylinderGeometry(0.046, 0.044, 0.024, 16),
      refMats.shirtWhite,
      `RefereeShirtCuff_${suffix}`
    );
    cuff.position.set(0, -0.225, 0);
    arm.forearm.add(cuff);
  });

  // --- Tailored Charcoal Trousers & Dress Shoes ---
  ['L', 'R'].forEach((suffix) => {
    const leg = suffix === 'L' ? bones.legL : bones.legR;

    const thighTrouser = makeMesh(
      new THREE.CylinderGeometry(0.095, 0.082, 0.43, 20),
      refMats.trouserCharcoal,
      `RefereeThighTrouser_${suffix}`
    );
    thighTrouser.position.set(0, -0.215, 0);
    leg.thigh.add(thighTrouser);

    const shinTrouser = makeMesh(
      new THREE.CylinderGeometry(0.08, 0.064, 0.39, 20),
      refMats.trouserCharcoal,
      `RefereeShinTrouser_${suffix}`
    );
    shinTrouser.position.set(0, -0.195, 0);
    leg.shin.add(shinTrouser);

    const shoe = makeMesh(
      new THREE.BoxGeometry(0.084, 0.058, 0.23),
      refMats.shoeBlack,
      `RefereeShoe_${suffix}`
    );
    shoe.position.set(0, -0.058, 0.06);
    leg.foot.add(shoe);
  });
}
