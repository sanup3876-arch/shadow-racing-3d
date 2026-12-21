import * as THREE from 'three';
import type { CarSpec, CarCustomization, BodyStyle, RimStyle, SpoilerStyle } from '../types.ts';

export interface BuiltCar {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelFL: THREE.Group;
  wheelFR: THREE.Group;
  wheelRL: THREE.Group;
  wheelRR: THREE.Group;
  wheelSpinMeshes: THREE.Object3D[];
  steeringWheel: THREE.Object3D;
  headlightSpots: THREE.SpotLight[];
  brakeLights: THREE.Mesh[];
  neonMesh: THREE.Mesh;
  neonLight: THREE.PointLight;
  exhaustPositions: THREE.Vector3[];
  policeLightRed?: THREE.Mesh;
  policeLightBlue?: THREE.Mesh;
  policePoint?: THREE.PointLight;
  paintMaterial: THREE.MeshPhysicalMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  interiorMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createSideProfileShape(style: BodyStyle, L: number, H: number): THREE.Shape {
  const s = new THREE.Shape();
  const halfL = L / 2;
  const gY = 0.22; // ground clearance base

  // Orientation: -halfL is REAR, +halfL is FRONT in 2D shape; rotated later to face -Z (forward)
  if (style === 'wedge') {
    // Lamborghini sharp wedge profile
    s.moveTo(-halfL, gY + 0.08);
    s.lineTo(-halfL - 0.04, gY + H * 0.62);
    s.lineTo(-halfL * 0.68, gY + H * 0.72);
    s.lineTo(-halfL * 0.22, gY + H * 0.92);
    s.lineTo(halfL * 0.22, gY + H * 0.90);
    s.lineTo(halfL * 0.62, gY + H * 0.44);
    s.lineTo(halfL * 0.97, gY + H * 0.24);
    s.lineTo(halfL, gY + 0.03);
    s.lineTo(-halfL * 0.85, gY);
    s.closePath();
  } else if (style === 'hyper') {
    // Low teardrop hypercar (Chiron / Jesko / SF90 / Hyperion)
    s.moveTo(-halfL, gY + 0.09);
    s.lineTo(-halfL * 0.96, gY + H * 0.56);
    s.quadraticCurveTo(-halfL * 0.7, gY + H * 0.72, -halfL * 0.35, gY + H * 0.92);
    s.quadraticCurveTo(0, gY + H * 1.02, halfL * 0.32, gY + H * 0.84);
    s.quadraticCurveTo(halfL * 0.6, gY + H * 0.46, halfL * 0.96, gY + H * 0.29);
    s.lineTo(halfL, gY + 0.04);
    s.lineTo(-halfL * 0.88, gY);
    s.closePath();
  } else if (style === 'supercar') {
    // Ferrari / McLaren / Audi R8 sleek mid-engine
    s.moveTo(-halfL, gY + 0.08);
    s.lineTo(-halfL * 0.98, gY + H * 0.58);
    s.lineTo(-halfL * 0.66, gY + H * 0.68);
    s.quadraticCurveTo(-halfL * 0.28, gY + H * 0.96, halfL * 0.12, gY + H * 0.94);
    s.quadraticCurveTo(halfL * 0.46, gY + H * 0.56, halfL * 0.78, gY + H * 0.40);
    s.lineTo(halfL * 0.98, gY + H * 0.27);
    s.lineTo(halfL, gY + 0.03);
    s.lineTo(-halfL * 0.86, gY);
    s.closePath();
  } else if (style === 'track') {
    // Porsche 911 GT3 / Track coupe sloped rear
    s.moveTo(-halfL, gY + 0.09);
    s.lineTo(-halfL * 0.94, gY + H * 0.60);
    s.quadraticCurveTo(-halfL * 0.52, gY + H * 0.84, -halfL * 0.12, gY + H * 0.98);
    s.quadraticCurveTo(halfL * 0.16, gY + H * 0.98, halfL * 0.40, gY + H * 0.60);
    s.quadraticCurveTo(halfL * 0.72, gY + H * 0.48, halfL * 0.97, gY + H * 0.30);
    s.lineTo(halfL, gY + 0.04);
    s.lineTo(-halfL * 0.85, gY);
    s.closePath();
  } else if (style === 'gt') {
    // Long-hood grand tourer (AMG GT / M8 / Aston Martin)
    s.moveTo(-halfL, gY + 0.09);
    s.lineTo(-halfL * 0.95, gY + H * 0.58);
    s.quadraticCurveTo(-halfL * 0.62, gY + H * 0.82, -halfL * 0.24, gY + H * 0.96);
    s.lineTo(halfL * 0.08, gY + H * 0.93);
    s.lineTo(halfL * 0.30, gY + H * 0.56);
    s.lineTo(halfL * 0.86, gY + H * 0.45);
    s.lineTo(halfL, gY + 0.26);
    s.lineTo(halfL * 0.98, gY + 0.04);
    s.lineTo(-halfL * 0.86, gY);
    s.closePath();
  } else if (style === 'sedan_sport') {
    // Muscular 4-door sport sedan (M5 / C63)
    s.moveTo(-halfL, gY + 0.10);
    s.lineTo(-halfL * 0.97, gY + H * 0.62);
    s.lineTo(-halfL * 0.62, gY + H * 0.66);
    s.lineTo(-halfL * 0.38, gY + H * 0.97);
    s.lineTo(halfL * 0.18, gY + H * 0.98);
    s.lineTo(halfL * 0.42, gY + H * 0.58);
    s.lineTo(halfL * 0.94, gY + H * 0.48);
    s.lineTo(halfL, gY + 0.24);
    s.lineTo(halfL * 0.97, gY + 0.04);
    s.lineTo(-halfL * 0.85, gY);
    s.closePath();
  } else {
    // Athletic Coupe (M4 / Supra / GT-R / GR86)
    s.moveTo(-halfL, gY + 0.10);
    s.lineTo(-halfL * 0.95, gY + H * 0.62);
    s.lineTo(-halfL * 0.64, gY + H * 0.68);
    s.quadraticCurveTo(-halfL * 0.32, gY + H * 0.98, -halfL * 0.04, gY + H * 0.99);
    s.lineTo(halfL * 0.16, gY + H * 0.94);
    s.lineTo(halfL * 0.40, gY + H * 0.56);
    s.lineTo(halfL * 0.92, gY + H * 0.44);
    s.lineTo(halfL, gY + 0.22);
    s.lineTo(halfL * 0.98, gY + 0.04);
    s.lineTo(-halfL * 0.85, gY);
    s.closePath();
  }
  return s;
}

function createWheelMesh(
  radius: number,
  width: number,
  rimStyle: RimStyle,
  rimColor: string,
  caliperColor: string,
): { group: THREE.Group; spin: THREE.Group } {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.85, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.22, metalness: 0.92 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x6f757e, roughness: 0.4, metalness: 0.8 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.3, metalness: 0.5 });

  // Outer tire cylinder (axis along X)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spin.add(tire);

  // Outer alloy barrel ring
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width * 1.03, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(barrelGeo, rimMat));

  // Inner dark recessed wheel well face
  const faceGeo = new THREE.CylinderGeometry(radius * 0.70, radius * 0.70, width * 0.86, 20);
  faceGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({ color: 0x0d0e12, roughness: 0.6, metalness: 0.4 })));

  // Rim spokes based on rimStyle
  const spokeCount =
    rimStyle === 'mesh' ? 12 : rimStyle === 'turbo' ? 10 : rimStyle === 'splity' ? 10 : rimStyle === 'blade' ? 7 : 5;
  const spokeThickness = rimStyle === 'blade' ? 0.055 : rimStyle === 'mesh' ? 0.024 : 0.038;
  const spokeLength = radius * 0.68;

  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2 + (rimStyle === 'splity' && i % 2 === 1 ? 0.14 : 0);
    const spokeGeo = new THREE.BoxGeometry(0.035, spokeLength, spokeThickness);
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(width * 0.46, Math.sin(angle) * spokeLength * 0.45, Math.cos(angle) * spokeLength * 0.45);
    spoke.rotation.x = -angle + (rimStyle === 'turbo' || rimStyle === 'blade' ? 0.28 : 0);
    spin.add(spoke);

    // Mirror spoke inside left side too so wheels look right from both angles
    const spokeL = spoke.clone();
    spokeL.position.x = -width * 0.46;
    spin.add(spokeL);
  }

  // Center lock nut
  const hubGeo = new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width * 1.07, 12);
  hubGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(hubGeo, new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.25, metalness: 0.9 })));

  // Brake disc (rotates with wheel)
  const discGeo = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, 0.035, 20);
  discGeo.rotateZ(Math.PI / 2);
  const discR = new THREE.Mesh(discGeo, discMat);
  discR.position.x = width * 0.18;
  spin.add(discR);

  // Stationary caliper attached to group (not spin)
  const calGeo = new THREE.BoxGeometry(0.08, radius * 0.36, radius * 0.22);
  const calR = new THREE.Mesh(calGeo, caliperMat);
  calR.position.set(width * 0.24, radius * 0.18, radius * 0.26);
  group.add(calR);
  const calL = calR.clone();
  calL.position.x = -width * 0.24;
  group.add(calL);

  return { group, spin };
}

function buildSpoiler(style: SpoilerStyle, width: number, paintMat: THREE.MeshPhysicalMaterial, carbonMat: THREE.MeshStandardMaterial): THREE.Group | null {
  if (style === 'none') return null;
  const g = new THREE.Group();

  if (style === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.90, 0.08, 0.24), carbonMat);
    lip.position.set(0, 0.06, 0.08);
    lip.rotation.x = 0.30;
    lip.castShadow = true;
    g.add(lip);
  } else if (style === 'gt') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, 0.055, 0.32), carbonMat);
    wing.position.set(0, 0.28, -0.02);
    wing.rotation.x = -0.14;
    wing.castShadow = true;
    g.add(wing);

    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.16), carbonMat);
      pylon.position.set(side * width * 0.28, 0.14, 0.02);
      pylon.rotation.x = 0.22;
      g.add(pylon);

      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.38), paintMat);
      endplate.position.set(side * width * 0.52, 0.28, -0.02);
      g.add(endplate);
    }
  } else if (style === 'swan') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 1.12, 0.06, 0.38), carbonMat);
    wing.position.set(0, 0.38, -0.08);
    wing.rotation.x = -0.18;
    wing.castShadow = true;
    g.add(wing);

    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.14), carbonMat);
      arch.position.set(side * width * 0.22, 0.22, 0.04);
      arch.rotation.x = -0.25;
      g.add(arch);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.25, 0.44), paintMat);
      cap.position.set(side * width * 0.56, 0.36, -0.08);
      g.add(cap);
    }
  }

  return g;
}

export function buildCar(
  spec: CarSpec,
  customization: CarCustomization,
  options: { withSpotlights?: boolean; isPolice?: boolean; simple?: boolean } = {},
): BuiltCar {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const L = spec.length;
  const W = spec.width;
  const H = spec.height;

  const paintParams: THREE.MeshPhysicalMaterialParameters = {
    color: options.isPolice ? '#0d0f14' : customization.paintColor,
    metalness: customization.paintFinish === 'chrome' ? 0.96 : customization.paintFinish === 'matte' ? 0.25 : 0.72,
    roughness: customization.paintFinish === 'chrome' ? 0.06 : customization.paintFinish === 'matte' ? 0.58 : customization.paintFinish === 'gloss' ? 0.14 : 0.22,
    clearcoat: customization.paintFinish === 'matte' ? 0.1 : 1.0,
    clearcoatRoughness: customization.paintFinish === 'chrome' ? 0.03 : 0.08,
  };
  const paintMaterial = new THREE.MeshPhysicalMaterial(paintParams);

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.38,
    metalness: 0.55,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'shadow-hyperion' ? 0xd4af37 : spec.secondaryColor,
    roughness: 0.28,
    metalness: 0.8,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f16,
    roughness: 0.05,
    metalness: 0.2,
    transparent: true,
    opacity: 0.45 + customization.windowTint * 0.45,
    clearcoat: 1.0,
  });

  const interiorMaterial = new THREE.MeshStandardMaterial({
    color: customization.interiorColor,
    roughness: 0.78,
    metalness: 0.08,
  });

  // Main sculpted chassis extruded from side profile
  const profile = createSideProfileShape(spec.bodyStyle, L, H);
  const extrudeW = W * 0.78;
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: extrudeW,
    bevelEnabled: true,
    bevelSegments: options.simple ? 2 : 4,
    steps: 1,
    bevelSize: 0.075,
    bevelThickness: 0.08,
  });
  bodyGeo.translate(0, 0, -extrudeW / 2);
  // Rotate so shape's +X (front) points along -Z (forward in Three.js)
  bodyGeo.rotateY(Math.PI / 2);
  const mainBody = new THREE.Mesh(bodyGeo, paintMaterial);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);

  // Muscular rear haunches / widebody flares
  const flareGeo = new THREE.BoxGeometry(W * (0.98 + spec.rearWidthBoost * 0.8), H * 0.36, L * 0.34);
  const rearFlare = new THREE.Mesh(flareGeo, paintMaterial);
  rearFlare.position.set(0, 0.49, L * 0.25);
  rearFlare.castShadow = true;
  bodyGroup.add(rearFlare);

  const frontFlare = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, H * 0.30, L * 0.28), paintMaterial);
  frontFlare.position.set(0, 0.44, -L * 0.28);
  frontFlare.castShadow = true;
  bodyGroup.add(frontFlare);

  // Dark underbody floor pan
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, 0.10, L * 0.96), carbonMat);
  floorPan.position.set(0, 0.22, 0);
  bodyGroup.add(floorPan);

  // Police white doors decal
  if (options.isPolice) {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.25, metalness: 0.2 });
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(W * 0.985, H * 0.34, L * 0.34), whiteMat);
    doorPanel.position.set(0, 0.50, -0.05);
    bodyGroup.add(doorPanel);
  }

  // Side skirts (carbon aero)
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, L * 0.46), carbonMat);
    skirt.position.set(side * (W * 0.49), 0.23, 0);
    bodyGroup.add(skirt);

    // Side air intake vent
    if (spec.hasSideIntake) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.08, H * 0.24, L * 0.14), carbonMat);
      intake.position.set(side * (W * 0.49), 0.52, L * 0.1);
      bodyGroup.add(intake);
    }
  }

  // Front splitter & aggressive grille
  if (spec.hasFrontSplitter) {
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.05, 0.36), carbonMat);
    splitter.position.set(0, 0.22, -L * 0.50);
    bodyGroup.add(splitter);
  }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, H * 0.18, 0.08), carbonMat);
  grille.position.set(0, 0.36, -L * 0.49);
  bodyGroup.add(grille);

  // Subtle gold trim strip on Shadow flagship
  if (spec.id === 'shadow-hyperion') {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W * 0.66, 0.03, 0.09), accentMat);
    trim.position.set(0, 0.26, -L * 0.51);
    bodyGroup.add(trim);
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, L * 0.62), accentMat);
    roofStripe.position.set(0, 0.22 + H * 0.97, 0.02);
    bodyGroup.add(roofStripe);
  }

  // Hood vent
  if (spec.hasHoodVent) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(W * 0.42, 0.03, 0.44), carbonMat);
    vent.position.set(0, 0.22 + H * 0.48, -L * 0.29);
    vent.rotation.x = 0.24;
    bodyGroup.add(vent);
  }

  // Greenhouse cabin canopy glass
  const cabinZ = spec.bodyStyle === 'gt' ? L * 0.06 : spec.bodyStyle === 'sedan_sport' ? 0.02 : -0.02;
  const canopyLen = spec.bodyStyle === 'sedan_sport' ? L * 0.48 : spec.bodyStyle === 'gt' ? L * 0.36 : L * 0.42;
  const canopyGeo = new THREE.BoxGeometry(W * 0.72, H * 0.32, canopyLen);
  const canopy = new THREE.Mesh(canopyGeo, glassMaterial);
  canopy.position.set(0, 0.22 + H * 0.79, cabinZ);
  bodyGroup.add(canopy);

  // Sleek sloped windshield frame
  const wsGeo = new THREE.BoxGeometry(W * 0.72, 0.05, H * 0.48);
  const ws = new THREE.Mesh(wsGeo, glassMaterial);
  ws.position.set(0, 0.22 + H * 0.76, cabinZ - canopyLen * 0.56);
  ws.rotation.x = 0.62;
  bodyGroup.add(ws);

  // Sloped rear window decklid glass (clearly visible from chase camera!)
  const rwGeo = new THREE.BoxGeometry(W * 0.66, 0.05, L * 0.22);
  const rw = new THREE.Mesh(rwGeo, new THREE.MeshPhysicalMaterial({
    color: 0x090d14,
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 1.0,
  }));
  rw.position.set(0, 0.22 + H * 0.80, L * 0.21);
  rw.rotation.x = -0.34;
  bodyGroup.add(rw);

  // Black rear fascia panel framing the glowing taillights
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, H * 0.24, 0.14), carbonMat);
  rearFascia.position.set(0, 0.22 + H * 0.44, L * 0.50 + 0.08);
  bodyGroup.add(rearFascia);

  // Interior visible inside cabin (seats, dash, center console, steering wheel)
  const seatGeo = new THREE.BoxGeometry(0.36, 0.42, 0.32);
  for (const side of [-1, 1]) {
    const seat = new THREE.Mesh(seatGeo, interiorMaterial);
    seat.position.set(side * 0.30, 0.62, cabinZ + 0.16);
    bodyGroup.add(seat);
  }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.66, 0.18, 0.28), interiorMaterial);
  dash.position.set(0, 0.74, cabinZ - canopyLen * 0.35);
  bodyGroup.add(dash);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.30, 0.78, cabinZ - canopyLen * 0.22);
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 16), new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.5 }));
  steeringWheel.add(swRim);
  const swBar = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.025, 0.02), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.2 }));
  steeringWheel.add(swBar);
  bodyGroup.add(steeringWheel);

  // Side wing mirrors
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.06), carbonMat);
    stalk.position.set(side * (W * 0.46), 0.76, cabinZ - canopyLen * 0.36);
    bodyGroup.add(stalk);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.11), paintMaterial);
    mirror.position.set(side * (W * 0.53), 0.78, cabinZ - canopyLen * 0.35);
    bodyGroup.add(mirror);
  }

  // Headlights (LED glow signatures placed cleanly outside front bevel)
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff });
  const headlightSpots: THREE.SpotLight[] = [];
  for (const side of [-1, 1]) {
    const hlW = spec.headlightStyle === 'strip' ? 0.38 : spec.headlightStyle === 'round' ? 0.22 : 0.30;
    const hlH = spec.headlightStyle === 'strip' ? 0.06 : spec.headlightStyle === 'round' ? 0.14 : 0.09;
    const hl = new THREE.Mesh(new THREE.BoxGeometry(hlW, hlH, 0.14), hlMat);
    hl.position.set(side * (W * 0.34), 0.49, -L * 0.50 - 0.09);
    hl.rotation.y = side * -0.18;
    bodyGroup.add(hl);

    if (options.withSpotlights) {
      const spot = new THREE.SpotLight(0xfff5dc, 0, 58, Math.PI / 5.2, 0.65, 1.4);
      spot.position.set(side * (W * 0.34), 0.54, -L * 0.52);
      spot.target.position.set(side * (W * 0.22), 0.0, -L * 0.5 - 24);
      bodyGroup.add(spot);
      bodyGroup.add(spot.target);
      headlightSpots.push(spot);
    }
  }

  // Taillights & brake lights (placed outside rear fascia bevel so they glow vividly!)
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
  const brakeLights: THREE.Mesh[] = [];
  const rearZOuter = L * 0.50 + 0.145;
  if (spec.taillightStyle === 'bar') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.80, 0.085, 0.08), tlMat.clone());
    bar.position.set(0, 0.22 + H * 0.45, rearZOuter);
    bodyGroup.add(bar);
    brakeLights.push(bar);
  } else if (spec.taillightStyle === 'quad') {
    for (const side of [-1, 1]) {
      for (const offset of [0.22, 0.35]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.07, 16), tlMat.clone());
        ring.rotation.x = Math.PI / 2;
        ring.position.set(side * W * offset, 0.22 + H * 0.44, rearZOuter);
        bodyGroup.add(ring);
        brakeLights.push(ring);
      }
    }
  } else {
    for (const side of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(W * 0.28, 0.09, 0.08), tlMat.clone());
      tl.position.set(side * W * 0.28, 0.22 + H * 0.45, rearZOuter);
      bodyGroup.add(tl);
      brakeLights.push(tl);
    }
  }

  // Aggressive rear diffuser & vertical aero fins (outside bevel)
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W * 0.90, 0.24, 0.18), carbonMat);
  diffuser.position.set(0, 0.31, L * 0.50 + 0.08);
  bodyGroup.add(diffuser);
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.23, 0.22), accentMat);
    fin.position.set(f * (W * 0.15), 0.30, L * 0.50 + 0.12);
    bodyGroup.add(fin);
  }

  const pipeMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.18, metalness: 0.95 });
  const exhaustPositions: THREE.Vector3[] = [];
  const exOffsets = spec.exhaustCount === 4 ? [-0.34, -0.22, 0.22, 0.34] : [-0.24, 0.24];
  for (const ox of exOffsets) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.20, 12), pipeMat);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(ox * W, 0.31, L * 0.50 + 0.16);
    bodyGroup.add(ex);
    exhaustPositions.push(new THREE.Vector3(ox * W, 0.31, L * 0.50 + 0.24));
  }

  // Spoiler mounted clearly on top of rear decklid
  const spoiler = buildSpoiler(customization.spoiler, W, paintMaterial, carbonMat);
  if (spoiler) {
    spoiler.position.set(0, 0.22 + H * 0.70 + 0.075, L * 0.44);
    bodyGroup.add(spoiler);
  }

  // Gold-rimmed license plate clearly visible between taillights and diffuser
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.50, 0.12, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.3, metalness: 0.7 }),
  );
  plate.position.set(0, 0.52, rearZOuter - 0.01);
  bodyGroup.add(plate);
  const plateGold = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.04, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xd4af37 }),
  );
  plateGold.position.set(0, 0.52, rearZOuter - 0.005);
  bodyGroup.add(plateGold);

  // Police interceptor lightbar
  let policeLightRed: THREE.Mesh | undefined;
  let policeLightBlue: THREE.Mesh | undefined;
  let policePoint: THREE.PointLight | undefined;
  if (options.isPolice) {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.24), carbonMat);
    barBase.position.set(0, 0.22 + H * 0.99, cabinZ - 0.1);
    bodyGroup.add(barBase);
    policeLightRed = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.09, 0.20),
      new THREE.MeshBasicMaterial({ color: 0xff1e38 }),
    );
    policeLightRed.position.set(-0.28, 0.22 + H * 1.04, cabinZ - 0.1);
    bodyGroup.add(policeLightRed);
    policeLightBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.09, 0.20),
      new THREE.MeshBasicMaterial({ color: 0x0088ff }),
    );
    policeLightBlue.position.set(0.28, 0.22 + H * 1.04, cabinZ - 0.1);
    bodyGroup.add(policeLightBlue);
    policePoint = new THREE.PointLight(0xff1e38, 6, 18);
    policePoint.position.set(0, 0.22 + H * 1.2, cabinZ);
    bodyGroup.add(policePoint);
  }

  // Wheels
  const wheelRadius = 0.34;
  const wheelWidth = 0.26;
  const frontZ = -L * 0.31;
  const rearZ = L * 0.30;
  const frontX = W * 0.47;
  const rearX = W * (0.48 + spec.rearWidthBoost * 0.35);

  const wFL = createWheelMesh(wheelRadius, wheelWidth, customization.rimStyle, customization.rimColor, spec.caliperColor);
  wFL.group.position.set(-frontX, wheelRadius, frontZ);
  root.add(wFL.group);

  const wFR = createWheelMesh(wheelRadius, wheelWidth, customization.rimStyle, customization.rimColor, spec.caliperColor);
  wFR.group.position.set(frontX, wheelRadius, frontZ);
  root.add(wFR.group);

  const wRL = createWheelMesh(wheelRadius + 0.015, wheelWidth + 0.04, customization.rimStyle, customization.rimColor, spec.caliperColor);
  wRL.group.position.set(-rearX, wheelRadius + 0.015, rearZ);
  root.add(wRL.group);

  const wRR = createWheelMesh(wheelRadius + 0.015, wheelWidth + 0.04, customization.rimStyle, customization.rimColor, spec.caliperColor);
  wRR.group.position.set(rearX, wheelRadius + 0.015, rearZ);
  root.add(wRR.group);

  // Neon underglow plane + soft point light
  const neonGeo = new THREE.PlaneGeometry(W * 1.38, L * 1.15);
  neonGeo.rotateX(-Math.PI / 2);
  const neonMat = new THREE.MeshBasicMaterial({
    color: customization.neonColor,
    transparent: true,
    opacity: customization.neonEnabled ? 0.5 : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const neonMesh = new THREE.Mesh(neonGeo, neonMat);
  neonMesh.position.y = 0.04;
  root.add(neonMesh);

  const neonLight = new THREE.PointLight(customization.neonColor, customization.neonEnabled ? 4.2 : 0, 7.5);
  neonLight.position.set(0, 0.28, 0);
  root.add(neonLight);

  // Soft feathered radial ground contact shadow (no hard rectangular box!)
  const sc = document.createElement('canvas');
  sc.width = 128;
  sc.height = 128;
  const sctx = sc.getContext('2d')!;
  const sgrad = sctx.createRadialGradient(64, 64, 16, 64, 64, 62);
  sgrad.addColorStop(0, 'rgba(0,0,0,0.62)');
  sgrad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  sgrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(sc);
  const shadowGeo = new THREE.PlaneGeometry(W * 1.6, L * 1.32);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowBlob = new THREE.Mesh(shadowGeo, shadowMat);
  shadowBlob.position.y = 0.025;
  root.add(shadowBlob);

  return {
    root,
    bodyGroup,
    wheelFL: wFL.group,
    wheelFR: wFR.group,
    wheelRL: wRL.group,
    wheelRR: wRR.group,
    wheelSpinMeshes: [wFL.spin, wFR.spin, wRL.spin, wRR.spin],
    steeringWheel,
    headlightSpots,
    brakeLights,
    neonMesh,
    neonLight,
    exhaustPositions,
    policeLightRed,
    policeLightBlue,
    policePoint,
    paintMaterial,
    glassMaterial,
    interiorMaterial,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else m?.dispose();
      });
    },
  };
}
