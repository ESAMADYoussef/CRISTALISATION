/**
 * Contrôleur principal de KCl Process Studio (G02)
 * Accueil + Multilingue (FR/EN/AR) + Réclamations + Usine 3D Three.js PBR +
 * Simulateur DWSIM Desktop (MDI, Palette Drag&Drop, Sensibilité, Optimiseur) +
 * Dashboard Dynamique + Solubilité + Opérations Unitaires 3D + Ursina/PHREEQC.
 */
(function () {
  let appState = null;
  let solubilityData = null;
  let scenarios = [];
  let dbCompounds = [];
  let dbReactions = [];
  let unitOpsCatalog = [];
  let complaints = [];
  let watchList = new Set(["S1", "S14", "S19", "EV-101", "CR-203"]);

  let selectedObjectId = "EV-101";
  let selectedUnitOp = null;
  let simTimer = null;
  let autoCalc = true;

  let mainPlant3DView = null;
  let unitOp3DView = null;
  let modalPlant3DView = null;

  async function apiGet(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function apiPost(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function waitForPlant3D() {
    if (window.Plant3DEngine) return Promise.resolve();
    return new Promise((resolve) => {
      window.addEventListener("plant3d-ready", () => resolve(), { once: true });
      setTimeout(resolve, 1500);
    });
  }

  // === NAVIGATION ===
  function showPage(pageId) {
    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    const target = document.getElementById(pageId);
    if (target) target.classList.add("active");

    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.page === pageId);
    });

    requestAnimationFrame(() => {
      if (pageId === "page-dashboard") renderDashboardCharts();
      if (pageId === "page-plant3d" && mainPlant3DView && appState) {
        mainPlant3DView.setPlantMode(appState);
        mainPlant3DView.start();
        inspectPlant3DObject(selectedObjectId);
      }
      if (pageId === "page-dwsim") {
        window.DWSIMCanvas.resetView();
        if (appState) window.KClCharts.drawConvergenceChart(document.getElementById("chart-convergence"), appState.convergence_history);
      }
      if (pageId === "page-solubility") renderSolubilityCharts();
      if (pageId === "page-unitops" && unitOp3DView) unitOp3DView.start();
    });
  }

  function showMDIPane(mdiId) {
    document.querySelectorAll(".dwsim-mdi-tab").forEach((t) => t.classList.toggle("active", t.dataset.mdi === mdiId));
    document.querySelectorAll(".dwsim-mdi-pane").forEach((p) => p.classList.toggle("active", p.id === mdiId));
    if (mdiId === "mdi-pfd") {
      requestAnimationFrame(() => window.DWSIMCanvas.resetView());
    }
    if (mdiId === "mdi-streams") renderDWSIMMasterTable();
    if (mdiId === "mdi-report") renderDWSIMReport();
  }

  // === INITIALISATION ===
  async function boot() {
    await waitForPlant3D();

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => showPage(btn.dataset.page));
    });
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => showPage(btn.dataset.goto));
    });
    document.getElementById("brand-home-link").addEventListener("click", () => showPage("page-home"));
    document.getElementById("btn-open-unitops").addEventListener("click", () => showPage("page-unitops"));
    document.getElementById("btn-back-dashboard").addEventListener("click", () => showPage("page-dashboard"));
    document.getElementById("btn-scroll-complaint").addEventListener("click", () => {
      document.getElementById("complaint-anchor").scrollIntoView({ behavior: "smooth" });
    });

    // Sélecteur de langue en haut
    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.addEventListener("click", () => window.I18N.setLang(b.dataset.lang));
    });

    // Initialiser canvas DWSIM + Drag&Drop + Menu contextuel
    window.DWSIMCanvas.init(
      document.getElementById("dwsim-pfd-canvas"),
      (id) => {
        selectedObjectId = id;
        renderDWSIMInspector();
      },
      {
        onCustomChange(msg) {
          if (msg) appendDWSIMLog(`[PFD Editor] ${msg}`);
        },
        onContextAction(cx, cy, hit) {
          openDWSIMContextMenu(cx, cy, hit);
        },
      }
    );

    // Initialiser moteurs 3D WebGL Three.js
    if (window.Plant3DEngine) {
      mainPlant3DView = window.Plant3DEngine.createViewport(document.getElementById("plant3d-main-canvas"), {
        onSelectUnit(tag, name, category) {
          selectedObjectId = tag;
          inspectPlant3DObject(tag, name, category);
        },
      });
      unitOp3DView = window.Plant3DEngine.createViewport(document.getElementById("unitop-3d-canvas"));
      modalPlant3DView = window.Plant3DEngine.createViewport(document.getElementById("plant-3d-modal-canvas"));
    }

    if (window.location.protocol === "file:") {
      const box = document.getElementById("dash-alert-container");
      if (box) {
        box.innerHTML = `<div class="alert-banner alert-warning">Lancez <code>python app.py</code> et ouvrez <strong>http://127.0.0.1:8055</strong>.</div>`;
      }
      return;
    }

    bindControls();
    bindDWSIMMenusAndTools();
    bindPlant3DControls();
    bindComplaintsForm();

    const [initRes, dbRes, uopsRes, compRes] = await Promise.all([
      apiGet("/api/state"),
      apiGet("/api/database"),
      apiGet("/api/unit-ops"),
      apiGet("/api/complaints"),
    ]);

    appState = initRes.state;
    solubilityData = initRes.solubility;
    scenarios = initRes.scenarios || [];
    dbCompounds = dbRes.compounds || [];
    dbReactions = dbRes.reactions || [];
    unitOpsCatalog = uopsRes.unit_ops || [];
    complaints = compRes.complaints || [];

    updateEngineHeader(initRes.capabilities);
    populateScenarios();
    syncInputsToUI(appState.inputs);
    renderAll();
    renderReactionsDB();
    renderCompoundsDB();
    renderUnitOpsCatalog();
    renderComplaintsList();
    renderWatchWindow();
  }

  function updateEngineHeader(caps) {
    if (!caps) return;
    const txt = document.getElementById("engine-status-text");
    const ph = caps.has_phreeqpython ? "phreeqpython ACTIF (pitzer.dat)" : "Pitzer/UNIQUAC calibré";
    txt.textContent = `Évaporation Triple Effet & Cristallisation (G02) · ${ph} · Three.js 3D PBR`;
  }

  function appendDWSIMLog(msg) {
    if (!appState) return;
    appState.logs = appState.logs || [];
    appState.logs.push(msg);
    const consoleEl = document.getElementById("dwsim-console-log");
    if (consoleEl) {
      consoleEl.innerHTML = appState.logs.map((l) => `<div>${l}</div>`).join("");
      consoleEl.scrollTop = consoleEl.scrollHeight;
    }
  }

  // === CONTROLES COMMUNS & DASHBOARD ===
  function bindControls() {
    document.querySelectorAll("[data-param]").forEach((el) => {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", (e) => {
        const key = e.target.dataset.param;
        const val = parseFloat(e.target.value);
        if (Number.isNaN(val)) return;
        appState.inputs[key] = val;
        document.querySelectorAll(`[data-param="${key}"]`).forEach((peer) => {
          if (peer !== e.target) peer.value = val;
        });
        updateParamBadge(key, val);
        updateDerivedFields();
        if (autoCalc) scheduleSimulate();
      });
    });

    document.getElementById("scenario-select").addEventListener("change", (e) => {
      const sc = scenarios.find((s) => s.id === e.target.value);
      if (sc) {
        appState.inputs = { ...sc.inputs };
        syncInputsToUI(appState.inputs);
        runSimulation(false);
      }
    });

    document.getElementById("btn-reset-nominal").addEventListener("click", () => resetNominal());
    document.getElementById("btn-dash-run").addEventListener("click", () => runSimulation(false));
    document.getElementById("chk-autocalc").addEventListener("change", (e) => { autoCalc = e.target.checked; });
    document.querySelectorAll("[data-sizing-tab]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-sizing-tab]").forEach((x) => x.classList.toggle("active", x === b));
        document.getElementById("sizing-detail-wrap").style.display = b.dataset.sizingTab === "detail" ? "" : "none";
        document.getElementById("sizing-lines-wrap").style.display = b.dataset.sizingTab === "lines" ? "" : "none";
      });
    });
    document.getElementById("btn-export-sizing").addEventListener("click", exportSizingCSV);
    document.getElementById("btn-dwsim-reset").addEventListener("click", () => resetNominal());
    document.getElementById("btn-dwsim-solve").addEventListener("click", () => runSimulation(false));
    document.getElementById("btn-run-phreeqc-dash").addEventListener("click", () => runPhreeqcExplicit());
    document.getElementById("btn-dwsim-phreeqc").addEventListener("click", () => runPhreeqcExplicit());
    document.getElementById("btn-refresh-solubility").addEventListener("click", () => runPhreeqcExplicit());

    document.getElementById("dwsim-thermo-select").addEventListener("change", (e) => {
      appState.inputs.thermo_model = e.target.value;
      runSimulation(e.target.value.includes("PHREEQC"));
    });

    document.getElementById("btn-dwsim-save-scenario").addEventListener("click", saveCurrentScenario);

    // Sous-onglets inspecteur DWSIM
    document.querySelectorAll(".inspector-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".inspector-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        ["itab-props", "itab-reactions", "itab-db"].forEach((id) => {
          document.getElementById(id).style.display = id === tab.dataset.itab ? "block" : "none";
        });
      });
    });

    // Dock inférieur DWSIM
    document.querySelectorAll(".dwsim-dock-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".dwsim-dock-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        ["dock-console", "dock-watch", "dock-conv"].forEach((id) => {
          document.getElementById(id).style.display = id === tab.dataset.dock ? "block" : "none";
        });
        if (tab.dataset.dock === "dock-conv" && appState) {
          requestAnimationFrame(() => {
            window.KClCharts.drawConvergenceChart(document.getElementById("chart-convergence"), appState.convergence_history);
          });
        }
      });
    });

    // Onglets MDI centraux DWSIM
    document.querySelectorAll(".dwsim-mdi-tab").forEach((tab) => {
      tab.addEventListener("click", () => showMDIPane(tab.dataset.mdi));
    });

    // Palette DWSIM : clic ET glisser-déposer
    document.querySelectorAll(".palette-item").forEach((item) => {
      item.addEventListener("click", () => {
        selectedObjectId = item.dataset.focus;
        window.DWSIMCanvas.selectId(selectedObjectId);
      });
      item.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/dwsim-kind", item.dataset.kind || "tank");
        e.dataTransfer.setData("text/dwsim-label", item.dataset.label || "Block");
      });
    });

    document.getElementById("btn-pfd-zoom-in").addEventListener("click", () => window.DWSIMCanvas.setZoom(0.12));
    document.getElementById("btn-pfd-zoom-out").addEventListener("click", () => window.DWSIMCanvas.setZoom(-0.12));
    document.getElementById("btn-pfd-reset-view").addEventListener("click", () => window.DWSIMCanvas.resetView());
    document.getElementById("btn-dwsim-connect").addEventListener("click", () => {
      window.DWSIMCanvas.setMode("connect");
      appendDWSIMLog("[DWSIM] Mode Connexion Ports activé : cliquez sur l'équipement source puis sur la destination.");
    });
    document.getElementById("btn-dwsim-master-tbl").addEventListener("click", () => window.DWSIMCanvas.toggleMasterTable());
    document.getElementById("btn-dwsim-grid").addEventListener("click", () => window.DWSIMCanvas.toggleGrid());

    document.getElementById("stream-filter").addEventListener("input", () => renderStreamsTable());
    document.getElementById("btn-export-csv").addEventListener("click", exportStreamsCSV);
    document.getElementById("btn-dwsim-export-master").addEventListener("click", exportStreamsCSV);

    document.getElementById("btn-ursina-phreeqc").addEventListener("click", () => launchUrsinaAndPhreeqc(null));
    document.getElementById("btn-relaunch-ursina-win").addEventListener("click", () => launchUrsinaAndPhreeqc(null));
    document.getElementById("btn-close-ursina-modal").addEventListener("click", () => {
      document.getElementById("ursina-modal").classList.remove("open");
    });

    document.getElementById("btn-toggle-3d-pause").addEventListener("click", (e) => {
      if (!unitOp3DView) return;
      const isPaused = unitOp3DView.togglePause();
      e.target.textContent = isPaused ? "▶ Reprendre 3D" : "⏸ Pause 3D";
    });
    document.getElementById("btn-open-op-ursina").addEventListener("click", () => {
      if (selectedUnitOp) launchUrsinaAndPhreeqc(selectedUnitOp.anim_type);
    });

    window.addEventListener("resize", () => {
      renderDashboardCharts();
      renderSolubilityCharts();
    });
  }

  async function saveCurrentScenario() {
    const name = prompt("Nom du scénario à enregistrer dans SQLite :", `Scénario KCl (${appState.kpis.kcl_s19_kgh} kg/h)`);
    if (!name) return;
    const res = await apiPost("/api/database/scenario", {
      name,
      description: `S1=${appState.inputs.s1_mass_flow_kgh} kg/h · Purge=${appState.inputs.purge_fraction_pct}% · Chaudière=${appState.inputs.boiler_power_mw} MW`,
      inputs: appState.inputs,
    });
    scenarios = res.scenarios || scenarios;
    populateScenarios();
    renderCompoundsDB();
    alert("Scénario enregistré dans process_db.sqlite !");
  }

  // === MENUS & OUTILS AVANCÉS DWSIM ===
  function bindDWSIMMenusAndTools() {
    document.querySelectorAll(".dwsim-menu-trigger").forEach((trig) => {
      trig.addEventListener("click", (e) => {
        e.stopPropagation();
        const item = trig.parentElement;
        const wasOpen = item.classList.contains("open");
        document.querySelectorAll(".dwsim-menu-item").forEach((m) => m.classList.remove("open"));
        if (!wasOpen) item.classList.add("open");
      });
    });
    window.addEventListener("click", () => {
      document.querySelectorAll(".dwsim-menu-item").forEach((m) => m.classList.remove("open"));
      const ctxMenu = document.getElementById("dwsim-context-menu");
      if (ctxMenu) ctxMenu.style.display = "none";
    });

    document.querySelectorAll("[data-menu-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.menuAct;
        document.querySelectorAll(".dwsim-menu-item").forEach((m) => m.classList.remove("open"));
        if (act === "new") resetNominal();
        else if (act === "export-json") exportFlowsheetJSON();
        else if (act === "export-csv") exportStreamsCSV();
        else if (act === "save-scenario") saveCurrentScenario();
        else if (act === "print-report") showMDIPane("mdi-report");
        else if (act === "mode-select") window.DWSIMCanvas.setMode("select");
        else if (act === "mode-connect") window.DWSIMCanvas.setMode("connect");
        else if (act === "reset-layout") window.DWSIMCanvas.resetLayout();
        else if (act === "insert-stream") window.DWSIMCanvas.addCustomBlock("tank", "Material Stream", 420, 290);
        else if (act === "insert-pump") window.DWSIMCanvas.addCustomBlock("pump", "Centrifugal Pump", 460, 290);
        else if (act === "insert-hx") window.DWSIMCanvas.addCustomBlock("hx", "Heat Exchanger", 510, 290);
        else if (act === "insert-flash") window.DWSIMCanvas.addCustomBlock("flash", "Flash Drum", 560, 290);
        else if (act === "insert-valve") window.DWSIMCanvas.addCustomBlock("valve", "Adiabatic Valve", 610, 290);
        else if (act === "toggle-master") window.DWSIMCanvas.toggleMasterTable();
        else if (act === "open-sensitivity" || act === "open-optimizer" || act === "open-envelope") showMDIPane("mdi-tools");
        else if (act === "open-compounds") showMDIPane("mdi-compounds");
        else if (act === "open-reactions") showMDIPane("mdi-reactions");
        else if (act === "solve") runSimulation(false);
        else if (act === "phreeqc") runPhreeqcExplicit();
        else if (act === "toggle-autocalc") {
          autoCalc = !autoCalc;
          appendDWSIMLog(`[DWSIM Solver] Auto-Calcul : ${autoCalc ? "ACTIVÉ" : "DÉSACTIVÉ"}`);
        }
        else if (act === "zoom-in") window.DWSIMCanvas.setZoom(0.14);
        else if (act === "zoom-out") window.DWSIMCanvas.setZoom(-0.14);
        else if (act === "fit-view") window.DWSIMCanvas.resetView();
        else if (act === "toggle-grid") window.DWSIMCanvas.toggleGrid();
        else if (act === "open-3d") showPage("page-plant3d");
      });
    });

    // Formulaire ajout composé
    document.getElementById("form-add-compound").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = document.getElementById("add-comp-id").value.trim();
      const name_fr = document.getElementById("add-comp-name").value.trim();
      const molar_mass = parseFloat(document.getElementById("add-comp-mw").value) || 100;
      const density_kg_m3 = parseFloat(document.getElementById("add-comp-dens").value) || 1500;
      const res = await apiPost("/api/database/compound/add", { id, name: id, name_fr, formula: id, molar_mass, density_kg_m3 });
      dbCompounds = res.compounds || dbCompounds;
      renderCompoundsDB();
      appendDWSIMLog(`[Compound Manager] Composé ${id} (${name_fr}) ajouté à SQLite.`);
      e.target.reset();
    });

    // Formulaire ajout réaction
    document.getElementById("form-add-reaction").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("add-rxn-name").value.trim();
      const equation = document.getElementById("add-rxn-eq").value.trim();
      const log_k_25c = parseFloat(document.getElementById("add-rxn-logk").value) || 1.0;
      const dh_rxn_kj_mol = parseFloat(document.getElementById("add-rxn-dh").value) || 0.0;
      const res = await apiPost("/api/database/reaction/add", { name, equation, log_k_25c, dh_rxn_kj_mol });
      dbReactions = res.reactions || dbReactions;
      renderReactionsDB();
      appendDWSIMLog(`[Reaction Set] Réaction "${name}" enregistrée dans SQLite.`);
      e.target.reset();
    });

    // Étude de sensibilité DWSIM
    document.getElementById("btn-run-sensitivity").addEventListener("click", async () => {
      const param = document.getElementById("sens-param").value;
      const y1 = document.getElementById("sens-y1").value;
      const min_val = parseFloat(document.getElementById("sens-min").value);
      const max_val = parseFloat(document.getElementById("sens-max").value);
      const steps = parseInt(document.getElementById("sens-steps").value, 10) || 11;
      const res = await apiPost("/api/dwsim/sensitivity", { inputs: appState.inputs, param, min_val, max_val, steps });
      window.KClCharts.drawSensitivityChart(
        document.getElementById("chart-dwsim-sensitivity"),
        res.rows,
        y1,
        "mgcl2_s14_pct",
        y1,
        "MgCl₂ S14 (%)"
      );
      appendDWSIMLog(`[Sensitivity Study] ${steps} points calculés pour ${param} ∈ [${min_val}, ${max_val}].`);
    });

    // Optimiseur Flowsheet DWSIM
    document.getElementById("btn-run-optimizer").addEventListener("click", async () => {
      const objective = document.getElementById("opt-objective").value;
      const box = document.getElementById("opt-result-box");
      box.innerHTML = "Optimisation en cours sur le solveur Pitzer/Wegstein...";
      const res = await apiPost("/api/dwsim/optimize", { inputs: appState.inputs, objective });
      if (!res.found) {
        box.innerHTML = "<strong style='color:var(--danger);'>Aucune solution faisable sous la contrainte MgCl₂ actuelle.</strong>";
        return;
      }
      const bi = res.best_inputs;
      const bk = res.best_kpis;
      box.innerHTML = `
        <div style="color:var(--sage); font-weight:700; margin-bottom:4px;">✓ Optimum trouvé en ${res.evaluations} évaluations (MgCl₂ = ${bk.mgcl2_s14_pct}% ≤ ${res.mg_limit}%)</div>
        <div>Purge SPL-101 : <strong>${bi.purge_fraction_pct.toFixed(2)}%</strong> · Chaudière : <strong>${bi.boiler_power_mw.toFixed(2)} MW</strong> · CR-203 : <strong>${bi.cr203_temp_c}°C</strong></div>
        <div>KCl S19 : <strong>${bk.kcl_s19_kgh} kg/h</strong> (Rdt <strong>${bk.kcl_yield_pct}%</strong>) · Énergie : <strong>${bk.specific_energy_kwh_kg} kWh/kg</strong></div>
        <button class="btn btn-sm btn-bordeaux" id="btn-apply-optimum" style="margin-top:6px;">Appliquer ces paramètres au Flowsheet</button>
      `;
      document.getElementById("btn-apply-optimum").addEventListener("click", () => {
        appState.inputs = { ...bi };
        syncInputsToUI(appState.inputs);
        runSimulation(false);
      });
      appendDWSIMLog(`[Optimizer] Optimum (${objective}): KCl=${bk.kcl_s19_kgh} kg/h, Rdt=${bk.kcl_yield_pct}%.`);
    });

    // Enveloppe de phase P-T
    document.getElementById("btn-run-envelope").addEventListener("click", async () => {
      const tag = appState.streams[selectedObjectId] ? selectedObjectId : "S2";
      const res = await apiPost("/api/dwsim/phase-envelope", { stream: tag });
      window.KClCharts.drawPhaseEnvelopeChart(document.getElementById("chart-dwsim-envelope"), res.curve);
      appendDWSIMLog(`[Phase Envelope] Courbe P-T + BPE tracée pour le courant ${res.stream}.`);
    });

    // Télécharger Rapport
    document.getElementById("btn-download-report").addEventListener("click", () => {
      renderDWSIMReport();
      const txt = document.getElementById("dwsim-report-text").textContent;
      const blob = new Blob([txt], { type: "text/plain;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "rapport_dwsim_kcl_g02.txt";
      a.click();
    });
  }

  function openDWSIMContextMenu(cx, cy, hit) {
    const menu = document.getElementById("dwsim-context-menu");
    const targetId = hit ? (hit.type === "node" ? hit.item.id : hit.item) : selectedObjectId;
    const isCustom = hit && hit.type === "node" && hit.item.custom;
    menu.innerHTML = `
      <button data-ctx="inspect">🔍 Inspecter "${targetId}"</button>
      <button data-ctx="watch">📌 Épingler "${targetId}" (Watch Window)</button>
      <button data-ctx="connect">🔗 Connecter depuis "${targetId}"</button>
      <button data-ctx="3d">🏭 Voir dans Usine 3D Réaliste</button>
      ${isCustom ? `<button data-ctx="delete" style="color:var(--danger);">🗑 Supprimer "${targetId}"</button>` : ""}
    `;
    menu.style.left = `${Math.min(window.innerWidth - 220, cx)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 180, cy)}px`;
    menu.style.display = "block";

    menu.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        menu.style.display = "none";
        const c = b.dataset.ctx;
        if (c === "inspect") {
          selectedObjectId = targetId;
          renderDWSIMInspector();
        } else if (c === "watch") {
          watchList.add(targetId);
          renderWatchWindow();
        } else if (c === "connect") {
          window.DWSIMCanvas.startConnectFrom(targetId);
        } else if (c === "3d") {
          selectedObjectId = targetId;
          showPage("page-plant3d");
        } else if (c === "delete") {
          window.DWSIMCanvas.removeCustomObject(targetId);
        }
      });
    });
  }

  function exportFlowsheetJSON() {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "KCl_G02_flowsheet_dwsim.json";
    a.click();
  }

  // === USINE 3D RÉALISTE (Three.js Controls & Raycasting) ===
  function bindPlant3DControls() {
    document.querySelectorAll("[data-cam]").forEach((b) => {
      b.addEventListener("click", () => mainPlant3DView && mainPlant3DView.setCameraPreset(b.dataset.cam));
    });
    document.getElementById("chk-3d-cutaway").addEventListener("change", (e) => mainPlant3DView && mainPlant3DView.setCutaway(e.target.checked));
    document.getElementById("chk-3d-labels").addEventListener("change", (e) => mainPlant3DView && mainPlant3DView.setLabelsVisible(e.target.checked));
    document.getElementById("chk-3d-autotour").addEventListener("change", (e) => mainPlant3DView && mainPlant3DView.setAutoTour(e.target.checked));
    document.getElementById("rng-3d-speed").addEventListener("input", (e) => mainPlant3DView && mainPlant3DView.setFlowSpeed(e.target.value));
    document.getElementById("btn-3d-pause").addEventListener("click", (e) => {
      if (!mainPlant3DView) return;
      const p = mainPlant3DView.togglePause();
      e.target.textContent = p ? "▶ Reprendre" : "⏸ Pause";
    });
    document.getElementById("btn-plant3d-goto-dwsim").addEventListener("click", () => {
      showPage("page-dwsim");
      window.DWSIMCanvas.selectId(selectedObjectId);
    });
    document.getElementById("btn-plant3d-phreeqc").addEventListener("click", () => runPhreeqcExplicit());
  }

  function inspectPlant3DObject(tag, fallbackName, fallbackCat) {
    if (!appState) return;
    const op = appState.unit_ops[tag];
    const st = appState.streams[tag];
    document.getElementById("plant3d-sel-title").textContent = op
      ? `${op.tag} — ${op.name}`
      : st ? `${st.tag} — ${st.name}` : `${tag} — ${fallbackName || "Équipement"}`;
    document.getElementById("plant3d-sel-cat").textContent = op ? op.type : st ? st.phase : (fallbackCat || "Industrie G02");

    const box = document.getElementById("plant3d-sel-details");
    const obj = op || st;
    if (obj) {
      const rows = Object.entries(obj)
        .filter(([k]) => !["tag", "name", "type", "stream_type"].includes(k))
        .slice(0, 11)
        .map(([k, v]) => `<tr><td>${k}</td><td><strong>${v}</strong></td></tr>`)
        .join("");
      box.innerHTML = `<table class="data-table"><tbody>${rows}</tbody></table>`;
    } else {
      box.innerHTML = `<div class="card-beige">Zone de supervision SCADA / logistique industrielle connectée au jumeau numérique G02.</div>`;
    }
  }

  // === RÉCLAMATIONS UTILISATEUR (Page d'Accueil) ===
  function bindComplaintsForm() {
    document.getElementById("complaint-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fb = document.getElementById("complaint-feedback");
      fb.style.color = "var(--ink-muted)";
      fb.textContent = "Enregistrement en cours...";
      try {
        const res = await apiPost("/api/complaints", {
          full_name: document.getElementById("comp-name").value,
          email: document.getElementById("comp-email").value,
          organization: document.getElementById("comp-org").value,
          module: document.getElementById("comp-module").value,
          priority: document.getElementById("comp-priority").value,
          subject: document.getElementById("comp-subject").value,
          message: document.getElementById("comp-message").value,
        });
        complaints = res.complaints || complaints;
        renderComplaintsList();
        e.target.reset();
        fb.style.color = "var(--sage)";
        fb.textContent = `✓ Réclamation enregistrée (${res.ticket_code}) dans SQLite !`;
      } catch (err) {
        fb.style.color = "var(--danger)";
        fb.textContent = `Erreur : ${err.message}`;
      }
    });
  }

  function renderComplaintsList() {
    const box = document.getElementById("complaints-list");
    const badge = document.getElementById("complaint-count-badge");
    badge.textContent = complaints.length;
    if (!complaints.length) {
      box.innerHTML = `<div style="font-size:12px; color:var(--ink-muted);">Aucune réclamation enregistrée pour le moment.</div>`;
      return;
    }
    box.innerHTML = complaints.map((c) => `
      <div class="ticket-item">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
          <strong style="color:var(--bordeaux-deep);">${c.ticket_code} · ${c.subject}</strong>
          <span class="pill bordeaux">${c.priority}</span>
        </div>
        <div style="color:var(--ink-muted); font-size:11px; margin-bottom:4px;">
          ${c.full_name} (${c.organization || "Utilisateur"}) · ${c.module} · ${c.created_at}
        </div>
        <div>${c.message}</div>
      </div>
    `).join("");
  }

  // === SIMULATION & RENDU GLOBAL ===
  function resetNominal() {
    const nom = scenarios.find((s) => s.id === "nominal_g02");
    if (nom) {
      appState.inputs = { ...nom.inputs };
      document.getElementById("scenario-select").value = "nominal_g02";
      syncInputsToUI(appState.inputs);
      runSimulation(false);
    }
  }

  function populateScenarios() {
    const sel = document.getElementById("scenario-select");
    sel.innerHTML = scenarios.map((sc) => `<option value="${sc.id}">${sc.name}</option>`).join("");
  }

  function syncInputsToUI(inputs) {
    Object.entries(inputs).forEach(([k, v]) => {
      document.querySelectorAll(`[data-param="${k}"]`).forEach((el) => {
        if (el === document.activeElement && el.type === "number") return;
        el.value = typeof v === "number" ? +Number(v).toFixed(6) : v;
      });
      updateParamBadge(k, v);
    });
    updateDerivedFields();
    const thermoSel = document.getElementById("dwsim-thermo-select");
    if (thermoSel && inputs.thermo_model) thermoSel.value = inputs.thermo_model;
  }

  function updateParamBadge(key, val) {
    const badge = document.getElementById(`val-${key}`);
    if (!badge) return;
    const n = Number(val);
    if (key === "boiler_mode") badge.textContent = n >= 0.5 ? "ADJ" : "Imposée";
    else if (key.includes("_w_")) badge.textContent = `${(n * 100).toFixed(2)} %`;
    else if (!Number.isFinite(n)) badge.textContent = val;
    else if (Math.abs(n) >= 1000) badge.textContent = n.toFixed(0);
    else if (Math.abs(n) >= 10) badge.textContent = n.toFixed(1);
    else badge.textContent = n.toFixed(key.includes("ksb") ? 3 : 2);
  }

  function updateDerivedFields() {
    if (!appState) return;
    const i = appState.inputs;
    const fmt = (v) => v.toLocaleString("fr-FR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    const e1 = document.getElementById("calc-s1-water");
    if (e1) e1.textContent = fmt(1 - i.s1_w_nacl - i.s1_w_kcl - i.s1_w_mgcl2);
    const e2 = document.getElementById("calc-s16-water");
    if (e2) e2.textContent = fmt(1 - i.s16_guess_w_nacl - i.s16_guess_w_kcl - i.s16_guess_w_mgcl2);
    const adj = Number(i.boiler_mode) >= 0.5;
    document.querySelectorAll('[data-param="boiler_power_mw"]').forEach((el) => { el.disabled = adj; });
    document.querySelectorAll('[data-param="adj_mgcl2_target_pct"]').forEach((el) => { el.disabled = !adj; });
  }

  function scheduleSimulate() {
    if (simTimer) clearTimeout(simTimer);
    simTimer = setTimeout(() => runSimulation(false), 75);
  }

  let simSeq = 0;
  async function runSimulation(runPhreeqc) {
    const my = ++simSeq;
    const status = document.getElementById("dash-solver-status");
    if (status) status.textContent = "Calcul en cours…";
    try {
      const res = await apiPost("/api/simulate", { inputs: appState.inputs, run_phreeqc: runPhreeqc });
      if (my !== simSeq) return; // réponse obsolète
      appState = res.state;
      solubilityData = res.solubility;
      syncInputsToUI(appState.inputs);
      renderAll();
    } catch (err) {
      if (status) status.textContent = `Erreur de simulation : ${err.message}`;
    }
  }

  async function runPhreeqcExplicit() {
    const res = await apiPost("/api/phreeqc-run", { inputs: appState.inputs });
    appState = res.state;
    renderAll();
  }

  function renderAll() {
    renderSolverStatus();
    renderPfdCompare();
    renderSizing();
    renderHomeKPIs();
    renderAlerts();
    renderKPIs();
    renderDashboardCharts();
    renderStreamsTable();
    renderDWSIM();
    renderSolubilityCharts();
    renderTrajectoryTable();
    renderWatchWindow();
    if (mainPlant3DView && document.getElementById("page-plant3d").classList.contains("active")) {
      mainPlant3DView.setPlantMode(appState);
    }
    const badge3d = document.getElementById("plant3d-live-badge");
    if (badge3d && appState) {
      badge3d.textContent = `KCl S19: ${appState.kpis.kcl_s19_kgh} kg/h (${appState.kpis.kcl_yield_pct}%) | NaCl S7: ${appState.kpis.nacl_s7_kgh} kg/h | MgCl₂ S14: ${appState.kpis.mgcl2_s14_pct}%`;
    }
  }

  function renderSolverStatus() {
    const el = document.getElementById("dash-solver-status");
    if (!el || !appState) return;
    const c = appState.calibration || {};
    el.innerHTML = `${appState.converged ? "✓ Convergé" : "✗ Non convergé"} en ${appState.iterations} itérations (Newton-Raphson S16) · bilan matière ${appState.kpis.mass_balance_err_pct.toFixed(3)} %<br>`
      + `Calage PFD : η1 = ${c.eta1} · η2 = ${c.eta2} · η3 = ${c.eta3} · k_flash = ${c.k_flash}`;
    el.style.color = appState.converged ? "var(--sage)" : "var(--danger)";
  }

  function renderPfdCompare() {
    const tbody = document.querySelector("#pfd-compare-table tbody");
    if (!tbody || !appState || !appState.pfd_compare) return;
    let maxDev = 0;
    tbody.innerHTML = appState.pfd_compare.map((r) => {
      const a = Math.abs(r.dev_pct);
      maxDev = Math.max(maxDev, a);
      const cls = a <= 5 ? "dev-ok" : a <= 15 ? "dev-mid" : "dev-bad";
      const fmt = (v) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: v < 100 ? 2 : 1 });
      return `<tr><td>${r.label}</td><td>${fmt(r.pfd)}</td><td><strong>${fmt(r.sim)}</strong></td><td class="${cls}">${r.dev_pct > 0 ? "+" : ""}${r.dev_pct.toFixed(1)} %</td></tr>`;
    }).join("");
    const badge = document.getElementById("pfd-compare-badge");
    if (badge) badge.textContent = `Écart max ${maxDev.toFixed(1)} %`;
  }

  function renderSizing() {
    if (!appState || !appState.sizing) return;
    const sz = appState.sizing;
    const sum = document.getElementById("sizing-summary");
    if (sum) {
      sum.innerHTML = sz.summary.map((s) => `
        <div class="kpi-card ${s.warn ? "warn" : ""}">
          <div class="kpi-label">${s.tag} · ${s.type}</div>
          <div class="kpi-value" style="font-size:17px;">${s.main}</div>
          <div class="kpi-sub">${s.detail}${s.warn ? " · ⚠ vérifier ΔT" : ""}</div>
        </div>`).join("");
    }
    const tb = document.querySelector("#sizing-table tbody");
    if (tb) {
      tb.innerHTML = sz.rows.map((r) => `<tr><td><strong>${r.equip}</strong></td><td>${r.param}</td><td><strong>${Number(r.value).toLocaleString("fr-FR")}</strong></td><td>${r.unit}</td><td style="color:var(--ink-muted);">${r.basis}</td></tr>`).join("");
    }
    const tl = document.querySelector("#sizing-lines-table tbody");
    if (tl) {
      tl.innerHTML = sz.lines.map((l) => `<tr><td><strong>${l.tag}</strong></td><td>${l.phase}</td><td>${l.flow_kgh}</td><td>${l.rho}</td><td>${l.qv_m3h}</td><td>${l.velocity}</td><td><strong>${l.d_mm}</strong></td></tr>`).join("");
    }
  }

  function exportSizingCSV() {
    if (!appState || !appState.sizing) return;
    const rows = [["Equipement", "Parametre", "Valeur", "Unite", "Base"]];
    appState.sizing.rows.forEach((r) => rows.push([r.equip, `"${r.param}"`, r.value, r.unit, `"${r.basis}"`]));
    rows.push([]);
    rows.push(["Courant", "Phase", "Debit_kgh", "rho", "Q_m3h", "v_ms", "D_mm"]);
    appState.sizing.lines.forEach((l) => rows.push([l.tag, l.phase, l.flow_kgh, l.rho, l.qv_m3h, l.velocity, l.d_mm]));
    const blob = new Blob(["\ufeff" + rows.map((r) => r.join(";")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dimensionnement_kcl_g02.csv";
    a.click();
  }

  function renderHomeKPIs() {
    if (!appState) return;
    const k = appState.kpis;
    document.getElementById("home-kpi-kcl").textContent = `${k.kcl_s19_kgh.toFixed(1)} kg/h`;
    document.getElementById("home-kpi-yield").textContent = `${k.kcl_yield_pct.toFixed(1)} %`;
    document.getElementById("home-kpi-nacl").textContent = `${k.nacl_s7_kgh.toFixed(1)} kg/h`;
    document.getElementById("home-kpi-mg").textContent = `${k.mgcl2_s14_pct.toFixed(2)} %`;
    document.getElementById("home-kpi-evap").textContent = `${k.total_evap_kgh.toFixed(0)} kg/h`;
    document.getElementById("home-kpi-econ").textContent = `${k.steam_economy.toFixed(2)} kg/kg`;
  }

  function renderAlerts() {
    const box = document.getElementById("dash-alert-container");
    box.innerHTML = (appState.warnings || []).map((w) => `
      <div class="alert-banner alert-${w.level}">
        <div><strong>${w.title}</strong> — ${w.detail}</div>
        <span class="pill bordeaux">${appState.inputs.thermo_model}</span>
      </div>
    `).join("");
  }

  function renderKPIs() {
    const k = appState.kpis;
    const cards = [
      { cls: "sage", label: "KCl Produit Sec (S19)", val: `${k.kcl_s19_kgh.toFixed(1)} kg/h`, sub: `Rendement ${k.kcl_yield_pct.toFixed(1)} % · Pureté ${k.kcl_purity_pct.toFixed(1)} %` },
      { cls: "", label: "NaCl Solide Séparé (S7)", val: `${k.nacl_s7_kgh.toFixed(1)} kg/h`, sub: `Rendement ${k.nacl_yield_pct.toFixed(1)} % · Pureté ${k.nacl_purity_pct.toFixed(1)} %` },
      { cls: "pink", label: "Évaporation Totale (V1+V2+V3)", val: `${k.total_evap_kgh.toFixed(0)} kg/h`, sub: `Économie vapeur : ${k.steam_economy.toFixed(2)} kg/kg · Chaudière ${k.boiler_power_mw} MW` },
      { cls: "blue", label: "Purge (S15) & Contrôle MgCl₂", val: `${k.mgcl2_s14_pct.toFixed(2)} % MgCl₂`, sub: `Purge S15 : ${k.purge_s15_kgh.toFixed(1)} kg/h · Recyclage S16 : ${k.recycle_s16_kgh.toFixed(0)} kg/h` },
      { cls: "", label: "Consommation Énergie Spécifique", val: `${k.specific_energy_kwh_kg.toFixed(2)} kWh/kg`, sub: `Par kg KCl produit · Sécheur D-201 : ${k.dryer_duty_kw.toFixed(1)} kW` },
      { cls: "blue", label: "Puissance Pompage Totale", val: `${k.total_pump_kw.toFixed(1)} kW`, sub: `P-100..P-203 (η = ${appState.inputs.pump_efficiency_pct}%)` },
      { cls: "pink", label: "Charge Condenseur C-101", val: `${k.condenser_duty_kw.toFixed(0)} kW`, sub: `Condensation V3 sous vide (${appState.inputs.ev103_pressure_kpa} kPa)` },
      { cls: "sage", label: "Fermeture Bilan Matière", val: `${k.mass_balance_err_pct.toFixed(3)} %`, sub: `Entrées ${k.mass_in_kgh.toFixed(0)} / Sorties ${k.mass_out_kgh.toFixed(0)} kg/h · S16 ${appState.converged ? "convergé" : "NON convergé"} (${appState.iterations} itér.)` },
      { cls: "pink", label: `Chaudière S20 (${Number(appState.inputs.boiler_mode) >= 0.5 ? "ADJ calculée" : "imposée"})`, val: `${Number(appState.inputs.boiler_power_mw).toFixed(3)} MW`, sub: `Vapeur ${k.steam_s20_kgh.toFixed(0)} kg/h à ${appState.inputs.boiler_steam_pressure_bar} bar` },
      { cls: "blue", label: "Préchauffage HX-101 & Refroid. CR-203", val: `${k.hx101_duty_kw.toFixed(0)} kW`, sub: `CR-203 : ${k.cr203_duty_kw.toFixed(0)} kW · V4 = ${appState.streams.V4.mass_flow_kgh.toFixed(0)} kg/h` },
    ];
    document.getElementById("kpi-grid").innerHTML = cards.map((c) => `
      <div class="kpi-card ${c.cls}">
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value">${c.val}</div>
        <div class="kpi-sub">${c.sub}</div>
      </div>
    `).join("");
  }

  function renderDashboardCharts() {
    if (!appState) return;
    window.KClCharts.drawEvaporationChart(document.getElementById("chart-evap"), appState.stage_breakdown.evaporation);
    window.KClCharts.drawCrystallizationChart(document.getElementById("chart-cryst"), appState.stage_breakdown.crystallization);
    window.KClCharts.drawProfileChart(document.getElementById("chart-profile"), appState.streams);
    window.KClCharts.drawEnergyChart(document.getElementById("chart-energy"), appState.stage_breakdown.energy_kw);
  }

  function renderStreamsTable() {
    if (!appState) return;
    const filter = (document.getElementById("stream-filter").value || "").trim().toLowerCase();
    const tbody = document.querySelector("#streams-table tbody");
    const list = Object.values(appState.streams).filter((s) =>
      !filter || s.tag.toLowerCase().includes(filter) || s.name.toLowerCase().includes(filter) || s.phase.toLowerCase().includes(filter)
    );
    tbody.innerHTML = list.map((s) => {
      const pCls = s.phase.includes("Vapeur") ? "vapor" : s.phase.includes("Solide") ? "solid" : s.phase.includes("Bouillie") ? "slurry" : "liquid";
      return `
        <tr>
          <td><strong>${s.tag}</strong></td>
          <td>${s.name}</td>
          <td><span class="pill ${pCls}">${s.phase}</span></td>
          <td><strong>${s.mass_flow_kgh.toFixed(1)}</strong></td>
          <td>${s.temp_c.toFixed(1)}</td>
          <td>${s.pressure_kpa.toFixed(1)}</td>
          <td>${(s.w_h2o * 100).toFixed(2)}</td>
          <td>${(s.w_nacl * 100).toFixed(2)}</td>
          <td>${(s.w_kcl * 100).toFixed(2)}</td>
          <td>${(s.w_mgcl2 * 100).toFixed(2)}</td>
          <td>${s.density_kg_m3.toFixed(1)}</td>
          <td>${s.cp_kj_kg_k.toFixed(3)}</td>
          <td>${s.enthalpy_kj_kg.toFixed(1)}</td>
        </tr>
      `;
    }).join("");
  }

  function exportStreamsCSV() {
    const rows = [["Tag", "Designation", "Phase", "Debit_kgh", "T_C", "P_kPa", "w_H2O", "w_NaCl", "w_KCl", "w_MgCl2"]];
    Object.values(appState.streams).forEach((s) => {
      rows.push([s.tag, `"${s.name}"`, s.phase, s.mass_flow_kgh, s.temp_c, s.pressure_kpa, s.w_h2o, s.w_nacl, s.w_kcl, s.w_mgcl2]);
    });
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "simulation_kcl_courants.csv";
    a.click();
  }

  // === DWSIM WORKSPACE RENDERING ===
  function renderDWSIM() {
    window.DWSIMCanvas.setState(appState);
    const badge = document.getElementById("dwsim-conv-badge");
    badge.textContent = appState.converged ? `Convergé (${appState.iterations} itér.)` : `Max itér. (${appState.iterations})`;
    badge.className = `pill ${appState.converged ? "slurry" : "solid"}`;

    const consoleEl = document.getElementById("dwsim-console-log");
    consoleEl.innerHTML = (appState.logs || []).map((l) => `<div>${l}</div>`).join("");

    renderDWSIMInspector();
    renderDWSIMMasterTable();
    renderDWSIMReport();
    window.KClCharts.drawConvergenceChart(document.getElementById("chart-convergence"), appState.convergence_history);
  }

  function renderDWSIMMasterTable() {
    if (!appState) return;
    const tbody = document.querySelector("#dwsim-master-table tbody");
    if (!tbody) return;
    tbody.innerHTML = Object.values(appState.streams).map((s) => `
      <tr>
        <td><strong>${s.tag}</strong></td>
        <td>${s.phase}</td>
        <td>${s.temp_c.toFixed(2)}</td>
        <td>${s.pressure_kpa.toFixed(2)}</td>
        <td><strong>${s.mass_flow_kgh.toFixed(1)}</strong></td>
        <td>${(s.w_h2o * 100).toFixed(2)}</td>
        <td>${(s.w_nacl * 100).toFixed(2)}</td>
        <td>${(s.w_kcl * 100).toFixed(2)}</td>
        <td>${(s.w_mgcl2 * 100).toFixed(2)}</td>
        <td>${s.nacl_sol_kgh.toFixed(1)}</td>
        <td>${s.kcl_sol_kgh.toFixed(1)}</td>
        <td>${s.density_kg_m3.toFixed(1)}</td>
        <td>${s.cp_kj_kg_k.toFixed(3)}</td>
        <td>${s.enthalpy_kj_kg.toFixed(1)}</td>
      </tr>
    `).join("");
  }

  function renderDWSIMReport() {
    const el = document.getElementById("dwsim-report-text");
    if (!el || !appState) return;
    const k = appState.kpis;
    el.textContent = [
      "======================================================================",
      "  DWSIM SIMULATION REPORT — PROCÉDÉ G02 : SÉPARATION SÉLECTIVE KCl",
      "======================================================================",
      `Modèle Thermodynamique : ${appState.inputs.thermo_model}`,
      `Statut Solveur         : ${appState.converged ? "CONVERGÉ" : "NON CONVERGÉ"} (${appState.iterations} itérations Wegstein S16)`,
      `Erreur Bilan Matière   : ${k.mass_balance_err_pct} %`,
      "",
      "--- PERFORMANCES & PRODUITS ---",
      `  • Alimentation Saumure S1 : ${appState.streams.S1.mass_flow_kgh} kg/h @ ${appState.streams.S1.temp_c} °C`,
      `  • KCl Produit Sec (S19)   : ${k.kcl_s19_kgh} kg/h (Rendement ${k.kcl_yield_pct} %, Pureté ${k.kcl_purity_pct} %)`,
      `  • NaCl Halite Séparé (S7) : ${k.nacl_s7_kgh} kg/h (Rendement ${k.nacl_yield_pct} %, Pureté ${k.nacl_purity_pct} %)`,
      `  • Évaporation Triple Effet: ${k.total_evap_kgh} kg/h (Économie vapeur : ${k.steam_economy} kg/kg)`,
      `  • Purge SPL-101 (S15)     : ${k.purge_s15_kgh} kg/h | Recyclage S16 : ${k.recycle_s16_kgh} kg/h`,
      `  • Teneur MgCl2 dans S14   : ${k.mgcl2_s14_pct} % (Seuil Carnallite : ${appState.inputs.carnallite_limit_mgcl2_pct} %)`,
      "",
      "--- BILAN ÉNERGÉTIQUE ---",
      `  • Chaudière S20           : ${(k.boiler_power_mw * 1000).toFixed(1)} kW`,
      `  • Condenseur C-101        : ${k.condenser_duty_kw} kW`,
      `  • Sécheur Rotatif D-201   : ${k.dryer_duty_kw} kW`,
      `  • Pompes (P-100..P-203)   : ${k.total_pump_kw} kW`,
      `  • Énergie Spécifique KCl  : ${k.specific_energy_kwh_kg} kWh/kg`,
      "",
      "--- DIMENSIONNEMENT (avant-projet) ---",
      ...((appState.sizing && appState.sizing.summary) || []).map((s) => `  • ${s.tag.padEnd(7)} ${s.type.padEnd(16)} : ${s.main} | ${s.detail}`),
      "",
      "--- COMPARAISON PFD ---",
      ...(appState.pfd_compare || []).map((r) => `  • ${r.label.padEnd(30)} PFD ${String(r.pfd).padStart(8)} | Sim ${String(r.sim).padStart(9)} | ${r.dev_pct} %`),
    ].join("\n");
  }

  function renderWatchWindow() {
    const box = document.getElementById("dwsim-watch-list");
    if (!box || !appState) return;
    const rows = Array.from(watchList).map((id) => {
      const st = appState.streams[id];
      const op = appState.unit_ops[id];
      if (st) {
        return `<tr><td><strong>${st.tag}</strong></td><td>${st.name}</td><td>${st.temp_c}°C</td><td>${st.pressure_kpa} kPa</td><td><strong>${st.mass_flow_kgh} kg/h</strong></td><td>KCl ${(st.w_kcl * 100).toFixed(2)}% / MgCl₂ ${(st.w_mgcl2 * 100).toFixed(2)}%</td></tr>`;
      }
      if (op) {
        return `<tr><td><strong>${op.tag}</strong></td><td>${op.name}</td><td>${op.temp_c || "--"}°C</td><td>${op.pressure_kpa || "--"} kPa</td><td>${op.evap_kgh || op.kcl_ppt_kgh || op.duty_kw || "--"}</td><td>${op.type}</td></tr>`;
      }
      return "";
    }).join("");
    box.innerHTML = `<table class="data-table"><thead><tr><th>Tag</th><th>Nom</th><th>T</th><th>P</th><th>Débit/Valeur</th><th>Détail</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function renderDWSIMInspector() {
    const box = document.getElementById("dwsim-selected-inspector");
    const customObj = window.DWSIMCanvas.getCustomObject(selectedObjectId);
    const st = appState.streams[selectedObjectId] || (customObj && customObj.stream_type ? customObj : null);
    const op = appState.unit_ops[selectedObjectId] || (customObj && !customObj.stream_type ? customObj : null);

    if (st) {
      const s1Edits = st.tag === "S1" ? [
        ["s1_mass_flow_kgh", "Débit S1 (kg/h)", 100],
        ["s1_temp_c", "Température S1 (°C)", 1],
        ["s1_w_nacl", "Fraction NaCl (w)", 0.005],
        ["s1_w_kcl", "Fraction KCl (w)", 0.005],
        ["s1_w_mgcl2", "Fraction MgCl₂ (w)", 0.001],
      ] : [];
      box.innerHTML = `
        <div class="card-beige" style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:11px; color:var(--bordeaux); font-weight:800;">COURANT MATIÈRE / VAPEUR</span>
            <button class="btn btn-sm" id="btn-pin-watch">📌 Watch</button>
          </div>
          <h3 style="margin:2px 0 4px;">${st.tag} — ${st.name}</h3>
          <span class="pill bordeaux">${st.phase}</span>
        </div>
        ${s1Edits.length ? `<div class="card-beige" style="margin-bottom:10px;"><strong style="font-size:12px;">Spécifications Entrée S1 :</strong><div id="dwsim-s1-edits" style="margin-top:6px;"></div></div>` : ""}
        <table class="data-table">
          <tbody>
            <tr><td>Débit massique total</td><td><strong>${st.mass_flow_kgh.toFixed(2)} kg/h</strong></td></tr>
            <tr><td>Température</td><td>${st.temp_c.toFixed(2)} °C</td></tr>
            <tr><td>Pression</td><td>${st.pressure_kpa.toFixed(2)} kPa (${st.pressure_bar} bar)</td></tr>
            <tr><td>Eau (liq + vap)</td><td>${(st.water_kgh + st.vapor_kgh).toFixed(2)} kg/h (${(st.w_h2o * 100).toFixed(2)}%)</td></tr>
            <tr><td>NaCl (dissous / solide)</td><td>${st.nacl_liq_kgh.toFixed(1)} / <strong>${st.nacl_sol_kgh.toFixed(1)}</strong> kg/h</td></tr>
            <tr><td>KCl (dissous / solide)</td><td>${st.kcl_liq_kgh.toFixed(1)} / <strong>${st.kcl_sol_kgh.toFixed(1)}</strong> kg/h</td></tr>
            <tr><td>MgCl₂ dissous</td><td>${st.mgcl2_liq_kgh.toFixed(2)} kg/h (${(st.w_mgcl2 * 100).toFixed(2)}%)</td></tr>
            <tr><td>Densité / Cp</td><td>${st.density_kg_m3} kg/m³ · ${st.cp_kj_kg_k} kJ/kg·K</td></tr>
            <tr><td>Enthalpie massique</td><td>${st.enthalpy_kj_kg} kJ/kg</td></tr>
          </tbody>
        </table>
      `;
      document.getElementById("btn-pin-watch").addEventListener("click", () => {
        watchList.add(st.tag);
        renderWatchWindow();
      });
      if (s1Edits.length) {
        const s1Box = document.getElementById("dwsim-s1-edits");
        s1Edits.forEach(([key, label, step]) => {
          const row = document.createElement("div");
          row.className = "param-row";
          row.innerHTML = `<div class="param-label"><span>${label}</span></div>`;
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "input-field input-wide";
          inp.value = appState.inputs[key];
          inp.step = String(step);
          inp.addEventListener("change", (e) => {
            appState.inputs[key] = parseFloat(e.target.value);
            syncInputsToUI(appState.inputs);
            runSimulation(false);
          });
          row.appendChild(inp);
          s1Box.appendChild(row);
        });
      }
      return;
    }

    if (op) {
      const editableMap = {
        "EV-103": [["ev103_temp_c", "Température EV-103 (°C)"], ["ev103_pressure_kpa", "Pression EV-103 (kPa)"]],
        "EV-102": [["ev102_temp_c", "Température EV-102 (°C)"], ["ev102_pressure_kpa", "Pression EV-102 (kPa)"]],
        "EV-101": [["ev101_temp_c", "Température EV-101 (°C)"], ["ev101_pressure_kpa", "Pression EV-101 (kPa)"], ["boiler_power_mw", "Puissance Chaudière S20 (MW)"]],
        "CR-201": [["cr201_temp_c", "Température CR-201 (°C)"], ["cr201_pressure_kpa", "Pression CR-201 (kPa)"], ["s9_makeup_water_kgh", "Eau d'appoint S9 (kg/h)"]],
        "CR-202": [["cr202_temp_c", "Température CR-202 (°C)"], ["cr202_pressure_kpa", "Pression CR-202 (kPa)"]],
        "CR-203": [["cr203_temp_c", "Température CR-203 (°C)"], ["cr203_pressure_kpa", "Pression CR-203 (kPa)"]],
        "SPL-101": [["purge_fraction_pct", "Taux de purge S15 (%)"]],
        "HX-101": [["hx101_outlet_temp_c", "Température sortie S3 (°C)"]],
        "P-100": [["pump_efficiency_pct", "Rendement pompe (%)"]],
        "P-203": [["pump_efficiency_pct", "Rendement pompe (%)"]],
        "S-201": [["centrifuge_moisture_pct", "Humidité gâteau S13 (%)"]],
        "D-201": [["dryer_outlet_temp_c", "Température KCl sec (°C)"], ["dryer_residual_moisture_pct", "Humidité résiduelle (%)"]],
      };
      const edits = editableMap[op.tag] || [];
      const rows = Object.entries(op).filter(([k]) => !["tag", "name", "type"].includes(k))
        .map(([k, v]) => `<tr><td>${k}</td><td><strong>${v}</strong></td></tr>`).join("");

      box.innerHTML = `
        <div class="card-beige" style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:11px; color:var(--bordeaux); font-weight:800;">OPÉRATION UNITAIRE DWSIM · ${op.type}</span>
            <button class="btn btn-sm" id="btn-pin-watch">📌 Watch</button>
          </div>
          <h3 style="margin:2px 0 4px;">${op.tag} — ${op.name}</h3>
        </div>
        ${edits.length ? `<div class="card-beige" style="margin-bottom:10px;"><strong style="font-size:12px;">Paramètres Modifiables :</strong><div id="dwsim-op-edits" style="margin-top:6px;"></div></div>` : ""}
        <table class="data-table"><tbody>${rows}</tbody></table>
      `;
      document.getElementById("btn-pin-watch").addEventListener("click", () => {
        watchList.add(op.tag);
        renderWatchWindow();
      });

      if (edits.length) {
        const edBox = document.getElementById("dwsim-op-edits");
        edits.forEach(([key, label]) => {
          const row = document.createElement("div");
          row.className = "param-row";
          row.innerHTML = `<div class="param-label"><span>${label}</span></div>`;
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "input-field input-wide";
          inp.value = appState.inputs[key];
          inp.step = "0.5";
          inp.addEventListener("change", (e) => {
            appState.inputs[key] = parseFloat(e.target.value);
            syncInputsToUI(appState.inputs);
            runSimulation(false);
          });
          row.appendChild(inp);
          edBox.appendChild(row);
        });
      }
    }
  }

  function renderReactionsDB() {
    const html = dbReactions.map((r) => `
      <div class="card-beige" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="font-size:12px;">${r.id} · ${r.name}</strong>
          <span class="pill bordeaux">${r.type}</span>
        </div>
        <div class="eq-box" style="margin:6px 0;">${r.equation}</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11.5px;">
          <label>log K (25°C):
            <input type="number" step="0.01" value="${r.log_k_25c}" class="input-field" style="width:100%;" data-rxn="${r.id}" data-field="log_k_25c" />
          </label>
          <label>ΔHr° (kJ/mol):
            <input type="number" step="0.1" value="${r.dh_rxn_kj_mol}" class="input-field" style="width:100%;" data-rxn="${r.id}" data-field="dh_rxn_kj_mol" />
          </label>
        </div>
        <div style="font-size:11px; color:var(--ink-muted); margin-top:5px;">${r.notes || ""}</div>
      </div>
    `).join("");

    ["reactions-editor-list", "mdi-reactions-list"].forEach((cid) => {
      const box = document.getElementById(cid);
      if (!box) return;
      box.innerHTML = html;
      box.querySelectorAll("[data-rxn]").forEach((el) => {
        el.addEventListener("change", async (e) => {
          await apiPost("/api/database/reaction", { id: e.target.dataset.rxn, updates: { [e.target.dataset.field]: parseFloat(e.target.value) } });
        });
      });
    });
  }

  function renderCompoundsDB() {
    const html = dbCompounds.map((c) => `
      <div class="card-beige" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between;">
          <strong>${c.name_fr} (${c.formula})</strong>
          <span class="pill bordeaux">${c.phase}</span>
        </div>
        <div style="font-size:11.5px; color:var(--ink-muted); margin:4px 0;">
          M = ${c.molar_mass} g/mol · ΔHf° = ${c.dhf_kj_mol} kJ/mol · CAS ${c.cas}
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11.5px;">
          <label>Cp (J/mol·K):
            <input type="number" step="0.1" value="${c.cp_j_mol_k}" class="input-field" style="width:100%;" data-comp="${c.id}" data-field="cp_j_mol_k" />
          </label>
          <label>Densité (kg/m³):
            <input type="number" step="1" value="${c.density_kg_m3}" class="input-field" style="width:100%;" data-comp="${c.id}" data-field="density_kg_m3" />
          </label>
        </div>
      </div>
    `).join("");

    ["compounds-db-list", "mdi-compounds-grid"].forEach((cid) => {
      const cBox = document.getElementById(cid);
      if (!cBox) return;
      cBox.innerHTML = html;
      cBox.querySelectorAll("[data-comp]").forEach((el) => {
        el.addEventListener("change", async (e) => {
          await apiPost("/api/database/compound", { id: e.target.dataset.comp, updates: { [e.target.dataset.field]: parseFloat(e.target.value) } });
        });
      });
    });

    const sBox = document.getElementById("scenarios-db-list");
    sBox.innerHTML = scenarios.map((sc) => `
      <div class="card-beige" style="margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div>
          <strong style="font-size:12px;">${sc.name}</strong>
          <div style="font-size:11px; color:var(--ink-muted);">${sc.description || ""}</div>
        </div>
        <button class="btn btn-sm btn-bordeaux" data-load-scen="${sc.id}">Charger</button>
      </div>
    `).join("");
    sBox.querySelectorAll("[data-load-scen]").forEach((b) => {
      b.addEventListener("click", () => {
        const sc = scenarios.find((x) => x.id === b.dataset.loadScen);
        if (sc) {
          appState.inputs = { ...sc.inputs };
          syncInputsToUI(appState.inputs);
          runSimulation(false);
        }
      });
    });
  }

  // === SOLUBILITÉ ===
  function renderSolubilityCharts() {
    if (!solubilityData || !appState) return;
    document.getElementById("sol-mgcl2-badge").textContent = `${appState.kpis.mgcl2_s14_pct.toFixed(2)} %`;
    window.KClCharts.drawSolubilityBinary(document.getElementById("chart-sol-binary"), solubilityData);
    window.KClCharts.drawSolubilityTernary(document.getElementById("chart-sol-ternary"), solubilityData);
    window.KClCharts.drawMgEffectChart(document.getElementById("chart-sol-mg"), solubilityData, appState.kpis.mgcl2_s14_pct);
  }

  function renderTrajectoryTable() {
    const tbody = document.querySelector("#trajectory-table tbody");
    tbody.innerHTML = (appState.trajectory || []).map((t) => `
      <tr>
        <td><strong>${t.label}</strong></td>
        <td>${t.temp_c.toFixed(1)} °C</td>
        <td>${t.nacl_g100g.toFixed(2)}</td>
        <td><strong>${t.kcl_g100g.toFixed(2)}</strong></td>
        <td>${t.mgcl2_g100g.toFixed(2)}</td>
      </tr>
    `).join("");
  }

  // === OPÉRATIONS UNITAIRES 3D ===
  function renderUnitOpsCatalog() {
    const cats = ["Toutes les catégories", ...new Set(unitOpsCatalog.map((u) => u.category))];
    const catSel = document.getElementById("unitop-cat-filter");
    catSel.innerHTML = cats.map((c) => `<option value="${c}">${c}</option>`).join("");
    catSel.addEventListener("change", () => renderUnitOpsList(catSel.value));
    renderUnitOpsList("Toutes les catégories");
    if (unitOpsCatalog.length) selectUnitOp(unitOpsCatalog[0]);
  }

  function renderUnitOpsList(category) {
    const list = document.getElementById("unitops-list");
    const items = category === "Toutes les catégories" ? unitOpsCatalog : unitOpsCatalog.filter((u) => u.category === category);
    list.innerHTML = items.map((u) => `
      <div class="unitop-card-item ${selectedUnitOp && selectedUnitOp.id === u.id ? "active" : ""}" data-opid="${u.id}">
        <div style="font-size:11px; color:var(--bordeaux); font-weight:700;">${u.category}</div>
        <div style="font-weight:700; font-size:13px;">${u.name_fr}</div>
        <div style="font-size:11.5px; color:var(--ink-muted);">DWSIM : ${u.dwsim_name}</div>
      </div>
    `).join("");
    list.querySelectorAll("[data-opid]").forEach((el) => {
      el.addEventListener("click", () => {
        const found = unitOpsCatalog.find((u) => u.id === el.dataset.opid);
        if (found) selectUnitOp(found);
      });
    });
  }

  function selectUnitOp(u) {
    selectedUnitOp = u;
    document.querySelectorAll(".unitop-card-item").forEach((el) => el.classList.toggle("active", el.dataset.opid === u.id));
    document.getElementById("unitop-title").textContent = u.name_fr;
    document.getElementById("unitop-subtitle").textContent = `${u.category} · Bloc DWSIM : ${u.dwsim_name}`;
    document.getElementById("unitop-tags-badge").textContent = (u.process_tags || []).join(" · ");
    document.getElementById("unitop-principle").textContent = u.principle;
    document.getElementById("unitop-role").textContent = u.role_in_process;
    document.getElementById("unitop-equations").innerHTML = (u.equations || []).map((eq) => `<div class="eq-box">${eq}</div>`).join("");
    document.getElementById("unitop-params").innerHTML = (u.dwsim_params || []).map((p) => `<li>${p}</li>`).join("");

    if (unitOp3DView) {
      unitOp3DView.setAnimMode(u.anim_type);
      unitOp3DView.start();
    }
  }

  // === MODAL URSINA + PHREEQC ===
  async function launchUrsinaAndPhreeqc(unitOpFocus) {
    const modal = document.getElementById("ursina-modal");
    modal.classList.add("open");
    const banner = document.getElementById("ursina-status-banner");
    banner.className = "alert-banner alert-warning";
    banner.innerHTML = "<strong>Calcul PHREEQC (phreeqpython) & lancement 3D en cours...</strong>";

    const res = await apiPost("/api/launch-ursina", { inputs: appState.inputs, unit_op: unitOpFocus });
    appState = res.state;
    renderAll();

    if (res.launched) {
      banner.className = "alert-banner alert-ok";
      banner.innerHTML = `<div><strong>Ursina 3D lancé !</strong> ${res.message}</div><span class="pill bordeaux">${appState.phreeqc.engine}</span>`;
    } else {
      banner.className = "alert-banner alert-warning";
      banner.innerHTML = `<div><strong>Usine 3D Three.js WebGL PBR active :</strong> ${res.message} <code>${res.install_cmd}</code></div><span class="pill bordeaux">${appState.phreeqc.engine}</span>`;
    }

    if (modalPlant3DView) {
      modalPlant3DView.setPlantMode(appState);
      modalPlant3DView.start();
    }
    renderPhreeqcTable();
  }

  function renderPhreeqcTable() {
    const tbody = document.querySelector("#phreeqc-table tbody");
    const stages = (appState.phreeqc && appState.phreeqc.stages) || [];
    if (!stages.length) {
      tbody.innerHTML = appState.stage_breakdown.crystallization.map((c) => `
        <tr>
          <td><strong>${c.stage}</strong></td>
          <td>Équilibre Pitzer / Extended UNIQUAC calibré</td>
          <td>${c.temp_c} °C</td>
          <td>~8.5 mol/kgw</td>
          <td>0.00 (sous-sat. NaCl)</td>
          <td><strong>${c.si_sylvite.toFixed(3)}</strong></td>
          <td>&lt; 0 (protégé S15)</td>
          <td>&lt; -1.2</td>
          <td>0 / ${c.kcl_ppt_kgh} kg/h</td>
        </tr>
      `).join("");
      return;
    }
    tbody.innerHTML = stages.map((st) => `
      <tr>
        <td><strong>${st.tag}</strong></td>
        <td>${st.name}</td>
        <td>${st.temp_c} °C</td>
        <td>${st.ionic_strength_mol_kgw}</td>
        <td><strong>${st.si_halite}</strong></td>
        <td><strong>${st.si_sylvite}</strong></td>
        <td>${st.si_carnallite}</td>
        <td>${st.si_bischofite}</td>
        <td>${st.phreeqc_halite_ppt_kgh} / ${st.phreeqc_sylvite_ppt_kgh} kg/h</td>
      </tr>
    `).join("");
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
