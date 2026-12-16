/**
 * Moteur 3D interactif (Projection 3D perspective + maillages ombragés + particules animées)
 * 1. Scène 3D dédiée pour chaque opération unitaire DWSIM (22 modèles).
 * 2. Jumeau 3D complet du procédé G02 pour le panneau "Ursina pour la 3D + phreeqpython".
 */
window.UnitOps3D = (function () {
  function createViewport(canvasEl) {
    const ctx = canvasEl.getContext("2d");
    let yaw = 0.55;
    let pitch = 0.36;
    let dist = 12.5;
    let paused = false;
    let animMode = "evaporator";
    let simState = null;
    let plantMode = false;
    let dragging = false;
    let lx = 0;
    let ly = 0;
    let t = 0;
    let raf = null;

    canvasEl.addEventListener("mousedown", (e) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      yaw += (e.clientX - lx) * 0.008;
      pitch = Math.max(-1.1, Math.min(1.25, pitch + (e.clientY - ly) * 0.007));
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener("mouseup", () => { dragging = false; });
    canvasEl.addEventListener("wheel", (e) => {
      e.preventDefault();
      dist = Math.max(5.5, Math.min(28, dist + (e.deltaY > 0 ? 1.1 : -1.1)));
    }, { passive: false });

    function project(x, y, z, w, h) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const rx = x * cy - z * sy;
      const rz = x * sy + z * cy;
      const ry = y * cp - rz * sp;
      const fz = y * sp + rz * cp + dist;
      const scale = (Math.min(w, h) * 0.92) / Math.max(1.2, fz);
      return {
        sx: w / 2 + rx * scale,
        sy: h / 2 - ry * scale,
        depth: fz,
        scale,
      };
    }

    function drawFloorGrid(w, h, size = 6, step = 1.2) {
      ctx.strokeStyle = "rgba(154, 91, 50, 0.14)";
      ctx.lineWidth = 1;
      for (let g = -size; g <= size; g += step) {
        const a = project(g, -2.2, -size, w, h);
        const b = project(g, -2.2, size, w, h);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();

        const c = project(-size, -2.2, g, w, h);
        const d = project(size, -2.2, g, w, h);
        ctx.beginPath();
        ctx.moveTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.stroke();
      }
    }

    function addCylinder(faces, cx, cy, cz, rTop, rBot, height, segs, colTop, colSide) {
      const yT = cy + height / 2;
      const yB = cy - height / 2;
      const topPts = [];
      const botPts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        topPts.push([cx + Math.cos(a) * rTop, yT, cz + Math.sin(a) * rTop]);
        botPts.push([cx + Math.cos(a) * rBot, yB, cz + Math.sin(a) * rBot]);
      }
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        const shade = 0.78 + 0.22 * Math.cos((i / segs) * Math.PI * 2 + yaw);
        faces.push({
          pts: [topPts[i], topPts[j], botPts[j], botPts[i]],
          color: shadeHex(colSide, shade),
          stroke: "rgba(95,78,60,0.22)",
        });
      }
      faces.push({ pts: topPts, color: colTop, stroke: "rgba(95,78,60,0.35)" });
    }

    function addBox(faces, cx, cy, cz, sx, sy, sz, col, rotY = 0, rotZ = 0) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const raw = [
        [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
        [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
      ].map(([x, y, z]) => {
        const x1 = x * Math.cos(rotZ) - y * Math.sin(rotZ);
        const y1 = x * Math.sin(rotZ) + y * Math.cos(rotZ);
        const x2 = x1 * Math.cos(rotY) - z * Math.sin(rotY);
        const z2 = x1 * Math.sin(rotY) + z * Math.cos(rotY);
        return [cx + x2, cy + y1, cz + z2];
      });
      const quads = [
        [0, 1, 2, 3, 0.92],
        [4, 5, 6, 7, 1.0],
        [0, 1, 5, 4, 0.75],
        [2, 3, 7, 6, 1.05],
        [0, 3, 7, 4, 0.85],
        [1, 2, 6, 5, 0.88],
      ];
      for (const [a, b, c, d, sh] of quads) {
        faces.push({
          pts: [raw[a], raw[b], raw[c], raw[d]],
          color: shadeHex(col, sh),
          stroke: "rgba(80,65,50,0.28)",
        });
      }
    }

    function renderFacesAndParticles(faces, particles, labels, w, h) {
      const projFaces = faces.map((f) => {
        const p2 = f.pts.map((pt) => project(pt[0], pt[1], pt[2], w, h));
        const avgD = p2.reduce((s, p) => s + p.depth, 0) / p2.length;
        return { p2, avgD, color: f.color, stroke: f.stroke };
      });
      projFaces.sort((a, b) => b.avgD - a.avgD);

      for (const f of projFaces) {
        ctx.beginPath();
        f.p2.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
        ctx.closePath();
        ctx.fillStyle = f.color;
        ctx.fill();
        if (f.stroke) {
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Particules 3D
      const projPart = particles.map((pt) => {
        const p = project(pt.x, pt.y, pt.z, w, h);
        return { ...pt, ...p };
      });
      projPart.sort((a, b) => b.depth - a.depth);
      for (const pt of projPart) {
        const rad = Math.max(2.2, (pt.r || 0.12) * pt.scale);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Étiquettes 3D
      for (const lb of labels) {
        const p = project(lb.x, lb.y, lb.z, w, h);
        ctx.fillStyle = "rgba(255, 252, 246, 0.9)";
        ctx.strokeStyle = "#c8b89e";
        ctx.lineWidth = 1;
        ctx.font = "bold 11px Segoe UI";
        const tw = ctx.measureText(lb.text).width + 12;
        ctx.fillRect(p.sx - tw / 2, p.sy - 10, tw, 19);
        ctx.strokeRect(p.sx - tw / 2, p.sy - 10, tw, 19);
        ctx.fillStyle = "#2b231c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(lb.text, p.sx, p.sy);
      }
    }

    function buildUnitOpScene(faces, particles, labels) {
      const m = animMode;
      if (m === "evaporator" || m === "flash_drum") {
        addCylinder(faces, 0, 0.1, 0, 1.45, 1.45, 3.5, 18, "#efe6d7", "#ffffff");
        addCylinder(faces, 0, -1.9, 0, 1.45, 0.45, 0.65, 18, "#e3d6c1", "#e8dcc9");
        // Faisceau chauffant interne visible
        for (let i = -2; i <= 2; i++) {
          addCylinder(faces, i * 0.38, -0.6, 0, 0.08, 0.08, 1.7, 8, "#b54973", "#c86d8f");
        }
        // Bulles montantes (vapeur) et cristaux descendants
        for (let i = 0; i < 18; i++) {
          const ph = ((t * 0.7 + i * 0.17) % 1);
          particles.push({
            x: Math.sin(i * 1.9) * 0.75,
            y: -0.4 + ph * 3.0,
            z: Math.cos(i * 2.1) * 0.75,
            r: 0.1,
            color: "rgba(181, 73, 115, 0.85)",
          });
        }
        for (let i = 0; i < 12; i++) {
          const ph = ((t * 0.45 + i * 0.23) % 1);
          particles.push({
            x: Math.cos(i * 2.3) * 0.6,
            y: -0.5 - ph * 1.5,
            z: Math.sin(i * 1.7) * 0.6,
            r: 0.09,
            color: "#ffffff",
          });
        }
        labels.push({ x: 0, y: 2.5, z: 0, text: "Vapeur V1/V2/V3 ↑" });
        labels.push({ x: 0, y: -2.5, z: 0, text: "Bouillie concentrée NaCl ↓" });
      } else if (m === "crystallizer") {
        addCylinder(faces, 0, -0.1, 0, 1.55, 1.55, 3.2, 18, "#f3ebdd", "#ffffff");
        // Arbre + hélice en rotation
        addCylinder(faces, 0, 0.2, 0, 0.09, 0.09, 3.6, 10, "#9a5b32", "#9a5b32");
        addBox(faces, 0, -0.9, 0, 2.2, 0.18, 0.35, "#9a5b32", t * 2.4, 0);
        addBox(faces, 0, -0.9, 0, 0.35, 0.18, 2.2, "#9a5b32", t * 2.4, 0);
        // Cristaux KCl tourbillonnants
        for (let i = 0; i < 24; i++) {
          const ang = t * 1.8 + i * 0.52;
          const rad = 0.45 + (i % 4) * 0.23;
          const py = -1.4 + ((i * 0.3 + t * 0.5) % 2.1);
          particles.push({
            x: Math.cos(ang) * rad,
            y: py,
            z: Math.sin(ang) * rad,
            r: 0.09,
            color: "#e6b85c",
          });
        }
        labels.push({ x: 0, y: 2.2, z: 0, text: "Flash adiabatique / Refroidissement" });
        labels.push({ x: 0, y: -2.2, z: 0, text: "Cristaux KCl en croissance" });
      } else if (m === "centrifuge" || m === "cyclone") {
        // Bol conique tournant
        addCylinder(faces, 0, 0.4, 0, 1.55, 1.55, 1.4, 18, "#e6dac7", "#ffffff");
        addCylinder(faces, 0, -0.9, 0, 1.55, 0.45, 1.6, 18, "#dfd1ba", "#efe6d7");
        // Rotor interne
        addBox(faces, 0, 0.2, 0, 2.1, 0.9, 0.25, "#9a5b32", t * 6.0, 0);
        for (let i = 0; i < 20; i++) {
          const ang = t * 5.0 + i * 0.6;
          particles.push({
            x: Math.cos(ang) * 1.25,
            y: 0.9 - ((t * 1.2 + i * 0.15) % 2.5),
            z: Math.sin(ang) * 1.25,
            r: 0.08,
            color: i % 2 === 0 ? "#2d6a9f" : "#ffffff",
          });
        }
        labels.push({ x: 0, y: 1.7, z: 0, text: m === "cyclone" ? "Vortex Gaz/Liquide ↑" : "Rotation Centrifuge (3000 rpm)" });
        labels.push({ x: 0, y: -2.0, z: 0, text: "Solide Essoré ↓" });
      } else if (m === "dryer") {
        // Tambour rotatif incliné
        for (let s = -2; s <= 2; s++) {
          addBox(faces, s * 0.72, s * 0.08, 0, 0.76, 1.55, 1.55, s % 2 === 0 ? "#ffffff" : "#efe6d7", t * 1.2, 0.12);
        }
        // Particules air chaud (orange) & KCl sec (doré)
        for (let i = 0; i < 18; i++) {
          const ph = ((t * 0.65 + i * 0.12) % 1);
          particles.push({
            x: -2.2 + ph * 4.4,
            y: Math.sin(t * 4 + i) * 0.35 + ph * 0.2,
            z: Math.cos(t * 3 + i) * 0.35,
            r: 0.09,
            color: i % 3 === 0 ? "#d9822b" : "#f5dca4",
          });
        }
        labels.push({ x: -2.0, y: 1.5, z: 0, text: "KCl humide S13 + Air chaud" });
        labels.push({ x: 2.0, y: 1.5, z: 0, text: "KCl sec S19 (<0.2%)" });
      } else if (m === "heat_exchanger" || m === "condenser" || m === "heater") {
        addBox(faces, 0, 0, 0, 3.8, 1.55, 1.55, "#ffffff", 0, 0);
        for (let r = -1; r <= 1; r++) {
          for (let c = -1; c <= 1; c++) {
            addCylinder(faces, 0, r * 0.42, c * 0.42, 0.09, 0.09, 4.1, 8, "#9a5b32", "#b77447");
          }
        }
        for (let i = 0; i < 18; i++) {
          const ph = ((t * 0.6 + i * 0.14) % 1);
          particles.push({
            x: i % 2 === 0 ? -2.1 + ph * 4.2 : 2.1 - ph * 4.2,
            y: (i % 3 - 1) * 0.42,
            z: ((i % 5) - 2) * 0.22,
            r: 0.09,
            color: i % 2 === 0 ? "#2d6a9f" : "#b54973",
          });
        }
        labels.push({ x: 0, y: 1.4, z: 0, text: "Échange Thermique Contre-Courant" });
      } else if (m === "pump" || m === "vacuum_pump") {
        addCylinder(faces, 0, 0, 0, 1.5, 1.5, 0.9, 18, "#f4ede1", "#ffffff");
        // Roue à aubes en rotation
        for (let b = 0; b < 6; b++) {
          addBox(faces, 0, 0, 0, 2.2, 0.45, 0.14, "#9a5b32", t * 5.0 + (b * Math.PI) / 3, 0);
        }
        addBox(faces, 2.0, 0.9, 0, 1.3, 0.45, 0.45, "#2d6a9f", 0, 0);
        for (let i = 0; i < 14; i++) {
          const ph = ((t * 0.9 + i * 0.15) % 1);
          particles.push({
            x: 0.5 + ph * 2.4,
            y: 0.9,
            z: 0,
            r: 0.1,
            color: m === "vacuum_pump" ? "#b54973" : "#2d6a9f",
          });
        }
        labels.push({ x: 0, y: 1.8, z: 0, text: m === "vacuum_pump" ? "Extraction Incondensables" : "Refoulement 2 bar (eta 75%)" });
      } else if (m === "valve" || m === "pipe") {
        addBox(faces, -1.6, 0, 0, 1.8, 0.55, 0.55, "#2d6a9f", 0, 0);
        addBox(faces, 1.6, 0, 0, 1.8, 0.55, 0.55, "#b54973", 0, 0);
        addCylinder(faces, 0, 0.5 + 0.15 * Math.sin(t * 3), 0, 0.45, 0.2, 1.5, 14, "#9a5b32", "#b77447");
        for (let i = 0; i < 16; i++) {
          const ph = ((t * 0.8 + i * 0.12) % 1);
          particles.push({
            x: -2.4 + ph * 4.8,
            y: Math.sin(ph * 12) * 0.12,
            z: 0,
            r: 0.09,
            color: ph < 0.5 ? "#2d6a9f" : "#b54973",
          });
        }
        labels.push({ x: 0, y: 1.9, z: 0, text: m === "valve" ? "Détente Isenthalpique (dH = 0)" : "Écoulement avec perte dP" });
      } else if (m === "column") {
        addCylinder(faces, 0, 0, 0, 1.1, 1.1, 4.2, 18, "#efe6d7", "#ffffff");
        for (let p = -1.4; p <= 1.4; p += 0.7) {
          addCylinder(faces, 0, p, 0, 1.16, 1.16, 0.08, 16, "#9a5b32", "#9a5b32");
        }
        for (let i = 0; i < 18; i++) {
          const ph = ((t * 0.55 + i * 0.15) % 1);
          particles.push({
            x: (i % 2 === 0 ? -0.4 : 0.4),
            y: i % 2 === 0 ? -1.8 + ph * 3.6 : 1.8 - ph * 3.6,
            z: 0,
            r: 0.09,
            color: i % 2 === 0 ? "#b54973" : "#2d6a9f",
          });
        }
        labels.push({ x: 0, y: 2.5, z: 0, text: "Plateaux MESH (Vapeur ↑ / Liquide ↓)" });
      } else {
        // Mixer, Splitter, Reactors, Recycle, Controller
        addCylinder(faces, 0, 0, 0, 1.35, 1.35, 2.8, 18, "#efe6d7", "#ffffff");
        addBox(faces, 0, 0, 0, 1.8, 0.2, 0.28, "#386a56", t * 2.5, 0);
        for (let i = 0; i < 20; i++) {
          const ang = t * 2.2 + i * 0.45;
          particles.push({
            x: Math.cos(ang) * 1.7,
            y: Math.sin(ang * 0.5) * 1.1,
            z: Math.sin(ang) * 1.7,
            r: 0.1,
            color: i % 2 === 0 ? "#386a56" : "#9a5b32",
          });
        }
        labels.push({ x: 0, y: 2.1, z: 0, text: `Bloc DWSIM : ${m.toUpperCase()}` });
      }
    }

    function buildFullPlantScene(faces, particles, labels) {
      // Ligne évaporation EV-103, EV-102, EV-101 (rangée arrière z = -1.8)
      addCylinder(faces, -4.2, -0.4, -1.8, 0.55, 0.55, 2.4, 14, "#efe6d7", "#ffffff");
      addCylinder(faces, -1.8, -0.2, -1.8, 0.65, 0.65, 2.8, 14, "#efe6d7", "#ffffff");
      addCylinder(faces, 0.4, -0.2, -1.8, 0.65, 0.65, 2.8, 14, "#efe6d7", "#ffffff");
      addCylinder(faces, 2.6, -0.2, -1.8, 0.65, 0.65, 2.8, 14, "#efe6d7", "#ffffff");

      // Centrifugeuse NaCl S-101
      addCylinder(faces, 4.6, -0.7, -1.5, 0.6, 0.25, 1.4, 14, "#9a5b32", "#efe6d7");

      // Ligne cristallisation CR-201, CR-202, CR-203 (rangée avant z = 1.8)
      addCylinder(faces, 4.2, -0.4, 1.8, 0.65, 0.65, 2.2, 14, "#e2efe9", "#ffffff");
      addCylinder(faces, 1.8, -0.4, 1.8, 0.65, 0.65, 2.2, 14, "#e2efe9", "#ffffff");
      addCylinder(faces, -0.6, -0.4, 1.8, 0.65, 0.65, 2.2, 14, "#e2efe9", "#ffffff");

      // S-201 + Sécheur rotatif D-201 + Splitter SPL-101
      addCylinder(faces, -2.6, -0.7, 1.8, 0.55, 0.25, 1.3, 14, "#386a56", "#efe6d7");
      addBox(faces, -4.4, -1.0, 2.2, 1.6, 0.75, 0.75, "#d9822b", t * 1.4, 0.08);

      // Particules flux boucle procédé
      for (let i = 0; i < 24; i++) {
        const ph = ((t * 0.25 + i / 24) % 1);
        const px = ph < 0.5 ? -4.2 + ph * 2 * 8.8 : 4.6 - (ph - 0.5) * 2 * 9.0;
        const pz = ph < 0.5 ? -1.8 : 1.8;
        particles.push({
          x: px,
          y: -0.4 + Math.sin(ph * 18) * 0.15,
          z: pz,
          r: 0.11,
          color: ph < 0.5 ? "#2d6a9f" : "#386a56",
        });
      }

      const kpis = simState && simState.kpis ? simState.kpis : {};
      labels.push({ x: -4.2, y: 1.3, z: -1.8, text: "S1 + MIX-101" });
      labels.push({ x: 0.4, y: 1.8, z: -1.8, text: `Triple Effet EV (${Math.round(kpis.total_evap_kgh || 7154)} kg/h)` });
      labels.push({ x: 4.6, y: 0.6, z: -1.5, text: `S-101 NaCl (${Math.round(kpis.nacl_s7_kgh || 1692)} kg/h)` });
      labels.push({ x: 1.8, y: 1.4, z: 1.8, text: "Cristallisation CR-201..203" });
      labels.push({ x: -4.4, y: 0.5, z: 2.2, text: `D-201 KCl (${Math.round(kpis.kcl_s19_kgh || 559)} kg/h)` });
    }

    function frame() {
      const rect = canvasEl.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      if (canvasEl.width !== w * dpr || canvasEl.height !== h * dpr) {
        canvasEl.width = w * dpr;
        canvasEl.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (!paused) {
        t += 0.018;
        if (!dragging) yaw += 0.0035;
      }

      drawFloorGrid(w, h);
      const faces = [];
      const particles = [];
      const labels = [];

      if (plantMode) buildFullPlantScene(faces, particles, labels);
      else buildUnitOpScene(faces, particles, labels);

      renderFacesAndParticles(faces, particles, labels, w, h);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (!raf) frame();
    }

    return {
      start,
      setAnimMode(mode) { animMode = mode; plantMode = false; },
      setPlantMode(state) { plantMode = true; simState = state; dist = 14.5; },
      togglePause() { paused = !paused; return paused; },
    };
  }

  function shadeHex(hex, factor) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
    return `rgb(${r},${g},${b})`;
  }

  return { createViewport };
})();
