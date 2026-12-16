"""Dimensionnement préliminaire des équipements du procédé G02 (ordre de grandeur, avant-projet).

Méthodes :
- Évaporateurs : surface d'échange A = Q / (U · ΔT), ΔT = T condensation vapeur de chauffe − T ébullition saumure.
  Diamètre du corps par Souders-Brown : v_max = K · sqrt((ρL − ρV)/ρV), D = sqrt(4·Qv / (π·v_max)).
- Cristalliseurs : V = débit volumique bouillie × temps de séjour ; D = (4V / (π·H/D))^(1/3) ; P agitation = e·V.
- Échangeurs / condenseur / refroidissement CR-203 : A = Q / (U · DTLM).
- Pompes : hauteur H = ΔP / (ρ g), puissance hydraulique et à l'arbre.
- Sécheur rotatif : volume = rétention solide / taux de remplissage ; L/D imposé.
- Tuyauteries : D = sqrt(4·Qv / (π·v)), vitesses liquide / vapeur de conception.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List

from simulation.thermo_engine import saturation_temp_water_c

G = 9.81


def _lmtd(dt1: float, dt2: float) -> float:
    dt1, dt2 = max(0.1, dt1), max(0.1, dt2)
    if abs(dt1 - dt2) < 1e-6:
        return dt1
    return (dt1 - dt2) / math.log(dt1 / dt2)


def _vapor_density(p_kpa: float, t_c: float) -> float:
    return 18.015 * p_kpa / (8.314 * (t_c + 273.15))


def _row(equip: str, param: str, value: float, unit: str, basis: str, decimals: int = 2) -> Dict[str, Any]:
    return {"equip": equip, "param": param, "value": round(value, decimals), "unit": unit, "basis": basis}


def size_equipment(inp: Dict[str, Any], st: Dict[str, Dict[str, Any]], uo: Dict[str, Dict[str, Any]], d: Dict[str, Any]) -> Dict[str, Any]:
    rows: List[Dict[str, Any]] = []
    summary: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------ Évaporateurs
    t_cond_v1 = saturation_temp_water_c(inp["ev101_pressure_kpa"])
    t_cond_v2 = saturation_temp_water_c(inp["ev102_pressure_kpa"])
    l = lambda t: 2501.0 - 2.37 * t  # noqa: E731
    evaps = [
        ("EV-101", d["q_boiler_kw"], d["t_steam"], inp["ev101_temp_c"], inp["u_ev101_w_m2k"], d["v1"], inp["ev101_pressure_kpa"], "S6", "Vapeur S20"),
        ("EV-102", d["v1"] * l(t_cond_v1) / 3600.0, t_cond_v1, inp["ev102_temp_c"], inp["u_ev102_w_m2k"], d["v2"], inp["ev102_pressure_kpa"], "S5", "Vapeur V1"),
        ("EV-103", d["v2"] * l(t_cond_v2) / 3600.0, t_cond_v2, inp["ev103_temp_c"], inp["u_ev103_w_m2k"], d["v3"], inp["ev103_pressure_kpa"], "S4", "Vapeur V2"),
    ]
    for tag, q_kw, t_hot, t_boil, u, vap, p_kpa, liq_tag, hot_name in evaps:
        dT = t_hot - t_boil
        area = q_kw * 1000.0 / (u * max(1.0, dT))
        rho_v = _vapor_density(p_kpa, t_boil)
        rho_l = st[liq_tag]["density_kg_m3"]
        v_max = inp["evap_ksb_m_s"] * math.sqrt(max(1.0, (rho_l - rho_v) / rho_v))
        qv = vap / 3600.0 / rho_v
        diam = math.sqrt(4.0 * qv / (math.pi * v_max)) if qv > 0 else 0.0
        height = diam * inp["evap_hd_ratio"]
        t_sat = saturation_temp_water_c(p_kpa)
        bpe = d["bpe"].get(tag, 0.0)
        rows += [
            _row(tag, "Charge thermique Q", q_kw, "kW", f"Condensation {hot_name}"),
            _row(tag, "ΔT utile (T chauffe − T ébullition)", dT, "°C", f"{t_hot:.1f} − {t_boil:.1f} °C", 1),
            _row(tag, "Surface d'échange A", area, "m²", f"A = Q/(U·ΔT), U = {u:.0f} W/m²K", 1),
            _row(tag, "Diamètre corps (séparateur)", diam, "m", f"Souders-Brown K = {inp['evap_ksb_m_s']} m/s"),
            _row(tag, "Hauteur corps", height, "m", f"H/D = {inp['evap_hd_ratio']}"),
            _row(tag, "T ébullition calculée Tsat(P)+BPE", t_sat + bpe, "°C", f"Tsat({p_kpa:.1f} kPa) = {t_sat:.1f} °C ; BPE = {bpe:.1f} °C", 1),
        ]
        summary.append({"tag": tag, "type": "Évaporateur", "main": f"A = {area:.1f} m²", "detail": f"D = {diam:.2f} m · H = {height:.2f} m · ΔT = {dT:.1f} °C",
                        "warn": dT < 3.0})

    # ------------------------------------------------------------------ Cristalliseurs
    for tag, s_tag in (("CR-201", "S10"), ("CR-202", "S11"), ("CR-203", "S12")):
        s = st[s_tag]
        qv = s["mass_flow_kgh"] / max(500.0, s["density_kg_m3"])  # m3/h
        vol = qv * inp["cr_residence_h"]
        diam = (4.0 * vol / (math.pi * inp["cr_hd_ratio"])) ** (1.0 / 3.0) if vol > 0 else 0.0
        h = diam * inp["cr_hd_ratio"]
        p_ag = vol * inp["cr_agitation_kw_m3"]
        rows += [
            _row(tag, "Débit volumique bouillie", qv, "m³/h", f"ρ = {s['density_kg_m3']:.0f} kg/m³"),
            _row(tag, "Volume utile", vol, "m³", f"τ = {inp['cr_residence_h']} h"),
            _row(tag, "Diamètre", diam, "m", f"H/D = {inp['cr_hd_ratio']}"),
            _row(tag, "Hauteur liquide", h, "m", "cylindre vertical"),
            _row(tag, "Puissance d'agitation", p_ag, "kW", f"{inp['cr_agitation_kw_m3']} kW/m³"),
        ]
        main = f"V = {vol:.1f} m³"
        detail = f"D = {diam:.2f} m · H = {h:.2f} m · agit. {p_ag:.1f} kW"
        if tag == "CR-203":
            q = d["cr203_duty_kw"]
            lm = _lmtd(inp["cr203_temp_c"] - inp["cr203_cw_in_c"], inp["cr203_temp_c"] - inp["cr203_cw_out_c"])
            a = q * 1000.0 / (inp["u_cr203_w_m2k"] * lm)
            rows += [
                _row(tag, "Charge de refroidissement", q, "kW", "sensible 50→25 °C + chaleur de cristallisation"),
                _row(tag, "DTLM", lm, "°C", f"eau {inp['cr203_cw_in_c']:.0f}→{inp['cr203_cw_out_c']:.0f} °C", 1),
                _row(tag, "Surface de refroidissement", a, "m²", f"U = {inp['u_cr203_w_m2k']:.0f} W/m²K", 1),
                _row(tag, "Débit eau de refroidissement", uo["CR-203"]["cooling_water_kgh"] / 1000.0, "t/h", "ΔT eau imposé"),
            ]
            detail += f" · A refroid. = {a:.0f} m²"
        summary.append({"tag": tag, "type": "Cristalliseur", "main": main, "detail": detail, "warn": False})

    # ------------------------------------------------------------------ HX-101
    q = d["hx101_duty_kw"]
    lm = _lmtd(d["t_v4"] - d["s2_temp"], d["t_v4"] - inp["hx101_outlet_temp_c"])
    a_hx = q * 1000.0 / (inp["u_hx101_w_m2k"] * lm) if q > 0 else 0.0
    rows += [
        _row("HX-101", "Charge thermique", q, "kW", "S2 → S3"),
        _row("HX-101", "T condensation V4", d["t_v4"], "°C", f"Tsat({inp['v4_pressure_kpa']} kPa)", 1),
        _row("HX-101", "DTLM", lm, "°C", "condensation isotherme côté calandre", 1),
        _row("HX-101", "Surface d'échange", a_hx, "m²", f"U = {inp['u_hx101_w_m2k']:.0f} W/m²K", 1),
    ]
    summary.append({"tag": "HX-101", "type": "Échangeur", "main": f"A = {a_hx:.1f} m²", "detail": f"Q = {q:.0f} kW · DTLM = {lm:.1f} °C",
                    "warn": d["t_v4"] <= inp["hx101_outlet_temp_c"]})

    # ------------------------------------------------------------------ C-101
    q = d["c101_duty_kw"]
    lm = _lmtd(d["t_v3"] - inp["c101_cw_in_c"], d["t_v3"] - inp["c101_cw_out_c"])
    a_c = q * 1000.0 / (inp["u_c101_w_m2k"] * lm) if q > 0 else 0.0
    rows += [
        _row("C-101", "Charge de condensation", q, "kW", "V3 condensée"),
        _row("C-101", "T condensation V3", d["t_v3"], "°C", f"Tsat({inp['ev103_pressure_kpa']} kPa)", 1),
        _row("C-101", "DTLM", lm, "°C", f"eau {inp['c101_cw_in_c']:.0f}→{inp['c101_cw_out_c']:.0f} °C", 1),
        _row("C-101", "Surface d'échange", a_c, "m²", f"U = {inp['u_c101_w_m2k']:.0f} W/m²K", 1),
        _row("C-101", "Débit eau de refroidissement", uo["C-101"]["cooling_water_kgh"] / 1000.0, "t/h", "bilan enthalpique"),
    ]
    summary.append({"tag": "C-101", "type": "Condenseur", "main": f"A = {a_c:.1f} m²", "detail": f"Q = {q:.0f} kW · eau {uo['C-101']['cooling_water_kgh']/1000:.1f} t/h",
                    "warn": d["t_v3"] <= inp["c101_cw_out_c"]})

    # ------------------------------------------------------------------ Pompes
    for tag, p in d["pumps"].items():
        qv = p["flow"] / 3600.0 / p["rho"]
        head = p["dp"] * 1000.0 / (p["rho"] * G)
        p_hyd = qv * p["dp"]
        rows += [
            _row(tag, "Débit volumique", qv * 3600.0, "m³/h", p["name"]),
            _row(tag, "Hauteur manométrique", head, "m", f"ΔP = {p['dp']:.1f} kPa", 1),
            _row(tag, "Puissance arbre", p["kw"], "kW", f"P hyd = {p_hyd:.2f} kW ; η = {d['eta_pump']*100:.0f} %", 3),
        ]
        summary.append({"tag": tag, "type": "Pompe", "main": f"{qv*3600:.1f} m³/h · H = {head:.1f} m", "detail": f"{p['kw']:.2f} kW arbre", "warn": False})

    # ------------------------------------------------------------------ Sécheur
    solids = d["kcl_solid"]
    holdup = solids * inp["dryer_residence_min"] / 60.0 / 1100.0  # m3 de solide (ρ apparente 1100)
    vol = holdup / (inp["dryer_fill_pct"] / 100.0)
    diam = (4.0 * vol / (math.pi * inp["dryer_ld_ratio"])) ** (1.0 / 3.0) if vol > 0 else 0.0
    rows += [
        _row("D-201", "Eau évaporée", d["dryer_evap"], "kg/h", "S13 → S19"),
        _row("D-201", "Charge thermique", d["dryer_duty_kw"], "kW", "évaporation + chauffe solide"),
        _row("D-201", "Débit d'air chaud", d["air_dryer_kgh"], "kg/h", f"air {inp['dryer_air_in_temp_c']:.0f}→{inp['dryer_air_out_temp_c']:.0f} °C", 1),
        _row("D-201", "Volume du tambour", vol, "m³", f"τ = {inp['dryer_residence_min']} min, remplissage {inp['dryer_fill_pct']} %"),
        _row("D-201", "Diamètre × longueur", diam, "m", f"L = {diam*inp['dryer_ld_ratio']:.2f} m (L/D = {inp['dryer_ld_ratio']})"),
    ]
    summary.append({"tag": "D-201", "type": "Sécheur rotatif", "main": f"Ø {diam:.2f} m × {diam*inp['dryer_ld_ratio']:.2f} m",
                    "detail": f"{d['dryer_duty_kw']:.1f} kW · air {d['air_dryer_kgh']:.0f} kg/h", "warn": False})

    # ------------------------------------------------------------------ Tuyauteries
    lines: List[Dict[str, Any]] = []
    for tag in ("S1", "S2", "S3", "S4", "S5", "S6", "S8", "S10", "S11", "S12", "S14", "S15", "S16", "S20", "V1", "V2", "V3", "V4"):
        s = st.get(tag)
        if not s or s["mass_flow_kgh"] <= 0:
            continue
        is_vap = s["phase"] == "Vapeur"
        rho = max(0.01, s["density_kg_m3"])
        vel = inp["vapor_velocity_m_s"] if is_vap else inp["liquid_velocity_m_s"]
        qv = s["mass_flow_kgh"] / 3600.0 / rho
        dia = math.sqrt(4.0 * qv / (math.pi * vel))
        lines.append({"tag": tag, "phase": s["phase"], "flow_kgh": round(s["mass_flow_kgh"], 1), "rho": round(rho, 3),
                      "qv_m3h": round(qv * 3600.0, 2), "velocity": vel, "d_mm": round(dia * 1000.0, 1)})

    return {"rows": rows, "summary": summary, "lines": lines}
