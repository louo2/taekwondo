import * as THREE from './three.module.js';

/**
 * Helper to create a smooth sculpted limb segment along the Y axis (from y=0 down to y=-length).
 */
function createSculptedLimb(length, profilePoints, radialSegments = 24) {
  const pts = profilePoints.map(([r, t]) => new THREE.Vector2(r, -t * length));
  const geom = new THREE.LatheGeometry(pts, radialSegments);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper to place a mesh with shadow casting/receiving enabled.
 */
function makeMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds an articulated cybernetic hand with palm shell and 5 jointed fingers.
 */
function buildHand(sideSign, palette) {
  const handGroup = new THREE.Group();
  handGroup.name = sideSign > 0 ? 'HandMesh_L' : 'HandMesh_R';

  // Palm armor shell
  const palmGeo = new THREE.BoxGeometry(0.038, 0.088, 0.072);
  const palm = makeMesh(palmGeo, palette.shellWhite, 'PalmShell');
  palm.position.set(0, -0.046, 0.004);
  handGroup.add(palm);

  // Dark inner palm pad
  const innerPad = makeMesh(
    new THREE.BoxGeometry(0.016, 0.074, 0.06),
    palette.jointBlack,
    'PalmInnerPad'
  );
  innerPad.position.set(-sideSign * 0.014, -0.046, 0.004);
  handGroup.add(innerPad);

  // 4 fingers (index -> pinky)
  const fingerSpecs = [
    { z: 0.026, len: 0.074, r: 0.0085 },
    { z: 0.009, len: 0.082, r: 0.0088 },
    { z: -0.008, len: 0.076, r: 0.0084 },
    { z: -0.024, len: 0.062, r: 0.0074 },
  ];

  fingerSpecs.forEach((f, idx) => {
    const fingerPivot = new THREE.Group();
    fingerPivot.position.set(0, -0.088, f.z);
    // Natural relaxed curl
    fingerPivot.rotation.z = sideSign * -0.22;

    const knuckle = makeMesh(
      new THREE.SphereGeometry(f.r * 1.05, 10, 10),
      palette.jointBlack,
      `Knuckle_${idx}`
    );
    fingerPivot.add(knuckle);

    const prox = makeMesh(
      new THREE.CapsuleGeometry(f.r * 0.9, f.len * 0.44, 4, 10),
      palette.shellWhite,
      `FingerProx_${idx}`
    );
    prox.position.set(0, -f.len * 0.28, 0);
    fingerPivot.add(prox);

    const midJoint = new THREE.Group();
    midJoint.position.set(0, -f.len * 0.56, 0);
    midJoint.rotation.z = sideSign * -0.35;

    const midSphere = makeMesh(
      new THREE.SphereGeometry(f.r * 0.9, 8, 8),
      palette.jointBlack
    );
    midJoint.add(midSphere);

    const dist = makeMesh(
      new THREE.CapsuleGeometry(f.r * 0.78, f.len * 0.36, 4, 10),
      palette.shellWhite,
      `FingerDist_${idx}`
    );
    dist.position.set(0, -f.len * 0.24, 0);
    midJoint.add(dist);

    fingerPivot.add(midJoint);
    handGroup.add(fingerPivot);
  });

  // Thumb
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-sideSign * 0.012, -0.032, 0.038);
  thumbPivot.rotation.set(0.45, 0, sideSign * -0.25);

  const thumbBase = makeMesh(
    new THREE.SphereGeometry(0.01, 10, 10),
    palette.jointBlack
  );
  thumbPivot.add(thumbBase);

  const thumbBody = makeMesh(
    new THREE.CapsuleGeometry(0.0095, 0.038, 4, 10),
    palette.shellWhite,
    'Thumb'
  );
  thumbBody.position.set(0, -0.026, 0);
  thumbPivot.add(thumbBody);

  handGroup.add(thumbPivot);
  return handGroup;
}

/**
 * Builds the reference cybernetic combat humanoid (white glossy shell, black mechanical joints,
 * gold chest emblem) with a hierarchical articulated skeleton.
 */
export function buildCombatHumanoid(palette) {
  const root = new THREE.Group();
  root.name = 'CombatHumanoidRoot';

  const bodyMeshGroup = new THREE.Group();
  bodyMeshGroup.name = 'HumanoidBaseBody';

  // --- PELVIS ---
  const pelvis = new THREE.Group();
  pelvis.name = 'Bone_Pelvis';
  pelvis.position.set(0, 0.96, 0);
  root.add(pelvis);

  // Pelvis core shell
  const pelvisShell = makeMesh(
    createSculptedLimb(
      0.19,
      [
        [0.125, -0.25],
        [0.145, 0.0],
        [0.138, 0.45],
        [0.095, 0.88],
        [0.055, 1.0],
      ],
      28
    ),
    palette.shellWhite,
    'PelvisShell'
  );
  pelvisShell.scale.set(1.12, 1, 0.78);
  pelvisShell.position.y = 0.08;
  pelvis.add(pelvisShell);

  // Black mechanical waist ring
  const waistCore = makeMesh(
    new THREE.CylinderGeometry(0.118, 0.112, 0.06, 24),
    palette.jointBlack,
    'WaistJointCore'
  );
  waistCore.scale.set(1.1, 1, 0.76);
  waistCore.position.y = 0.09;
  pelvis.add(waistCore);

  // --- SPINE LOWER / ABDOMEN ---
  const spineLower = new THREE.Group();
  spineLower.name = 'Bone_SpineLower';
  spineLower.position.set(0, 0.09, 0);
  pelvis.add(spineLower);

  const abdomenShell = makeMesh(
    createSculptedLimb(
      0.19,
      [
        [0.142, 0.0],
        [0.132, 0.45],
        [0.126, 0.85],
        [0.12, 1.0],
      ],
      28
    ),
    palette.shellWhite,
    'AbdomenShell'
  );
  abdomenShell.scale.set(1.1, 1, 0.76);
  abdomenShell.position.y = 0.17;
  spineLower.add(abdomenShell);

  // --- CHEST / RIB CAGE ---
  const chest = new THREE.Group();
  chest.name = 'Bone_Chest';
  chest.position.set(0, 0.17, 0);
  spineLower.add(chest);

  const chestShell = makeMesh(
    createSculptedLimb(
      0.27,
      [
        [0.085, 0.0],
        [0.168, 0.16],
        [0.192, 0.42],
        [0.176, 0.76],
        [0.144, 1.0],
      ],
      32
    ),
    palette.shellWhite,
    'ChestArmorShell'
  );
  chestShell.scale.set(1.18, 1, 0.78);
  chestShell.position.y = 0.25;
  chest.add(chestShell);

  // Pectoral armor plates subtle sculpting
  [-1, 1].forEach((s) => {
    const pec = makeMesh(
      new THREE.SphereGeometry(0.092, 20, 16),
      palette.shellWhite,
      s > 0 ? 'PecPlate_L' : 'PecPlate_R'
    );
    pec.scale.set(1.05, 0.82, 0.56);
    pec.position.set(s * 0.084, 0.155, 0.094);
    pec.rotation.y = s * -0.18;
    chest.add(pec);
  });

  // Signature Golden Circular Chest Emblem (from reference image!)
  const emblemGroup = new THREE.Group();
  emblemGroup.name = 'ReferenceGoldEmblem';
  emblemGroup.position.set(0, 0.168, 0.142);
  emblemGroup.rotation.x = -0.12;

  const emblemBase = makeMesh(
    new THREE.CylinderGeometry(0.04, 0.042, 0.012, 28),
    palette.chestGold,
    'EmblemDisc'
  );
  emblemBase.rotation.x = Math.PI / 2;
  emblemGroup.add(emblemBase);

  const emblemRim = makeMesh(
    new THREE.TorusGeometry(0.038, 0.0045, 12, 28),
    palette.jointGunmetal,
    'EmblemRim'
  );
  emblemRim.position.z = 0.004;
  emblemGroup.add(emblemRim);

  const emblemCore = makeMesh(
    new THREE.OctahedronGeometry(0.018, 0),
    palette.jointBlack,
    'EmblemInnerMotif'
  );
  emblemCore.scale.set(1, 1, 0.35);
  emblemCore.position.z = 0.005;
  emblemGroup.add(emblemCore);

  chest.add(emblemGroup);

  // --- NECK & HEAD ---
  const neck = new THREE.Group();
  neck.name = 'Bone_Neck';
  neck.position.set(0, 0.255, 0.005);
  chest.add(neck);

  const neckColumn = makeMesh(
    new THREE.CylinderGeometry(0.052, 0.062, 0.1, 20),
    palette.jointBlack,
    'NeckMechanicalColumn'
  );
  neckColumn.position.y = 0.045;
  neck.add(neckColumn);

  const neckCollarShell = makeMesh(
    new THREE.CylinderGeometry(0.056, 0.065, 0.048, 20),
    palette.shellWhite,
    'NeckArmorCollar'
  );
  neckCollarShell.position.y = 0.055;
  neck.add(neckCollarShell);

  const head = new THREE.Group();
  head.name = 'Bone_Head';
  head.position.set(0, 0.095, 0.008);
  neck.add(head);

  // Cranium + smooth faceless visor from reference image
  const cranium = makeMesh(
    new THREE.SphereGeometry(0.098, 28, 24),
    palette.shellWhite,
    'HeadCranium'
  );
  cranium.scale.set(0.86, 1.12, 0.98);
  cranium.position.set(0, 0.108, -0.005);
  head.add(cranium);

  const faceMask = makeMesh(
    createSculptedLimb(
      0.165,
      [
        [0.08, 0.0],
        [0.082, 0.32],
        [0.072, 0.66],
        [0.048, 0.9],
        [0.015, 1.0],
      ],
      24
    ),
    palette.shellWhite,
    'HeadFaceplate'
  );
  faceMask.scale.set(0.84, 1, 0.88);
  faceMask.position.set(0, 0.16, 0.014);
  head.add(faceMask);

  // Subtle dark ear/temple tech inserts
  [-1, 1].forEach((s) => {
    const temple = makeMesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.014, 16),
      palette.jointBlack,
      s > 0 ? 'HeadTemple_L' : 'HeadTemple_R'
    );
    temple.rotation.z = Math.PI / 2;
    temple.position.set(s * 0.078, 0.095, -0.004);
    head.add(temple);
  });

  // --- ARMS (Left = +X, Right = -X) ---
  const createArm = (sideSign) => {
    const suffix = sideSign > 0 ? 'L' : 'R';
    const shoulder = new THREE.Group();
    shoulder.name = `Bone_Shoulder_${suffix}`;
    shoulder.position.set(sideSign * 0.215, 0.215, 0);
    chest.add(shoulder);

    // Black shoulder socket ball
    const shoulderJoint = makeMesh(
      new THREE.SphereGeometry(0.056, 18, 16),
      palette.jointBlack,
      `ShoulderJoint_${suffix}`
    );
    shoulder.add(shoulderJoint);

    // Deltoid armor cap
    const deltoid = makeMesh(
      new THREE.SphereGeometry(0.068, 20, 16),
      palette.shellWhite,
      `DeltoidCap_${suffix}`
    );
    deltoid.scale.set(0.88, 1.15, 0.92);
    deltoid.position.set(sideSign * 0.018, -0.032, 0);
    shoulder.add(deltoid);

    const upperArm = new THREE.Group();
    upperArm.name = `Bone_UpperArm_${suffix}`;
    shoulder.add(upperArm);

    const upperArmMesh = makeMesh(
      createSculptedLimb(
        0.265,
        [
          [0.052, 0.0],
          [0.056, 0.35],
          [0.049, 0.72],
          [0.041, 0.95],
          [0.032, 1.0],
        ],
        20
      ),
      palette.shellWhite,
      `UpperArmShell_${suffix}`
    );
    upperArmMesh.position.set(sideSign * 0.01, -0.015, 0);
    upperArm.add(upperArmMesh);

    const elbow = new THREE.Group();
    elbow.name = `Bone_Elbow_${suffix}`;
    elbow.position.set(sideSign * 0.01, -0.28, 0);
    upperArm.add(elbow);

    const elbowJoint = makeMesh(
      new THREE.CylinderGeometry(0.038, 0.038, 0.062, 16),
      palette.jointBlack,
      `ElbowJoint_${suffix}`
    );
    elbowJoint.rotation.z = Math.PI / 2;
    elbow.add(elbowJoint);

    const forearm = new THREE.Group();
    forearm.name = `Bone_Forearm_${suffix}`;
    elbow.add(forearm);

    const forearmMesh = makeMesh(
      createSculptedLimb(
        0.255,
        [
          [0.042, 0.0],
          [0.048, 0.22],
          [0.041, 0.58],
          [0.031, 0.92],
          [0.025, 1.0],
        ],
        20
      ),
      palette.shellWhite,
      `ForearmShell_${suffix}`
    );
    forearm.add(forearmMesh);

    const wrist = new THREE.Group();
    wrist.name = `Bone_Wrist_${suffix}`;
    wrist.position.set(0, -0.255, 0);
    forearm.add(wrist);

    const wristRing = makeMesh(
      new THREE.CylinderGeometry(0.027, 0.027, 0.022, 14),
      palette.jointBlack,
      `WristJoint_${suffix}`
    );
    wrist.add(wristRing);

    const hand = new THREE.Group();
    hand.name = `Bone_Hand_${suffix}`;
    wrist.add(hand);
    hand.add(buildHand(sideSign, palette));

    return { shoulder, upperArm, elbow, forearm, wrist, hand };
  };

  const armL = createArm(1);
  const armR = createArm(-1);

  // --- LEGS (Left = +X, Right = -X) ---
  const createLeg = (sideSign) => {
    const suffix = sideSign > 0 ? 'L' : 'R';
    const hip = new THREE.Group();
    hip.name = `Bone_Hip_${suffix}`;
    hip.position.set(sideSign * 0.108, -0.02, 0);
    pelvis.add(hip);

    // Signature black hip-groin socket ring (as seen on reference humanoid)
    const hipSocket = makeMesh(
      new THREE.SphereGeometry(0.068, 18, 16),
      palette.jointBlack,
      `HipJoint_${suffix}`
    );
    hip.add(hipSocket);

    const thigh = new THREE.Group();
    thigh.name = `Bone_Thigh_${suffix}`;
    hip.add(thigh);

    const thighMesh = makeMesh(
      createSculptedLimb(
        0.43,
        [
          [0.064, 0.0],
          [0.088, 0.2],
          [0.084, 0.52],
          [0.066, 0.85],
          [0.052, 1.0],
        ],
        24
      ),
      palette.shellWhite,
      `ThighShell_${suffix}`
    );
    thighMesh.scale.set(0.95, 1, 1.04);
    thigh.add(thighMesh);

    const knee = new THREE.Group();
    knee.name = `Bone_Knee_${suffix}`;
    knee.position.set(0, -0.43, 0);
    thigh.add(knee);

    // Black mechanical knee joint + white floating patella plate
    const kneeJoint = makeMesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.076, 18),
      palette.jointBlack,
      `KneeJoint_${suffix}`
    );
    kneeJoint.rotation.z = Math.PI / 2;
    knee.add(kneeJoint);

    const patella = makeMesh(
      new THREE.SphereGeometry(0.036, 14, 12),
      palette.shellWhite,
      `Kneecap_${suffix}`
    );
    patella.scale.set(0.85, 1.05, 0.6);
    patella.position.set(0, 0.005, 0.046);
    knee.add(patella);

    const shin = new THREE.Group();
    shin.name = `Bone_Shin_${suffix}`;
    knee.add(shin);

    const shinMesh = makeMesh(
      createSculptedLimb(
        0.42,
        [
          [0.049, 0.0],
          [0.062, 0.26],
          [0.055, 0.54],
          [0.039, 0.88],
          [0.032, 1.0],
        ],
        22
      ),
      palette.shellWhite,
      `ShinShell_${suffix}`
    );
    shinMesh.scale.set(0.92, 1, 1.06);
    shin.add(shinMesh);

    const ankle = new THREE.Group();
    ankle.name = `Bone_Ankle_${suffix}`;
    ankle.position.set(0, -0.42, 0);
    shin.add(ankle);

    // Black ankle collar (matches reference image)
    const ankleJoint = makeMesh(
      new THREE.SphereGeometry(0.036, 14, 12),
      palette.jointBlack,
      `AnkleJoint_${suffix}`
    );
    ankle.add(ankleJoint);

    const foot = new THREE.Group();
    foot.name = `Bone_Foot_${suffix}`;
    ankle.add(foot);

    // Foot sculpted heel + arch + forefoot resting cleanly at y = -0.09 (total leg = 0.94 from hip y=0.94)
    const heel = makeMesh(
      new THREE.BoxGeometry(0.072, 0.068, 0.095),
      palette.shellWhite,
      `FootHeel_${suffix}`
    );
    heel.position.set(0, -0.048, -0.008);
    foot.add(heel);

    const midfoot = makeMesh(
      new THREE.BoxGeometry(0.076, 0.052, 0.105),
      palette.shellWhite,
      `FootArch_${suffix}`
    );
    midfoot.position.set(0, -0.06, 0.075);
    midfoot.rotation.x = 0.12;
    foot.add(midfoot);

    const toeCap = makeMesh(
      new THREE.BoxGeometry(0.078, 0.034, 0.062),
      palette.shellWhite,
      `FootToe_${suffix}`
    );
    toeCap.position.set(0, -0.073, 0.145);
    foot.add(toeCap);

    // Dark mechanical foot hinge
    const toeJoint = makeMesh(
      new THREE.BoxGeometry(0.068, 0.016, 0.018),
      palette.jointBlack,
      `FootToeJoint_${suffix}`
    );
    toeJoint.position.set(0, -0.072, 0.114);
    foot.add(toeJoint);

    return { hip, thigh, knee, shin, ankle, foot };
  };

  const legL = createLeg(1);
  const legR = createLeg(-1);

  return {
    root,
    bones: {
      pelvis,
      spineLower,
      chest,
      neck,
      head,
      armL,
      armR,
      legL,
      legR,
    },
  };
}
