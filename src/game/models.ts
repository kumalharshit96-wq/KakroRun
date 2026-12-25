import * as THREE from 'three';
import { TextureLibrary } from './textures';
import { BotId } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  helmetGroup: THREE.Group;
  shieldRing: THREE.Mesh;
  scootyGroup: THREE.Group;
  scootyAuraRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  shirtMeshes: THREE.MeshStandardMaterial[];
}

export function createHeroCharacter(textures: TextureLibrary): CharacterRig {
  return buildRunnerRig({
    textures,
    shirtFront: textures.heroShirtFront,
    shirtBack: textures.heroShirtBack,
    shirtColor: 0x183b61,
    pantsColor: 0x26446b,
    shoeColor: 0xf1f5f9,
    skinColor: 0xcf9b76,
    hairColor: 0x1f1916,
  });
}

export function createBotCharacter(
  textures: TextureLibrary,
  botId: BotId
): CharacterRig & { nameTag: THREE.Sprite } {
  const isKakraKing = botId === 'kakra_king';
  const rig = buildRunnerRig({
    textures,
    shirtFront: isKakraKing ? textures.kakraKingShirt : textures.babuKingShirt,
    shirtBack: isKakraKing ? textures.kakraKingShirt : textures.babuKingShirt,
    shirtColor: isKakraKing ? 0x15803d : 0xea580c,
    pantsColor: isKakraKing ? 0x14532d : 0x431407,
    shoeColor: isKakraKing ? 0xbef264 : 0xfacc15,
    skinColor: isKakraKing ? 0xc7926b : 0xbe8860,
    hairColor: 0x191512,
  });

  const tagMat = new THREE.SpriteMaterial({
    map: isKakraKing ? textures.kakraKingTag : textures.babuKingTag,
    transparent: true,
    depthTest: false,
  });
  const nameTag = new THREE.Sprite(tagMat);
  nameTag.position.set(0, 2.52, 0);
  nameTag.scale.set(1.72, 0.48, 1);
  nameTag.renderOrder = 10;
  rig.root.add(nameTag);

  return { ...rig, nameTag };
}

export function createBabuCharacter(textures: TextureLibrary): CharacterRig {
  return buildRunnerRig({
    textures,
    shirtFront: textures.babuShirt,
    shirtBack: textures.babuShirt,
    shirtColor: 0xeab308,
    pantsColor: 0x334155,
    shoeColor: 0xef4444,
    skinColor: 0xc68e66,
    hairColor: 0x191512,
  });
}

function buildRunnerRig(opts: {
  textures: TextureLibrary;
  shirtFront: THREE.CanvasTexture;
  shirtBack: THREE.CanvasTexture;
  shirtColor: number;
  pantsColor: number;
  shoeColor: number;
  skinColor: number;
  hairColor: number;
}): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor,
    roughness: 0.68,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts.hairColor,
    roughness: 0.85,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: opts.pantsColor,
    roughness: 0.88,
    metalness: 0.02,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: opts.shoeColor,
    roughness: 0.52,
    metalness: 0.08,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.9,
    metalness: 0.02,
  });
  const shirtSideMat = new THREE.MeshStandardMaterial({
    color: opts.shirtColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const shirtFrontMat = new THREE.MeshStandardMaterial({
    map: opts.shirtFront,
    roughness: 0.76,
    metalness: 0.02,
  });
  const shirtBackMat = new THREE.MeshStandardMaterial({
    map: opts.shirtBack,
    roughness: 0.76,
    metalness: 0.02,
  });

  // Torso (faces -Z during run, so +Z is the player's BACK facing the camera!)
  const torsoGeo = new THREE.BoxGeometry(0.58, 0.68, 0.34);
  const torso = new THREE.Mesh(torsoGeo, [
    shirtSideMat,
    shirtSideMat,
    shirtSideMat,
    shirtSideMat,
    shirtBackMat,   // +Z faces chase camera
    shirtFrontMat,  // -Z faces downrange
  ]);
  torso.position.y = 1.2;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Pelvis / belt band
  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.11, 0.33),
    new THREE.MeshStandardMaterial({ color: 0x2a1f16, roughness: 0.5, metalness: 0.2 })
  );
  belt.position.y = 0.83;
  bodyPivot.add(belt);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.16, 10), skinMat);
  neck.position.y = 1.59;
  bodyPivot.add(neck);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.y = 1.66;
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.38), skinMat);
  head.position.y = 0.2;
  head.castShadow = true;
  headPivot.add(head);

  // Hair cap (textured volume on top, sides, and back)
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.14, 0.41), hairMat);
  hairTop.position.set(0, 0.41, 0.01);
  headPivot.add(hairTop);

  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.12), hairMat);
  hairBack.position.set(0, 0.27, 0.17);
  headPivot.add(hairBack);

  // Ears
  const earGeo = new THREE.BoxGeometry(0.06, 0.12, 0.08);
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.21, 0.2, 0);
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.21, 0.2, 0);
  headPivot.add(leftEar, rightEar);

  // Face details on -Z (front) so they are visible on Title / intro close-up!
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 });
  const eyeGeo = new THREE.BoxGeometry(0.055, 0.05, 0.03);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.085, 0.24, -0.195);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.085, 0.24, -0.195);
  headPivot.add(leftEye, rightEye);

  // Brows
  const browGeo = new THREE.BoxGeometry(0.085, 0.028, 0.032);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.085, 0.295, -0.198);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.085, 0.295, -0.198);
  headPivot.add(leftBrow, rightBrow);

  // Nose
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.07), skinMat);
  nose.position.set(0, 0.18, -0.21);
  headPivot.add(nose);

  // Signature mustache!
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), hairMat);
  mustache.position.set(0, 0.115, -0.198);
  headPivot.add(mustache);

  // Smash Helmet (toggled when Helmet mode is active)
  const helmetGroup = new THREE.Group();
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.285, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.2,
      metalness: 0.55,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
    })
  );
  helmetShell.position.set(0, 0.24, 0.01);
  helmetGroup.add(helmetShell);

  const helmetStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.26, 0.54),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.25,
      metalness: 0.72,
      emissive: 0xca8a04,
      emissiveIntensity: 0.35,
    })
  );
  helmetStripe.position.set(0, 0.38, 0.01);
  helmetGroup.add(helmetStripe);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.11, 0.12),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.9,
    })
  );
  visor.position.set(0, 0.24, -0.22);
  helmetGroup.add(visor);
  helmetGroup.visible = false;
  headPivot.add(helmetGroup);

  // Golden smash shield ring around runner
  const shieldRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.82, 0.055, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.8,
      transparent: true,
      opacity: 0.88,
    })
  );
  shieldRing.rotation.x = Math.PI / 2;
  shieldRing.position.y = 0.92;
  shieldRing.visible = false;
  root.add(shieldRing);

  // Rideable Scooty mount (HIDDEN at run start — unlocked only by picking up grounded Scooty!)
  const scootyGroup = new THREE.Group();
  const sPaint = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.28, metalness: 0.45 });
  const sAccent = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.3 });
  const sDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.86, metalness: 0.12 });
  const sChrome = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.2, metalness: 0.88 });
  const sHeadlight = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.5,
  });

  const sDeck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 1.55), sDark);
  sDeck.position.set(0, 0.28, 0);
  const sRear = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.9), sPaint);
  sRear.position.set(0, 0.56, 0.38);
  sRear.castShadow = true;
  const sSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.78), sDark);
  sSeat.position.set(0, 0.86, 0.28);
  const sFront = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.88, 0.34), sPaint);
  sFront.position.set(0, 0.66, -0.66);
  sFront.castShadow = true;
  const sStripe = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.36), sAccent);
  sStripe.position.set(0, 0.76, -0.66);
  const sBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.09), sChrome);
  sBar.position.set(0, 1.15, -0.6);
  const sLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 10), sHeadlight);
  sLamp.rotation.x = Math.PI / 2;
  sLamp.position.set(0, 1.06, -0.82);

  const sWheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.2, 12);
  sWheelGeo.rotateZ(Math.PI / 2);
  const sWF = new THREE.Mesh(sWheelGeo, sDark);
  sWF.position.set(0, 0.26, -0.68);
  const sWB = new THREE.Mesh(sWheelGeo, sDark);
  sWB.position.set(0, 0.26, 0.64);
  scootyGroup.add(sDeck, sRear, sSeat, sFront, sStripe, sBar, sLamp, sWF, sWB);
  scootyGroup.visible = false;
  root.add(scootyGroup);

  const scootyAuraRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.05, 8, 28),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.6,
      transparent: true,
      opacity: 0.85,
    })
  );
  scootyAuraRing.rotation.x = Math.PI / 2;
  scootyAuraRing.position.y = 0.2;
  scootyAuraRing.visible = false;
  root.add(scootyAuraRing);

  // Arms
  function makeArm(side: -1 | 1): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.39, 1.48, 0);

    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.24, 0.19), shirtSideMat);
    sleeve.position.y = -0.1;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.34, 0.145), skinMat);
    forearm.position.y = -0.37;
    forearm.castShadow = true;
    pivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.13), skinMat);
    hand.position.y = -0.57;
    pivot.add(hand);

    return pivot;
  }

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyPivot.add(leftArm, rightArm);

  // Legs
  function makeLeg(side: -1 | 1): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.16, 0.8, 0);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.64, 0.22), pantsMat);
    leg.position.y = -0.32;
    leg.castShadow = true;
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.34), shoeMat);
    shoe.position.set(0, -0.71, -0.05);
    shoe.castShadow = true;
    pivot.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.045, 0.35), soleMat);
    sole.position.set(0, -0.78, -0.05);
    pivot.add(sole);

    return pivot;
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // Grounded contact shadow decal
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({
      map: opts.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  return {
    root,
    bodyPivot,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    helmetGroup,
    shieldRing,
    scootyGroup,
    scootyAuraRing,
    contactShadow,
    shirtMeshes: [shirtSideMat, shirtFrontMat, shirtBackMat],
  };
}

export function createKakraPickup(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();

  // Slightly curved cucumber using TubeGeometry
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.36, 0.05),
    new THREE.Vector3(0, -0.1, -0.04),
    new THREE.Vector3(0, 0.18, -0.02),
    new THREE.Vector3(0, 0.4, 0.09),
  ]);
  const bodyGeo = new THREE.TubeGeometry(curve, 10, 0.135, 9, false);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: textures.kakraSkin,
    roughness: 0.32,
    metalness: 0.05,
    emissive: 0x166534,
    emissiveIntensity: 0.28,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  g.add(body);

  // Rounded tips
  const tipGeo = new THREE.SphereGeometry(0.125, 8, 8);
  const bottomTip = new THREE.Mesh(tipGeo, bodyMat);
  bottomTip.position.set(0, -0.36, 0.05);
  const topTip = new THREE.Mesh(tipGeo, bodyMat);
  topTip.position.set(0, 0.4, 0.09);
  g.add(bottomTip, topTip);

  // Little brown stem
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.04, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: 0x5d4022, roughness: 0.9 })
  );
  stem.position.set(0, 0.51, 0.12);
  stem.rotation.x = 0.35;
  g.add(stem);

  // Halo ring for clear arcade pickup readability
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.032, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0x86efac, transparent: true, opacity: 0.52 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.35;
  g.add(halo);

  g.rotation.z = 0.3;
  return g;
}

export function createHelmetPickup(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();

  const redMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.18,
    metalness: 0.55,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.4,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.78,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.92,
  });

  // Grounded golden glow halo
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.06, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.08;
  g.add(halo);

  // Soft shadow disc
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);

  const inner = new THREE.Group();
  inner.position.y = 0.78;
  inner.scale.setScalar(1.55);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.72),
    redMat
  );
  dome.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.62), goldMat);
  stripe.position.set(0, 0.15, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 18), goldMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.04;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), visorMat);
  visor.position.set(0, 0.02, 0.26);

  inner.add(dome, stripe, rim, visor);
  g.add(inner);

  return g;
}

export function createScootyPickup(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();

  // Glowing cyan grounded ring
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.065, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.88 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.08;
  g.add(halo);

  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  g.add(sh);

  const paint = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.25,
    metalness: 0.45,
    emissive: 0x0e7490,
    emissiveIntensity: 0.35,
  });
  const accent = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.32, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.12 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.88 });

  const inner = new THREE.Group();
  inner.position.y = 0.28;
  inner.scale.setScalar(0.95);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 1.38), paint);
  body.position.y = 0.48;
  body.castShadow = true;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.68), dark);
  seat.position.set(0, 0.82, 0.14);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), accent);
  stem.position.set(0, 0.86, -0.54);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.08), chrome);
  bar.position.set(0, 1.2, -0.54);

  const wGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 10);
  wGeo.rotateZ(Math.PI / 2);
  const wF = new THREE.Mesh(wGeo, dark);
  wF.position.set(0, 0.24, -0.56);
  const wB = new THREE.Mesh(wGeo, dark);
  wB.position.set(0, 0.24, 0.52);

  inner.add(body, seat, stem, bar, wF, wB);
  g.add(inner);

  return g;
}

export function createCrateObstacle(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    map: textures.crate,
    roughness: 0.85,
    metalness: 0.06,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.42,
    metalness: 0.72,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.12, 1.25), mat);
  box.position.y = 0.56;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  // Corner brackets
  const brGeo = new THREE.BoxGeometry(0.14, 1.16, 0.14);
  for (const sx of [-0.74, 0.74]) {
    for (const sz of [-0.59, 0.59]) {
      const br = new THREE.Mesh(brGeo, metalMat);
      br.position.set(sx, 0.56, sz);
      g.add(br);
    }
  }

  // Contact shadow
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05, 1.65),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.025;
  g.add(sh);

  return g;
}

export function createRoadblockObstacle(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
  const boardMat = new THREE.MeshStandardMaterial({
    map: textures.barricade,
    roughness: 0.62,
    metalness: 0.08,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  // Left & Right A-frame steel legs
  for (const sx of [-0.82, 0.82]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.18, 0.1), legMat);
    legF.position.set(sx, 0.56, -0.22);
    legF.rotation.x = -0.26;
    legF.castShadow = true;
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.18, 0.1), legMat);
    legB.position.set(sx, 0.56, 0.22);
    legB.rotation.x = 0.26;
    legB.castShadow = true;
    g.add(legF, legB);

    // Hazard beacon lamp on top
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 8), lampMat);
    lamp.position.set(sx, 1.24, 0);
    g.add(lamp);
  }

  // Two striped horizontal boards
  const topBoard = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.34, 0.14), boardMat);
  topBoard.position.y = 0.94;
  topBoard.castShadow = true;
  const botBoard = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.26, 0.14), boardMat);
  botBoard.position.y = 0.48;
  botBoard.castShadow = true;
  g.add(topBoard, botBoard);

  return g;
}

export function createTrafficConeObstacle(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.05 });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.38,
    metalness: 0.08,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.25,
    emissive: 0x334155,
    emissiveIntensity: 0.15,
  });

  // Render a lively cluster of 2 cones side-by-side in the lane for crisp readability
  const offsets = [-0.46, 0.46];
  for (const ox of offsets) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), rubberMat);
    base.position.set(ox, 0.05, 0);
    base.castShadow = true;

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.92, 12), orangeMat);
    cone.position.set(ox, 0.54, 0);
    cone.castShadow = true;

    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.165, 0.11, 12), whiteMat);
    band1.position.set(ox, 0.56, 0);

    const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.112, 0.09, 12), whiteMat);
    band2.position.set(ox, 0.78, 0);

    g.add(base, cone, band1, band2);
  }

  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.9),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.025;
  g.add(sh);

  return g;
}

export function createSlideGantryObstacle(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.76 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.12 });
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.slideSign,
    roughness: 0.45,
    metalness: 0.18,
  });

  // Twin side posts with bottom yellow bases
  for (const sx of [-1.18, 1.18]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.5), baseMat);
    base.position.set(sx, 0.12, 0);
    base.castShadow = true;

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.55, 0.15), steelMat);
    post.position.set(sx, 1.38, 0);
    post.castShadow = true;

    g.add(base, post);
  }

  // Overhead signboard positioned so sliding clears cleanly (bottom edge ≈ 1.18m)
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.05, 0.22), signMat);
  board.position.y = 1.78;
  board.castShadow = true;
  g.add(board);

  // Top steel cap beam
  const cap = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.14, 0.28), steelMat);
  cap.position.y = 2.36;
  g.add(cap);

  return g;
}

export function createAutoRickshawObstacle(textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();

  const tealMat = new THREE.MeshStandardMaterial({ color: 0x1e6068, roughness: 0.4, metalness: 0.25 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.36, metalness: 0.18 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.88 });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.8,
    roughness: 0.25,
  });

  // Lower yellow chassis skirt
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 2.55), yellowMat);
  lower.position.set(0, 0.66, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Upper teal cabin walls
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.95, 2.3), tealMat);
  cabin.position.set(0, 1.48, 0.08);
  cabin.castShadow = true;
  g.add(cabin);

  // Rear window facing chase camera (+Z)
  const backWin = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.56, 0.06), glassMat);
  backWin.position.set(0, 1.54, 1.24);
  g.add(backWin);

  // Windshield on -Z
  const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.6, 0.06), glassMat);
  frontWin.position.set(0, 1.52, -1.08);
  g.add(frontWin);

  // Curved overhanging canopy roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.2, 2.68), yellowMat);
  roof.position.set(0, 2.04, 0.06);
  roof.castShadow = true;
  g.add(roof);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 2.34), tealMat);
  roofCap.position.set(0, 2.18, 0.06);
  g.add(roofCap);

  // Front nose fairing
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.64, 0.5), tealMat);
  nose.position.set(0, 0.62, -1.38);
  nose.castShadow = true;
  g.add(nose);

  // Rear bumper & tail lights
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 0.14), rimMat);
  bumper.position.set(0, 0.36, 1.32);
  g.add(bumper);

  for (const sx of [-0.62, 0.62]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), tailMat);
    tl.position.set(sx, 0.68, 1.29);
    g.add(tl);
  }

  // 3 rubber wheels with metallic rims
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 8);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelPositions: [number, number, number][] = [
    [-0.86, 0.32, 0.72],
    [0.86, 0.32, 0.72],
    [0, 0.32, -1.25],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, wy, wz);
    g.add(w, r);
  }

  // Contact shadow
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.45, 3.35),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.025;
  g.add(sh);

  return g;
}

const WALL_COLORS = [0xe8dcc4, 0xd8a888, 0xc3d5c5, 0xead49c, 0xdccbb8, 0xceb298];
const AWNING_COLORS = [0xb91c1c, 0x0f766e, 0xd97706, 0x1d4ed8, 0x15803d];

export function createShopBuilding(
  textures: TextureLibrary,
  index: number,
  side: -1 | 1
): THREE.Group {
  const g = new THREE.Group();
  const width = 5.4;
  const depth = 6.2;
  const floors = 2 + (index % 2);
  const height = floors * 3.1;

  const wallMat = new THREE.MeshStandardMaterial({
    color: WALL_COLORS[index % WALL_COLORS.length],
    roughness: 0.88,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x7c5c3e,
    roughness: 0.82,
    metalness: 0.04,
  });
  const awningMat = new THREE.MeshStandardMaterial({
    color: AWNING_COLORS[index % AWNING_COLORS.length],
    roughness: 0.72,
    metalness: 0.05,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.52,
    metalness: 0.45,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x2a3b4c,
    roughness: 0.25,
    metalness: 0.6,
  });

  // Main building volume
  const main = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
  main.position.y = height / 2;
  main.receiveShadow = true;
  g.add(main);

  // Rooftop parapet lip
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.45, depth + 0.25), trimMat);
  parapet.position.y = height + 0.22;
  g.add(parapet);

  // Inner face points toward road (-side * X)
  const faceX = -side * (width / 2 + 0.04);

  // Ground floor shop opening / shutter
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.35, depth * 0.74), shutterMat);
  shutter.position.set(faceX, 1.18, 0);
  g.add(shutter);

  // Colorful overhanging awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, depth * 0.84), awningMat);
  awning.position.set(-side * (width / 2 + 0.52), 2.75, 0);
  awning.rotation.z = side * 0.22;
  g.add(awning);

  // Hanging shop sign board
  const signTex = textures.shopSigns[index % textures.shopSigns.length];
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 1.05, 3.3),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55, metalness: 0.08 })
  );
  sign.position.set(-side * (width / 2 + 0.2), 3.35, 0);
  g.add(sign);

  // Upper floor windows
  for (let f = 1; f < floors; f++) {
    const wy = f * 3.1 + 1.45;
    for (const wz of [-1.55, 1.55]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.32, 1.12), trimMat);
      frame.position.set(faceX, wy, wz);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.06, 0.88), winMat);
      pane.position.set(faceX, wy, wz);
      g.add(frame, pane);
    }
  }

  return g;
}

export function createBazaarTree(): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.92 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x3b7a2c, roughness: 0.84, flatShading: true });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x4f9436, roughness: 0.8, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.3, 7), trunkMat);
  trunk.position.y = 1.15;
  trunk.castShadow = true;
  g.add(trunk);

  const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.18, 0), leafMat1);
  c1.position.set(0, 2.85, 0);
  c1.scale.set(1.05, 0.9, 1.05);
  c1.castShadow = true;

  const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 0), leafMat2);
  c2.position.set(0.55, 3.35, 0.3);
  c2.castShadow = true;

  const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 0), leafMat2);
  c3.position.set(-0.5, 3.2, -0.25);

  g.add(c1, c2, c3);
  return g;
}

export function createParkedScooter(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.85 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 1.4), paint);
  body.position.y = 0.52;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.68), dark);
  seat.position.set(0, 0.86, 0.12);
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.18), paint);
  stem.position.set(0, 0.9, -0.58);
  const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.08), chrome);
  handlebar.position.set(0, 1.24, -0.58);

  const wGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 10);
  wGeo.rotateZ(Math.PI / 2);
  const wF = new THREE.Mesh(wGeo, dark);
  wF.position.set(0, 0.24, -0.58);
  const wB = new THREE.Mesh(wGeo, dark);
  wB.position.set(0, 0.24, 0.54);

  g.add(body, seat, stem, handlebar, wF, wB);
  return g;
}

const PRAYER_COLORS = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];

export function createPrayerFlagSpan(roadWidth: number): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x473a2f, roughness: 0.88, metalness: 0.12 });
  const spanX = roadWidth * 0.5 + 1.5;
  const poleH = 6.9;

  for (const sx of [-spanX, spanX]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, poleH, 6), poleMat);
    pole.position.set(sx, poleH / 2, 0);
    g.add(pole);
  }

  // Subtle catenary flags spanning overhead
  const count = 13;
  const flagGeo = new THREE.PlaneGeometry(0.46, 0.56);
  const ropeMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-spanX, poleH - 0.3, 0),
    new THREE.Vector3(0, poleH - 1.35, 0),
    new THREE.Vector3(spanX, poleH - 0.3, 0),
  ]);
  const ropeGeo = new THREE.TubeGeometry(curve, 14, 0.025, 4, false);
  const rope = new THREE.Mesh(ropeGeo, ropeMat);
  g.add(rope);

  for (let i = 1; i < count; i++) {
    const t = i / count;
    const pt = curve.getPoint(t);
    const flagMat = new THREE.MeshStandardMaterial({
      color: PRAYER_COLORS[i % PRAYER_COLORS.length],
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(pt.x, pt.y - 0.3, 0);
    flag.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.06;
    g.add(flag);
  }

  return g;
}
