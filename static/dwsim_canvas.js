/**
 * Canvas Flowsheet PFD interactif complet style DWSIM Desktop
 * - Glisser-déposer (Drag & Drop) de nouveaux équipements/courants depuis la Palette DWSIM
 * - Déplacement libre des blocs sur la grille PFD
 * - Connexion interactive port-à-port entre équipements
 * - Table de propriétés flottante (Master Property Table) intégrée au PFD
 * - Menu contextuel clic-droit, zoom/pan, sélection directe, flux animés
 */
window.DWSIMCanvas = (function () {
  let canvas = null;
  let ctx = null;
  let simState = null;
  let selectedId = "EV-101";
  let onSelectCb = null;
  let onCustomChangeCb = null;
  let onContextActionCb = null;

  let zoom = 0.84;
  let panX = 24;
  let panY = 20;
  let mode = "select"; // "select" (move nodes or pan) | "connect"
  let showGrid = true;
  let showMasterTable = false;
  let snapToGrid = true;

  let draggingCanvas = false;
  let draggingNode = null;
  let connectSourceNode = null;
  let mouseWorld = { x: 0, y: 0 };
  let dragMoved = false;
  let lastX = 0;
  let lastY = 0;
  let animPhase = 0;
  let rafId = null;

  const BASE_NODES = [
    { id: "S1", label: "Saumure S1", kind: "tank", x: 55, y: 120, w: 86, h: 52 },
    { id: "P-100", label: "P-100", kind: "pump", x: 165, y: 146, r: 16 },
    { id: "MIX-101", label: "MIX-101", kind: "mixer", x: 225, y: 146, w: 30, h: 36 },
    { id: "HX-101", label: "HX-101", kind: "hx", x: 305, y: 146, r: 22 },
    { id: "V-101", label: "V-101", kind: "valve", x: 378, y: 146, w: 26, h: 18 },

    { id: "EV-103", label: "EV-103 (3e)", kind: "evap", x: 470, y: 120, w: 58, h: 108 },
    { id: "C-101", label: "C-101", kind: "cond", x: 390, y: 36, r: 18 },
    { id: "VP-101", label: "VP-101", kind: "vpump", x: 310, y: 36, r: 14 },

    { id: "EV-102", label: "EV-102 (2e)", kind: "evap", x: 675, y: 120, w: 58, h: 108 },
    { id: "EV-101", label: "EV-101 (1er)", kind: "evap", x: 880, y: 120, w: 58, h: 108 },
    { id: "S20", label: "Chaudière S20", kind: "steambox", x: 1005, y: 58, w: 108, h: 42 },

    { id: "S-101", label: "S-101 NaCl", kind: "centrifuge", x: 1095, y: 155, w: 52, h: 66 },
    { id: "S7", label: "NaCl S7", kind: "product", x: 1210, y: 138, w: 88, h: 44 },

    { id: "V-102", label: "V-102", kind: "valve", x: 1082, y: 315, w: 24, h: 18 },
    { id: "CR-201", label: "CR-201 (1)", kind: "cryst", x: 1020, y: 360, w: 60, h: 95 },
    { id: "V-201", label: "V-201", kind: "valve", x: 905, y: 420, w: 24, h: 18 },
    { id: "CR-202", label: "CR-202 (2)", kind: "cryst", x: 785, y: 360, w: 60, h: 95 },
    { id: "CR-203", label: "CR-203 (3)", kind: "cryst", x: 540, y: 360, w: 60, h: 95 },

    { id: "S-201", label: "S-201 KCl", kind: "centrifuge", x: 645, y: 515, w: 52, h: 64 },
    { id: "D-201", label: "D-201 Sécheur", kind: "dryer", x: 695, y: 615, w: 96, h: 38 },
    { id: "S19", label: "KCl Sec S19", kind: "product_kcl", x: 475, y: 615, w: 112, h: 46 },

    { id: "SPL-101", label: "SPL-101", kind: "splitter", x: 910, y: 530, w: 34, h: 36 },
    { id: "S15", label: "Purge S15", kind: "purge", x: 1055, y: 505, w: 94, h: 42 },
    { id: "P-203", label: "P-203", kind: "pump", x: 960, y: 615, r: 16 },
  ];

  let NODES = JSON.parse(JSON.stringify(BASE_NODES));
  let customCounter = 1;
  const CUSTOM_OBJECTS = {}; // blocs/courants ajoutés par glisser-déposer DWSIM
  const CUSTOM_PIPES = [];

  const BASE_PIPES = [
    { stream: "S1", color: "#2d6a9f", dashed: false, pts: [[141, 146], [210, 146]] },
    { stream: "S2", color: "#2d6a9f", dashed: false, pts: [[240, 146], [283, 146]] },
    { stream: "S3", color: "#2d6a9f", dashed: false, pts: [[327, 146], [441, 146]] },
    { stream: "S4", color: "#2d6a9f", dashed: false, pts: [[470, 228], [470, 254], [615, 254], [615, 165], [646, 165]] },
    { stream: "S5", color: "#2d6a9f", dashed: false, pts: [[675, 228], [675, 254], [820, 254], [820, 165], [851, 165]] },
    { stream: "S6", color: "#2d6a9f", dashed: false, pts: [[880, 228], [880, 254], [1035, 254], [1035, 185], [1069, 185]] },
    { stream: "S7", color: "#7a5228", dashed: false, pts: [[1121, 162], [1166, 162]] },
    { stream: "S8", color: "#2d6a9f", dashed: false, pts: [[1095, 221], [1095, 395], [1050, 395]] },
    { stream: "S9", color: "#2d6a9f", dashed: false, pts: [[1145, 405], [1050, 405]] },
    { stream: "S10", color: "#2d6a9f", dashed: false, pts: [[990, 420], [815, 420]] },
    { stream: "S11", color: "#2d6a9f", dashed: false, pts: [[755, 420], [570, 420]] },
    { stream: "S12", color: "#2d6a9f", dashed: false, pts: [[510, 420], [495, 420], [495, 545], [619, 545]] },
    { stream: "S13", color: "#8b632d", dashed: false, pts: [[645, 579], [645, 634], [647, 634]] },
    { stream: "S19", color: "#386a56", dashed: false, pts: [[647, 634], [587, 634]] },
    { stream: "S14", color: "#2d6a9f", dashed: false, pts: [[671, 548], [893, 548]] },
    { stream: "S15", color: "#a83232", dashed: false, pts: [[927, 530], [1008, 530]] },
    { stream: "S16", color: "#2d6a9f", dashed: false, pts: [[910, 566], [910, 682], [225, 682], [225, 164]] },

    { stream: "S20", color: "#b54973", dashed: true, pts: [[1005, 79], [945, 130], [909, 130]] },
    { stream: "V1", color: "#b54973", dashed: true, pts: [[880, 120], [880, 88], [720, 88], [720, 138], [704, 138]] },
    { stream: "V2", color: "#b54973", dashed: true, pts: [[675, 120], [675, 88], [515, 88], [515, 138], [499, 138]] },
    { stream: "V3", color: "#b54973", dashed: true, pts: [[470, 120], [470, 36], [408, 36]] },
    { stream: "V4", color: "#b54973", dashed: true, pts: [[1020, 360], [1020, 300], [305, 300], [305, 168]] },
  ];

  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  }

  function nodeCenter(n) {
    return n.r ? { x: n.x, y: n.y } : { x: n.x + n.w / 2, y: n.y + n.h / 2 };
  }

  function findHit(lx, ly) {
    for (let i = NODES.length - 1; i >= 0; i--) {
      const n = NODES[i];
      if (n.r) {
        if (Math.hypot(lx - n.x, ly - n.y) <= n.r + 8) return { type: "node", item: n };
      } else {
        if (lx >= n.x - 6 && lx <= n.x + n.w + 6 && ly >= n.y - 6 && ly <= n.y + n.h + 6) {
          return { type: "node", item: n };
        }
      }
    }
    for (const p of BASE_PIPES) {
      for (let i = 0; i < p.pts.length - 1; i++) {
        if (distToSegment(lx, ly, p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1]) < 10) {
          return { type: "stream", item: p.stream };
        }
      }
    }
    for (const cp of CUSTOM_PIPES) {
      const a = NODES.find((n) => n.id === cp.from);
      const b = NODES.find((n) => n.id === cp.to);
      if (a && b) {
        const ca = nodeCenter(a), cb = nodeCenter(b);
        if (distToSegment(lx, ly, ca.x, ca.y, cb.x, cb.y) < 10) {
          return { type: "stream", item: cp.stream };
        }
      }
    }
    return null;
  }

  function init(canvasEl, onSelect, callbacks = {}) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d");
    onSelectCb = onSelect;
    onCustomChangeCb = callbacks.onCustomChange || null;
    onContextActionCb = callbacks.onContextAction || null;

    canvas.addEventListener("mousedown", (e) => {
      if (e.button === 2) return;
      const w = toWorld(e.clientX, e.clientY);
      const hit = findHit(w.x, w.y);
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;

      if (mode === "connect") {
        if (hit && hit.type === "node") {
          if (!connectSourceNode) {
            connectSourceNode = hit.item;
          } else if (connectSourceNode.id !== hit.item.id) {
            addCustomConnection(connectSourceNode.id, hit.item.id);
            connectSourceNode = null;
            mode = "select";
            if (onCustomChangeCb) onCustomChangeCb();
          }
        } else {
          connectSourceNode = null;
        }
        return;
      }

      if (hit && hit.type === "node" && (e.shiftKey || hit.item.custom)) {
        draggingNode = hit.item;
      } else {
        draggingCanvas = true;
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (canvas) {
        mouseWorld = toWorld(e.clientX, e.clientY);
      }
      if (draggingNode) {
        const dx = (e.clientX - lastX) / zoom;
        const dy = (e.clientY - lastY) / zoom;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dragMoved = true;
        draggingNode.x += dx;
        draggingNode.y += dy;
        lastX = e.clientX;
        lastY = e.clientY;
        return;
      }
      if (!draggingCanvas) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
      panX += dx;
      panY += dy;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    window.addEventListener("mouseup", (e) => {
      if (draggingNode) {
        if (snapToGrid) {
          draggingNode.x = Math.round(draggingNode.x / 10) * 10;
          draggingNode.y = Math.round(draggingNode.y / 10) * 10;
        }
        if (!dragMoved) selectId(draggingNode.id);
        draggingNode = null;
        return;
      }
      if (!draggingCanvas) return;
      draggingCanvas = false;
      if (!dragMoved && e.target === canvas) {
        const w = toWorld(e.clientX, e.clientY);
        const hit = findHit(w.x, w.y);
        if (hit) selectId(hit.type === "node" ? hit.item.id : hit.item);
      }
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      zoom = Math.max(0.4, Math.min(2.2, zoom * factor));
    }, { passive: false });

    // Support glisser-déposer depuis la Palette DWSIM
    canvas.addEventListener("dragover", (e) => e.preventDefault());
    canvas.addEventListener("drop", (e) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData("text/dwsim-kind");
      const label = e.dataTransfer.getData("text/dwsim-label");
      if (!kind) return;
      const w = toWorld(e.clientX, e.clientY);
      addCustomBlock(kind, label || kind, w.x, w.y);
    });

    // Menu contextuel clic-droit façon DWSIM
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const w = toWorld(e.clientX, e.clientY);
      const hit = findHit(w.x, w.y);
      if (hit) selectId(hit.type === "node" ? hit.item.id : hit.item);
      if (onContextActionCb) onContextActionCb(e.clientX, e.clientY, hit);
    });

    if (!rafId) loop();
  }

  function addCustomBlock(kind, label, wx, wy) {
    const id = `U-${customCounter++}`;
    const snapX = snapToGrid ? Math.round(wx / 10) * 10 : wx;
    const snapY = snapToGrid ? Math.round(wy / 10) * 10 : wy;
    const isRound = ["pump", "hx", "cond", "vpump"].includes(kind);
    const node = isRound
      ? { id, label: `${id}`, kind, x: snapX, y: snapY, r: 20, custom: true }
      : { id, label: `${id} (${label.slice(0, 10)})`, kind, x: snapX - 32, y: snapY - 24, w: 64, h: 48, custom: true };
    NODES.push(node);
    CUSTOM_OBJECTS[id] = {
      tag: id,
      type: label,
      name: `${label} (Bloc Ajouté)`,
      custom: true,
      temp_c: 65.0,
      pressure_kpa: 101.325,
      mass_flow_kgh: 2500.0,
      duty_kw: 45.0,
      efficiency_pct: 78.0,
      pressure_drop_kpa: 15.0,
    };
    selectId(id);
    if (onCustomChangeCb) onCustomChangeCb(`Bloc ${id} (${label}) ajouté au PFD.`);
  }

  function addCustomConnection(fromId, toId) {
    const stream = `SC-${customCounter++}`;
    CUSTOM_PIPES.push({ stream, from: fromId, to: toId, color: "#781d2c" });
    CUSTOM_OBJECTS[stream] = {
      tag: stream,
      name: `Courant ${fromId} → ${toId}`,
      stream_type: "Material",
      phase: "Liquide",
      custom: true,
      mass_flow_kgh: 2500.0,
      temp_c: 60.0,
      pressure_kpa: 150.0,
      pressure_bar: 1.5,
      water_kgh: 1850.0,
      nacl_liq_kgh: 400.0,
      kcl_liq_kgh: 200.0,
      mgcl2_liq_kgh: 50.0,
      nacl_sol_kgh: 0.0,
      kcl_sol_kgh: 0.0,
      vapor_kgh: 0.0,
      w_h2o: 0.74,
      w_nacl: 0.16,
      w_kcl: 0.08,
      w_mgcl2: 0.02,
      density_kg_m3: 1185.0,
      cp_kj_kg_k: 3.35,
      enthalpy_kj_kg: 215.4,
    };
    selectId(stream);
    if (onCustomChangeCb) onCustomChangeCb(`Connexion ${stream} créée : ${fromId} → ${toId}.`);
  }

  function removeCustomObject(id) {
    const idx = NODES.findIndex((n) => n.id === id && n.custom);
    if (idx >= 0) {
      NODES.splice(idx, 1);
      delete CUSTOM_OBJECTS[id];
      for (let i = CUSTOM_PIPES.length - 1; i >= 0; i--) {
        if (CUSTOM_PIPES[i].from === id || CUSTOM_PIPES[i].to === id) CUSTOM_PIPES.splice(i, 1);
      }
      selectId("EV-101");
      if (onCustomChangeCb) onCustomChangeCb(`Bloc personnalisé ${id} supprimé.`);
    }
  }

  function resetLayout() {
    NODES = JSON.parse(JSON.stringify(BASE_NODES));
    CUSTOM_PIPES.length = 0;
    Object.keys(CUSTOM_OBJECTS).forEach((k) => delete CUSTOM_OBJECTS[k]);
    resetView();
  }

  function getCustomObject(id) {
    return CUSTOM_OBJECTS[id] || null;
  }

  function setState(state) {
    simState = state;
  }

  function selectId(id) {
    selectedId = id;
    if (onSelectCb) onSelectCb(id);
  }

  function setZoom(delta) {
    zoom = Math.max(0.4, Math.min(2.2, zoom + delta));
  }

  function setMode(m) {
    mode = m;
    connectSourceNode = null;
    if (canvas) canvas.style.cursor = m === "connect" ? "crosshair" : "grab";
  }

  function toggleGrid() {
    showGrid = !showGrid;
    return showGrid;
  }

  function toggleMasterTable() {
    showMasterTable = !showMasterTable;
    return showMasterTable;
  }

  function startConnectFrom(nodeId) {
    const n = NODES.find((x) => x.id === nodeId);
    if (n) {
      mode = "connect";
      connectSourceNode = n;
      if (canvas) canvas.style.cursor = "crosshair";
    }
  }

  function resetView() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    zoom = Math.min(0.95, Math.max(0.55, (rect.width - 40) / 1320));
    panX = 24;
    panY = 20;
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  function loop() {
    animPhase = (animPhase + 0.012) % 1;
    draw();
    rafId = requestAnimationFrame(loop);
  }

  function draw() {
    if (!canvas || !ctx) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(300, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (!showGrid) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
    }

    ctx.save();
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    // Tuyauteries de base
    for (const p of BASE_PIPES) {
      drawPipe(p.pts, p.color, p.dashed, p.stream);
    }

    // Tuyauteries personnalisées
    for (const cp of CUSTOM_PIPES) {
      const a = NODES.find((n) => n.id === cp.from);
      const b = NODES.find((n) => n.id === cp.to);
      if (a && b) {
        const ca = nodeCenter(a), cb = nodeCenter(b);
        const midX = (ca.x + cb.x) / 2;
        drawPipe([[ca.x, ca.y], [midX, ca.y], [midX, cb.y], [cb.x, cb.y]], cp.color, false, cp.stream);
      }
    }

    // Ligne en cours de connexion
    if (mode === "connect" && connectSourceNode) {
      const c = nodeCenter(connectSourceNode);
      ctx.strokeStyle = "#781d2c";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(mouseWorld.x, mouseWorld.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const streams = simState ? simState.streams : {};
    const uops = simState ? simState.unit_ops : {};

    for (const n of NODES) {
      const isSel = selectedId === n.id;
      ctx.save();
      ctx.lineWidth = isSel ? 3 : 1.6;
      ctx.strokeStyle = isSel ? "#781d2c" : "#5d4f41";

      if (n.kind === "evap" || n.kind === "cryst" || n.kind === "flash" || n.kind === "column") {
        const grad = ctx.createLinearGradient(n.x, 0, n.x + n.w, 0);
        grad.addColorStop(0, "#ede5d7");
        grad.addColorStop(0.45, "#ffffff");
        grad.addColorStop(1, "#dfd3bf");
        ctx.fillStyle = grad;
        roundRect(ctx, n.x, n.y, n.w, n.h, 12);
        ctx.fill();
        ctx.stroke();

        if (n.kind === "cryst") {
          ctx.strokeStyle = "#781d2c";
          ctx.beginPath();
          ctx.moveTo(n.x + n.w / 2, n.y + 8);
          ctx.lineTo(n.x + n.w / 2, n.y + n.h - 14);
          ctx.stroke();
          const ang = animPhase * Math.PI * 4;
          const bw = 14 * Math.abs(Math.cos(ang)) + 4;
          ctx.fillStyle = "#781d2c";
          ctx.fillRect(n.x + n.w / 2 - bw, n.y + n.h - 20, bw * 2, 5);
        }

        const opInfo = uops[n.id] || CUSTOM_OBJECTS[n.id];
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 11px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.id, n.x + n.w / 2, n.y + 20);
        if (opInfo) {
          ctx.font = "10px Segoe UI";
          ctx.fillStyle = "#6c5e50";
          ctx.fillText(`${opInfo.temp_c || 60}°C`, n.x + n.w / 2, n.y + 35);
          const subVal = n.kind === "evap" && opInfo.evap_kgh !== undefined
            ? `V:${opInfo.evap_kgh}`
            : opInfo.kcl_ppt_kgh !== undefined ? `KCl:${opInfo.kcl_ppt_kgh}` : `${opInfo.mass_flow_kgh || ""}`;
          ctx.fillStyle = "#781d2c";
          ctx.font = "bold 10px Segoe UI";
          ctx.fillText(subVal, n.x + n.w / 2, n.y + n.h - 26);
        }
      } else if (n.kind === "centrifuge") {
        ctx.fillStyle = "#f4ede1";
        ctx.beginPath();
        ctx.moveTo(n.x, n.y);
        ctx.lineTo(n.x + n.w, n.y);
        ctx.lineTo(n.x + n.w * 0.72, n.y + n.h);
        ctx.lineTo(n.x + n.w * 0.28, n.y + n.h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.id, n.x + n.w / 2, n.y + 24);
      } else if (n.kind === "pump" || n.kind === "hx" || n.kind === "cond" || n.kind === "vpump") {
        ctx.fillStyle = n.kind === "cond" ? "#e2efe9" : "#ffffff";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 9.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.id, n.x, n.y + n.r + 12);
      } else if (n.kind === "valve") {
        ctx.fillStyle = "#f8eaed";
        ctx.beginPath();
        ctx.moveTo(n.x - 12, n.y - 8);
        ctx.lineTo(n.x + 12, n.y + 8);
        ctx.lineTo(n.x + 12, n.y - 8);
        ctx.lineTo(n.x - 12, n.y + 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 9.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.id, n.x, n.y + 18);
      } else if (n.kind === "mixer" || n.kind === "splitter") {
        ctx.fillStyle = "#efe7d8";
        roundRect(ctx, n.x, n.y, n.w, n.h, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 9.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.id, n.x + n.w / 2, n.y + n.h + 12);
      } else {
        ctx.fillStyle = n.kind === "product_kcl" ? "#e2efe9" : n.kind === "steambox" ? "#f8eaed" : n.kind === "purge" ? "#fae8e8" : "#ffffff";
        roundRect(ctx, n.x, n.y, n.w, n.h, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b231c";
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "center";
        ctx.fillText(n.label, n.x + n.w / 2, n.y + 17);

        let sub = "";
        if (streams[n.id]) sub = `${streams[n.id].mass_flow_kgh} kg/h`;
        else if (uops[n.id] && uops[n.id].kcl_dry_kgh) sub = `${uops[n.id].kcl_dry_kgh} kg/h`;
        else if (CUSTOM_OBJECTS[n.id]) sub = `${CUSTOM_OBJECTS[n.id].mass_flow_kgh} kg/h`;
        if (sub) {
          ctx.fillStyle = "#781d2c";
          ctx.font = "bold 10px Segoe UI";
          ctx.fillText(sub, n.x + n.w / 2, n.y + 33);
        }
      }
      ctx.restore();
    }

    // Master Property Table intégrée au PFD (option DWSIM)
    if (showMasterTable && simState && simState.streams) {
      drawMasterTableOverlay(35, 345);
    }

    ctx.restore();
  }

  function drawPipe(pts, color, dashed, streamTag) {
    const isSel = selectedId === streamTag;
    ctx.strokeStyle = isSel ? "#781d2c" : color;
    ctx.lineWidth = isSel ? 4.2 : 2.3;
    ctx.setLineDash(dashed ? [6, 4] : []);
    ctx.beginPath();
    pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
    ctx.stroke();
    ctx.setLineDash([]);

    const pos = pointAlongPolyline(pts, animPhase);
    ctx.fillStyle = dashed ? "#e38eb0" : color;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
    ctx.fill();

    const mid = pointAlongPolyline(pts, 0.5);
    ctx.fillStyle = isSel ? "#781d2c" : "#fff";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.fillRect(mid.x - 17, mid.y - 9, 34, 16);
    ctx.strokeRect(mid.x - 17, mid.y - 9, 34, 16);
    ctx.fillStyle = isSel ? "#fff" : "#2b231c";
    ctx.font = "bold 9.5px Segoe UI";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(streamTag, mid.x, mid.y - 1);
  }

  function drawMasterTableOverlay(x, y) {
    const tags = ["S1", "S2", "S6", "S7", "S8", "S12", "S14", "S15", "S16", "S19"];
    const rowH = 17;
    const w = 395;
    const h = 28 + tags.length * rowH;

    ctx.fillStyle = "rgba(255, 252, 248, 0.94)";
    ctx.strokeStyle = "#781d2c";
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = "#781d2c";
    ctx.fillRect(x, y, w, 22);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 10px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillText("DWSIM MASTER PROPERTY TABLE (PFD G02)", x + 8, y + 14);

    ctx.fillStyle = "#2b231c";
    ctx.font = "bold 9.5px Consolas";
    tags.forEach((tag, idx) => {
      const s = simState.streams[tag];
      if (!s) return;
      const ry = y + 36 + idx * rowH;
      ctx.fillText(
        `${tag.padEnd(4)} | ${s.temp_c.toFixed(1).padStart(5)}°C | ${s.pressure_kpa.toFixed(1).padStart(5)}kPa | ${s.mass_flow_kgh.toFixed(0).padStart(6)}kg/h | KCl:${(s.w_kcl * 100).toFixed(1)}%`,
        x + 8,
        ry
      );
    });
  }

  function pointAlongPolyline(pts, t) {
    let total = 0;
    const lens = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      lens.push(d);
      total += d;
    }
    let target = t * total;
    for (let i = 0; i < lens.length; i++) {
      if (target <= lens[i] || i === lens.length - 1) {
        const f = lens[i] > 0 ? target / lens[i] : 0;
        return {
          x: pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
          y: pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
        };
      }
      target -= lens[i];
    }
    return { x: pts[0][0], y: pts[0][1] };
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  return {
    init,
    setState,
    selectId,
    setZoom,
    resetView,
    setMode,
    toggleGrid,
    toggleMasterTable,
    startConnectFrom,
    addCustomBlock,
    removeCustomObject,
    resetLayout,
    getCustomObject,
  };
})();
