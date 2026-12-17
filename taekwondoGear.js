import * as THREE from './three.module.js';

function makeMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Adds subtle fabric fold modulation to a cylindrical/lathe BufferGeometry.
 */
function addClothFolds(geometry, foldCount = 10, amplitude = 0.0055, verticalFreq = 2.0) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue;
    const angle = Math.atan2(z, x);
    const wave =
      Math.sin(angle * foldCount + y * verticalFreq * 4.0) * amplitude +
      Math.cos(angle * (foldCount * 0.5) - y * 6.0) * (amplitude * 0.5);
    const factor = (r + wave) / r;
    pos.setX(i, x * factor);
    pos.setZ(i, z * factor);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Creates a curved open-back shell (like a Hogu chest protector or shin/forearm guard).
 */
function createCurvedArmorPlate(
  radiusTop,
  radiusBottom,
  height,
  arcStart,
  arcLength,
  thickness,
  radialSegments = 24
) {
  // Outer shell + inner shell merged via ExtrudeGeometry along an arc
  const shape = new THREE.Shape();
  const steps = radialSegments;
  for (let i = 0; i <= steps; i++) {
    const a = arcStart + (arcLength * i) / steps;
    const x = Math.sin(a) * (radiusTop + thickness);
    const y = Math.cos(a) * (radiusTop + thickness);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = arcStart + (arcLength * i) / steps;
    const x = Math.sin(a) * radiusTop;
    const y = Math.cos(a) * radiusTop;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  // Orient extrusion along Y axis (center at Y=0)
  extrudeGeo.rotateX(Math.PI / 2);
  extrudeGeo.translate(0, height * 0.5, 0);

  // Apply gentle taper from radiusTop to radiusBottom
  if (Math.abs(radiusBottom - radiusTop) > 0.0005) {
    const pos = extrudeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const t = 0.5 - py / height; // 0 at top, 1 at bottom
      const scale = 1 + t * ((radiusBottom - radiusTop) / radiusTop);
      pos.setX(i, pos.getX(i) * scale);
      pos.setZ(i, pos.getZ(i) * scale);
    }
    extrudeGeo.computeVertexNormals();
  }
  return extrudeGeo;
}

/**
 * Attaches the Taekwondo Dobok (V-neck uniform, black belt with gold Dan stripes, pants)
 * and WT Taekwondo Sparring Gear (Headgear, Hogu, Forearm/Shin/Instep guards, Gloves)
 * onto the humanoid skeleton.
 */
export function attachTaekwondoEquipment(rig, palette) {
  const { bones } = rig;

  // Toggleable visibility buckets
  const layers = {
    dobok: [],
    headgear: [],
    hogu: [],
    forearmGuards: [],
    gloves: [],
    shinGuards: [],
    instepGuards: [],
  };

  // =========================================================================
  // 1. TAEKWONDO DOBOK (白底黑領道服 + 黑帶)
  // =========================================================================

  // --- Jacket Chest Tunic ---
  const jacketChestGroup = new THREE.Group();
  jacketChestGroup.name = 'Dobok_JacketChest';
  bones.chest.add(jacketChestGroup);
  layers.dobok.push(jacketChestGroup);

  const torsoGeo = addClothFolds(
    new THREE.CylinderGeometry(0.186, 0.165, 0.29, 32, 10, false),
    12,
    0.0045,
    2.5
  );
  const jacketTorso = makeMesh(torsoGeo, palette.dobokWhite, 'DobokTorso');
  jacketTorso.scale.set(1.22, 1, 0.84);
  jacketTorso.position.set(0, 0.105, 0);
  jacketChestGroup.add(jacketTorso);

  // Shoulder fabric drape
  [-1, 1].forEach((s) => {
    const shoulderCloth = makeMesh(
      new THREE.SphereGeometry(0.088, 18, 14),
      palette.dobokWhite,
      `DobokShoulder_${s > 0 ? 'L' : 'R'}`
    );
    shoulderCloth.scale.set(1.1, 0.82, 0.95);
    shoulderCloth.position.set(s * 0.19, 0.215, 0);
    jacketChestGroup.add(shoulderCloth);
  });

  // Classic Black V-Neck Collar (Black belt Dan rank V-neck)
  [-1, 1].forEach((s) => {
    const lapel = makeMesh(
      new THREE.BoxGeometry(0.036, 0.225, 0.022),
      palette.dobokTrimBlack,
      `DobokVCollar_${s > 0 ? 'L' : 'R'}`
    );
    lapel.position.set(s * 0.048, 0.165, 0.146);
    lapel.rotation.z = s * -0.44;
    lapel.rotation.x = -0.15;
    lapel.rotation.y = s * 0.22;
    jacketChestGroup.add(lapel);
  });

  // Back of black collar around neck base
  const backCollar = makeMesh(
    new THREE.TorusGeometry(0.082, 0.017, 10, 24, Math.PI * 1.2),
    palette.dobokTrimBlack,
    'DobokBackCollar'
  );
  backCollar.rotation.x = Math.PI / 2 - 0.18;
  backCollar.rotation.z = Math.PI * 0.9;
  backCollar.position.set(0, 0.252, -0.008);
  jacketChestGroup.add(backCollar);

  // Subtle gold/dark Taekwondo chest crest on Dobok left chest (visible when Hogu is off)
  const dobokPatch = makeMesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.006, 20),
    palette.teamPrimary,
    'DobokChestCrest'
  );
  dobokPatch.rotation.x = Math.PI / 2;
  dobokPatch.position.set(0.105, 0.155, 0.148);
  dobokPatch.rotation.y = 0.28;
  jacketChestGroup.add(dobokPatch);

  // --- Jacket Lower Abdomen & Flared Skirt ---
  const jacketSkirtGroup = new THREE.Group();
  jacketSkirtGroup.name = 'Dobok_JacketSkirt';
  bones.spineLower.add(jacketSkirtGroup);
  layers.dobok.push(jacketSkirtGroup);

  const midWaistCloth = makeMesh(
    addClothFolds(new THREE.CylinderGeometry(0.166, 0.158, 0.19, 28, 6, false), 10, 0.004),
    palette.dobokWhite,
    'DobokWaistCloth'
  );
  midWaistCloth.scale.set(1.18, 1, 0.84);
  midWaistCloth.position.set(0, 0.085, 0);
  jacketSkirtGroup.add(midWaistCloth);

  // Skirt panels (front, back, sides) for natural martial arts silhouette
  const skirtUpper = makeMesh(
    addClothFolds(new THREE.CylinderGeometry(0.162, 0.21, 0.24, 30, 8, true), 14, 0.007, 1.5),
    palette.dobokWhite,
    'DobokSkirtHem'
  );
  skirtUpper.scale.set(1.2, 1, 0.88);
  skirtUpper.position.set(0, -0.12, 0);
  jacketSkirtGroup.add(skirtUpper);

  // --- Black Belt (黑帶 + 黃金段位槓) ---
  const beltGroup = new THREE.Group();
  beltGroup.name = 'Dobok_BlackBelt';
  bones.spineLower.add(beltGroup);
  layers.dobok.push(beltGroup);

  const beltBand = makeMesh(
    new THREE.CylinderGeometry(0.166, 0.168, 0.048, 32),
    palette.blackBelt,
    'BlackBeltBand'
  );
  beltBand.scale.set(1.21, 1, 0.87);
  beltBand.position.set(0, 0.005, 0);
  beltGroup.add(beltBand);

  const beltKnot = makeMesh(
    new THREE.BoxGeometry(0.056, 0.054, 0.044),
    palette.blackBelt,
    'BlackBeltKnot'
  );
  beltKnot.position.set(0, 0.005, 0.155);
  beltKnot.rotation.z = 0.08;
  beltGroup.add(beltKnot);

  const createBeltTail = (sideSign) => {
    const tailPivot = new THREE.Group();
    tailPivot.name = sideSign > 0 ? 'BeltTail_L' : 'BeltTail_R';
    tailPivot.position.set(sideSign * 0.018, -0.005, 0.162);
    tailPivot.rotation.set(-0.24, sideSign * 0.16, sideSign * 0.24);

    const strap = makeMesh(
      new THREE.BoxGeometry(0.044, 0.27, 0.012),
      palette.blackBelt,
      `BeltTailStrap_${sideSign > 0 ? 'L' : 'R'}`
    );
    strap.position.set(0, -0.135, 0);
    tailPivot.add(strap);

    // 3 Gold Dan stripes near the tip
    for (let s = 0; s < 3; s++) {
      const stripe = makeMesh(
        new THREE.BoxGeometry(0.0455, 0.01, 0.0135),
        palette.beltGoldStripe,
        `BeltGoldStripe_${s}`
      );
      stripe.position.set(0, -0.22 - s * 0.018, 0);
      tailPivot.add(stripe);
    }
    beltGroup.add(tailPivot);
    return tailPivot;
  };

  const beltTailL = createBeltTail(1);
  const beltTailR = createBeltTail(-1);

  // --- Jacket Sleeves (Upper Arm + Upper Half of Forearm) ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const sign = suffix === 'L' ? 1 : -1;

    const upperSleeveGroup = new THREE.Group();
    upperSleeveGroup.name = `Dobok_UpperSleeve_${suffix}`;
    const upperSleeve = makeMesh(
      addClothFolds(new THREE.CylinderGeometry(0.078, 0.088, 0.27, 20, 6, false), 8, 0.004),
      palette.dobokWhite,
      `DobokUpperSleeve_${suffix}`
    );
    upperSleeve.position.set(sign * 0.01, -0.145, 0);
    upperSleeveGroup.add(upperSleeve);
    arm.upperArm.add(upperSleeveGroup);
    layers.dobok.push(upperSleeveGroup);

    const lowerSleeveGroup = new THREE.Group();
    lowerSleeveGroup.name = `Dobok_LowerSleeve_${suffix}`;
    const lowerSleeve = makeMesh(
      addClothFolds(new THREE.CylinderGeometry(0.084, 0.078, 0.13, 20, 4, false), 8, 0.0035),
      palette.dobokWhite,
      `DobokLowerSleeve_${suffix}`
    );
    lowerSleeve.position.set(0, -0.055, 0);
    lowerSleeveGroup.add(lowerSleeve);
    arm.forearm.add(lowerSleeveGroup);
    layers.dobok.push(lowerSleeveGroup);
  });

  // --- Dobok Pants (Thighs + Shins) ---
  ['L', 'R'].forEach((suffix) => {
    const leg = suffix === 'L' ? bones.legL : bones.legR;

    const thighPantGroup = new THREE.Group();
    thighPantGroup.name = `Dobok_ThighPant_${suffix}`;
    const thighPant = makeMesh(
      addClothFolds(new THREE.CylinderGeometry(0.106, 0.098, 0.43, 24, 8, false), 10, 0.0055),
      palette.dobokWhite,
      `DobokThighPant_${suffix}`
    );
    thighPant.position.set(0, -0.215, 0);
    thighPantGroup.add(thighPant);
    leg.thigh.add(thighPantGroup);
    layers.dobok.push(thighPantGroup);

    const shinPantGroup = new THREE.Group();
    shinPantGroup.name = `Dobok_ShinPant_${suffix}`;
    const shinPant = makeMesh(
      addClothFolds(new THREE.CylinderGeometry(0.094, 0.072, 0.35, 24, 8, false), 10, 0.005),
      palette.dobokWhite,
      `DobokShinPant_${suffix}`
    );
    shinPant.position.set(0, -0.175, 0);
    shinPantGroup.add(shinPant);
    leg.shin.add(shinPantGroup);
    layers.dobok.push(shinPantGroup);
  });

  // =========================================================================
  // 2. WT TAEKWONDO SPARRING GEAR (對打護具)
  // =========================================================================

  // --- A. HEADGEAR (護頭) ---
  const headgearGroup = new THREE.Group();
  headgearGroup.name = 'Gear_Headgear';
  bones.head.add(headgearGroup);
  layers.headgear.push(headgearGroup);

  // Outer foam dome: closed forehead crown cap + wide-open face shell so white face stays clear across angles
  const helmetCrown = makeMesh(
    new THREE.SphereGeometry(0.118, 28, 12, 0, Math.PI * 2, 0.0, Math.PI * 0.34),
    palette.teamPrimary,
    'HelmetFoamCrown'
  );
  helmetCrown.scale.set(0.95, 1.12, 1.06);
  helmetCrown.position.set(0, 0.112, -0.008);
  headgearGroup.add(helmetCrown);

  const helmetDome = makeMesh(
    new THREE.SphereGeometry(0.118, 28, 16, Math.PI * 0.84, Math.PI * 1.32, Math.PI * 0.32, Math.PI * 0.48),
    palette.teamPrimary,
    'HelmetFoamDome'
  );
  helmetDome.scale.set(0.95, 1.12, 1.06);
  helmetDome.position.set(0, 0.112, -0.008);
  headgearGroup.add(helmetDome);

  // Symmetric contoured brow rim seated right along the crown-to-face seam
  const browGeo = new THREE.TorusGeometry(0.098, 0.011, 12, 24, Math.PI * 0.84);
  browGeo.rotateZ(Math.PI * 0.08); // center arc symmetrically on +Z
  browGeo.rotateX(Math.PI / 2);
  const browGuard = makeMesh(browGeo, palette.teamPrimary, 'HelmetBrowGuard');
  browGuard.scale.set(1.0, 1.0, 1.1);
  browGuard.position.set(0, 0.176, -0.008);
  headgearGroup.add(browGuard);

  // Crown ventilation crest
  const crownCrest = makeMesh(
    new THREE.BoxGeometry(0.032, 0.016, 0.13),
    palette.teamAccent,
    'HelmetCrownVent'
  );
  crownCrest.position.set(0, 0.228, -0.014);
  headgearGroup.add(crownCrest);

  // Back-of-neck protective skirt (tucked smoothly flush with dome contour)
  const neckGuard = makeMesh(
    createCurvedArmorPlate(0.094, 0.096, 0.048, Math.PI * 0.72, Math.PI * 0.56, 0.012, 18),
    palette.teamPrimary,
    'HelmetBackNeckGuard'
  );
  neckGuard.position.set(0, 0.044, -0.018);
  headgearGroup.add(neckGuard);

  // Smooth rounded cheek bolsters + circular ear protectors with acoustic holes
  [-1, 1].forEach((s) => {
    const cheek = makeMesh(
      new THREE.CapsuleGeometry(0.016, 0.046, 8, 14),
      palette.teamPrimary,
      `HelmetCheek_${s > 0 ? 'L' : 'R'}`
    );
    cheek.scale.set(0.85, 1.0, 1.02);
    cheek.position.set(s * 0.088, 0.068, 0.022);
    cheek.rotation.x = 0.58;
    cheek.rotation.z = s * 0.16;
    headgearGroup.add(cheek);

    const earCup = makeMesh(
      new THREE.CylinderGeometry(0.038, 0.04, 0.022, 20),
      palette.teamPrimary,
      `HelmetEarCup_${s > 0 ? 'L' : 'R'}`
    );
    earCup.rotation.z = Math.PI / 2;
    earCup.position.set(s * 0.11, 0.098, -0.008);
    headgearGroup.add(earCup);

    const earRing = makeMesh(
      new THREE.TorusGeometry(0.026, 0.005, 8, 20),
      palette.gearWhitePad,
      `HelmetEarRing_${s > 0 ? 'L' : 'R'}`
    );
    earRing.rotation.y = Math.PI / 2;
    earRing.position.set(s * 0.122, 0.098, -0.008);
    headgearGroup.add(earRing);

    const earHole = makeMesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.008, 14),
      palette.gearStrapDark,
      `HelmetEarVent_${s > 0 ? 'L' : 'R'}`
    );
    earHole.rotation.z = Math.PI / 2;
    earHole.position.set(s * 0.121, 0.098, -0.008);
    headgearGroup.add(earHole);
  });

  // Chin strap hugging snugly beneath the jaw (no protruding ends)
  const chinCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.082, 0.064, 0.014),
    new THREE.Vector3(-0.056, 0.006, 0.036),
    new THREE.Vector3(0, -0.012, 0.052),
    new THREE.Vector3(0.056, 0.006, 0.036),
    new THREE.Vector3(0.082, 0.064, 0.014),
  ]);
  const chinStrap = makeMesh(
    new THREE.TubeGeometry(chinCurve, 18, 0.0065, 8, false),
    palette.gearStrapDark,
    'HelmetChinStrap'
  );
  headgearGroup.add(chinStrap);

  const chinPad = makeMesh(
    new THREE.BoxGeometry(0.044, 0.018, 0.022),
    palette.gearWhitePad,
    'HelmetChinPad'
  );
  chinPad.position.set(0, -0.012, 0.054);
  headgearGroup.add(chinPad);

  // --- B. CHEST PROTECTOR / HOGU (護胸 / 電子護具) ---
  const hoguGroup = new THREE.Group();
  hoguGroup.name = 'Gear_Hogu';
  bones.chest.add(hoguGroup);
  layers.hogu.push(hoguGroup);

  // Main wraparound Hogu body (open in back for laces)
  const hoguMainGeo = createCurvedArmorPlate(
    0.205,
    0.194,
    0.34,
    -Math.PI * 0.74,
    Math.PI * 1.48,
    0.024,
    34
  );
  const hoguMain = makeMesh(hoguMainGeo, palette.teamPrimary, 'HoguMainShell');
  hoguMain.scale.set(1.22, 1, 0.86);
  hoguMain.position.set(0, 0.03, 0);
  hoguGroup.add(hoguMain);

  // Crisp white top and bottom padded edge trim
  [0.198, -0.138].forEach((yOffset, idx) => {
    const trim = makeMesh(
      createCurvedArmorPlate(
        idx === 0 ? 0.206 : 0.195,
        idx === 0 ? 0.206 : 0.195,
        0.02,
        -Math.PI * 0.74,
        Math.PI * 1.48,
        0.027,
        32
      ),
      palette.gearWhitePad,
      `HoguEdgeTrim_${idx}`
    );
    trim.scale.set(1.225, 1, 0.865);
    trim.position.set(0, yOffset, 0);
    hoguGroup.add(trim);
  });

  // Central Electronic Scoring Target Plate (Front chest)
  const chestTargetPlate = makeMesh(
    new THREE.CylinderGeometry(0.088, 0.078, 0.018, 6),
    palette.gearWhitePad,
    'HoguCenterTarget'
  );
  chestTargetPlate.rotation.x = Math.PI / 2;
  chestTargetPlate.scale.set(1.05, 1, 1.15);
  chestTargetPlate.position.set(0, 0.07, 0.194);
  hoguGroup.add(chestTargetPlate);

  // Inner sensor ring + subtle golden combat core emblem echo
  const sensorRing = makeMesh(
    new THREE.TorusGeometry(0.056, 0.0055, 10, 24),
    palette.sensorGlow,
    'HoguSensorRing'
  );
  sensorRing.position.set(0, 0.07, 0.204);
  hoguGroup.add(sensorRing);

  const hoguCoreCrest = makeMesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.008, 24),
    palette.chestGold,
    'HoguGoldCoreEmblem'
  );
  hoguCoreCrest.rotation.x = Math.PI / 2;
  hoguCoreCrest.position.set(0, 0.07, 0.205);
  hoguGroup.add(hoguCoreCrest);

  // Flank target scoring chevrons (left & right ribs)
  [-1, 1].forEach((s) => {
    const flankPad = makeMesh(
      new THREE.BoxGeometry(0.022, 0.135, 0.115),
      palette.gearWhitePad,
      `HoguFlankTarget_${s > 0 ? 'L' : 'R'}`
    );
    flankPad.position.set(s * 0.252, 0.02, 0.035);
    flankPad.rotation.y = s * 0.32;
    hoguGroup.add(flankPad);

    const flankStripe = makeMesh(
      new THREE.BoxGeometry(0.025, 0.085, 0.068),
      palette.teamAccent,
      `HoguFlankAccent_${s > 0 ? 'L' : 'R'}`
    );
    flankStripe.position.set(s * 0.255, 0.02, 0.035);
    flankStripe.rotation.y = s * 0.32;
    hoguGroup.add(flankStripe);
  });

  // Padded Shoulder Straps arching over the shoulders
  [-1, 1].forEach((s) => {
    const strap = makeMesh(
      new THREE.TorusGeometry(0.115, 0.026, 10, 22, Math.PI * 0.96),
      palette.teamPrimary,
      `HoguShoulderStrap_${s > 0 ? 'L' : 'R'}`
    );
    strap.scale.set(1.25, 0.92, 0.72);
    strap.rotation.y = Math.PI / 2 + s * 0.18;
    strap.position.set(s * 0.115, 0.175, 0.01);
    hoguGroup.add(strap);

    const strapTrim = makeMesh(
      new THREE.TorusGeometry(0.118, 0.008, 8, 22, Math.PI * 0.96),
      palette.gearWhitePad,
      `HoguShoulderTrim_${s > 0 ? 'L' : 'R'}`
    );
    strapTrim.scale.set(1.26, 0.93, 0.74);
    strapTrim.rotation.y = Math.PI / 2 + s * 0.18;
    strapTrim.position.set(s * 0.115, 0.179, 0.01);
    hoguGroup.add(strapTrim);
  });

  // Back lacing & cross straps (authentic 360-degree view)
  for (let row = 0; row < 4; row++) {
    const yRow = 0.13 - row * 0.068;
    [-1, 1].forEach((s) => {
      const lace = makeMesh(
        new THREE.CylinderGeometry(0.0055, 0.0055, 0.165, 8),
        palette.gearStrapDark,
        `HoguBackLace_${row}_${s}`
      );
      lace.position.set(0, yRow, -0.175);
      lace.rotation.z = Math.PI / 2 + s * 0.36;
      hoguGroup.add(lace);
    });
  }
  // Waist tie strap at lower back
  const hoguBackBelt = makeMesh(
    new THREE.BoxGeometry(0.28, 0.03, 0.016),
    palette.gearStrapDark,
    'HoguBackTieStrap'
  );
  hoguBackBelt.position.set(0, -0.105, -0.178);
  hoguGroup.add(hoguBackBelt);

  // --- C. FOREARM GUARDS (護臂) ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const sign = suffix === 'L' ? 1 : -1;

    const fgGroup = new THREE.Group();
    fgGroup.name = `Gear_ForearmGuard_${suffix}`;
    arm.forearm.add(fgGroup);
    layers.forearmGuards.push(fgGroup);

    // Curved protective plate on outer forearm (+X for L, -X for R, slightly toward -Z/back)
    const arcCenter = sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const plate = makeMesh(
      createCurvedArmorPlate(0.056, 0.044, 0.175, arcCenter - 0.95, 1.9, 0.014, 16),
      palette.gearWhitePad,
      `ForearmGuardPlate_${suffix}`
    );
    plate.position.set(0, -0.14, 0);
    fgGroup.add(plate);

    // Raised team-color accent spine on outer guard
    const spine = makeMesh(
      new THREE.BoxGeometry(0.012, 0.145, 0.032),
      palette.teamPrimary,
      `ForearmGuardSpine_${suffix}`
    );
    spine.position.set(sign * 0.064, -0.14, 0);
    fgGroup.add(spine);

    // Two dark elastic Velcro straps
    [-0.085, -0.195].forEach((yStrap, idx) => {
      const strap = makeMesh(
        new THREE.TorusGeometry(0.051 - idx * 0.006, 0.0065, 8, 20),
        palette.gearStrapDark,
        `ForearmStrap_${suffix}_${idx}`
      );
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, yStrap, 0);
      fgGroup.add(strap);
    });
  });

  // --- D. SPARRING GLOVES (護手 / 跆拳道拳套) ---
  ['L', 'R'].forEach((suffix) => {
    const arm = suffix === 'L' ? bones.armL : bones.armR;
    const sign = suffix === 'L' ? 1 : -1;

    const gloveGroup = new THREE.Group();
    gloveGroup.name = `Gear_Glove_${suffix}`;
    arm.hand.add(gloveGroup);
    layers.gloves.push(gloveGroup);

    // Dorsal padded knuckle cushion (leaves fingers exposed)
    const backPad = makeMesh(
      new THREE.BoxGeometry(0.024, 0.09, 0.082),
      palette.gearWhitePad,
      `GloveBackPad_${suffix}`
    );
    backPad.position.set(sign * 0.018, -0.048, 0.004);
    gloveGroup.add(backPad);

    const gloveAccent = makeMesh(
      new THREE.BoxGeometry(0.01, 0.056, 0.064),
      palette.teamPrimary,
      `GloveAccent_${suffix}`
    );
    gloveAccent.position.set(sign * 0.028, -0.046, 0.004);
    gloveGroup.add(gloveAccent);

    // Elastic wrist cuff
    const wristStrap = makeMesh(
      new THREE.CylinderGeometry(0.036, 0.034, 0.042, 16),
      palette.gearStrapDark,
      `GloveWristStrap_${suffix}`
    );
    wristStrap.scale.set(0.85, 1, 1.15);
    wristStrap.position.set(0, 0.008, 0.002);
    gloveGroup.add(wristStrap);
  });

  // --- E. SHIN GUARDS (護脛) ---
  ['L', 'R'].forEach((suffix) => {
    const leg = suffix === 'L' ? bones.legL : bones.legR;

    const sgGroup = new THREE.Group();
    sgGroup.name = `Gear_ShinGuard_${suffix}`;
    leg.shin.add(sgGroup);
    layers.shinGuards.push(sgGroup);

    // Curved front shin plate (-PI*0.34 to +PI*0.34 around +Z front)
    const shinPlate = makeMesh(
      createCurvedArmorPlate(0.088, 0.068, 0.31, -1.05, 2.1, 0.016, 20),
      palette.gearWhitePad,
      `ShinGuardPlate_${suffix}`
    );
    shinPlate.position.set(0, -0.19, 0.008);
    sgGroup.add(shinPlate);

    // Segmented knee-to-shin impact pad & team accent stripe
    const topCap = makeMesh(
      createCurvedArmorPlate(0.092, 0.088, 0.055, -0.92, 1.84, 0.02, 18),
      palette.teamPrimary,
      `ShinGuardTopCap_${suffix}`
    );
    topCap.position.set(0, -0.055, 0.01);
    sgGroup.add(topCap);

    const centerRidge = makeMesh(
      new THREE.BoxGeometry(0.028, 0.25, 0.018),
      palette.teamAccent,
      `ShinGuardRidge_${suffix}`
    );
    centerRidge.position.set(0, -0.205, 0.094);
    sgGroup.add(centerRidge);

    // Two elastic rear straps wrapping over the dobok calf
    [-0.1, -0.285].forEach((yStrap, idx) => {
      const strap = makeMesh(
        new THREE.TorusGeometry(0.082 - idx * 0.012, 0.0085, 8, 22),
        palette.gearStrapDark,
        `ShinStrap_${suffix}_${idx}`
      );
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, yStrap, 0);
      sgGroup.add(strap);
    });
  });

  // --- F. INSTEP / ELECTRONIC FOOT PROTECTORS (護腳背 / 電子腳套) ---
  ['L', 'R'].forEach((suffix) => {
    const leg = suffix === 'L' ? bones.legL : bones.legR;

    const footGroup = new THREE.Group();
    footGroup.name = `Gear_InstepGuard_${suffix}`;
    leg.foot.add(footGroup);
    layers.instepGuards.push(footGroup);

    // Padded instep shield over top of foot
    const instepPad = makeMesh(
      new THREE.BoxGeometry(0.088, 0.026, 0.115),
      palette.gearWhitePad,
      `InstepShield_${suffix}`
    );
    instepPad.position.set(0, -0.028, 0.072);
    instepPad.rotation.x = 0.22;
    footGroup.add(instepPad);

    // Team-colored electronic sensor strip on instep
    const sensorPatch = makeMesh(
      new THREE.BoxGeometry(0.056, 0.012, 0.075),
      palette.teamPrimary,
      `InstepSensorPatch_${suffix}`
    );
    sensorPatch.position.set(0, -0.016, 0.074);
    sensorPatch.rotation.x = 0.22;
    footGroup.add(sensorPatch);

    const sensorDot = makeMesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.006, 14),
      palette.sensorGlow,
      `InstepSensorGlow_${suffix}`
    );
    sensorDot.position.set(0, -0.01, 0.074);
    sensorDot.rotation.x = 0.22;
    footGroup.add(sensorDot);

    // Ankle cuff & under-arch elastic loop
    const ankleCuff = makeMesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.038, 18),
      palette.gearStrapDark,
      `InstepAnkleCuff_${suffix}`
    );
    ankleCuff.position.set(0, 0.008, 0);
    footGroup.add(ankleCuff);

    const archBand = makeMesh(
      new THREE.TorusGeometry(0.046, 0.0065, 8, 18),
      palette.gearStrapDark,
      `InstepArchStrap_${suffix}`
    );
    archBand.rotation.y = Math.PI / 2;
    archBand.position.set(0, -0.048, 0.068);
    footGroup.add(archBand);
  });

  return {
    layers,
    beltTailL,
    beltTailR,
  };
}
