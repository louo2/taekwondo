import * as THREE from './three.module.js';

function makeMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates PBR materials for the official World Taekwondo (WT) International Referee uniform:
 * WT sky-blue blazer, crisp white dress shirt, navy necktie, tailored slate trousers,
 * white indoor mat shoes, and natural human skin/hair/facial materials.
 */
export function createRefereeMaterials() {
  return {
    skin: new THREE.MeshStandardMaterial({
      name: 'RefereeSkin',
      color: 0xe6b896,
      roughness: 0.62,
      metalness: 0.02,
    }),
    skinShadow: new THREE.MeshStandardMaterial({
      name: 'RefereeSkinShadow',
      color: 0xd49f7a,
      roughness: 0.65,
      metalness: 0.02,
    }),
    hairDark: new THREE.MeshStandardMaterial({
      name: 'RefereeHairDark',
      color: 0x1e2430,
      roughness: 0.78,
      metalness: 0.05,
    }),
    eyeWhite: new THREE.MeshStandardMaterial({
      name: 'RefereeEyeWhite',
      color: 0xf8fafc,
      roughness: 0.3,
      metalness: 0.0,
    }),
    eyeDark: new THREE.MeshStandardMaterial({
      name: 'RefereeEyeDark',
      color: 0x111827,
      roughness: 0.25,
      metalness: 0.05,
    }),
    mouthTone: new THREE.MeshStandardMaterial({
      name: 'RefereeMouthTone',
      color: 0xa6634b,
      roughness: 0.65,
      metalness: 0.0,
    }),
    jacketSkyBlue: new THREE.MeshStandardMaterial({
      name: 'RefereeJacketSkyBlue',
      color: 0x6ca6e2,
      roughness: 0.68,
      metalness: 0.06,
    }),
    jacketLapel: new THREE.MeshStandardMaterial({
      name: 'RefereeJacketLapel',
      color: 0x578ec9,
      roughness: 0.64,
      metalness: 0.08,
    }),
    shirtWhite: new THREE.MeshStandardMaterial({
      name: 'RefereeShirtWhite',
      color: 0xf8fafc,
      roughness: 0.78,
      metalness: 0.02,
    }),
    tieNavy: new THREE.MeshStandardMaterial({
      name: 'RefereeTieNavy',
      color: 0x172554,
      roughness: 0.48,
      metalness: 0.1,
    }),
    beltBlack: new THREE.MeshStandardMaterial({
      name: 'RefereeBeltBlack',
      color: 0x111827,
      roughness: 0.52,
      metalness: 0.12,
    }),
    trouserSlate: new THREE.MeshStandardMaterial({
      name: 'RefereeTrouserSlate',
      color: 0x3b485e,
      roughness: 0.76,
      metalness: 0.05,
    }),
    shoeWhite: new THREE.MeshPhysicalMaterial({
      name: 'RefereeMatShoeWhite',
      color: 0xf1f5f9,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    }),
    shoeSole: new THREE.MeshStandardMaterial({
      name: 'RefereeMatShoeSole',
      color: 0xcbd5e1,
      roughness: 0.7,
      metalness: 0.04,
    }),
    commsAccent: new THREE.MeshStandardMaterial({
      name: 'RefereeCommsAccent',
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.55,
    }),
  };
}

/**
 * Attaches an authentic World Taekwondo (WT) Kyorugi International Referee uniform
 * with a natural human head, hair, facial features, and skin-toned hands/neck
 * onto the 3D articulated rig.
 */
export function attachRefereeUniform(rig, palette, refMats) {
  const { bones } = rig;

  // Hide robot chest/abdomen/neck/head shells so nothing mechanical or white pokes through the suit or face
  for (const name of ['ChestArmorShell', 'PecPlate_L', 'PecPlate_R', 'ReferenceGoldEmblem']) {
    const obj = bones.chest.getObjectByName(name);
    if (obj) obj.visible = false;
  }
  const abd = bones.spineLower.getObjectByName('AbdomenShell');
  if (abd) abd.visible = false;

  for (const name of ['NeckMechanicalColumn', 'NeckArmorCollar']) {
    const obj = bones.neck.getObjectByName(name);
    if (obj) obj.visible = false;
  }
  for (const name of ['HeadCranium', 'HeadFaceplate', 'HeadTemple_L', 'HeadTemple_R']) {
    const obj = bones.head.getObjectByName(name);
    if (obj) obj.visible = false;
  }

  for (const name of ['PelvisShell', 'WaistJointCore']) {
    const obj = bones.pelvis.getObjectByName(name);
    if (obj) obj.visible = false;
  }
  const hipLJoint = bones.legL.hip.getObjectByName('HipJoint_L');
  if (hipLJoint) hipLJoint.visible = false;
  const hipRJoint = bones.legR.hip.getObjectByName('HipJoint_R');
  if (hipRJoint) hipRJoint.visible = false;

  const trouserPelvis = makeMesh(
    new THREE.CylinderGeometry(0.155, 0.142, 0.17, 24),
    refMats.trouserSlate,
    'RefereeTrouserPelvis'
  );
  trouserPelvis.scale.set(1.14, 1, 0.8);
  trouserPelvis.position.set(0, 0.01, 0);
  bones.pelvis.add(trouserPelvis);

  // --- Natural Human Neck ---
  const humanNeck = makeMesh(
    new THREE.CylinderGeometry(0.048, 0.056, 0.1, 20),
    refMats.skinShadow,
    'RefereeHumanNeck'
  );
  humanNeck.position.y = 0.048;
  bones.neck.add(humanNeck);

  // --- Natural Human Head, Hair, Face & WT Referee Comms Earpiece (scaled larger for crisp readability) ---
  const refHeadGroup = new THREE.Group();
  refHeadGroup.name = 'RefereeHumanHeadGroup';
  refHeadGroup.scale.set(1.36, 1.28, 1.32);
  refHeadGroup.position.set(0, -0.01, 0.006);
  bones.head.add(refHeadGroup);

  const headSphere = makeMesh(
    new THREE.SphereGeometry(0.095, 26, 22),
    refMats.skin,
    'RefereeHeadSkin'
  );
  headSphere.scale.set(0.88, 1.08, 0.94);
  headSphere.position.set(0, 0.102, 0.002);
  refHeadGroup.add(headSphere);

  // Neat short referee hair (crown cap + back nape + side trim)
  const hairCap = makeMesh(
    new THREE.SphereGeometry(0.099, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.54),
    refMats.hairDark,
    'RefereeHairCap'
  );
  hairCap.scale.set(0.9, 1.06, 0.96);
  hairCap.rotation.x = -0.24;
  hairCap.position.set(0, 0.114, -0.008);
  refHeadGroup.add(hairCap);

  const hairBack = makeMesh(
    new THREE.SphereGeometry(0.096, 20, 14, Math.PI * 0.65, Math.PI * 1.7, 0.35, Math.PI * 0.52),
    refMats.hairDark,
    'RefereeHairBack'
  );
  hairBack.scale.set(0.89, 1.02, 0.94);
  hairBack.position.set(0, 0.102, -0.006);
  refHeadGroup.add(hairBack);

  // Subtle swept bangs across forehead
  const bangs = makeMesh(
    new THREE.BoxGeometry(0.122, 0.024, 0.036),
    refMats.hairDark,
    'RefereeHairBangs'
  );
  bangs.position.set(0, 0.168, 0.068);
  bangs.rotation.x = 0.22;
  refHeadGroup.add(bangs);

  // Ears + Eyebrows + Eyes + Nose + Calm Mouth
  [-1, 1].forEach((s) => {
    const ear = makeMesh(
      new THREE.SphereGeometry(0.018, 12, 10),
      refMats.skinShadow,
      `RefereeEar_${s > 0 ? 'L' : 'R'}`
    );
    ear.scale.set(0.55, 1.15, 0.78);
    ear.position.set(s * 0.084, 0.096, -0.002);
    refHeadGroup.add(ear);

    const brow = makeMesh(
      new THREE.BoxGeometry(0.03, 0.008, 0.012),
      refMats.hairDark,
      `RefereeBrow_${s > 0 ? 'L' : 'R'}`
    );
    brow.position.set(s * 0.031, 0.132, 0.087);
    brow.rotation.z = s * -0.08;
    refHeadGroup.add(brow);

    const sclera = makeMesh(
      new THREE.SphereGeometry(0.016, 12, 10),
      refMats.eyeWhite,
      `RefereeSclera_${s > 0 ? 'L' : 'R'}`
    );
    sclera.scale.set(1.12, 0.92, 0.5);
    sclera.position.set(s * 0.031, 0.11, 0.084);
    refHeadGroup.add(sclera);

    const pupil = makeMesh(
      new THREE.SphereGeometry(0.01, 10, 10),
      refMats.eyeDark,
      `RefereePupil_${s > 0 ? 'L' : 'R'}`
    );
    pupil.scale.set(1.0, 1.0, 0.55);
    pupil.position.set(s * 0.031, 0.11, 0.09);
    refHeadGroup.add(pupil);
  });

  const nose = makeMesh(
    new THREE.BoxGeometry(0.015, 0.028, 0.018),
    refMats.skinShadow,
    'RefereeNose'
  );
  nose.position.set(0, 0.089, 0.093);
  nose.rotation.x = -0.18;
  refHeadGroup.add(nose);

  const mouth = makeMesh(
    new THREE.BoxGeometry(0.036, 0.009, 0.01),
    refMats.mouthTone,
    'RefereeMouth'
  );
  mouth.position.set(0, 0.056, 0.086);
  refHeadGroup.add(mouth);

  // Wireless WT Referee Comms Earpiece on right ear
  const earCup = makeMesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14),
    refMats.beltBlack,
    'RefereeCommsEarpiece'
  );
  earCup.rotation.z = Math.PI / 2;
  earCup.position.set(-0.091, 0.096, -0.002);
  refHeadGroup.add(earCup);

  const earLed = makeMesh(
    new THREE.CylinderGeometry(0.0055, 0.0055, 0.014, 10),
    refMats.commsAccent,
    'RefereeCommsLed'
  );
  earLed.rotation.z = Math.PI / 2;
  earLed.position.set(-0.093, 0.096, -0.002);
  refHeadGroup.add(earLed);

  const micBoom = makeMesh(
    new THREE.BoxGeometry(0.007, 0.007, 0.064),
    refMats.beltBlack,
    'RefereeCommsMic'
  );
  micBoom.position.set(-0.074, 0.07, 0.028);
  micBoom.rotation.x = 0.28;
  micBoom.rotation.y = 0.35;
  refHeadGroup.add(micBoom);

  // --- Recolor hands & wrists to natural human skin tone ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const wristRing = arm.wrist.getObjectByName(`WristJoint_${suffix}`);
    if (wristRing) wristRing.material = refMats.skinShadow;
    const handMesh = arm.hand.getObjectByName(`HandMesh_${suffix}`);
    if (handMesh) {
      handMesh.traverse((child) => {
        if (child.isMesh) {
          child.material = child.name === 'PalmInnerPad' ? refMats.skinShadow : refMats.skin;
        }
      });
    }
  });

  // --- Chest: Crisp White Shirt + Formal Navy Necktie + WT Sky-Blue Suit Jacket ---
  const shirtChest = makeMesh(
    new THREE.CylinderGeometry(0.184, 0.164, 0.27, 26),
    refMats.shirtWhite,
    'RefereeShirtTorso'
  );
  shirtChest.scale.set(1.18, 1, 0.84);
  shirtChest.position.set(0, 0.11, 0.005);
  bones.chest.add(shirtChest);

  // Crisp Shirt Collar
  const collarRing = makeMesh(
    new THREE.CylinderGeometry(0.072, 0.084, 0.04, 18),
    refMats.shirtWhite,
    'RefereeCollar'
  );
  collarRing.position.set(0, 0.25, 0.005);
  bones.chest.add(collarRing);

  // Formal Solid Navy Necktie (knot + tapered tie blade down shirt front)
  const tieKnot = makeMesh(
    new THREE.BoxGeometry(0.032, 0.028, 0.024),
    refMats.tieNavy,
    'RefereeTieKnot'
  );
  tieKnot.position.set(0, 0.222, 0.145);
  bones.chest.add(tieKnot);

  const tieBlade = makeMesh(
    new THREE.BoxGeometry(0.038, 0.215, 0.016),
    refMats.tieNavy,
    'RefereeTieBlade'
  );
  tieBlade.position.set(0, 0.105, 0.155);
  tieBlade.rotation.x = -0.06;
  bones.chest.add(tieBlade);

  // WT Official Sky-Blue Blazer Panels (open front V showcasing white shirt & navy tie)
  [-1, 1].forEach((s) => {
    const jacketSide = makeMesh(
      new THREE.BoxGeometry(0.145, 0.28, 0.25),
      refMats.jacketSkyBlue,
      `RefereeJacketSide_${s > 0 ? 'L' : 'R'}`
    );
    jacketSide.position.set(s * 0.135, 0.11, -0.004);
    jacketSide.rotation.y = s * -0.14;
    bones.chest.add(jacketSide);

    const lapel = makeMesh(
      new THREE.BoxGeometry(0.036, 0.215, 0.024),
      refMats.jacketLapel,
      `RefereeLapel_${s > 0 ? 'L' : 'R'}`
    );
    lapel.position.set(s * 0.06, 0.148, 0.135);
    lapel.rotation.z = s * -0.3;
    lapel.rotation.y = s * 0.2;
    bones.chest.add(lapel);

    const shoulderPad = makeMesh(
      new THREE.SphereGeometry(0.084, 16, 12),
      refMats.jacketSkyBlue,
      `RefereeShoulder_${s > 0 ? 'L' : 'R'}`
    );
    shoulderPad.scale.set(1.08, 0.78, 0.94);
    shoulderPad.position.set(s * 0.19, 0.215, 0);
    bones.chest.add(shoulderPad);
  });

  // Blazer Back Panel
  const jacketBack = makeMesh(
    new THREE.BoxGeometry(0.32, 0.28, 0.08),
    refMats.jacketSkyBlue,
    'RefereeJacketBack'
  );
  jacketBack.position.set(0, 0.11, -0.105);
  bones.chest.add(jacketBack);

  // Official Gold & Navy WT Referee Crest on left chest
  const crestBase = makeMesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.008, 20),
    refMats.tieNavy,
    'RefereeCrestBase'
  );
  crestBase.rotation.x = Math.PI / 2;
  crestBase.position.set(0.116, 0.16, 0.132);
  bones.chest.add(crestBase);

  const crestGold = makeMesh(
    new THREE.CylinderGeometry(0.017, 0.017, 0.01, 20),
    palette.chestGold,
    'RefereeGoldCrest'
  );
  crestGold.rotation.x = Math.PI / 2;
  crestGold.position.set(0.116, 0.16, 0.134);
  bones.chest.add(crestGold);

  // --- Lower Spine / Waist & Jacket Skirt ---
  const waistShirt = makeMesh(
    new THREE.CylinderGeometry(0.16, 0.156, 0.18, 24),
    refMats.shirtWhite,
    'RefereeWaistShirt'
  );
  waistShirt.scale.set(1.16, 1, 0.84);
  waistShirt.position.set(0, 0.085, 0.004);
  bones.spineLower.add(waistShirt);

  const tieTip = makeMesh(
    new THREE.BoxGeometry(0.036, 0.085, 0.016),
    refMats.tieNavy,
    'RefereeTieTip'
  );
  tieTip.position.set(0, 0.115, 0.146);
  bones.spineLower.add(tieTip);

  [-1, 1].forEach((s) => {
    const jacketLower = makeMesh(
      new THREE.BoxGeometry(0.14, 0.2, 0.235),
      refMats.jacketSkyBlue,
      `RefereeJacketLower_${s > 0 ? 'L' : 'R'}`
    );
    jacketLower.position.set(s * 0.122, 0.055, -0.006);
    bones.spineLower.add(jacketLower);
  });

  const beltBand = makeMesh(
    new THREE.CylinderGeometry(0.16, 0.164, 0.038, 24),
    refMats.beltBlack,
    'RefereeBelt'
  );
  beltBand.scale.set(1.18, 1, 0.85);
  beltBand.position.set(0, 0.008, 0);
  bones.spineLower.add(beltBand);

  const beltBuckle = makeMesh(
    new THREE.BoxGeometry(0.042, 0.036, 0.02),
    palette.chestGold,
    'RefereeBeltBuckle'
  );
  beltBuckle.position.set(0, 0.008, 0.142);
  bones.spineLower.add(beltBuckle);

  // --- Jacket Sleeves (WT Sky Blue + Crisp White Shirt Cuffs) ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const sign = suffix === 'L' ? 1 : -1;

    const upperSleeve = makeMesh(
      new THREE.CylinderGeometry(0.068, 0.064, 0.27, 18),
      refMats.jacketSkyBlue,
      `RefereeUpperSleeve_${suffix}`
    );
    upperSleeve.position.set(sign * 0.01, -0.145, 0);
    arm.upperArm.add(upperSleeve);

    const lowerSleeve = makeMesh(
      new THREE.CylinderGeometry(0.062, 0.05, 0.22, 18),
      refMats.jacketSkyBlue,
      `RefereeLowerSleeve_${suffix}`
    );
    lowerSleeve.position.set(0, -0.11, 0);
    arm.forearm.add(lowerSleeve);

    const cuff = makeMesh(
      new THREE.CylinderGeometry(0.046, 0.044, 0.026, 16),
      refMats.shirtWhite,
      `RefereeShirtCuff_${suffix}`
    );
    cuff.position.set(0, -0.225, 0);
    arm.forearm.add(cuff);
  });

  // --- Tailored Slate Dress Trousers & White Indoor WT Mat Shoes ---
  ['L', 'R'].forEach((suffix) => {
    const leg = suffix === 'L' ? bones.legL : bones.legR;

    const thighTrouser = makeMesh(
      new THREE.CylinderGeometry(0.095, 0.082, 0.43, 20),
      refMats.trouserSlate,
      `RefereeThighTrouser_${suffix}`
    );
    thighTrouser.position.set(0, -0.215, 0);
    leg.thigh.add(thighTrouser);

    const shinTrouser = makeMesh(
      new THREE.CylinderGeometry(0.08, 0.064, 0.39, 20),
      refMats.trouserSlate,
      `RefereeShinTrouser_${suffix}`
    );
    shinTrouser.position.set(0, -0.195, 0);
    leg.shin.add(shinTrouser);

    const shoeUpper = makeMesh(
      new THREE.BoxGeometry(0.084, 0.046, 0.225),
      refMats.shoeWhite,
      `RefereeMatShoe_${suffix}`
    );
    shoeUpper.position.set(0, -0.052, 0.06);
    leg.foot.add(shoeUpper);

    const shoeSole = makeMesh(
      new THREE.BoxGeometry(0.086, 0.014, 0.23),
      refMats.shoeSole,
      `RefereeMatShoeSole_${suffix}`
    );
    shoeSole.position.set(0, -0.08, 0.06);
    leg.foot.add(shoeSole);
  });
}
