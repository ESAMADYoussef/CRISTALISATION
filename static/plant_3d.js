/**
 * Moteur 3D Industriel Photoréaliste (Three.js r160 PBR + OrbitControls + Raycasting)
 * 1. Usine Industrielle Complète G02 (colonnes, pompes avec moteurs/carters, passerelles jaunes,
 *    tuyauteries bridées, sécheur rotatif, convoyeurs, racks de stockage, salle de contrôle vitrée).
 * 2. Modèles 3D PBR détaillés pour les 22 Opérations Unitaires DWSIM.
 */
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";

function makeCanvasTexture(drawFn, w = 512, h = 512, repeatX = 1, repeatY = 1) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpriteLabel(title, subtitle, accentColor = "#781d2c") {
  const c = document.createElement("canvas");
  c.width = 360;
  c.height = 104;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "rgba(255, 252, 248, 0.94)";
  roundRect2D(ctx, 8, 8, 344, 88, 14);
  ctx.fill();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 4;
  roundRect2D(ctx, 8, 8, 344, 88, 14);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  roundRect2D(ctx, 8, 8, 14, 88, 6);
  ctx.fill();

  ctx.fillStyle = "#2b231c";
  ctx.font = "bold 28px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 34, 38);

  ctx.fillStyle = "#5b4e42";
  ctx.font = "600 20px Segoe UI, sans-serif";
  ctx.fillText(subtitle || "", 34, 70);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.9, 0.84, 1);
  sp.renderOrder = 20;
  return sp;
}

function roundRect2D(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createMaterialLibrary() {
  return {
    stainless: new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 0.78, roughness: 0.26 }),
    stainlessDark: new THREE.MeshStandardMaterial({ color: 0x8f99a3, metalness: 0.75, roughness: 0.35 }),
    steelBeam: new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.55, roughness: 0.45 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xd4cfc7, metalness: 0.05, roughness: 0.88 }),
    safetyYellow: new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.25, roughness: 0.38 }),
    bordeaux: new THREE.MeshStandardMaterial({ color: 0x781d2c, metalness: 0.35, roughness: 0.35 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xb06a3b, metalness: 0.65, roughness: 0.32 }),
    pumpBlue: new THREE.MeshStandardMaterial({ color: 0x225c91, metalness: 0.45, roughness: 0.32 }),
    motorGreen: new THREE.MeshStandardMaterial({ color: 0x2f6b53, metalness: 0.35, roughness: 0.42 }),
    pipeBrine: new THREE.MeshStandardMaterial({ color: 0x2d6a9f, metalness: 0.45, roughness: 0.35 }),
    pipeSteam: new THREE.MeshStandardMaterial({ color: 0xb54973, metalness: 0.35, roughness: 0.38 }),
    pipeCool: new THREE.MeshStandardMaterial({ color: 0x386a56, metalness: 0.40, roughness: 0.38 }),
    pipeProduct: new THREE.MeshStandardMaterial({ color: 0xc28e42, metalness: 0.30, roughness: 0.42 }),
    naclSalt: new THREE.MeshStandardMaterial({ color: 0xfafafa, metalness: 0.05, roughness: 0.75 }),
    kclSalt: new THREE.MeshStandardMaterial({ color: 0xf4dca8, metalness: 0.08, roughness: 0.65 }),
    rubberBelt: new THREE.MeshStandardMaterial({ color: 0x25272b, metalness: 0.1, roughness: 0.85 }),
    woodPallet: new THREE.MeshStandardMaterial({ color: 0xb58852, metalness: 0.02, roughness: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55,
      side: THREE.DoubleSide,
    }),
    brineLiquid: new THREE.MeshPhysicalMaterial({
      color: 0x2b7cb8,
      transparent: true,
      opacity: 0.68,
      roughness: 0.15,
      metalness: 0.05,
    }),
    screenGlow: new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      emissive: 0x1d6fa5,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  };
}

function tagInteractive(obj, tag, name, category) {
  obj.traverse((child) => {
    child.userData.unitTag = tag;
    child.userData.unitName = name;
    child.userData.unitCategory = category;
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function createViewport(canvasEl, options = {}) {
  const onSelectUnit = options.onSelectUnit || null;
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2f6);
  scene.fog = new THREE.FogExp2(0xeef2f6, 0.0085);

  const camera = new THREE.PerspectiveCamera(44, 1.6, 0.2, 220);
  camera.position.set(22, 16, 26);

  const controls = new OrbitControls(camera, canvasEl);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 3.5;
  controls.maxDistance = 85;
  controls.target.set(0, 2.5, 0);

  // Éclairage industriel réaliste
  const hemi = new THREE.HemisphereLight(0xffffff, 0xc7bfb3, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfffaf0, 1.55);
  sun.position.set(26, 36, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 110;
  const d = 32;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fillLight = new THREE.DirectionalLight(0xdce8f7, 0.55);
  fillLight.position.set(-24, 16, -18);
  scene.add(fillLight);

  const mats = createMaterialLibrary();
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const labelsGroup = new THREE.Group();
  scene.add(labelsGroup);

  let animRotors = [];
  let flowSplines = [];
  let internalBubbles = [];
  let simState = null;
  let plantMode = false;
  let animMode = "evaporator";
  let paused = false;
  let showLabels = true;
  let cutawayMode = false;
  let flowSpeedMult = 1.0;
  let autoTour = false;
  let t = 0;
  let rafId = null;

  // Raycaster pour cliquer les équipements 3D
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };

  canvasEl.addEventListener("pointerdown", (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });
  canvasEl.addEventListener("pointerup", (e) => {
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved > 6 || !onSelectUnit) return;
    const rect = canvasEl.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(rootGroup.children, true);
    for (const h of hits) {
      if (h.object.userData && h.object.userData.unitTag) {
        onSelectUnit(h.object.userData.unitTag, h.object.userData.unitName, h.object.userData.unitCategory);
        break;
      }
    }
  });

  function clearScene() {
    while (rootGroup.children.length) rootGroup.remove(rootGroup.children[0]);
    while (labelsGroup.children.length) labelsGroup.remove(labelsGroup.children[0]);
    animRotors = [];
    flowSplines = [];
    internalBubbles = [];
  }

  // === HELPERS DE GÉOMÉTRIE INDUSTRIELLE RÉALISTE ===
  function addPlinth(x, z, w, h, d) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.concrete);
    m.position.set(x, h / 2, z);
    m.receiveShadow = true;
    m.castShadow = true;
    rootGroup.add(m);
    return m;
  }

  function addHandrailSegment(x1, y, z1, x2, z2, height = 1.05) {
    const grp = new THREE.Group();
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return grp;
    const ang = Math.atan2(dx, dz);

    const nPosts = Math.max(2, Math.ceil(len / 1.6) + 1);
    const postGeo = new THREE.CylinderGeometry(0.03, 0.03, height, 8);
    for (let i = 0; i < nPosts; i++) {
      const f = i / (nPosts - 1);
      const p = new THREE.Mesh(postGeo, mats.safetyYellow);
      p.position.set(x1 + dx * f, y + height / 2, z1 + dz * f);
      grp.add(p);
    }

    for (const ry of [y + height, y + height * 0.55]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), mats.safetyYellow);
      rail.position.set((x1 + x2) / 2, ry, (z1 + z2) / 2);
      rail.rotation.order = "YXZ";
      rail.rotation.y = ang;
      rail.rotation.x = Math.PI / 2;
      grp.add(rail);
    }
    rootGroup.add(grp);
    return grp;
  }

  function addCatwalkPlatform(x, y, z, w, d, railingSides = ["N", "S", "E", "W"]) {
    const grp = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), mats.steelBeam);
    deck.position.set(x, y, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    grp.add(deck);

    // Poteaux de support jusqu'au sol
    const corners = [
      [x - w / 2 + 0.12, z - d / 2 + 0.12],
      [x + w / 2 - 0.12, z - d / 2 + 0.12],
      [x - w / 2 + 0.12, z + d / 2 - 0.12],
      [x + w / 2 - 0.12, z + d / 2 - 0.12],
    ];
    for (const [cx, cz] of corners) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.18, y, 0.18), mats.steelBeam);
      col.position.set(cx, y / 2, cz);
      col.castShadow = true;
      grp.add(col);
    }
    rootGroup.add(grp);

    const ry = y + 0.07;
    if (railingSides.includes("N")) addHandrailSegment(x - w / 2, ry, z - d / 2, x + w / 2, z - d / 2);
    if (railingSides.includes("S")) addHandrailSegment(x - w / 2, ry, z + d / 2, x + w / 2, z + d / 2);
    if (railingSides.includes("W")) addHandrailSegment(x - w / 2, ry, z - d / 2, x - w / 2, z + d / 2);
    if (railingSides.includes("E")) addHandrailSegment(x + w / 2, ry, z - d / 2, x + w / 2, z + d / 2);
  }

  function addLadder(x, z, yBot, yTop, facingZ = 1) {
    const grp = new THREE.Group();
    const h = yTop - yBot;
    const railGeo = new THREE.CylinderGeometry(0.025, 0.025, h, 8);
    for (const sx of [-0.22, 0.22]) {
      const r = new THREE.Mesh(railGeo, mats.safetyYellow);
      r.position.set(x + sx, yBot + h / 2, z);
      grp.add(r);
    }
    const rungGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8);
    rungGeo.rotateZ(Math.PI / 2);
    for (let y = yBot + 0.35; y < yTop; y += 0.35) {
      const rung = new THREE.Mesh(rungGeo, mats.safetyYellow);
      rung.position.set(x, y, z);
      grp.add(rung);
    }
    // Arceaux de crinoline sécurité
    const hoopGeo = new THREE.TorusGeometry(0.36, 0.02, 6, 16, Math.PI * 1.2);
    for (let y = yBot + 2.1; y < yTop; y += 1.1) {
      const hoop = new THREE.Mesh(hoopGeo, mats.safetyYellow);
      hoop.rotation.x = Math.PI / 2;
      hoop.rotation.z = facingZ > 0 ? -0.3 : Math.PI - 0.3;
      hoop.position.set(x, y, z + facingZ * 0.26);
      grp.add(hoop);
    }
    rootGroup.add(grp);
  }

  function addColumnVessel(spec) {
    const {
      tag, name, category, x, z, radius = 1.15, height = 5.4,
      yBase = 0.6, hasAgitator = false, hasCalandria = false,
      labelText = "", accent = "#781d2c", crystalColor = 0xffffff,
    } = spec;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    // Socle béton + jupe/pieds
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.5, 0.32, radius * 2.5), mats.concrete);
    plinth.position.y = 0.16;
    grp.add(plinth);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, yBase + 0.8, 10), mats.steelBeam);
      leg.position.set(Math.cos(a) * radius * 0.88, (yBase + 0.8) / 2, Math.sin(a) * radius * 0.88);
      grp.add(leg);
    }

    // Fond conique inférieur
    const coneH = radius * 1.15;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, coneH, 24), mats.stainlessDark);
    cone.rotation.x = Math.PI;
    cone.position.y = yBase + coneH / 2;
    grp.add(cone);

    // Virole principale (semi-transparente en mode cutaway)
    const bodyMat = cutawayMode ? mats.glass : mats.stainless;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 28), bodyMat);
    body.position.y = yBase + coneH + height / 2;
    grp.add(body);

    // Fluide et cristaux internes (visibles à travers hublots ou en coupe)
    const liqH = height * 0.52;
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.90, radius * 0.90, liqH, 20), mats.brineLiquid);
    liq.position.y = yBase + coneH + liqH / 2 + 0.1;
    grp.add(liq);

    // Brides boulonnées (anneaux)
    for (const fy of [yBase + coneH, yBase + coneH + height * 0.45, yBase + coneH + height]) {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.07, radius * 1.07, 0.12, 28), mats.stainlessDark);
      flange.position.y = fy;
      grp.add(flange);
    }

    // Dôme supérieur
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      mats.stainless
    );
    dome.scale.y = 0.55;
    dome.position.y = yBase + coneH + height;
    grp.add(dome);

    // Col de sortie vapeur supérieur
    const vaporNeck = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, 0.85, 16), mats.stainlessDark);
    vaporNeck.position.y = yBase + coneH + height + radius * 0.55 + 0.35;
    grp.add(vaporNeck);

    // Voyant hublot en verre sur la façade avant
    const sightRim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 10, 20), mats.bordeaux);
    sightRim.position.set(0, yBase + coneH + height * 0.48, radius + 0.02);
    grp.add(sightRim);
    const sightGlass = new THREE.Mesh(new THREE.CircleGeometry(0.26, 20), mats.glass);
    sightGlass.position.set(0, yBase + coneH + height * 0.48, radius + 0.03);
    grp.add(sightGlass);

    // Trou d'homme (manway) + manomètre latéral
    const manway = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.25, 16), mats.stainlessDark);
    manway.rotation.x = Math.PI / 2;
    manway.position.set(radius * 0.55, yBase + coneH + 0.7, radius * 0.82);
    grp.add(manway);

    // Calandre de chauffe latérale pour évaporateurs
    if (hasCalandria) {
      const cal = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, height * 0.58, 18), mats.bordeaux);
      cal.position.set(-radius * 1.35, yBase + coneH + height * 0.34, 0);
      grp.add(cal);
      const tieTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, radius * 1.1, 12), mats.stainlessDark);
      tieTop.rotation.z = Math.PI / 2;
      tieTop.position.set(-radius * 0.8, yBase + coneH + height * 0.58, 0);
      grp.add(tieTop);
      const tieBot = tieTop.clone();
      tieBot.position.y = yBase + coneH + height * 0.12;
      grp.add(tieBot);
    }

    // Agitateur & moteur pour cristalliseurs
    if (hasAgitator) {
      const motorY = yBase + coneH + height + radius * 0.55 + 0.55;
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.75, 14), mats.motorGreen);
      motor.position.y = motorY;
      grp.add(motor);
      const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.55), mats.bordeaux);
      gearbox.position.y = motorY - 0.42;
      grp.add(gearbox);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, height * 0.85, 10), mats.stainlessDark);
      shaft.position.y = yBase + coneH + height * 0.45;
      grp.add(shaft);

      const impGroup = new THREE.Group();
      impGroup.position.y = yBase + coneH + 0.75;
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.35, 0.14, 0.24), mats.copper);
        blade.rotation.y = (b * Math.PI) / 2;
        blade.rotation.x = 0.32;
        impGroup.add(blade);
      }
      grp.add(impGroup);
      animRotors.push({ obj: impGroup, axis: "y", speed: 2.8 });
    }

    // Particules/bulles internes
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 8, 8),
        new THREE.MeshStandardMaterial({ color: crystalColor, emissive: crystalColor, emissiveIntensity: 0.25 })
      );
      grp.add(sp);
      internalBubbles.push({
        mesh: sp,
        baseY: yBase + coneH + 0.3,
        spanY: height * 0.58,
        rad: radius * 0.55,
        phase: i / 12,
        dir: hasAgitator ? -1 : 1,
      });
    }

    // Échelle à crinoline sur colonne haute
    addLadder(x + radius + 0.28, z, 0.2, yBase + coneH + height, 1);

    tagInteractive(grp, tag, name, category);
    rootGroup.add(grp);

    const lbl = makeSpriteLabel(tag, labelText, accent);
    lbl.position.set(x, yBase + coneH + height + 1.9, z);
    labelsGroup.add(lbl);
    return grp;
  }

  function addCentrifugalPump(tag, name, x, z, rotY = 0, labelText = "Pompe") {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;

    // Socle béton + châssis acier
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 0.85), mats.concrete);
    base.position.y = 0.12;
    grp.add(base);
    const skid = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.10, 0.70), mats.steelBeam);
    skid.position.y = 0.29;
    grp.add(skid);

    // Corps de volute (bleu industriel) + bride aspiration + refoulement vertical
    const volute = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 20), mats.pumpBlue);
    volute.rotation.z = Math.PI / 2;
    volute.position.set(-0.42, 0.68, 0);
    grp.add(volute);

    const suctFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.30, 14), mats.stainlessDark);
    suctFlange.rotation.z = Math.PI / 2;
    suctFlange.position.set(-0.62, 0.68, 0);
    grp.add(suctFlange);

    const dischPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.55, 14), mats.pumpBlue);
    dischPipe.position.set(-0.42, 1.05, 0.18);
    grp.add(dischPipe);

    // Carter d'accouplement jaune sécurité (comme sur l'image industrielle)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), mats.safetyYellow);
    guard.position.set(-0.14, 0.66, 0);
    grp.add(guard);

    // Moteur électrique à ailettes + boîte à bornes
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.62, 16), mats.stainlessDark);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(0.32, 0.68, 0);
    grp.add(motor);

    for (let f = -0.22; f <= 0.22; f += 0.08) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.02, 16), mats.steelBeam);
      fin.rotation.z = Math.PI / 2;
      fin.position.set(0.32 + f, 0.68, 0);
      grp.add(fin);
    }

    const jbox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), mats.bordeaux);
    jbox.position.set(0.32, 0.98, 0.12);
    grp.add(jbox);

    // Arbre rotatif animé
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.22), mats.copper);
    rotor.position.set(-0.28, 0.66, 0);
    grp.add(rotor);
    animRotors.push({ obj: rotor, axis: "x", speed: 9.0 });

    tagInteractive(grp, tag, name, "Pompe Centrifuge");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel(tag, labelText, "#225c91");
    lbl.position.set(x, 1.85, z);
    lbl.scale.set(2.2, 0.64, 1);
    labelsGroup.add(lbl);
    return grp;
  }

  function addHeatExchanger(tag, name, x, y, z, length = 3.6, radius = 0.62, matShell = mats.stainless, labelText = "Échangeur") {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    // Berceaux de support
    for (const sx of [-length * 0.32, length * 0.32]) {
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.24, y - radius * 0.5, radius * 1.4), mats.steelBeam);
      saddle.position.set(sx, -(y - radius * 0.5) / 2, 0);
      grp.add(saddle);
    }

    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 24),
      cutawayMode ? mats.glass : matShell
    );
    shell.rotation.z = Math.PI / 2;
    grp.add(shell);

    // Faisceau tubulaire interne visible
    for (let r = -1; r <= 1; r++) {
      for (let c = -1; c <= 1; c++) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, length * 0.96, 8), mats.copper);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0, r * 0.22, c * 0.22);
        grp.add(tube);
      }
    }

    // Boîtes de distribution & brides aux extrémités
    for (const sx of [-length / 2, length / 2]) {
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, 0.14, 24), mats.bordeaux);
      flange.rotation.z = Math.PI / 2;
      flange.position.x = sx;
      grp.add(flange);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.stainlessDark);
      cap.scale.y = 0.45;
      cap.rotation.z = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      cap.position.x = sx + (sx < 0 ? -0.07 : 0.07);
      grp.add(cap);
    }

    tagInteractive(grp, tag, name, "Échangeur Thermique");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel(tag, labelText, "#9a5b32");
    lbl.position.set(x, y + radius + 1.0, z);
    lbl.scale.set(2.4, 0.7, 1);
    labelsGroup.add(lbl);
  }

  function addCentrifugeUnit(tag, name, x, z, crystalMat, labelText) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const skid = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.35, 1.8), mats.concrete);
    skid.position.y = 0.175;
    grp.add(skid);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.96, 1.35, 22), mats.stainless);
    housing.position.y = 1.05;
    grp.add(housing);

    const coneOut = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.65, 20), mats.stainlessDark);
    coneOut.rotation.x = Math.PI;
    coneOut.position.y = 0.65;
    grp.add(coneOut);

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.65, 14), mats.bordeaux);
    motor.position.set(0.65, 1.35, 0);
    grp.add(motor);

    const bowl = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.25), mats.safetyYellow);
    bowl.position.y = 1.82;
    grp.add(bowl);
    animRotors.push({ obj: bowl, axis: "y", speed: 7.5 });

    // Tas de sel séparé devant la centrifugeuse
    const pile = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.72, 20), crystalMat);
    pile.position.set(0, 0.36, 1.9);
    grp.add(pile);

    tagInteractive(grp, tag, name, "Séparation Solide/Liquide");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel(tag, labelText, "#386a56");
    lbl.position.set(x, 2.8, z);
    labelsGroup.add(lbl);
  }

  function addRotaryDryer(tag, name, x, z, labelText) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.25, 2.2), mats.concrete);
    plinth.position.y = 0.125;
    grp.add(plinth);

    // Châssis & galets porteurs
    for (const sx of [-1.4, 1.4]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 1.75), mats.steelBeam);
      frame.position.set(sx, 0.72, 0);
      grp.add(frame);
    }

    // Tambour rotatif incliné
    const drumGrp = new THREE.Group();
    drumGrp.position.set(0, 1.65, 0);
    drumGrp.rotation.z = -0.06;

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 4.1, 24), mats.stainless);
    drum.rotation.z = Math.PI / 2;
    drumGrp.add(drum);

    for (const rx of [-1.4, 0, 1.4]) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.84, 0.84, 0.22, 24),
        rx === 0 ? mats.bordeaux : mats.safetyYellow
      );
      ring.rotation.z = Math.PI / 2;
      ring.position.x = rx;
      drumGrp.add(ring);
    }
    grp.add(drumGrp);
    animRotors.push({ obj: drumGrp, axis: "x", speed: 1.5 });

    // Hotte brûleur bordeaux à l'entrée + cheminée extraction
    const burner = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 1.55), mats.bordeaux);
    burner.position.set(2.35, 1.25, 0);
    grp.add(burner);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 1.45), mats.stainlessDark);
    hood.position.set(-2.35, 1.3, 0);
    grp.add(hood);
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 2.1, 14), mats.stainlessDark);
    stack.position.set(-2.35, 3.1, 0);
    grp.add(stack);

    tagInteractive(grp, tag, name, "Sécheur Rotatif");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel(tag, labelText, "#b8731e");
    lbl.position.set(x, 3.4, z);
    labelsGroup.add(lbl);
  }

  function addConveyorAndRacks(xStart, z, kclRateText) {
    const grp = new THREE.Group();
    // Convoyeur à bande depuis D-201 vers l'ensachage / stockage
    const len = 5.4;
    const cx = xStart - len / 2;
    const beltFrame = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.85), mats.steelBeam);
    beltFrame.position.set(cx, 0.85, z);
    grp.add(beltFrame);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(len - 0.1, 0.06, 0.72), mats.rubberBelt);
    belt.position.set(cx, 0.95, z);
    grp.add(belt);
    for (const lx of [xStart - 0.6, xStart - len / 2, xStart - len + 0.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.75), mats.steelBeam);
      leg.position.set(lx, 0.425, z);
      grp.add(leg);
    }

    // Palettes + Big-bags KCl (style entrepôt industriel comme l'image)
    for (let i = 0; i < 3; i++) {
      const px = xStart - len - 1.1 - i * 1.45;
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 1.15), mats.woodPallet);
      pallet.position.set(px, 0.07, z);
      grp.add(pallet);
      const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.50, 0.95, 16), mats.kclSalt);
      bag.position.set(px, 0.62, z);
      grp.add(bag);
    }

    // Rack de stockage industriel jaune en arrière-plan (inspiré de l'image envoyée)
    const rackX = xStart - len - 2.6;
    const rackZ = z - 4.2;
    for (const rx of [rackX - 2.4, rackX, rackX + 2.4]) {
      for (const rz of [rackZ - 0.7, rackZ + 0.7]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.6, 0.12), mats.safetyYellow);
        upright.position.set(rx, 2.3, rz);
        grp.add(upright);
      }
    }
    for (const ry of [1.4, 2.9, 4.3]) {
      const beam1 = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 0.10), mats.safetyYellow);
      beam1.position.set(rackX, ry, rackZ - 0.7);
      grp.add(beam1);
      const beam2 = beam1.clone();
      beam2.position.z = rackZ + 0.7;
      grp.add(beam2);

      // Palettes + caisses sur les étagères
      for (const px of [rackX - 1.4, rackX + 1.2]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 1.15), mats.woodPallet);
        p.position.set(px, ry + 0.12, rackZ);
        grp.add(p);
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 0.95), mats.kclSalt);
        box.position.set(px, ry + 0.60, rackZ);
        grp.add(box);
      }
    }

    tagInteractive(grp, "S19", "Stockage & Convoyeur KCl Sec (S19)", "Logistique Produit");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel("S19", kclRateText, "#386a56");
    lbl.position.set(xStart - len - 1.5, 2.2, z);
    labelsGroup.add(lbl);
  }

  function addControlRoom(x, z) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.25, 4.4), mats.concrete);
    base.position.y = 0.125;
    grp.add(base);

    // Murs arrière + toit + vitrage frontal SCADA (comme l'image de référence)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.0, 3.2, 0.22), mats.stainless);
    backWall.position.set(0, 1.85, -2.0);
    grp.add(backWall);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.22, 4.6), mats.bordeaux);
    roof.position.set(0, 3.55, 0);
    grp.add(roof);

    // Châssis vitrés
    for (const mx of [-3.9, -1.3, 1.3, 3.9]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.14), mats.steelBeam);
      mullion.position.set(mx, 1.85, 2.0);
      grp.add(mullion);
    }
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 3.1), mats.glass);
    frontGlass.position.set(0, 1.85, 2.0);
    grp.add(frontGlass);

    // Pupitre SCADA + écrans lumineux à l'intérieur
    const desk = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.85, 0.9), mats.steelBeam);
    desk.position.set(0, 0.65, 0.4);
    grp.add(desk);
    for (const sx of [-1.4, 0, 1.4]) {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.08), mats.screenGlow);
      screen.position.set(sx, 1.42, 0.25);
      grp.add(screen);
    }

    tagInteractive(grp, "SCADA", "Salle de Contrôle & Supervision DWSIM", "Supervision");
    rootGroup.add(grp);

    const lbl = makeSpriteLabel("SCADA", "Salle de Contrôle G02", "#781d2c");
    lbl.position.set(x, 4.4, z);
    labelsGroup.add(lbl);
  }

  function addPipeRun(points, mat, radius = 0.11, nParticles = 5, particleColor = 0xffffff, streamTag = null) {
    const vecs = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(vecs, false, "catmullrom", 0.08);
    const tubeGeo = new THREE.TubeGeometry(curve, Math.max(16, points.length * 10), radius, 10, false);
    const tube = new THREE.Mesh(tubeGeo, mat);
    tube.castShadow = true;
    tube.receiveShadow = true;
    if (streamTag) tagInteractive(tube, streamTag, `Courant ${streamTag}`, "Tuyauterie");
    rootGroup.add(tube);

    // Brides aux extrémités
    for (const idx of [0, vecs.length - 1]) {
      const flange = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.65, 10, 10), mats.stainlessDark);
      flange.position.copy(vecs[idx]);
      rootGroup.add(flange);
    }

    const pMat = new THREE.MeshStandardMaterial({
      color: particleColor,
      emissive: particleColor,
      emissiveIntensity: 0.35,
    });
    const pGeo = new THREE.SphereGeometry(radius * 1.45, 10, 10);
    const parts = [];
    for (let i = 0; i < nParticles; i++) {
      const m = new THREE.Mesh(pGeo, pMat);
      rootGroup.add(m);
      parts.push({ mesh: m, phase: i / nParticles });
    }
    flowSplines.push({ curve, parts, speed: 0.22 });
  }

  function addValve(tag, name, x, y, z) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.45, 12), mats.stainlessDark);
    body.rotation.z = Math.PI / 2;
    grp.add(body);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), mats.copper);
    stem.position.y = 0.26;
    grp.add(stem);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), mats.bordeaux);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = 0.48;
    grp.add(wheel);
    tagInteractive(grp, tag, name, "Vanne Régulation");
    rootGroup.add(grp);
  }

  // === CONSTRUCTION COMPLÈTE DE L'USINE INDUSTRIELLE G02 ===
  function buildIndustrialPlant(state) {
    clearScene();
    const kpis = (state && state.kpis) || {};
    const streams = (state && state.streams) || {};
    const uops = (state && state.unit_ops) || {};

    // Sol industriel clair avec quadrillage et allées sécurité (inspiré de la photo)
    const floorTex = makeCanvasTexture((ctx, w, h) => {
      ctx.fillStyle = "#f2efe9";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#dfd9ce";
      ctx.lineWidth = 2;
      for (let i = 0; i <= w; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }, 512, 512, 16, 12);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(78, 56),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    rootGroup.add(floor);

    // Allée centrale grise & marquages jaunes au sol
    const walkway = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.85 })
    );
    walkway.rotation.x = -Math.PI / 2;
    walkway.position.set(0, 0.012, 0.2);
    walkway.receiveShadow = true;
    rootGroup.add(walkway);

    // Garde-corps de sécurité jaunes périmètre zone procédé (exactement comme l'image envoyée)
    addHandrailSegment(-21, 0, 11.5, 19, 11.5);
    addHandrailSegment(-21, 0, -11.5, 19, -11.5);
    addHandrailSegment(19, 0, -11.5, 19, 11.5);

    // === RANGÉE ARRIÈRE (Z = 6.0) : ALIMENTATION S1 -> POMPE P-100 -> MIX-101 -> HX-101 -> TRIPLE EFFET EV -> S-101 ===
    // 1. Cuve Saumure S1
    addColumnVessel({
      tag: "S1",
      name: "Cuve Alimentation Saumure S1",
      category: "Stockage & Alimentation",
      x: -18.5,
      z: 6.2,
      radius: 1.45,
      height: 4.0,
      yBase: 0.4,
      labelText: `${Math.round(streams.S1 ? streams.S1.mass_flow_kgh : 10000)} kg/h`,
      accent: "#2d6a9f",
    });

    // 2. Pompe P-100 + Mélangeur MIX-101 + Échangeur HX-101 + Vanne V-101
    addCentrifugalPump("P-100", "Pompe d'Alimentation P-100", -14.8, 6.2, 0, `${uops["P-100"] ? uops["P-100"].duty_kw : 3.2} kW`);
    addColumnVessel({
      tag: "MIX-101",
      name: "Mélangeur S1 + Recyclage S16",
      category: "Mélange",
      x: -12.0,
      z: 6.2,
      radius: 0.78,
      height: 2.3,
      yBase: 0.6,
      hasAgitator: true,
      labelText: `S2: ${Math.round(streams.S2 ? streams.S2.mass_flow_kgh : 15228)} kg/h`,
      accent: "#781d2c",
    });
    addHeatExchanger("HX-101", "Préchauffeur Saumure HX-101", -8.6, 1.35, 6.2, 3.2, 0.56, mats.stainless, `${uops["HX-101"] ? uops["HX-101"].t_out_c : 47}°C`);
    addValve("V-101", "Vanne Détente V-101", -6.0, 1.35, 6.2);

    // 3. Structure Passerelle Acier Triple Effet (EV-103, EV-102, EV-101)
    addCatwalkPlatform(0.5, 4.2, 6.2, 13.5, 4.8, ["N", "S", "E", "W"]);
    addColumnVessel({
      tag: "EV-103",
      name: "Évaporateur 3e Effet EV-103",
      category: "Évaporation Triple Effet",
      x: -3.5,
      z: 6.2,
      radius: 1.18,
      height: 5.5,
      yBase: 0.8,
      hasCalandria: true,
      labelText: `${uops["EV-103"] ? uops["EV-103"].temp_c : 60}°C · V3:${Math.round(uops["EV-103"] ? uops["EV-103"].evap_kgh : 2121)}`,
      accent: "#b54973",
      crystalColor: 0xfefefe,
    });
    addColumnVessel({
      tag: "EV-102",
      name: "Évaporateur 2e Effet EV-102",
      category: "Évaporation Triple Effet",
      x: 0.6,
      z: 6.2,
      radius: 1.22,
      height: 5.8,
      yBase: 0.8,
      hasCalandria: true,
      labelText: `${uops["EV-102"] ? uops["EV-102"].temp_c : 80}°C · NaCl:${Math.round(uops["EV-102"] ? uops["EV-102"].nacl_ppt_kgh : 800)}`,
      accent: "#b54973",
      crystalColor: 0xffffff,
    });
    addColumnVessel({
      tag: "EV-101",
      name: "Évaporateur 1er Effet EV-101",
      category: "Évaporation Triple Effet",
      x: 4.8,
      z: 6.2,
      radius: 1.25,
      height: 6.2,
      yBase: 0.8,
      hasCalandria: true,
      labelText: `${uops["EV-101"] ? uops["EV-101"].temp_c : 100}°C · V1:${Math.round(uops["EV-101"] ? uops["EV-101"].evap_kgh : 2610)}`,
      accent: "#781d2c",
      crystalColor: 0xffffff,
    });

    // Pompes inter-effets & Condenseur C-101 + Pompe à vide VP-101 + Chaudière S20
    addCentrifugalPump("P-101", "Pompe Transfert EV-103→102", -1.4, 8.9, 0, "P-101");
    addCentrifugalPump("P-102", "Pompe Transfert EV-102→101", 2.7, 8.9, 0, "P-102");
    addHeatExchanger("C-101", "Condenseur Vapeur C-101", -3.5, 4.9, 9.4, 3.0, 0.52, mats.motorGreen, `${Math.round(kpis.condenser_duty_kw || 1380)} kW`);
    addCentrifugalPump("VP-101", "Pompe à Vide VP-101", -7.2, 9.4, 0, "14.2 kPa");

    // Générateur de vapeur / Chaudière S20 (Bordeaux)
    addColumnVessel({
      tag: "S20",
      name: "Chaudière Vapeur Vive S20",
      category: "Utilités Thermiques",
      x: 9.2,
      z: 9.4,
      radius: 0.95,
      height: 3.4,
      yBase: 0.5,
      labelText: `${kpis.boiler_power_mw || 1.93} MW`,
      accent: "#781d2c",
    });

    // 4. Centrifugeuse NaCl S-101 + Tas Halite S7
    addCentrifugeUnit("S-101", "Centrifugeuse Halite S-101", 11.4, 5.8, mats.naclSalt, `NaCl S7: ${Math.round(kpis.nacl_s7_kgh || 1692)} kg/h`);

    // === RANGÉE AVANT (Z = -4.8) : CRISTALLISATION 3 ÉTAGES CR-201..203 -> S-201 -> D-201 -> CONVOYEUR ===
    addCatwalkPlatform(5.5, 3.4, -4.8, 12.2, 4.4, ["N", "S", "E", "W"]);
    addValve("V-102", "Vanne Détente V-102", 11.4, 1.5, 1.2);
    addColumnVessel({
      tag: "CR-201",
      name: "Cristalliseur Flash 1 CR-201",
      category: "Cristallisation KCl",
      x: 10.2,
      z: -4.8,
      radius: 1.15,
      height: 4.0,
      yBase: 0.7,
      hasAgitator: true,
      labelText: `${uops["CR-201"] ? uops["CR-201"].temp_c : 75}°C · KCl:${Math.round(uops["CR-201"] ? uops["CR-201"].kcl_ppt_kgh : 115)}`,
      accent: "#386a56",
      crystalColor: 0xf4dca8,
    });
    addValve("V-201", "Vanne Détente V-201", 7.8, 1.4, -4.8);
    addColumnVessel({
      tag: "CR-202",
      name: "Cristalliseur Flash 2 CR-202",
      category: "Cristallisation KCl",
      x: 5.5,
      z: -4.8,
      radius: 1.15,
      height: 4.0,
      yBase: 0.7,
      hasAgitator: true,
      labelText: `${uops["CR-202"] ? uops["CR-202"].temp_c : 50}°C · KCl:${Math.round(uops["CR-202"] ? uops["CR-202"].kcl_ppt_kgh : 229)}`,
      accent: "#386a56",
      crystalColor: 0xf4dca8,
    });
    addColumnVessel({
      tag: "CR-203",
      name: "Cristalliseur Refroidi CR-203",
      category: "Cristallisation KCl",
      x: 0.8,
      z: -4.8,
      radius: 1.15,
      height: 4.0,
      yBase: 0.7,
      hasAgitator: true,
      labelText: `${uops["CR-203"] ? uops["CR-203"].temp_c : 25}°C · KCl:${Math.round(uops["CR-203"] ? uops["CR-203"].kcl_ppt_kgh : 215)}`,
      accent: "#386a56",
      crystalColor: 0xf4dca8,
    });

    // Centrifugeuse KCl S-201
    addCentrifugeUnit("S-201", "Centrifugeuse KCl S-201", -4.4, -4.8, mats.kclSalt, "Gâteau KCl S13");

    // Sécheur Rotatif D-201 + Convoyeur & Racks KCl Sec S19
    addRotaryDryer("D-201", "Sécheur Rotatif D-201", -10.2, -4.8, `${Math.round(kpis.kcl_s19_kgh || 559)} kg/h (${(kpis.kcl_yield_pct || 93.2).toFixed(1)}%)`);
    addConveyorAndRacks(-12.9, -4.8, `KCl S19: ${Math.round(kpis.kcl_s19_kgh || 559)} kg/h`);

    // Diviseur Purge SPL-101 + Pompe Recyclage P-203
    addColumnVessel({
      tag: "SPL-101",
      name: "Diviseur Purge MgCl2 SPL-101",
      category: "Contrôle & Purge",
      x: -4.4,
      z: -9.4,
      radius: 0.72,
      height: 2.0,
      yBase: 0.5,
      labelText: `Purge S15: ${Math.round(kpis.purge_s15_kgh || 500)}`,
      accent: "#a83232",
    });
    addCentrifugalPump("P-203", "Pompe Recyclage S16 P-203", -12.0, -9.4, Math.PI, `S16: ${Math.round(kpis.recycle_s16_kgh || 5228)}`);

    // Salle de Contrôle Vitrée en fond de hall (comme la photo industrielle)
    addControlRoom(14.5, -9.0);

    // === TUYAUTERIES 3D ANIMÉES (Saumure bleue, Vapeurs bordeaux/roses, Solides dorés) ===
    // Alimentation S1 -> P-100 -> MIX-101 -> HX-101 -> EV-103 -> EV-102 -> EV-101 -> S-101
    addPipeRun([[-17.0, 1.2, 6.2], [-15.4, 0.7, 6.2]], mats.pipeBrine, 0.12, 3, 0x60a5fa, "S1");
    addPipeRun([[-14.8, 1.3, 6.2], [-12.8, 1.3, 6.2]], mats.pipeBrine, 0.12, 3, 0x60a5fa, "S1");
    addPipeRun([[-11.2, 1.35, 6.2], [-10.2, 1.35, 6.2]], mats.pipeBrine, 0.12, 3, 0x60a5fa, "S2");
    addPipeRun([[-7.0, 1.35, 6.2], [-4.7, 1.35, 6.2]], mats.pipeBrine, 0.12, 4, 0x93c5fd, "S3");
    addPipeRun([[-3.5, 1.2, 7.4], [-1.4, 1.2, 8.9], [0.6, 1.4, 7.4]], mats.pipeBrine, 0.11, 5, 0x60a5fa, "S4");
    addPipeRun([[0.6, 1.2, 7.4], [2.7, 1.2, 8.9], [4.8, 1.4, 7.4]], mats.pipeBrine, 0.11, 5, 0x60a5fa, "S5");
    addPipeRun([[6.0, 1.3, 6.2], [10.5, 1.3, 5.8]], mats.pipeBrine, 0.12, 5, 0xffffff, "S6");

    // Liqueur chaude S8 -> CR-201 -> CR-202 -> CR-203 -> S-201 -> D-201
    addPipeRun([[11.4, 1.2, 4.9], [11.4, 1.5, 1.2], [10.8, 1.5, -3.6]], mats.pipeBrine, 0.11, 6, 0x38bdf8, "S8");
    addPipeRun([[9.0, 1.4, -4.8], [6.7, 1.4, -4.8]], mats.pipeBrine, 0.11, 4, 0xf4dca8, "S10");
    addPipeRun([[4.3, 1.4, -4.8], [2.0, 1.4, -4.8]], mats.pipeBrine, 0.11, 4, 0xf4dca8, "S11");
    addPipeRun([[-0.4, 1.4, -4.8], [-3.5, 1.4, -4.8]], mats.pipeBrine, 0.11, 4, 0xf4dca8, "S12");
    addPipeRun([[-5.3, 1.3, -4.8], [-7.8, 1.6, -4.8]], mats.pipeProduct, 0.12, 4, 0xfde68a, "S13");

    // Recyclage S14 -> SPL-101 -> P-203 -> MIX-101 (Boucle S16 sur rack aérien)
    addPipeRun([[-4.4, 1.0, -5.8], [-4.4, 1.0, -8.6]], mats.pipeBrine, 0.10, 3, 0x60a5fa, "S14");
    addPipeRun([[-5.2, 1.0, -9.4], [-11.4, 0.7, -9.4]], mats.pipeBrine, 0.10, 5, 0x60a5fa, "S16");
    addPipeRun([[-12.0, 1.2, -9.4], [-12.0, 3.6, -9.4], [-12.0, 3.6, 5.4], [-12.0, 2.2, 6.2]], mats.pipeBrine, 0.11, 8, 0x38bdf8, "S16");

    // Vapeurs V1, V2, V3, S20 & Flash V4 (tubes rose/bordeaux en hauteur)
    addPipeRun([[9.2, 3.8, 9.4], [6.4, 4.4, 7.2], [4.8, 3.6, 6.2]], mats.pipeSteam, 0.14, 5, 0xf9a8d4, "S20");
    addPipeRun([[4.8, 8.8, 6.2], [2.8, 8.8, 6.2], [0.6, 5.2, 6.2]], mats.pipeSteam, 0.15, 5, 0xfbcfe8, "V1");
    addPipeRun([[0.6, 8.4, 6.2], [-1.4, 8.4, 6.2], [-3.5, 5.0, 6.2]], mats.pipeSteam, 0.15, 5, 0xfbcfe8, "V2");
    addPipeRun([[-3.5, 8.0, 6.2], [-3.5, 7.2, 9.4], [-3.5, 5.5, 9.4]], mats.pipeSteam, 0.15, 4, 0xfbcfe8, "V3");
    addPipeRun([[10.2, 6.6, -4.8], [10.2, 7.2, 0.5], [-8.6, 4.0, 5.4], [-8.6, 2.0, 6.2]], mats.pipeSteam, 0.10, 8, 0xf9a8d4, "V4");
  }

  // === MODÈLES 3D PBR POUR LES 22 OPÉRATIONS UNITAIRES DWSIM ===
  function buildUnitOp3D(mode) {
    clearScene();
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.15, 48), mats.concrete);
    floor.position.y = -0.075;
    floor.receiveShadow = true;
    rootGroup.add(floor);

    const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 4.85, 48), mats.safetyYellow);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    rootGroup.add(ring);

    if (mode === "evaporator" || mode === "flash_drum") {
      addColumnVessel({ tag: "EV", name: "Évaporateur / Flash", category: "Séparation", x: 0, z: 0, radius: 1.35, height: 4.5, yBase: 0.7, hasCalandria: mode === "evaporator", labelText: mode === "evaporator" ? "Vapeur ↑ / Bouillie ↓" : "Flash Adiabatique" });
      addPipeRun([[-3.6, 2.6, 0], [-1.35, 2.6, 0]], mats.pipeBrine, 0.13, 4, 0x60a5fa);
      addPipeRun([[0, 7.2, 0], [2.6, 7.2, 0]], mats.pipeSteam, 0.15, 4, 0xfbcfe8);
    } else if (mode === "crystallizer") {
      addColumnVessel({ tag: "CR", name: "Cristalliseur DTB", category: "Cristallisation", x: 0, z: 0, radius: 1.4, height: 4.0, yBase: 0.7, hasAgitator: true, labelText: "Croissance Cristaux KCl", accent: "#386a56", crystalColor: 0xf4dca8 });
    } else if (mode === "centrifuge" || mode === "cyclone") {
      addCentrifugeUnit(mode === "cyclone" ? "CYC" : "CENT", "Séparateur Centrifuge", 0, 0, mats.kclSalt, "Gâteau Essoré ↓");
    } else if (mode === "dryer") {
      addRotaryDryer("D-201", "Sécheur Rotatif", 0, 0, "KCl Sec (<0.2% eau)");
    } else if (mode === "heat_exchanger" || mode === "condenser" || mode === "heater") {
      addHeatExchanger("HX", "Échangeur Faisceau-Calandre", 0, 1.6, 0, 4.4, 0.85, mode === "condenser" ? mats.motorGreen : mats.stainless, "Contre-Courant");
      addPipeRun([[-3.4, 1.6, 0], [-2.2, 1.6, 0]], mats.pipeBrine, 0.13, 3, 0x60a5fa);
      addPipeRun([[2.2, 1.6, 0], [3.4, 1.6, 0]], mats.pipeSteam, 0.13, 3, 0xf9a8d4);
    } else if (mode === "pump" || mode === "vacuum_pump") {
      addCentrifugalPump("PUMP", "Pompe Centrifuge", 0, 0, 0, mode === "vacuum_pump" ? "Extraction Vide" : "Refoulement 2 bar");
      addPipeRun([[-2.8, 0.68, 0], [-0.7, 0.68, 0]], mats.pipeBrine, 0.12, 3, 0x60a5fa);
      addPipeRun([[-0.42, 1.3, 0.18], [-0.42, 2.9, 0.18], [2.4, 2.9, 0.18]], mats.pipeBrine, 0.12, 4, 0x38bdf8);
    } else if (mode === "valve" || mode === "pipe") {
      addPipeRun([[-3.4, 1.4, 0], [3.4, 1.4, 0]], mats.pipeBrine, 0.16, 6, 0x60a5fa);
      addValve("V-101", "Vanne DWSIM", 0, 1.4, 0);
    } else if (mode === "column") {
      addColumnVessel({ tag: "COL", name: "Colonne à Plateaux", category: "Colonne", x: 0, z: 0, radius: 1.05, height: 6.0, yBase: 0.6, labelText: "Plateaux MESH" });
    } else {
      addColumnVessel({ tag: mode.toUpperCase().slice(0, 6), name: mode, category: "Bloc DWSIM", x: 0, z: 0, radius: 1.25, height: 3.4, yBase: 0.6, hasAgitator: true, labelText: `Bloc DWSIM: ${mode}` });
    }
  }

  function setCameraPreset(preset) {
    autoTour = false;
    const map = {
      overview: { pos: [22, 16, 26], target: [0, 2.5, 0] },
      evaporators: { pos: [3, 9.5, 18.5], target: [0.5, 4.2, 6.2] },
      pumps: { pos: [-11.5, 4.2, 13.5], target: [-11.5, 1.0, 6.2] },
      crystallizers: { pos: [5.5, 8.2, -16.5], target: [5.0, 2.8, -4.8] },
      dryer: { pos: [-16.5, 6.5, -14.5], target: [-11.5, 1.6, -4.8] },
      scada: { pos: [14.5, 5.5, -1.5], target: [14.5, 1.8, -9.0] },
    };
    const p = map[preset] || map.overview;
    camera.position.set(...p.pos);
    controls.target.set(...p.target);
    controls.update();
  }

  function resize() {
    const parent = canvasEl.parentElement;
    if (!parent) return;
    const w = Math.max(300, parent.clientWidth);
    const h = Math.max(240, parent.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const ro = new ResizeObserver(() => resize());
  if (canvasEl.parentElement) ro.observe(canvasEl.parentElement);

  function animate() {
    rafId = requestAnimationFrame(animate);
    const dt = 0.016;
    if (!paused) {
      t += dt;
      for (const r of animRotors) {
        r.obj.rotation[r.axis] += r.speed * dt;
      }
      for (const sp of flowSplines) {
        for (const p of sp.parts) {
          p.phase = (p.phase + dt * sp.speed * flowSpeedMult) % 1.0;
          const pt = sp.curve.getPointAt(p.phase);
          p.mesh.position.copy(pt);
        }
      }
      for (const b of internalBubbles) {
        b.phase = (b.phase + dt * 0.45) % 1.0;
        const frac = b.dir > 0 ? b.phase : 1 - b.phase;
        const ang = t * 2.2 + b.phase * Math.PI * 6;
        b.mesh.position.set(
          Math.cos(ang) * b.rad * 0.65,
          b.baseY + frac * b.spanY,
          Math.sin(ang) * b.rad * 0.65
        );
      }
      if (autoTour && plantMode) {
        const ang = t * 0.16;
        camera.position.x = Math.cos(ang) * 28;
        camera.position.z = Math.sin(ang) * 24;
        camera.position.y = 13 + Math.sin(t * 0.3) * 2.5;
        controls.target.set(0, 2.5, 0);
      }
    }
    labelsGroup.visible = showLabels;
    controls.update();
    renderer.render(scene, camera);
  }

  function start() {
    resize();
    if (!rafId) animate();
  }

  return {
    start,
    setPlantMode(state) {
      plantMode = true;
      simState = state;
      buildIndustrialPlant(state);
      camera.position.set(22, 16, 26);
      controls.target.set(0, 2.5, 0);
      controls.update();
    },
    setAnimMode(mode) {
      plantMode = false;
      animMode = mode;
      buildUnitOp3D(mode);
      camera.position.set(5.5, 4.5, 7.2);
      controls.target.set(0, 1.8, 0);
      controls.update();
    },
    togglePause() {
      paused = !paused;
      return paused;
    },
    setLabelsVisible(v) {
      showLabels = Boolean(v);
    },
    setCutaway(v) {
      cutawayMode = Boolean(v);
      if (plantMode) buildIndustrialPlant(simState);
      else buildUnitOp3D(animMode);
    },
    setFlowSpeed(v) {
      flowSpeedMult = Math.max(0.2, Math.min(3.0, Number(v) || 1.0));
    },
    setAutoTour(v) {
      autoTour = Boolean(v);
    },
    setCameraPreset,
  };
}

// Exposition globale pour l'application principale
window.Plant3DEngine = { createViewport };
window.UnitOps3D = { createViewport };
window.dispatchEvent(new CustomEvent("plant3d-ready"));
