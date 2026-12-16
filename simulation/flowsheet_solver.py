"""Solveur séquentiel modulaire de type DWSIM pour le procédé G02 :
Séparation sélective de KCl par évaporation triple effet + cristallisation 3 étages.

Données d'entrée : PFD G02 (voir database.thermo_db.NOMINAL_INPUTS).

Principes :
- Boucle de recyclage S16 (tear stream) résolue par substitution accélérée de Wegstein.
- Évaporation triple effet à contre-courant (alimentation dans EV-103, vapeur vive dans EV-101)
  résolue par bilans enthalpiques couplés. Les facteurs d'efficacité thermique de chaque effet
  sont calés UNE FOIS sur le cas nominal du PFD (V1 = 2 810, V2 = 2 423, V3 = 2 121 kg/h).
- Précipitation NaCl / KCl : modèle de solubilité quaternaire (thermo_engine).
- Flash adiabatique CR-201/CR-202 -> vapeurs V4 -> fluide chauffant HX-101 -> condensat renvoyé
  en appoint vers CR-201 / CR-202 (flèche « condensat -> appoint CR-201 » du PFD).
- Bilan matière global fermé (entrées S1 + S9 + S17 + S18 = sorties).
- Dimensionnement des équipements (simulation/sizing.py).
"""

from __future__ import annotations

import copy
import math
from typing import Any, Dict, List, Optional

from database.thermo_db import NOMINAL_INPUTS, PFD_DESIGN
from simulation.thermo_engine import (
    HAS_PHREEQPYTHON,
    boiling_point_elevation_c,
    brine_properties,
    evaluate_with_phreeqpython,
    flash_precipitate_stage,
    saturation_temp_water_c,
)
from simulation.sizing import size_equipment


# ---------------------------------------------------------------------------
# Utilitaires thermodynamiques simples
# ---------------------------------------------------------------------------
def latent_heat_kj_kg(temp_c: float) -> float:
    """Chaleur latente de vaporisation de l'eau (kJ/kg), corrélation linéaire 40-130 °C."""
    return 2501.0 - 2.37 * float(temp_c)


def _cp_mix(w: float, na: float, k: float, mg: float, temp_c: float) -> float:
    tot = max(1e-6, w + na + k + mg)
    return brine_properties(temp_c, na / tot, k / tot, mg / tot)["cp_kj_kg_k"]


def _solve_triple_effect(
    m3: float, cp: float, t3: float, t103: float, t102: float, t101: float,
    q_boiler_kjh: float, eta: Dict[str, float],
) -> Dict[str, float]:
    """Résout les 3 bilans enthalpiques couplés (alimentation à contre-courant).

    EV-101 : eta1 * Q_chaudière        = V1*L101 + M5*cp*(T101 - T102)
    EV-102 : eta2 * V1 * L101          = V2*L102 + M4*cp*(T102 - T103)
    EV-103 : eta3 * V2 * L102          = V3*L103 + M3*cp*(T103 - T3)
    avec M4 = M3 - V3 et M5 = M4 - V2.
    """
    l101, l102, l103 = latent_heat_kj_kg(t101), latent_heat_kj_kg(t102), latent_heat_kj_kg(t103)
    v1 = v2 = v3 = 0.15 * m3
    for _ in range(80):
        m4 = m3 - v3
        m5 = m4 - v2
        v1n = max(0.0, (eta["eta1"] * q_boiler_kjh - m5 * cp * (t101 - t102)) / l101)
        v2n = max(0.0, (eta["eta2"] * v1n * l101 - m4 * cp * (t102 - t103)) / l102)
        v3n = max(0.0, (eta["eta3"] * v2n * l102 - m3 * cp * (t103 - t3)) / l103)
        done = abs(v1n - v1) + abs(v2n - v2) + abs(v3n - v3) < 1e-6
        v1, v2, v3 = v1n, v2n, v3n
        if done:
            break
    return {"v1": v1, "v2": v2, "v3": v3}


def _calibrate_on_pfd() -> Dict[str, float]:
    """Calage des facteurs d'efficacité sur le cas nominal du PFD G02 (exécuté une seule fois)."""
    inp = NOMINAL_INPUTS
    f1 = inp["s1_mass_flow_kgh"]
    rec = inp["s16_guess_flow_kgh"]
    w = f1 * (1 - inp["s1_w_nacl"] - inp["s1_w_kcl"] - inp["s1_w_mgcl2"]) + rec * (
        1 - inp["s16_guess_w_nacl"] - inp["s16_guess_w_kcl"] - inp["s16_guess_w_mgcl2"])
    na = f1 * inp["s1_w_nacl"] + rec * inp["s16_guess_w_nacl"]
    k = f1 * inp["s1_w_kcl"] + rec * inp["s16_guess_w_kcl"]
    mg = f1 * inp["s1_w_mgcl2"] + rec * inp["s16_guess_w_mgcl2"]
    m3 = w + na + k + mg
    cp = _cp_mix(w, na, k, mg, inp["hx101_outlet_temp_c"])
    t3, t103, t102, t101 = inp["hx101_outlet_temp_c"], inp["ev103_temp_c"], inp["ev102_temp_c"], inp["ev101_temp_c"]
    v1, v2, v3 = PFD_DESIGN["v1_kgh"], PFD_DESIGN["v2_kgh"], PFD_DESIGN["v3_kgh"]
    q = inp["boiler_power_mw"] * 1000.0 * 3600.0
    m4, m5 = m3 - v3, m3 - v3 - v2
    eta1 = (v1 * latent_heat_kj_kg(t101) + m5 * cp * (t101 - t102)) / q
    eta2 = (v2 * latent_heat_kj_kg(t102) + m4 * cp * (t102 - t103)) / (v1 * latent_heat_kj_kg(t101))
    eta3 = (v3 * latent_heat_kj_kg(t103) + m3 * cp * (t103 - t3)) / (v2 * latent_heat_kj_kg(t102))

    # Calage du flash CR-201/CR-202 sur V4 = 468 kg/h (liqueur S8 du cas PFD)
    w8 = w - (v1 + v2 + v3)
    eq = flash_precipitate_stage(w8, na, k, mg, temp_c=t101)
    m8 = eq["water_kgh"] + eq["nacl_diss_kgh"] + eq["kcl_diss_kgh"] + eq["mgcl2_diss_kgh"]
    cp8 = _cp_mix(eq["water_kgh"], eq["nacl_diss_kgh"], eq["kcl_diss_kgh"], eq["mgcl2_diss_kgh"], t101)
    raw = m8 * cp8 * (t101 - inp["cr201_temp_c"]) / latent_heat_kj_kg(inp["cr201_temp_c"])
    raw += (m8 - raw) * cp8 * (inp["cr201_temp_c"] - inp["cr202_temp_c"]) / latent_heat_kj_kg(inp["cr202_temp_c"])
    k_flash = PFD_DESIGN["v4_kgh"] / max(1.0, raw)
    return {"eta1": eta1, "eta2": eta2, "eta3": eta3, "k_flash": k_flash}


CALIBRATION = _calibrate_on_pfd()


def _make_stream(
    tag: str,
    name: str,
    stream_type: str,
    temp_c: float,
    pressure_kpa: float,
    water_kgh: float = 0.0,
    nacl_liq_kgh: float = 0.0,
    kcl_liq_kgh: float = 0.0,
    mgcl2_liq_kgh: float = 0.0,
    nacl_sol_kgh: float = 0.0,
    kcl_sol_kgh: float = 0.0,
    air_kgh: float = 0.0,
    vapor_kgh: float = 0.0,
    duty_kw: float = 0.0,
) -> Dict[str, Any]:
    """Construit un objet courant complet façon DWSIM."""
    liq_mass = max(0.0, water_kgh + nacl_liq_kgh + kcl_liq_kgh + mgcl2_liq_kgh)
    sol_mass = max(0.0, nacl_sol_kgh + kcl_sol_kgh)
    total_mass = liq_mass + sol_mass + max(0.0, air_kgh) + max(0.0, vapor_kgh)

    if total_mass > 1e-6:
        w_h2o = (water_kgh + vapor_kgh) / total_mass
        w_nacl = (nacl_liq_kgh + nacl_sol_kgh) / total_mass
        w_kcl = (kcl_liq_kgh + kcl_sol_kgh) / total_mass
        w_mgcl2 = mgcl2_liq_kgh / total_mass
        w_air = air_kgh / total_mass
    else:
        w_h2o = w_nacl = w_kcl = w_mgcl2 = w_air = 0.0

    if liq_mass > 1e-6:
        wl_nacl = nacl_liq_kgh / liq_mass
        wl_kcl = kcl_liq_kgh / liq_mass
        wl_mgcl2 = mgcl2_liq_kgh / liq_mass
    else:
        wl_nacl = wl_kcl = wl_mgcl2 = 0.0

    if liq_mass > 0 and liq_mass >= 0.2 * max(sol_mass, 1e-9):
        props = brine_properties(temp_c, wl_nacl, wl_kcl, wl_mgcl2)
        if sol_mass > 0:
            # Bouillie : densité moyenne volumique liquide + cristaux (~2000 kg/m3)
            v_liq = liq_mass / props["density_kg_m3"]
            v_sol = sol_mass / 2000.0
            props = dict(props)
            props["density_kg_m3"] = round((liq_mass + sol_mass) / (v_liq + v_sol), 2)
    elif vapor_kgh > 0 and sol_mass == 0:
        props = {"density_kg_m3": round(18.015 * pressure_kpa / (8.314 * (temp_c + 273.15)), 4),
                 "cp_kj_kg_k": 2.02, "viscosity_mpa_s": 0.012,
                 "enthalpy_kj_kg": round(2501.0 + 1.88 * temp_c, 2)}
    else:
        props = {"density_kg_m3": 2050.0 if sol_mass > 0 else 998.2, "cp_kj_kg_k": 0.72 if sol_mass > 0 else 4.184,
                 "viscosity_mpa_s": 0.0, "enthalpy_kj_kg": round(0.72 * (temp_c - 25.0), 2)}

    phase = "Liquide"
    if vapor_kgh > 0 and liq_mass == 0 and sol_mass == 0:
        phase = "Vapeur"
    elif sol_mass > 0 and liq_mass < 0.2 * sol_mass:
        phase = "Solide"
    elif sol_mass > 0 and liq_mass > 0:
        phase = "Bouillie (L+S)"
    elif air_kgh > 0:
        phase = "Gaz"

    return {
        "tag": tag,
        "name": name,
        "stream_type": stream_type,
        "phase": phase,
        "mass_flow_kgh": round(total_mass, 2),
        "temp_c": round(temp_c, 2),
        "pressure_kpa": round(pressure_kpa, 2),
        "pressure_bar": round(pressure_kpa / 100.0, 4),
        "water_kgh": round(water_kgh, 2),
        "nacl_liq_kgh": round(nacl_liq_kgh, 2),
        "kcl_liq_kgh": round(kcl_liq_kgh, 2),
        "mgcl2_liq_kgh": round(mgcl2_liq_kgh, 2),
        "nacl_sol_kgh": round(nacl_sol_kgh, 2),
        "kcl_sol_kgh": round(kcl_sol_kgh, 2),
        "vapor_kgh": round(vapor_kgh, 2),
        "air_kgh": round(air_kgh, 2),
        "w_h2o": round(w_h2o, 4),
        "w_nacl": round(w_nacl, 4),
        "w_kcl": round(w_kcl, 4),
        "w_mgcl2": round(w_mgcl2, 4),
        "w_air": round(w_air, 4),
        "wl_mgcl2": round(wl_mgcl2, 4),
        "density_kg_m3": props["density_kg_m3"],
        "cp_kj_kg_k": props["cp_kj_kg_k"],
        "viscosity_mpa_s": props["viscosity_mpa_s"],
        "enthalpy_kj_kg": props["enthalpy_kj_kg"],
        "duty_kw": round(duty_kw, 2),
    }


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def sanitize_inputs(raw_inputs: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Fusionne avec les valeurs PFD (aucune case vide) et borne les paramètres."""
    inp = copy.deepcopy(NOMINAL_INPUTS)
    if raw_inputs:
        for k, v in raw_inputs.items():
            if k in inp and v is not None and v != "":
                if isinstance(inp[k], (int, float)):
                    try:
                        fv = float(v)
                        if math.isfinite(fv):
                            inp[k] = fv
                    except (TypeError, ValueError):
                        pass
                else:
                    inp[k] = v

    w_na = _clamp(inp["s1_w_nacl"], 0.01, 0.30)
    w_k = _clamp(inp["s1_w_kcl"], 0.01, 0.25)
    w_mg = _clamp(inp["s1_w_mgcl2"], 0.0005, 0.10)
    if w_na + w_k + w_mg > 0.45:
        sc = 0.45 / (w_na + w_k + w_mg)
        w_na, w_k, w_mg = w_na * sc, w_k * sc, w_mg * sc
    inp["s1_w_nacl"], inp["s1_w_kcl"], inp["s1_w_mgcl2"] = round(w_na, 5), round(w_k, 5), round(w_mg, 5)

    g_na = _clamp(inp["s16_guess_w_nacl"], 0.0, 0.30)
    g_k = _clamp(inp["s16_guess_w_kcl"], 0.0, 0.25)
    g_mg = _clamp(inp["s16_guess_w_mgcl2"], 0.0, 0.25)
    if g_na + g_k + g_mg > 0.55:
        sc = 0.55 / (g_na + g_k + g_mg)
        g_na, g_k, g_mg = g_na * sc, g_k * sc, g_mg * sc
    inp["s16_guess_w_nacl"], inp["s16_guess_w_kcl"], inp["s16_guess_w_mgcl2"] = g_na, g_k, g_mg
    inp["s16_guess_flow_kgh"] = _clamp(inp["s16_guess_flow_kgh"], 0.0, 200000.0)

    inp["s1_mass_flow_kgh"] = _clamp(inp["s1_mass_flow_kgh"], 1000.0, 100000.0)
    inp["s1_temp_c"] = _clamp(inp["s1_temp_c"], 5.0, 80.0)
    inp["s1_pressure_bar"] = _clamp(inp["s1_pressure_bar"], 0.5, 10.0)
    inp["pump_outlet_bar"] = _clamp(inp["pump_outlet_bar"], 1.2, 10.0)

    inp["ev103_temp_c"] = _clamp(inp["ev103_temp_c"], 40.0, 80.0)
    inp["ev102_temp_c"] = _clamp(inp["ev102_temp_c"], inp["ev103_temp_c"] + 5.0, 98.0)
    inp["ev101_temp_c"] = _clamp(inp["ev101_temp_c"], inp["ev102_temp_c"] + 5.0, 125.0)
    inp["ev103_pressure_kpa"] = _clamp(inp["ev103_pressure_kpa"], 3.0, 60.0)
    inp["ev102_pressure_kpa"] = _clamp(inp["ev102_pressure_kpa"], inp["ev103_pressure_kpa"] + 1.0, 100.0)
    inp["ev101_pressure_kpa"] = _clamp(inp["ev101_pressure_kpa"], inp["ev102_pressure_kpa"] + 1.0, 200.0)
    inp["boiler_power_mw"] = _clamp(inp["boiler_power_mw"], 0.4, 15.0)
    inp["boiler_steam_pressure_bar"] = _clamp(inp["boiler_steam_pressure_bar"], 1.2, 10.0)
    inp["boiler_mode"] = 1.0 if float(inp["boiler_mode"]) >= 0.5 else 0.0
    inp["adj_mgcl2_target_pct"] = _clamp(inp["adj_mgcl2_target_pct"], 2.0, 20.0)

    inp["hx101_outlet_temp_c"] = _clamp(inp["hx101_outlet_temp_c"], 20.0, inp["ev103_temp_c"] + 10.0)
    inp["v4_pressure_kpa"] = _clamp(inp["v4_pressure_kpa"], 5.0, 50.0)
    inp["cond_return_pct"] = _clamp(inp["cond_return_pct"], 0.0, 100.0)
    inp["cond_return_cr201_share_pct"] = _clamp(inp["cond_return_cr201_share_pct"], 0.0, 100.0)
    inp["s9_makeup_water_kgh"] = _clamp(inp["s9_makeup_water_kgh"], 0.0, 5000.0)
    inp["nacl_wash_pct"] = _clamp(inp["nacl_wash_pct"], 0.0, 20.0)

    inp["cr201_temp_c"] = _clamp(inp["cr201_temp_c"], 55.0, min(95.0, inp["ev101_temp_c"] - 2.0))
    inp["cr202_temp_c"] = _clamp(inp["cr202_temp_c"], 30.0, inp["cr201_temp_c"] - 5.0)
    inp["cr203_temp_c"] = _clamp(inp["cr203_temp_c"], 5.0, inp["cr202_temp_c"] - 5.0)

    inp["purge_fraction_pct"] = _clamp(inp["purge_fraction_pct"], 1.0, 60.0)
    inp["pump_efficiency_pct"] = _clamp(inp["pump_efficiency_pct"], 35.0, 95.0)
    inp["centrifuge_moisture_pct"] = _clamp(inp["centrifuge_moisture_pct"], 0.5, 20.0)
    inp["dryer_residual_moisture_pct"] = _clamp(inp["dryer_residual_moisture_pct"], 0.0, inp["centrifuge_moisture_pct"])
    inp["dryer_air_in_temp_c"] = _clamp(inp["dryer_air_in_temp_c"], 60.0, 400.0)
    inp["dryer_air_out_temp_c"] = _clamp(inp["dryer_air_out_temp_c"], 30.0, inp["dryer_air_in_temp_c"] - 10.0)
    inp["c101_cw_out_c"] = max(inp["c101_cw_in_c"] + 2.0, inp["c101_cw_out_c"])
    inp["cr203_cw_out_c"] = max(inp["cr203_cw_in_c"] + 1.0, inp["cr203_cw_out_c"])

    inp["halite_ksp_scale"] = _clamp(inp["halite_ksp_scale"], 0.5, 1.5)
    inp["sylvite_ksp_scale"] = _clamp(inp["sylvite_ksp_scale"], 0.5, 1.5)
    for key in ("u_ev101_w_m2k", "u_ev102_w_m2k", "u_ev103_w_m2k", "u_hx101_w_m2k", "u_c101_w_m2k", "u_cr203_w_m2k"):
        inp[key] = _clamp(inp[key], 50.0, 10000.0)
    inp["evap_ksb_m_s"] = _clamp(inp["evap_ksb_m_s"], 0.01, 0.3)
    inp["evap_hd_ratio"] = _clamp(inp["evap_hd_ratio"], 1.0, 8.0)
    inp["cr_residence_h"] = _clamp(inp["cr_residence_h"], 0.1, 12.0)
    inp["cr_hd_ratio"] = _clamp(inp["cr_hd_ratio"], 0.6, 4.0)
    inp["cr_agitation_kw_m3"] = _clamp(inp["cr_agitation_kw_m3"], 0.02, 3.0)
    inp["dryer_residence_min"] = _clamp(inp["dryer_residence_min"], 2.0, 180.0)
    inp["dryer_fill_pct"] = _clamp(inp["dryer_fill_pct"], 3.0, 30.0)
    inp["dryer_ld_ratio"] = _clamp(inp["dryer_ld_ratio"], 2.0, 12.0)
    inp["liquid_velocity_m_s"] = _clamp(inp["liquid_velocity_m_s"], 0.3, 5.0)
    inp["vapor_velocity_m_s"] = _clamp(inp["vapor_velocity_m_s"], 5.0, 60.0)
    return inp


# ---------------------------------------------------------------------------
# Passage unique sur le flowsheet pour un recyclage S16 donné
# ---------------------------------------------------------------------------
def _flowsheet_pass(inp: Dict[str, Any], rec: Dict[str, float]) -> Dict[str, Any]:
    f1 = inp["s1_mass_flow_kgh"]
    s1 = {
        "w": f1 * (1.0 - inp["s1_w_nacl"] - inp["s1_w_kcl"] - inp["s1_w_mgcl2"]),
        "na": f1 * inp["s1_w_nacl"],
        "k": f1 * inp["s1_w_kcl"],
        "mg": f1 * inp["s1_w_mgcl2"],
    }
    rec_tot = rec["w"] + rec["na"] + rec["k"] + rec["mg"]

    # MIX-101
    s2 = {c: s1[c] + rec[c] for c in s1}
    s2_tot = sum(s2.values())
    s2_temp = (f1 * inp["s1_temp_c"] + rec_tot * inp["cr203_temp_c"]) / max(1.0, s2_tot)

    # HX-101
    s3_temp = inp["hx101_outlet_temp_c"]
    cp2 = _cp_mix(s2["w"], s2["na"], s2["k"], s2["mg"], 0.5 * (s2_temp + s3_temp))
    hx101_duty_kw = s2_tot / 3600.0 * cp2 * (s3_temp - s2_temp)

    # Triple effet
    q_boiler_kw = inp["boiler_power_mw"] * 1000.0
    t101, t102, t103 = inp["ev101_temp_c"], inp["ev102_temp_c"], inp["ev103_temp_c"]
    cp3 = _cp_mix(s2["w"], s2["na"], s2["k"], s2["mg"], t103)
    ev = _solve_triple_effect(s2_tot, cp3, s3_temp, t103, t102, t101, q_boiler_kw * 3600.0, CALIBRATION)
    v1, v2, v3 = ev["v1"], ev["v2"], ev["v3"]
    evap_capped = False
    min_water = 0.22 * s2["w"]
    if s2["w"] - (v1 + v2 + v3) < min_water:
        ratio = (s2["w"] - min_water) / max(1e-6, v1 + v2 + v3)
        v1, v2, v3 = v1 * ratio, v2 * ratio, v3 * ratio
        evap_capped = True

    kw = dict(halite_ksp_scale=inp["halite_ksp_scale"], sylvite_ksp_scale=inp["sylvite_ksp_scale"])
    eq103 = flash_precipitate_stage(s2["w"] - v3, s2["na"], s2["k"], s2["mg"], temp_c=t103, **kw)
    eq102 = flash_precipitate_stage(s2["w"] - v3 - v2, s2["na"], s2["k"], s2["mg"], temp_c=t102, **kw)
    eq101 = flash_precipitate_stage(s2["w"] - v3 - v2 - v1, s2["na"], s2["k"], s2["mg"], temp_c=t101, **kw)

    nacl_ppt_103 = eq103["nacl_solid_kgh"]
    nacl_ppt_102 = max(0.0, eq102["nacl_solid_kgh"] - eq103["nacl_solid_kgh"])
    nacl_ppt_101 = max(0.0, eq101["nacl_solid_kgh"] - eq102["nacl_solid_kgh"])
    nacl_s7 = eq101["nacl_solid_kgh"]
    kcl_coppt = eq101["kcl_solid_kgh"]

    # S-101 : cristaux NaCl lavés (eau de lavage S17 = humidité du gâteau)
    s17 = (nacl_s7 + kcl_coppt) * inp["nacl_wash_pct"] / 100.0
    s8 = {"w": eq101["water_kgh"], "na": eq101["nacl_diss_kgh"], "k": eq101["kcl_diss_kgh"], "mg": eq101["mgcl2_diss_kgh"]}
    s8_tot = sum(s8.values())
    cp8 = _cp_mix(s8["w"], s8["na"], s8["k"], s8["mg"], t101)

    # Flash adiabatique CR-201 / CR-202 -> V4
    t201, t202, t203 = inp["cr201_temp_c"], inp["cr202_temp_c"], inp["cr203_temp_c"]
    kf = CALIBRATION["k_flash"]
    f201 = kf * s8_tot * cp8 * (t101 - t201) / latent_heat_kj_kg(t201)
    f202 = kf * (s8_tot - f201) * cp8 * (t201 - t202) / latent_heat_kj_kg(t202)
    v4 = f201 + f202
    t_v4 = saturation_temp_water_c(inp["v4_pressure_kpa"])
    hx101_avail_kw = v4 * latent_heat_kj_kg(t_v4) / 3600.0
    cond_ret = v4 * inp["cond_return_pct"] / 100.0
    share = inp["cond_return_cr201_share_pct"] / 100.0
    s9 = inp["s9_makeup_water_kgh"]

    w201 = max(50.0, s8["w"] + s9 - f201 + cond_ret * share)
    eq201 = flash_precipitate_stage(w201, s8["na"], s8["k"], s8["mg"], temp_c=t201,
                                    precipitate_nacl=False, **kw)
    w202 = max(50.0, w201 - f202 + cond_ret * (1.0 - share))
    eq202 = flash_precipitate_stage(w202, s8["na"], eq201["kcl_diss_kgh"], s8["mg"], temp_c=t202,
                                    precipitate_nacl=False, **kw)
    eq203 = flash_precipitate_stage(w202, s8["na"], eq202["kcl_diss_kgh"], s8["mg"], temp_c=t203,
                                    precipitate_nacl=False, **kw)
    k201, k202, k203 = eq201["kcl_solid_kgh"], eq202["kcl_solid_kgh"], eq203["kcl_solid_kgh"]
    kcl_solid = k201 + k202 + k203

    # S-201 + D-201
    mfrac = inp["centrifuge_moisture_pct"] / 100.0
    s13_water = kcl_solid * mfrac / (1.0 - mfrac)
    s18 = s13_water  # lavage par déplacement : l'eau de lavage remplace la liqueur-mère du gâteau
    rfrac = inp["dryer_residual_moisture_pct"] / 100.0
    s19_water = kcl_solid * rfrac / (1.0 - rfrac) if rfrac < 1 else 0.0
    dryer_evap = max(0.0, s13_water - s19_water)

    s14 = {"w": eq203["water_kgh"], "na": eq203["nacl_diss_kgh"], "k": eq203["kcl_diss_kgh"], "mg": eq203["mgcl2_diss_kgh"]}
    alpha = inp["purge_fraction_pct"] / 100.0
    calc_rec = {c: s14[c] * (1.0 - alpha) for c in s14}

    return {
        "s1": s1, "s2": s2, "s2_tot": s2_tot, "s2_temp": s2_temp, "s3_temp": s3_temp, "cp2": cp2,
        "hx101_duty_kw": hx101_duty_kw, "hx101_avail_kw": hx101_avail_kw, "t_v4": t_v4,
        "q_boiler_kw": q_boiler_kw, "v1": v1, "v2": v2, "v3": v3, "evap_capped": evap_capped,
        "eq103": eq103, "eq102": eq102, "eq101": eq101,
        "nacl_ppt_103": nacl_ppt_103, "nacl_ppt_102": nacl_ppt_102, "nacl_ppt_101": nacl_ppt_101,
        "nacl_s7": nacl_s7, "kcl_coppt": kcl_coppt, "s17": s17,
        "s8": s8, "s8_tot": s8_tot, "f201": f201, "f202": f202, "v4": v4, "cond_ret": cond_ret, "s9": s9,
        "w201": w201, "w202": w202, "eq201": eq201, "eq202": eq202, "eq203": eq203,
        "k201": k201, "k202": k202, "k203": k203, "kcl_solid": kcl_solid,
        "s13_water": s13_water, "s18": s18, "s19_water": s19_water, "dryer_evap": dryer_evap,
        "s14": s14, "alpha": alpha, "calc_rec": calc_rec,
    }


def _solve_linear(a: List[List[float]], b: List[float]) -> Optional[List[float]]:
    """Élimination de Gauss avec pivot partiel (système n x n)."""
    n = len(b)
    m = [list(a[i]) + [b[i]] for i in range(n)]
    for col in range(n):
        piv = max(range(col, n), key=lambda rr: abs(m[rr][col]))
        if abs(m[piv][col]) < 1e-12:
            return None
        m[col], m[piv] = m[piv], m[col]
        for rr in range(col + 1, n):
            f = m[rr][col] / m[col][col]
            for cc in range(col, n + 1):
                m[rr][cc] -= f * m[col][cc]
    xs = [0.0] * n
    for i in range(n - 1, -1, -1):
        xs[i] = (m[i][n] - sum(m[i][j] * xs[j] for j in range(i + 1, n))) / m[i][i]
    return xs


def solve_flowsheet(
    raw_inputs: Optional[Dict[str, Any]] = None,
    run_phreeqc: bool = False,
) -> Dict[str, Any]:
    """Résout le flowsheet complet par approche séquentielle modulaire + boucle S16."""
    inp = sanitize_inputs(raw_inputs)
    logs: List[str] = []
    history: List[Dict[str, Any]] = []

    logs.append(f"[DWSIM Solver] Démarrage résolution · Modèle: {inp['thermo_model']}")
    logs.append(
        f"[Feed S1] Débit={inp['s1_mass_flow_kgh']:.1f} kg/h · T={inp['s1_temp_c']:.1f}°C · P={inp['s1_pressure_bar']:.3f} bar · "
        f"NaCl={inp['s1_w_nacl']*100:.2f}% · KCl={inp['s1_w_kcl']*100:.2f}% · MgCl2={inp['s1_w_mgcl2']*100:.2f}%"
    )
    logs.append(
        f"[Calage PFD] η1={CALIBRATION['eta1']:.3f} · η2={CALIBRATION['eta2']:.3f} · η3={CALIBRATION['eta3']:.3f} · "
        f"k_flash={CALIBRATION['k_flash']:.3f} (calés sur V1/V2/V3/V4 du PFD nominal)"
    )

    # Estimation initiale S16 (saisie PFD : 5 228 kg/h ; w = 0,7029 / 0,1158 / 0,0814 / 0,1000)
    # L'estimation PFD (5 228 kg/h pour S1 = 10 t/h) est mise à l'échelle du débit S1 réel
    scale_feed = inp["s1_mass_flow_kgh"] / NOMINAL_INPUTS["s1_mass_flow_kgh"]
    g = inp["s16_guess_flow_kgh"] * scale_feed
    rec = {
        "na": g * inp["s16_guess_w_nacl"],
        "k": g * inp["s16_guess_w_kcl"],
        "mg": g * inp["s16_guess_w_mgcl2"],
    }
    rec["w"] = max(0.0, g - rec["na"] - rec["k"] - rec["mg"])
    logs.append(f"[Tear S16] Estimation initiale = {g:.1f} kg/h (× S1/10 000 = {scale_feed:.2f}) (eau {rec['w']:.1f} · NaCl {rec['na']:.1f} · KCl {rec['k']:.1f} · MgCl2 {rec['mg']:.1f})")

    keys = ("w", "na", "k", "mg")
    converged = False
    max_iter, tol = 60, 1e-5
    adj = int(round(inp["boiler_mode"])) == 1
    target = inp["adj_mgcl2_target_pct"]
    r: Dict[str, Any] = {}

    def run_pass(xv: List[float]) -> Dict[str, Any]:
        loc = inp
        if adj:
            loc = dict(inp)
            loc["boiler_power_mw"] = xv[4]
        return _flowsheet_pass(loc, dict(zip(keys, xv[:4])))

    def resid(xv: List[float], res: Dict[str, Any]) -> List[float]:
        f = [res["calc_rec"][c] - xv[i] for i, c in enumerate(keys)]
        if adj:
            s14t = max(1.0, sum(res["s14"].values()))
            f.append((100.0 * res["s14"]["mg"] / s14t - target) * 50.0)  # pondération ~kg/h
        return f

    # Newton-Raphson sur le courant coupé S16 (+ puissance chaudière en mode ADJ), Jacobien numérique.
    # La boucle eau-mère a un gain proche de 1 : la substitution directe dérive alors que Newton
    # converge en quelques itérations vers l'état stationnaire le plus proche de l'estimation initiale.
    x = [rec[c] for c in keys] + ([inp["boiler_power_mw"] * scale_feed] if adj else [])
    n = len(x)
    for it in range(1, max_iter + 1):
        r = run_pass(x)
        fx = resid(x, r)
        err = sum(abs(v) for v in fx) / max(1.0, sum(x[:4]))
        s14_tot = sum(r["s14"].values())
        history.append({
            "iter": it,
            "error": round(err, 9),
            "s16_flow_kgh": round(sum(r["calc_rec"].values()), 2),
            "kcl_s19_kgh": round(r["kcl_solid"], 2),
            "mgcl2_s14_pct": round(100.0 * r["s14"]["mg"] / max(1.0, s14_tot), 3),
        })
        if err < tol:
            converged = True
            break
        jac = [[0.0] * n for _ in range(n)]
        for j in range(n):
            h = 1e-4 * max(10.0, x[j]) if j < 4 else 1e-4 * max(0.5, x[j])
            xp = list(x)
            xp[j] += h
            fp = resid(xp, run_pass(xp))
            for i in range(n):
                jac[i][j] = (fp[i] - fx[i]) / h
        dx = _solve_linear(jac, [-v for v in fx])
        if dx is None:
            dx = fx[:4] + ([0.0] if adj else [])
        scale = 1.0
        for i in range(n):
            lim = 0.35 * max(200.0, x[i]) if i < 4 else 0.25 * max(0.5, x[i])
            if abs(dx[i]) > lim:
                scale = min(scale, lim / abs(dx[i]))
        x = [max(0.0, x[i] + scale * dx[i]) for i in range(n)]
        if adj:
            x[4] = _clamp(x[4], 0.2, 15.0)
    if adj:
        inp["boiler_power_mw"] = round(x[4], 4)
        logs.append(f"[ADJ-MG] Puissance chaudière ajustée à {x[4]:.3f} MW pour MgCl2 S14 = {target:.2f} %")
    rec = dict(r["calc_rec"]) if converged else dict(zip(keys, x[:4]))
    r = _flowsheet_pass(inp, rec)

    logs.append(
        f"[Recycle S16 · Newton-Raphson] {'Convergé' if converged else 'NON convergé (max itérations)'} en {len(history)} itérations "
        f"(résidu={history[-1]['error']:.2e}, S16={sum(rec.values()):.1f} kg/h)"
    )

    # ------------------------------------------------------------------
    # Post-traitement
    # ------------------------------------------------------------------
    s1, s2, s8, s14 = r["s1"], r["s2"], r["s8"], r["s14"]
    f1 = inp["s1_mass_flow_kgh"]
    v1, v2, v3, v4 = r["v1"], r["v2"], r["v3"], r["v4"]
    q_boiler_kw = r["q_boiler_kw"]
    t_steam = saturation_temp_water_c(inp["boiler_steam_pressure_bar"] * 100.0)
    s20_steam_kgh = q_boiler_kw * 3600.0 / latent_heat_kj_kg(t_steam)
    alpha = r["alpha"]
    kcl_solid = r["kcl_solid"]
    s19_total = kcl_solid + r["s19_water"]
    s14_tot = sum(s14.values())

    # Utilités
    t_v3 = saturation_temp_water_c(inp["ev103_pressure_kpa"])
    c101_duty_kw = v3 * latent_heat_kj_kg(t_v3) / 3600.0
    cw_c101_kgh = c101_duty_kw * 3600.0 / (4.184 * (inp["c101_cw_out_c"] - inp["c101_cw_in_c"]))
    s11_tot = r["w202"] + s8["na"] + r["eq202"]["kcl_diss_kgh"] + s8["mg"]
    cp11 = _cp_mix(r["w202"], s8["na"], r["eq202"]["kcl_diss_kgh"], s8["mg"], inp["cr202_temp_c"])
    cr203_duty_kw = (s11_tot + r["k201"] + r["k202"]) / 3600.0 * cp11 * (inp["cr202_temp_c"] - inp["cr203_temp_c"]) \
        + r["k203"] / 3600.0 * 231.0
    cw_cr203_kgh = cr203_duty_kw * 3600.0 / (4.184 * (inp["cr203_cw_out_c"] - inp["cr203_cw_in_c"]))
    dryer_duty_kw = (r["dryer_evap"] * 2380.0 + kcl_solid * 0.69 * (inp["dryer_outlet_temp_c"] - inp["cr203_temp_c"])
                     + r["s19_water"] * 4.18 * (inp["dryer_outlet_temp_c"] - inp["cr203_temp_c"])) / 3600.0
    air_dryer_kgh = dryer_duty_kw * 3600.0 / (1.01 * (inp["dryer_air_in_temp_c"] - inp["dryer_air_out_temp_c"]))

    # Pompes
    eta = inp["pump_efficiency_pct"] / 100.0
    p_out = inp["pump_outlet_bar"] * 100.0

    def pump_kw(m_kgh: float, rho: float, dp_kpa: float) -> float:
        return (m_kgh / 3600.0 / rho) * max(0.0, dp_kpa) / eta

    rho1 = brine_properties(inp["s1_temp_c"], inp["s1_w_nacl"], inp["s1_w_kcl"], inp["s1_w_mgcl2"])["density_kg_m3"]
    m4 = s2["w"] - v3 + s2["na"] + s2["k"] + s2["mg"]
    m5 = m4 - v2
    pumps = {
        "P-100": {"name": "Pompe d'alimentation S1", "flow": f1, "rho": rho1, "dp": p_out - inp["s1_pressure_bar"] * 100.0},
        "P-101": {"name": "Transfert EV-103 → EV-102", "flow": m4, "rho": 1215.0, "dp": inp["ev102_pressure_kpa"] - inp["ev103_pressure_kpa"] + 60.0},
        "P-102": {"name": "Transfert EV-102 → EV-101", "flow": m5, "rho": 1230.0, "dp": inp["ev101_pressure_kpa"] - inp["ev102_pressure_kpa"] + 60.0},
        "P-103": {"name": "Boues NaCl → S-101", "flow": r["s8_tot"] + r["nacl_s7"], "rho": 1320.0, "dp": max(60.0, 160.0 - inp["ev101_pressure_kpa"])},
        "P-201": {"name": "Transfert CR-202 → CR-203", "flow": s11_tot, "rho": 1240.0, "dp": inp["cr203_pressure_kpa"] - inp["cr202_pressure_kpa"] + 50.0},
        "P-202": {"name": "Boues KCl → S-201", "flow": s14_tot + kcl_solid, "rho": 1260.0, "dp": p_out - inp["cr203_pressure_kpa"]},
        "P-203": {"name": "Recyclage S16 → MIX-101", "flow": sum(rec.values()), "rho": 1240.0, "dp": p_out - 101.325},
    }
    for p in pumps.values():
        p["kw"] = pump_kw(p["flow"], p["rho"], p["dp"])
    total_pump_kw = sum(p["kw"] for p in pumps.values())
    vp101_kw = 18.5 * (v3 / max(1.0, PFD_DESIGN["v3_kgh"])) ** 0.5
    vp201_kw = 7.2 * (v4 / max(1.0, PFD_DESIGN["v4_kgh"])) ** 0.5

    # Courants
    p2 = p_out
    st: Dict[str, Dict[str, Any]] = {}
    st["S1"] = _make_stream("S1", "Saumure multisaline fraîche", "Material", inp["s1_temp_c"], inp["s1_pressure_bar"] * 100.0, s1["w"], s1["na"], s1["k"], s1["mg"])
    st["S2"] = _make_stream("S2", "Mélange alimentation + recyclage", "Material", r["s2_temp"], p2, s2["w"], s2["na"], s2["k"], s2["mg"])
    st["S3"] = _make_stream("S3", "Saumure préchauffée (sortie HX-101)", "Material", r["s3_temp"], p2 - 10.0, s2["w"], s2["na"], s2["k"], s2["mg"])
    e3, e2, e1 = r["eq103"], r["eq102"], r["eq101"]
    st["S4"] = _make_stream("S4", "Saumure concentrée sortie EV-103", "Material", inp["ev103_temp_c"], inp["ev103_pressure_kpa"], e3["water_kgh"], e3["nacl_diss_kgh"], e3["kcl_diss_kgh"], e3["mgcl2_diss_kgh"], nacl_sol_kgh=e3["nacl_solid_kgh"], kcl_sol_kgh=e3["kcl_solid_kgh"])
    st["S5"] = _make_stream("S5", "Bouillie sortie EV-102", "Material", inp["ev102_temp_c"], inp["ev102_pressure_kpa"], e2["water_kgh"], e2["nacl_diss_kgh"], e2["kcl_diss_kgh"], e2["mgcl2_diss_kgh"], nacl_sol_kgh=e2["nacl_solid_kgh"], kcl_sol_kgh=e2["kcl_solid_kgh"])
    st["S6"] = _make_stream("S6", "Bouillie NaCl sortie EV-101", "Material", inp["ev101_temp_c"], inp["ev101_pressure_kpa"], e1["water_kgh"], e1["nacl_diss_kgh"], e1["kcl_diss_kgh"], e1["mgcl2_diss_kgh"], nacl_sol_kgh=r["nacl_s7"], kcl_sol_kgh=r["kcl_coppt"])
    st["S7"] = _make_stream("S7", "NaCl solide humide (produit halite)", "Solid", inp["ev101_temp_c"], 101.325, water_kgh=r["s17"], nacl_sol_kgh=r["nacl_s7"], kcl_sol_kgh=r["kcl_coppt"])
    st["S8"] = _make_stream("S8", "Liqueur chaude riche en KCl", "Material", inp["ev101_temp_c"], 101.325, s8["w"], s8["na"], s8["k"], s8["mg"])
    st["S9"] = _make_stream("S9", "Eau d'appoint CR-201", "Material", inp["s9_temp_c"], 101.325, water_kgh=r["s9"])
    st["S10"] = _make_stream("S10", "Bouillie KCl sortie CR-201", "Material", inp["cr201_temp_c"], inp["cr201_pressure_kpa"], r["w201"], s8["na"], r["eq201"]["kcl_diss_kgh"], s8["mg"], kcl_sol_kgh=r["k201"])
    st["S11"] = _make_stream("S11", "Bouillie KCl sortie CR-202", "Material", inp["cr202_temp_c"], inp["cr202_pressure_kpa"], r["w202"], s8["na"], r["eq202"]["kcl_diss_kgh"], s8["mg"], kcl_sol_kgh=r["k201"] + r["k202"])
    st["S12"] = _make_stream("S12", "Bouillie KCl sortie CR-203", "Material", inp["cr203_temp_c"], p2, s14["w"], s14["na"], s14["k"], s14["mg"], kcl_sol_kgh=kcl_solid)
    st["S13"] = _make_stream("S13", "Gâteau KCl humide vers D-201", "Solid", inp["cr203_temp_c"], 101.325, water_kgh=r["s13_water"], kcl_sol_kgh=kcl_solid)
    st["S14"] = _make_stream("S14", "Eau-mère (liquide seul)", "Material", inp["cr203_temp_c"], 101.325, s14["w"], s14["na"], s14["k"], s14["mg"])
    st["S15"] = _make_stream("S15", "Purge MgCl2 (sortie SPL-101)", "Material", inp["cr203_temp_c"], 101.325, s14["w"] * alpha, s14["na"] * alpha, s14["k"] * alpha, s14["mg"] * alpha)
    st["S16"] = _make_stream("S16", "Recyclage eau-mère vers MIX-101", "Material", inp["cr203_temp_c"], p2, rec["w"], rec["na"], rec["k"], rec["mg"])
    st["S17"] = _make_stream("S17", "Eau de lavage S-101", "Material", 25.0, 101.325, water_kgh=r["s17"])
    st["S18"] = _make_stream("S18", "Eau de lavage S-201", "Material", 25.0, 101.325, water_kgh=r["s18"])
    st["S19"] = _make_stream("S19", "KCl produit sec (Sylvite finale)", "Solid", inp["dryer_outlet_temp_c"], 101.325, water_kgh=r["s19_water"], kcl_sol_kgh=kcl_solid)
    st["S20"] = _make_stream("S20", f"Vapeur de chaudière (sat. {inp['boiler_steam_pressure_bar']:.1f} bar)", "Vapor", t_steam, inp["boiler_steam_pressure_bar"] * 100.0, vapor_kgh=s20_steam_kgh, duty_kw=q_boiler_kw)
    st["V1"] = _make_stream("V1", "Vapeur d'EV-101 vers EV-102", "Vapor", inp["ev101_temp_c"], inp["ev101_pressure_kpa"], vapor_kgh=v1)
    st["V2"] = _make_stream("V2", "Vapeur d'EV-102 vers EV-103", "Vapor", inp["ev102_temp_c"], inp["ev102_pressure_kpa"], vapor_kgh=v2)
    st["V3"] = _make_stream("V3", "Vapeur d'EV-103 vers Condenseur C-101", "Vapor", inp["ev103_temp_c"], inp["ev103_pressure_kpa"], vapor_kgh=v3)
    st["V4"] = _make_stream("V4", "Vapeurs flashées CR-201 + CR-202 → HX-101", "Vapor", r["t_v4"], inp["v4_pressure_kpa"], vapor_kgh=v4, duty_kw=r["hx101_duty_kw"])

    bpe = {
        "EV-103": boiling_point_elevation_c(e3["nacl_diss_kgh"] / max(1, e3["water_kgh"] + e3["nacl_diss_kgh"] + e3["kcl_diss_kgh"] + e3["mgcl2_diss_kgh"]),
                                            e3["kcl_diss_kgh"] / max(1, e3["water_kgh"] + e3["nacl_diss_kgh"] + e3["kcl_diss_kgh"] + e3["mgcl2_diss_kgh"]),
                                            e3["mgcl2_diss_kgh"] / max(1, e3["water_kgh"] + e3["nacl_diss_kgh"] + e3["kcl_diss_kgh"] + e3["mgcl2_diss_kgh"]), inp["ev103_temp_c"]),
    }
    for tag, e, t in (("EV-102", e2, inp["ev102_temp_c"]), ("EV-101", e1, inp["ev101_temp_c"])):
        tot = max(1.0, e["water_kgh"] + e["nacl_diss_kgh"] + e["kcl_diss_kgh"] + e["mgcl2_diss_kgh"])
        bpe[tag] = boiling_point_elevation_c(e["nacl_diss_kgh"] / tot, e["kcl_diss_kgh"] / tot, e["mgcl2_diss_kgh"] / tot, t)

    unit_ops: Dict[str, Dict[str, Any]] = {
        "P-100": {"tag": "P-100", "type": "Centrifugal Pump", "name": "Pompe d'alimentation", "p_out_bar": inp["pump_outlet_bar"], "eta_pct": inp["pump_efficiency_pct"], "duty_kw": round(pumps["P-100"]["kw"], 2), "flow_kgh": round(f1, 1)},
        "MIX-101": {"tag": "MIX-101", "type": "Stream Mixer", "name": "Mélangeur S1 + S16", "t_out_c": round(r["s2_temp"], 2), "flow_out_kgh": round(r["s2_tot"], 1)},
        "HX-101": {"tag": "HX-101", "type": "Heat Exchanger", "name": "Préchauffeur saumure (chauffé par V4)", "t_in_c": round(r["s2_temp"], 2), "t_out_c": inp["hx101_outlet_temp_c"], "duty_kw": round(r["hx101_duty_kw"], 2), "v4_available_kw": round(r["hx101_avail_kw"], 2)},
        "V-101": {"tag": "V-101", "type": "Adiabatic Valve", "name": "Vanne détente EV-103", "p_out_kpa": inp["ev103_pressure_kpa"]},
        "EV-103": {"tag": "EV-103", "type": "Evaporator", "name": "Évaporateur 3e effet", "temp_c": inp["ev103_temp_c"], "pressure_kpa": inp["ev103_pressure_kpa"], "evap_kgh": round(v3, 1), "nacl_ppt_kgh": round(r["nacl_ppt_103"], 1), "bpe_c": round(bpe["EV-103"], 2)},
        "EV-102": {"tag": "EV-102", "type": "Evaporator", "name": "Évaporateur 2e effet", "temp_c": inp["ev102_temp_c"], "pressure_kpa": inp["ev102_pressure_kpa"], "evap_kgh": round(v2, 1), "nacl_ppt_kgh": round(r["nacl_ppt_102"], 1), "bpe_c": round(bpe["EV-102"], 2)},
        "EV-101": {"tag": "EV-101", "type": "Evaporator", "name": "Évaporateur 1er effet", "temp_c": inp["ev101_temp_c"], "pressure_kpa": inp["ev101_pressure_kpa"], "evap_kgh": round(v1, 1), "nacl_ppt_kgh": round(r["nacl_ppt_101"], 1), "bpe_c": round(bpe["EV-101"], 2), "boiler_mw": inp["boiler_power_mw"]},
        "C-101": {"tag": "C-101", "type": "Condenser", "name": "Condenseur vapeur V3", "duty_kw": round(c101_duty_kw, 2), "cooling_water_kgh": round(cw_c101_kgh, 1)},
        "VP-101": {"tag": "VP-101", "type": "Vacuum Pump", "name": "Pompe à vide C-101", "pressure_kpa": inp["ev103_pressure_kpa"], "duty_kw": round(vp101_kw, 2)},
        "VP-201": {"tag": "VP-201", "type": "Vacuum Pump", "name": "Pompe à vide HX-101 / V4", "pressure_kpa": inp["v4_pressure_kpa"], "duty_kw": round(vp201_kw, 2)},
        "S-101": {"tag": "S-101", "type": "Centrifuge", "name": "Centrifugeuse NaCl", "nacl_solid_kgh": round(r["nacl_s7"], 1), "wash_s17_kgh": round(r["s17"], 1), "purity_pct": round(100.0 * r["nacl_s7"] / max(1.0, r["nacl_s7"] + r["kcl_coppt"]), 2)},
        "V-102": {"tag": "V-102", "type": "Adiabatic Valve", "name": "Vanne détente CR-201", "p_out_kpa": inp["cr201_pressure_kpa"]},
        "CR-201": {"tag": "CR-201", "type": "Crystallizer", "name": "Cristalliseur 1 (Flash)", "temp_c": inp["cr201_temp_c"], "pressure_kpa": inp["cr201_pressure_kpa"], "kcl_ppt_kgh": round(r["k201"], 1), "flash_kgh": round(r["f201"], 1)},
        "V-201": {"tag": "V-201", "type": "Adiabatic Valve", "name": "Vanne détente CR-202", "p_out_kpa": inp["cr202_pressure_kpa"]},
        "CR-202": {"tag": "CR-202", "type": "Crystallizer", "name": "Cristalliseur 2 (Flash)", "temp_c": inp["cr202_temp_c"], "pressure_kpa": inp["cr202_pressure_kpa"], "kcl_ppt_kgh": round(r["k202"], 1), "flash_kgh": round(r["f202"], 1)},
        "CR-203": {"tag": "CR-203", "type": "Crystallizer", "name": "Cristalliseur 3 (Refroid.)", "temp_c": inp["cr203_temp_c"], "pressure_kpa": inp["cr203_pressure_kpa"], "kcl_ppt_kgh": round(r["k203"], 1), "duty_kw": round(cr203_duty_kw, 2), "cooling_water_kgh": round(cw_cr203_kgh, 1)},
        "S-201": {"tag": "S-201", "type": "Centrifuge", "name": "Centrifugeuse KCl", "cake_kgh": round(kcl_solid + r["s13_water"], 1), "moisture_pct": inp["centrifuge_moisture_pct"], "wash_s18_kgh": round(r["s18"], 1)},
        "D-201": {"tag": "D-201", "type": "Rotary Dryer", "name": "Sécheur rotatif KCl", "kcl_dry_kgh": round(s19_total, 1), "evap_kgh": round(r["dryer_evap"], 2), "duty_kw": round(dryer_duty_kw, 2), "air_kgh": round(air_dryer_kgh, 1)},
        "SPL-101": {"tag": "SPL-101", "type": "Stream Splitter", "name": "Diviseur / Purge MgCl2", "purge_pct": inp["purge_fraction_pct"], "purge_kgh": round(st["S15"]["mass_flow_kgh"], 1), "recycle_kgh": round(st["S16"]["mass_flow_kgh"], 1)},
    }
    for tag, p in pumps.items():
        unit_ops.setdefault(tag, {"tag": tag, "type": "Centrifugal Pump", "name": p["name"], "p_out_bar": round(inp["pump_outlet_bar"], 2)})
        unit_ops[tag]["duty_kw"] = round(p["kw"], 3)
        unit_ops[tag]["flow_kgh"] = round(p["flow"], 1)
        unit_ops[tag]["dp_kpa"] = round(p["dp"], 1)

    # KPIs
    total_evap = v1 + v2 + v3
    kcl_yield = 100.0 * kcl_solid / max(1.0, s1["k"])
    nacl_yield = 100.0 * r["nacl_s7"] / max(1.0, s1["na"])
    mg_pct = 100.0 * s14["mg"] / max(1.0, s14_tot)
    steam_econ = total_evap / max(1.0, s20_steam_kgh)
    spec_energy = (q_boiler_kw + dryer_duty_kw + total_pump_kw + vp101_kw + vp201_kw) / max(1.0, kcl_solid)

    mass_in = f1 + r["s9"] + r["s17"] + r["s18"]
    mass_out = (total_evap + (v4 - r["cond_ret"]) + st["S7"]["mass_flow_kgh"] + r["dryer_evap"]
                + st["S19"]["mass_flow_kgh"] + st["S15"]["mass_flow_kgh"])
    mb_err = 100.0 * abs(mass_in - mass_out) / max(1.0, mass_in)

    # Alertes
    warnings: List[Dict[str, str]] = []
    if not converged:
        warnings.append({"level": "danger", "title": "Point de fonctionnement infaisable / boucle S16 non convergée",
                         "detail": f"Résidu final {history[-1]['error']:.2e}. Avec la chaudière imposée, l'évaporation ne peut pas équilibrer l'eau entrante "
                                   "(S1 + S9) moins l'eau de purge. Passez en mode « ADJ : chaudière calculée » ou ajustez chaudière / purge. Les résultats affichés ne sont pas fiables."})
    elif not adj and sum(rec.values()) > 1.5 * f1:
        warnings.append({"level": "warning", "title": "État stationnaire à fort recyclage",
                         "detail": f"S16 = {sum(rec.values()):.0f} kg/h (> 1,5 × S1). Le solveur a trouvé la branche « haute » : une partie de la vapeur sert à réchauffer le recyclage. "
                                   "Ce point est instable en pratique : utilisez le mode ADJ (chaudière calculée) ou ramenez la chaudière vers la valeur ADJ."})
    lim = inp["carnallite_limit_mgcl2_pct"]
    if lim < mg_pct <= lim * 1.03:
        warnings.append({"level": "warning", "title": "MgCl2 au seuil carnallite",
                         "detail": f"MgCl2 dans S14 = {mg_pct:.2f}% (seuil {lim:.1f}%) : fonctionnement en limite, comme au PFD. Une légère hausse de la purge SPL-101 donne une marge."})
    elif mg_pct > lim:
        warnings.append({"level": "danger", "title": "Risque de Précipitation de Carnallite (KCl·MgCl2·6H2O)",
                         "detail": f"MgCl2 dans l'eau-mère S14 = {mg_pct:.2f}% (> seuil {inp['carnallite_limit_mgcl2_pct']:.1f}%). Augmentez le taux de purge SPL-101."})
    if r["kcl_coppt"] > 5.0:
        warnings.append({"level": "warning", "title": "Co-précipitation de KCl dans EV-101",
                         "detail": f"{r['kcl_coppt']:.1f} kg/h de KCl co-précipite avec NaCl. Réduisez la puissance chaudière S20."})
    if r["evap_capped"]:
        warnings.append({"level": "warning", "title": "Évaporation limitée (bouillie trop concentrée)",
                         "detail": "La vapeur produite dépasse l'eau évaporable : évaporation plafonnée pour garder une bouillie pompable."})
    if r["hx101_duty_kw"] > r["hx101_avail_kw"] * 1.02:
        warnings.append({"level": "warning", "title": "HX-101 : vapeurs V4 insuffisantes",
                         "detail": f"Besoin {r['hx101_duty_kw']:.0f} kW > chaleur de condensation V4 disponible {r['hx101_avail_kw']:.0f} kW. Appoint vapeur nécessaire ou baisser T sortie S3."})
    if r["eq203"]["si_halite"] > 0.03:
        warnings.append({"level": "warning", "title": "Sursaturation NaCl dans les cristalliseurs",
                         "detail": f"SI halite CR-203 = {r['eq203']['si_halite']:.3f} : risque de contamination du KCl par NaCl."})
    if not warnings:
        warnings.append({"level": "ok", "title": "Régime Nominal Sélectif Conforme",
                         "detail": f"Boucle S16 convergée ({len(history)} itér.). NaCl S7 = {r['nacl_s7']:.0f} kg/h, KCl S19 = {kcl_solid:.0f} kg/h (Rdt {kcl_yield:.1f}%), MgCl2 S14 = {mg_pct:.2f}% ≤ {inp['carnallite_limit_mgcl2_pct']:.1f}%, bilan matière fermé à {mb_err:.3f}%."})

    def _traj(tag: str, label: str, t: float, w: float, na: float, k: float, mg: float) -> Dict[str, Any]:
        ww = max(1.0, w)
        return {"tag": tag, "label": label, "temp_c": round(t, 1), "nacl_g100g": round(100 * na / ww, 2),
                "kcl_g100g": round(100 * k / ww, 2), "mgcl2_g100g": round(100 * mg / ww, 2)}

    trajectory = [
        _traj("S2", "S2 Mélangeur", r["s2_temp"], s2["w"], s2["na"], s2["k"], s2["mg"]),
        _traj("EV-103", "EV-103 (3e effet)", inp["ev103_temp_c"], e3["water_kgh"], e3["nacl_diss_kgh"], e3["kcl_diss_kgh"], s2["mg"]),
        _traj("EV-102", "EV-102 (2e effet)", inp["ev102_temp_c"], e2["water_kgh"], e2["nacl_diss_kgh"], e2["kcl_diss_kgh"], s2["mg"]),
        _traj("EV-101", "EV-101 (1er effet)", inp["ev101_temp_c"], e1["water_kgh"], e1["nacl_diss_kgh"], e1["kcl_diss_kgh"], s2["mg"]),
        _traj("CR-201", "CR-201 (Crist. 1)", inp["cr201_temp_c"], r["w201"], s8["na"], r["eq201"]["kcl_diss_kgh"], s8["mg"]),
        _traj("CR-202", "CR-202 (Crist. 2)", inp["cr202_temp_c"], r["w202"], s8["na"], r["eq202"]["kcl_diss_kgh"], s8["mg"]),
        _traj("CR-203", "CR-203 (Crist. 3)", inp["cr203_temp_c"], r["w202"], s8["na"], r["eq203"]["kcl_diss_kgh"], s8["mg"]),
    ]

    phreeqc_report: Dict[str, Any] = {
        "available": HAS_PHREEQPYTHON,
        "engine": "PHREEQC (phreeqpython · pitzer.dat)" if HAS_PHREEQPYTHON else "Extended UNIQUAC / Pitzer Calibré",
        "stages": [],
    }
    if run_phreeqc:
        phreeqc_report = evaluate_with_phreeqpython([
            {"tag": "S2", "name": "Alimentation mixte MIX-101", "temp_c": r["s2_temp"], "water_kgh": s2["w"], "nacl_kgh": s2["na"], "kcl_kgh": s2["k"], "mgcl2_kgh": s2["mg"]},
            {"tag": "EV-102", "name": "Évaporateur 2e effet", "temp_c": inp["ev102_temp_c"], "water_kgh": e2["water_kgh"], "nacl_kgh": s2["na"], "kcl_kgh": s2["k"], "mgcl2_kgh": s2["mg"]},
            {"tag": "EV-101", "name": "Évaporateur 1er effet", "temp_c": inp["ev101_temp_c"], "water_kgh": e1["water_kgh"], "nacl_kgh": s2["na"], "kcl_kgh": s2["k"], "mgcl2_kgh": s2["mg"]},
            {"tag": "CR-201", "name": "Cristalliseur 1", "temp_c": inp["cr201_temp_c"], "water_kgh": r["w201"], "nacl_kgh": s8["na"], "kcl_kgh": s8["k"], "mgcl2_kgh": s8["mg"]},
            {"tag": "CR-202", "name": "Cristalliseur 2", "temp_c": inp["cr202_temp_c"], "water_kgh": r["w202"], "nacl_kgh": s8["na"], "kcl_kgh": r["eq201"]["kcl_diss_kgh"], "mgcl2_kgh": s8["mg"]},
            {"tag": "CR-203", "name": "Cristalliseur 3 (S14)", "temp_c": inp["cr203_temp_c"], "water_kgh": r["w202"], "nacl_kgh": s8["na"], "kcl_kgh": r["eq202"]["kcl_diss_kgh"], "mgcl2_kgh": s8["mg"]},
        ])
        logs.append(f"[PHREEQC] {phreeqc_report['message']}")

    # Dimensionnement
    sizing = size_equipment(inp, st, unit_ops, {
        "q_boiler_kw": q_boiler_kw, "t_steam": t_steam, "v1": v1, "v2": v2, "v3": v3, "v4": v4,
        "hx101_duty_kw": r["hx101_duty_kw"], "t_v4": r["t_v4"], "s2_temp": r["s2_temp"],
        "c101_duty_kw": c101_duty_kw, "t_v3": t_v3, "cr203_duty_kw": cr203_duty_kw,
        "dryer_duty_kw": dryer_duty_kw, "dryer_evap": r["dryer_evap"], "air_dryer_kgh": air_dryer_kgh,
        "kcl_solid": kcl_solid, "pumps": pumps, "eta_pump": eta, "bpe": bpe,
    })

    kpis = {
        "kcl_s19_kgh": round(s19_total, 1),
        "kcl_solid_kgh": round(kcl_solid, 1),
        "kcl_yield_pct": round(kcl_yield, 2),
        "kcl_purity_pct": round(100.0 * kcl_solid / max(1.0, s19_total), 2),
        "nacl_s7_kgh": round(r["nacl_s7"], 1),
        "nacl_yield_pct": round(nacl_yield, 2),
        "nacl_purity_pct": round(100.0 * r["nacl_s7"] / max(1.0, r["nacl_s7"] + r["kcl_coppt"]), 2),
        "purge_s15_kgh": round(st["S15"]["mass_flow_kgh"], 1),
        "recycle_s16_kgh": round(st["S16"]["mass_flow_kgh"], 1),
        "mgcl2_s14_pct": round(mg_pct, 2),
        "total_evap_kgh": round(total_evap, 1),
        "boiler_power_mw": round(inp["boiler_power_mw"], 3),
        "steam_s20_kgh": round(s20_steam_kgh, 1),
        "steam_economy": round(steam_econ, 2),
        "total_pump_kw": round(total_pump_kw, 2),
        "dryer_duty_kw": round(dryer_duty_kw, 2),
        "condenser_duty_kw": round(c101_duty_kw, 2),
        "hx101_duty_kw": round(r["hx101_duty_kw"], 1),
        "cr203_duty_kw": round(cr203_duty_kw, 1),
        "specific_energy_kwh_kg": round(spec_energy, 2),
        "mass_in_kgh": round(mass_in, 1),
        "mass_out_kgh": round(mass_out, 1),
        "mass_balance_err_pct": round(mb_err, 3),
    }

    pfd_compare = []
    for label, key, val in [
        ("Mélange S2 (kg/h)", "s2_kgh", r["s2_tot"]),
        ("Vapeur V1 – EV-101 (kg/h)", "v1_kgh", v1),
        ("Vapeur V2 – EV-102 (kg/h)", "v2_kgh", v2),
        ("Vapeur V3 – EV-103 (kg/h)", "v3_kgh", v3),
        ("Évaporation totale (kg/h)", "total_evap_kgh", total_evap),
        ("NaCl précipité EV-102 (kg/h)", "nacl_ev102_kgh", r["nacl_ppt_102"]),
        ("NaCl précipité EV-101 (kg/h)", "nacl_ev101_kgh", r["nacl_ppt_101"]),
        ("NaCl solide S7 (kg/h)", "nacl_s7_kgh", r["nacl_s7"]),
        ("Vapeurs flashées V4 (kg/h)", "v4_kgh", v4),
        ("KCl CR-201 (kg/h)", "kcl_cr201_kgh", r["k201"]),
        ("KCl CR-202 (kg/h)", "kcl_cr202_kgh", r["k202"]),
        ("KCl CR-203 (kg/h)", "kcl_cr203_kgh", r["k203"]),
        ("KCl produit S19 (kg/h)", "kcl_s19_kgh", kcl_solid),
        ("Rendement KCl (%)", "kcl_yield_pct", kcl_yield),
        ("Purge S15 (kg/h)", "purge_s15_kgh", st["S15"]["mass_flow_kgh"]),
        ("Recyclage S16 (kg/h)", "recycle_s16_kgh", st["S16"]["mass_flow_kgh"]),
        ("MgCl2 dans S14 (%)", "mgcl2_s14_pct", mg_pct),
    ]:
        ref = PFD_DESIGN[key]
        pfd_compare.append({"label": label, "pfd": ref, "sim": round(val, 2),
                            "dev_pct": round(100.0 * (val - ref) / ref, 2) if ref else 0.0})

    logs.append(
        f"[Résultats] KCl S19={kcl_solid:.1f} kg/h (Rdt {kcl_yield:.1f}%) · NaCl S7={r['nacl_s7']:.1f} kg/h · "
        f"Purge S15={st['S15']['mass_flow_kgh']:.1f} kg/h (MgCl2={mg_pct:.2f}%) · Bilan matière {mb_err:.3f}%"
    )

    return {
        "inputs": inp,
        "converged": converged,
        "iterations": len(history),
        "convergence_history": history,
        "calibration": {k: round(v, 4) for k, v in CALIBRATION.items()},
        "kpis": kpis,
        "pfd_compare": pfd_compare,
        "sizing": sizing,
        "stage_breakdown": {
            "evaporation": [
                {"stage": "EV-103 (3e effet)", "temp_c": inp["ev103_temp_c"], "pressure_kpa": inp["ev103_pressure_kpa"], "vapor_kgh": round(v3, 1), "nacl_ppt_kgh": round(r["nacl_ppt_103"], 1)},
                {"stage": "EV-102 (2e effet)", "temp_c": inp["ev102_temp_c"], "pressure_kpa": inp["ev102_pressure_kpa"], "vapor_kgh": round(v2, 1), "nacl_ppt_kgh": round(r["nacl_ppt_102"], 1)},
                {"stage": "EV-101 (1er effet)", "temp_c": inp["ev101_temp_c"], "pressure_kpa": inp["ev101_pressure_kpa"], "vapor_kgh": round(v1, 1), "nacl_ppt_kgh": round(r["nacl_ppt_101"], 1)},
            ],
            "crystallization": [
                {"stage": "CR-201 (Étage 1)", "temp_c": inp["cr201_temp_c"], "pressure_kpa": inp["cr201_pressure_kpa"], "kcl_ppt_kgh": round(r["k201"], 1), "si_sylvite": round(r["eq201"]["si_sylvite"], 3)},
                {"stage": "CR-202 (Étage 2)", "temp_c": inp["cr202_temp_c"], "pressure_kpa": inp["cr202_pressure_kpa"], "kcl_ppt_kgh": round(r["k202"], 1), "si_sylvite": round(r["eq202"]["si_sylvite"], 3)},
                {"stage": "CR-203 (Étage 3)", "temp_c": inp["cr203_temp_c"], "pressure_kpa": inp["cr203_pressure_kpa"], "kcl_ppt_kgh": round(r["k203"], 1), "si_sylvite": round(r["eq203"]["si_sylvite"], 3)},
            ],
            "energy_kw": [
                {"unit": "Chaudière S20 -> EV-101", "kw": round(q_boiler_kw, 1)},
                {"unit": "Préchauffeur HX-101 (récup.)", "kw": round(r["hx101_duty_kw"], 1)},
                {"unit": "Condenseur C-101", "kw": round(c101_duty_kw, 1)},
                {"unit": "Refroid. CR-203", "kw": round(cr203_duty_kw, 1)},
                {"unit": "Sécheur D-201", "kw": round(dryer_duty_kw, 1)},
                {"unit": "Pompes + vide", "kw": round(total_pump_kw + vp101_kw + vp201_kw, 1)},
            ],
        },
        "streams": st,
        "unit_ops": unit_ops,
        "trajectory": trajectory,
        "warnings": warnings,
        "logs": logs,
        "phreeqc": phreeqc_report,
    }
