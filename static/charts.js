/**
 * Moteur de graphiques haute netteté (Canvas 2D HiDPI, zéro dépendance externe)
 * Thème Beige & Blanc pour le simulateur KCl.
 */
window.KClCharts = (function () {
  const C = {
    bg: "#ffffff",
    grid: "#ebe3d5",
    axis: "#9a8b7a",
    ink: "#2b231c",
    muted: "#6c5e50",
    copper: "#9a5b32",
    sage: "#386a56",
    blue: "#2d6a9f",
    pink: "#b54973",
    amber: "#c98524",
    danger: "#a83232",
  };

  function prepCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(160, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawGridY(ctx, pad, plotW, plotH, maxVal, steps = 5, unit = "") {
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillStyle = C.muted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= steps; i++) {
      const y = pad.t + plotH - (i / steps) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + plotW, y);
      ctx.stroke();
      const val = (maxVal * i) / steps;
      const lbl = maxVal >= 100 ? Math.round(val) : val.toFixed(1);
      ctx.fillText(lbl + unit, pad.l - 7, y);
    }
  }

  function drawLegend(ctx, items, x, y) {
    let cx = x;
    ctx.font = "11.5px Segoe UI, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const it of items) {
      ctx.fillStyle = it.color;
      ctx.fillRect(cx, y - 5, 12, 10);
      ctx.fillStyle = C.ink;
      ctx.fillText(it.label, cx + 16, y);
      cx += ctx.measureText(it.label).width + 32;
    }
  }

  function drawEvaporationChart(canvas, evapData) {
    const p = prepCanvas(canvas);
    if (!p || !evapData) return;
    const { ctx, w, h } = p;
    const pad = { l: 58, r: 20, t: 32, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxV = Math.max(1000, ...evapData.map((d) => Math.max(d.vapor_kgh, d.nacl_ppt_kgh))) * 1.15;
    drawGridY(ctx, pad, pw, ph, maxV, 5);
    drawLegend(ctx, [
      { label: "Vapeur évaporée (kg/h)", color: C.pink },
      { label: "NaCl précipité (kg/h)", color: C.copper },
    ], pad.l, 14);

    const groupW = pw / evapData.length;
    const barW = Math.min(44, groupW * 0.28);

    evapData.forEach((d, idx) => {
      const cx = pad.l + idx * groupW + groupW / 2;
      const hVap = (d.vapor_kgh / maxV) * ph;
      const hNa = (d.nacl_ppt_kgh / maxV) * ph;

      ctx.fillStyle = C.pink;
      ctx.fillRect(cx - barW - 3, pad.t + ph - hVap, barW, hVap);
      ctx.fillStyle = C.copper;
      ctx.fillRect(cx + 3, pad.t + ph - hNa, barW, hNa);

      ctx.fillStyle = C.ink;
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(Math.round(d.vapor_kgh), cx - barW / 2 - 3, pad.t + ph - hVap - 8);
      ctx.fillText(Math.round(d.nacl_ppt_kgh), cx + barW / 2 + 3, pad.t + ph - hNa - 8);

      ctx.fillStyle = C.muted;
      ctx.font = "11.5px Segoe UI, sans-serif";
      ctx.fillText(`${d.stage.split(" ")[0]} (${d.temp_c}°C)`, cx, h - 14);
    });
  }

  function drawCrystallizationChart(canvas, crystData) {
    const p = prepCanvas(canvas);
    if (!p || !crystData) return;
    const { ctx, w, h } = p;
    const pad = { l: 54, r: 46, t: 32, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxK = Math.max(100, ...crystData.map((d) => d.kcl_ppt_kgh)) * 1.25;
    drawGridY(ctx, pad, pw, ph, maxK, 5);
    drawLegend(ctx, [
      { label: "KCl cristallisé (kg/h)", color: C.sage },
      { label: "Température (°C)", color: C.copper },
    ], pad.l, 14);

    const groupW = pw / crystData.length;
    const barW = Math.min(54, groupW * 0.42);
    const pts = [];

    crystData.forEach((d, idx) => {
      const cx = pad.l + idx * groupW + groupW / 2;
      const hb = (d.kcl_ppt_kgh / maxK) * ph;
      ctx.fillStyle = C.sage;
      ctx.fillRect(cx - barW / 2, pad.t + ph - hb, barW, hb);

      ctx.fillStyle = C.ink;
      ctx.font = "bold 11.5px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${d.kcl_ppt_kgh.toFixed(0)} kg/h`, cx, pad.t + ph - hb - 9);

      ctx.fillStyle = C.muted;
      ctx.font = "11.5px Segoe UI, sans-serif";
      ctx.fillText(`${d.stage.split(" ")[0]} (${d.pressure_kpa} kPa)`, cx, h - 14);

      const ty = pad.t + ph - (Math.min(100, d.temp_c) / 100) * ph;
      pts.push({ x: cx, y: ty, t: d.temp_c });
    });

    // Courbe température
    ctx.strokeStyle = C.copper;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.stroke();

    pts.forEach((pt) => {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = C.copper;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = C.copper;
      ctx.font = "bold 11px Segoe UI";
      ctx.fillText(`${pt.t}°C`, pt.x + 22, pt.y - 6);
    });
  }

  function drawProfileChart(canvas, streams) {
    const p = prepCanvas(canvas);
    if (!p || !streams) return;
    const { ctx, w, h } = p;
    const pad = { l: 48, r: 48, t: 32, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const order = ["S1", "S2", "S3", "S4", "S5", "S6", "S10", "S11", "S12"];
    const pts = order.map((tag) => streams[tag]).filter(Boolean);
    if (!pts.length) return;

    const maxT = 120;
    const maxP = Math.max(220, ...pts.map((s) => s.pressure_kpa));
    drawGridY(ctx, pad, pw, ph, maxT, 4, "°C");
    drawLegend(ctx, [
      { label: "Température (°C)", color: C.copper },
      { label: "Pression (kPa)", color: C.blue },
    ], pad.l, 14);

    // Temp line
    ctx.strokeStyle = C.copper;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    pts.forEach((s, i) => {
      const x = pad.l + (i / (pts.length - 1)) * pw;
      const y = pad.t + ph - (s.temp_c / maxT) * ph;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // P line
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    pts.forEach((s, i) => {
      const x = pad.l + (i / (pts.length - 1)) * pw;
      const y = pad.t + ph - (s.pressure_kpa / maxP) * ph;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    pts.forEach((s, i) => {
      const x = pad.l + (i / (pts.length - 1)) * pw;
      const yt = pad.t + ph - (s.temp_c / maxT) * ph;
      ctx.fillStyle = C.copper;
      ctx.beginPath();
      ctx.arc(x, yt, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.muted;
      ctx.font = "11px Segoe UI";
      ctx.textAlign = "center";
      ctx.fillText(s.tag, x, h - 14);
    });
  }

  function drawEnergyChart(canvas, energyData) {
    const p = prepCanvas(canvas);
    if (!p || !energyData) return;
    const { ctx, w, h } = p;
    const pad = { l: 175, r: 48, t: 18, b: 26 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxKw = Math.max(200, ...energyData.map((d) => d.kw)) * 1.15;
    const rowH = ph / energyData.length;

    energyData.forEach((d, idx) => {
      const y = pad.t + idx * rowH + rowH * 0.2;
      const bh = rowH * 0.58;
      const bw = (d.kw / maxKw) * pw;

      ctx.fillStyle = idx === 0 ? C.copper : idx === 1 ? C.sage : C.blue;
      ctx.fillRect(pad.l, y, bw, bh);

      ctx.fillStyle = C.ink;
      ctx.font = "11.5px Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(d.unit, pad.l - 10, y + bh / 2);

      ctx.textAlign = "left";
      ctx.font = "bold 11px Segoe UI";
      ctx.fillText(`${d.kw.toFixed(0)} kW`, pad.l + bw + 6, y + bh / 2);
    });
  }

  function drawConvergenceChart(canvas, hist) {
    const p = prepCanvas(canvas);
    if (!p || !hist || !hist.length) return;
    const { ctx, w, h } = p;
    const pad = { l: 50, r: 16, t: 22, b: 26 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const logErrs = hist.map((d) => Math.log10(Math.max(1e-6, d.error)));
    const minL = -5;
    const maxL = Math.max(0, Math.ceil(Math.max(...logErrs)));

    ctx.strokeStyle = C.grid;
    for (let v = minL; v <= maxL; v++) {
      const y = pad.t + ph - ((v - minL) / (maxL - minL)) * ph;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + pw, y);
      ctx.stroke();
      ctx.fillStyle = C.muted;
      ctx.font = "10px Consolas";
      ctx.textAlign = "right";
      ctx.fillText(`1e${v}`, pad.l - 5, y + 3);
    }

    ctx.strokeStyle = C.sage;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    hist.forEach((d, i) => {
      const x = pad.l + (hist.length === 1 ? 0.5 : i / (hist.length - 1)) * pw;
      const le = Math.max(minL, Math.min(maxL, Math.log10(Math.max(1e-6, d.error))));
      const y = pad.t + ph - ((le - minL) / (maxL - minL)) * ph;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function drawSolubilityBinary(canvas, sol) {
    const p = prepCanvas(canvas);
    if (!p || !sol || !sol.binary) return;
    const { ctx, w, h } = p;
    const pad = { l: 54, r: 22, t: 38, b: 38 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const temps = sol.binary.temps_c;
    const maxY = 85;
    drawGridY(ctx, pad, pw, ph, maxY, 5);
    drawLegend(ctx, [
      { label: "KCl (eau pure)", color: C.sage },
      { label: "NaCl (eau pure)", color: C.copper },
      { label: "MgCl₂ (eau pure)", color: C.blue },
      { label: "KCl (en saumure mère)", color: C.pink },
    ], pad.l, 14);

    // X ticks
    ctx.fillStyle = C.muted;
    ctx.font = "11px Segoe UI";
    ctx.textAlign = "center";
    for (let t = 0; t <= 120; t += 20) {
      const x = pad.l + (t / 120) * pw;
      ctx.fillText(`${t}°C`, x, h - 14);
    }

    const plotSeries = (arr, color, dash = false) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash(dash ? [6, 4] : []);
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = pad.l + (temps[i] / 120) * pw;
        const y = pad.t + ph - (Math.min(maxY, v) / maxY) * ph;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    plotSeries(sol.binary.KCl_pure_g100g, C.sage);
    plotSeries(sol.binary.NaCl_pure_g100g, C.copper);
    plotSeries(sol.binary.MgCl2_pure_g100g, C.blue);
    plotSeries(sol.binary.KCl_in_brine_g100g, C.pink, true);

    // Superposition points du procédé (KCl en g/100g H2O)
    if (sol.trajectory && sol.trajectory.length) {
      sol.trajectory.forEach((pt) => {
        const x = pad.l + (Math.min(120, Math.max(0, pt.temp_c)) / 120) * pw;
        const y = pad.t + ph - (Math.min(maxY, pt.kcl_g100g) / maxY) * ph;
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = C.ink;
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "left";
        ctx.fillText(pt.tag, x + 7, y - 5);
      });
    }
  }

  function drawSolubilityTernary(canvas, sol) {
    const p = prepCanvas(canvas);
    if (!p || !sol || !sol.isotherms) return;
    const { ctx, w, h } = p;
    const pad = { l: 54, r: 22, t: 38, b: 42 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxX = 45; // NaCl g/100g H2O
    const maxY = 62; // KCl g/100g H2O
    drawGridY(ctx, pad, pw, ph, maxY, 5);

    const colors = { "25": C.blue, "50": C.sage, "75": C.amber, "100": C.copper };
    drawLegend(ctx, [
      { label: "25°C", color: colors["25"] },
      { label: "50°C", color: colors["50"] },
      { label: "75°C", color: colors["75"] },
      { label: "100°C", color: colors["100"] },
      { label: "Trajet Procédé", color: C.pink },
    ], pad.l, 14);

    // Axes labels
    ctx.fillStyle = C.muted;
    ctx.font = "11px Segoe UI";
    ctx.textAlign = "center";
    for (let xVal = 0; xVal <= maxX; xVal += 10) {
      const x = pad.l + (xVal / maxX) * pw;
      ctx.fillText(`${xVal}`, x, h - 22);
    }
    ctx.fillText("NaCl dissous (g / 100 g H₂O)", pad.l + pw / 2, h - 7);

    Object.entries(sol.isotherms).forEach(([tStr, pts]) => {
      ctx.strokeStyle = colors[tStr] || C.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const x = pad.l + (Math.min(maxX, pt.nacl_g100g) / maxX) * pw;
        const y = pad.t + ph - (Math.min(maxY, pt.kcl_g100g) / maxY) * ph;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    // Chemin du procédé
    const traj = sol.trajectory || [];
    if (traj.length) {
      ctx.strokeStyle = C.pink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      traj.forEach((pt, i) => {
        const x = pad.l + (Math.min(maxX, pt.nacl_g100g) / maxX) * pw;
        const y = pad.t + ph - (Math.min(maxY, pt.kcl_g100g) / maxY) * ph;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();

      traj.forEach((pt) => {
        const x = pad.l + (Math.min(maxX, pt.nacl_g100g) / maxX) * pw;
        const y = pad.t + ph - (Math.min(maxY, pt.kcl_g100g) / maxY) * ph;
        ctx.fillStyle = C.pink;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = C.ink;
        ctx.font = "bold 10.5px Segoe UI";
        ctx.textAlign = "left";
        ctx.fillText(pt.tag, x + 6, y - 4);
      });
    }
  }

  function drawMgEffectChart(canvas, sol, currentMgPct) {
    const p = prepCanvas(canvas);
    if (!p || !sol || !sol.mg_effect) return;
    const { ctx, w, h } = p;
    const pad = { l: 54, r: 22, t: 36, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const mg = sol.mg_effect.mgcl2_pct;
    const maxMg = 24;
    const maxY = 45;

    // Zone rouge Carnallite (> 10.5% MgCl2)
    const xCrit = pad.l + (10.5 / maxMg) * pw;
    ctx.fillStyle = "rgba(168, 50, 50, 0.08)";
    ctx.fillRect(xCrit, pad.t, pad.l + pw - xCrit, ph);
    ctx.strokeStyle = C.danger;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(xCrit, pad.t);
    ctx.lineTo(xCrit, pad.t + ph);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.danger;
    ctx.font = "bold 10.5px Segoe UI";
    ctx.textAlign = "left";
    ctx.fillText("Zone Risque Carnallite", xCrit + 6, pad.t + 14);

    drawGridY(ctx, pad, pw, ph, maxY, 5);
    drawLegend(ctx, [
      { label: "KCl sat. 75°C", color: C.copper },
      { label: "KCl sat. 25°C", color: C.sage },
      { label: "NaCl sat. 100°C", color: C.blue },
    ], pad.l, 14);

    const plot = (arr, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = pad.l + (mg[i] / maxMg) * pw;
        const y = pad.t + ph - (Math.min(maxY, v) / maxY) * ph;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
    };
    plot(sol.mg_effect.kcl_75c, C.copper);
    plot(sol.mg_effect.kcl_25c, C.sage);
    plot(sol.mg_effect.nacl_100c, C.blue);

    // Point actuel S14
    const xCur = pad.l + (Math.min(maxMg, Math.max(0, currentMgPct || 10)) / maxMg) * pw;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xCur, pad.t);
    ctx.lineTo(xCur, pad.t + ph);
    ctx.stroke();
    ctx.fillStyle = C.ink;
    ctx.font = "bold 11px Segoe UI";
    ctx.textAlign = "center";
    ctx.fillText(`S14 (${(currentMgPct || 10).toFixed(1)}%)`, xCur, h - 14);
  }

  function drawSensitivityChart(canvas, rows, yKey1, yKey2, label1, label2) {
    const p = prepCanvas(canvas);
    if (!p || !rows || !rows.length) return;
    const { ctx, w, h } = p;
    const pad = { l: 56, r: 56, t: 36, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const minX = rows[0].x;
    const maxX = rows[rows.length - 1].x;
    const spanX = Math.max(1e-6, maxX - minX);
    const maxY1 = Math.max(1, ...rows.map((r) => r[yKey1])) * 1.15;
    const maxY2 = Math.max(1, ...rows.map((r) => r[yKey2])) * 1.15;

    drawGridY(ctx, pad, pw, ph, maxY1, 5);
    drawLegend(ctx, [
      { label: label1, color: "#781d2c" },
      { label: label2, color: C.sage },
    ], pad.l, 14);

    // X ticks
    ctx.fillStyle = C.muted;
    ctx.font = "11px Segoe UI";
    ctx.textAlign = "center";
    rows.forEach((r, idx) => {
      if (rows.length > 10 && idx % 2 !== 0 && idx !== rows.length - 1) return;
      const x = pad.l + ((r.x - minX) / spanX) * pw;
      ctx.fillText(Number(r.x).toFixed(1), x, h - 14);
    });

    // Courbe 1 (Bordeaux)
    ctx.strokeStyle = "#781d2c";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = pad.l + ((r.x - minX) / spanX) * pw;
      const y = pad.t + ph - (r[yKey1] / maxY1) * ph;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Courbe 2 (Sage)
    ctx.strokeStyle = C.sage;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    rows.forEach((r, i) => {
      const x = pad.l + ((r.x - minX) / spanX) * pw;
      const y = pad.t + ph - (r[yKey2] / maxY2) * ph;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Axe droit Y2
    ctx.fillStyle = C.sage;
    ctx.font = "10.5px Segoe UI";
    ctx.textAlign = "left";
    for (let i = 0; i <= 5; i++) {
      const y = pad.t + ph - (i / 5) * ph;
      ctx.fillText(((maxY2 * i) / 5).toFixed(1), pad.l + pw + 6, y);
    }
  }

  function drawPhaseEnvelopeChart(canvas, curve) {
    const p = prepCanvas(canvas);
    if (!p || !curve || !curve.length) return;
    const { ctx, w, h } = p;
    const pad = { l: 54, r: 22, t: 36, b: 36 };
    const pw = w - pad.l - pad.r;
    const ph = h - pad.t - pad.b;

    const maxP = Math.max(100, ...curve.map((c) => c.p_pure_kpa)) * 1.1;
    drawGridY(ctx, pad, pw, ph, maxP, 5, " kPa");
    drawLegend(ctx, [
      { label: "Eau pure Psat(T)", color: C.blue },
      { label: "Saumure Pvap(T) (avec BPE)", color: "#781d2c" },
    ], pad.l, 14);

    const plot = (key, color, dash = false) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash(dash ? [5, 4] : []);
      ctx.beginPath();
      curve.forEach((c, i) => {
        const x = pad.l + ((c.temp_c - 20) / 120) * pw;
        const y = pad.t + ph - (c[key] / maxP) * ph;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    plot("p_pure_kpa", C.blue, true);
    plot("p_brine_kpa", "#781d2c", false);

    ctx.fillStyle = C.muted;
    ctx.font = "11px Segoe UI";
    ctx.textAlign = "center";
    for (let t = 20; t <= 140; t += 20) {
      const x = pad.l + ((t - 20) / 120) * pw;
      ctx.fillText(`${t}°C`, x, h - 14);
    }
  }

  return {
    drawEvaporationChart,
    drawCrystallizationChart,
    drawProfileChart,
    drawEnergyChart,
    drawConvergenceChart,
    drawSolubilityBinary,
    drawSolubilityTernary,
    drawMgEffectChart,
    drawSensitivityChart,
    drawPhaseEnvelopeChart,
  };
})();
