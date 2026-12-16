"""Moteur thermodynamique pour le système quaternaire NaCl–KCl–MgCl2–H2O.

Supporte :
1. PHREEQC (via `phreeqpython` + base `pitzer.dat`) lorsque installé dans l'environnement Python.
2. Modèle analytique Pitzer / Extended UNIQUAC calibré (rapide, déterministe, toujours disponible)
   pour les calculs temps réel du dashboard, des courbes de solubilité et du solveur DWSIM.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

try:
    from phreeqpython import PhreeqPython  # type: ignore
    HAS_PHREEQPYTHON = True
except Exception:
    PhreeqPython = None
    HAS_PHREEQPYTHON = False


# Masses molaires (g/mol)
MW = {
    "H2O": 18.01528,
    "NaCl": 58.4428,
    "KCl": 74.5513,
    "MgCl2": 95.2110,
}


def water_vapor_pressure_kpa(temp_c: float) -> float:
    """Pression de vapeur saturante de l'eau pure (kPa) via Antoine étendue."""
    t = max(0.0, min(200.0, float(temp_c)))
    # Antoine (log10 P_mmHg = A - B / (C + T))
    a, b, c = 8.07131, 1730.63, 233.426
    if t >= 100.0:
        a, b, c = 8.14019, 1810.94, 244.485
    p_mmhg = 10.0 ** (a - b / (c + t))
    return p_mmhg * 0.1333223684


def saturation_temp_water_c(pressure_kpa: float) -> float:
    """Température d'ébullition de l'eau pure (°C) à P (kPa) par inversion d'Antoine."""
    p_mmhg = max(1.0, float(pressure_kpa) / 0.1333223684)
    a, b, c = (8.14019, 1810.94, 244.485) if p_mmhg > 760.0 else (8.07131, 1730.63, 233.426)
    return b / (a - math.log10(p_mmhg)) - c


def boiling_point_elevation_c(w_nacl: float, w_kcl: float, w_mgcl2: float, temp_c: float) -> float:
    """Élévation ébullioscopique (BPE, °C) de la saumure multisaline NaCl-KCl-MgCl2."""
    w_water = max(0.25, 1.0 - w_nacl - w_kcl - w_mgcl2)
    # Molalités (mol/kg H2O)
    m_nacl = (w_nacl / MW["NaCl"]) / (w_water / 1000.0)
    m_kcl = (w_kcl / MW["KCl"]) / (w_water / 1000.0)
    m_mgcl2 = (w_mgcl2 / MW["MgCl2"]) / (w_water / 1000.0)
    ionic_strength = m_nacl + m_kcl + 3.0 * m_mgcl2
    # Corrélation empirique BPE pour saumures concentrées
    bpe = 0.52 * (2.0 * m_nacl + 1.85 * m_kcl + 3.4 * m_mgcl2) * (1.0 + 0.035 * ionic_strength) * (1.0 + 0.0025 * (temp_c - 60.0))
    return max(0.0, min(22.0, bpe))


def pure_solubility_g_per_100g_h2o(salt: str, temp_c: float) -> float:
    """Solubilité binaire dans l'eau pure (g sel / 100 g H2O) de 0 à 120 °C."""
    t = max(0.0, min(125.0, float(temp_c)))
    if salt == "NaCl":
        # Données IUPAC/Perry : 35.7 (0°C), 36.0 (25°C), 37.0 (50°C), 38.4 (80°C), 39.2 (100°C)
        return 35.65 + 0.0115 * t + 0.00024 * (t ** 2)
    if salt == "KCl":
        # Données IUPAC/Perry : 28.0 (0°C), 35.5 (25°C), 42.9 (50°C), 50.0 (75°C), 56.3 (100°C)
        return 27.85 + 0.312 * t - 0.00027 * (t ** 2)
    if salt == "MgCl2":
        # Très soluble : ~52.9 (0°C), 54.6 (25°C), 59.0 (50°C), 66.0 (80°C), 73.0 (100°C)
        return 52.8 + 0.045 * t + 0.00157 * (t ** 2)
    return 0.0


def quaternary_solubility_mass_per_water(
    temp_c: float,
    m_nacl_water: float,
    m_kcl_water: float,
    m_mgcl2_water: float,
    halite_ksp_scale: float = 1.0,
    sylvite_ksp_scale: float = 1.0,
) -> Dict[str, float]:
    """Calcule la solubilité à saturation (kg sel / kg H2O) dans le système quaternaire NaCl-KCl-MgCl2-H2O.

    Intègre l'effet d'ion commun Cl- et l'effet Pitzer / relargage du MgCl2 et des co-solutés.
    Calibré sur les points Pitzer/Extended UNIQUAC du procédé G02 (EV-102, EV-101, CR-201, CR-202, CR-203).
    """
    t = max(0.0, min(130.0, float(temp_c)))

    # Solubilités pures en molalité (mol/kg H2O)
    s_nacl_pure = pure_solubility_g_per_100g_h2o("NaCl", t) * 10.0 / MW["NaCl"]
    s_kcl_pure = pure_solubility_g_per_100g_h2o("KCl", t) * 10.0 / MW["KCl"]
    s_mgcl2_pure = pure_solubility_g_per_100g_h2o("MgCl2", t) * 10.0 / MW["MgCl2"]

    # Molalités actuelles (mol/kg H2O)
    mol_na = max(0.0, m_nacl_water * 1000.0 / MW["NaCl"])
    mol_k = max(0.0, m_kcl_water * 1000.0 / MW["KCl"])
    mol_mg = max(0.0, m_mgcl2_water * 1000.0 / MW["MgCl2"])

    # Solubilité maximale de NaCl en présence de K+ et Mg2+
    # Effet ion commun Cl- + interaction Pitzer theta(Na,K), theta(Na,Mg), psi(Na,Mg,Cl)
    cl_other_na = mol_k + 2.0 * mol_mg
    ksp_na_eff = (s_nacl_pure ** 2) * halite_ksp_scale * math.exp(-0.245 * mol_mg - 0.070 * mol_k)
    # m_Na * (m_Na + cl_other_na) = ksp_na_eff
    mol_na_sat = 0.5 * (-cl_other_na + math.sqrt(cl_other_na ** 2 + 4.0 * max(1e-6, ksp_na_eff)))

    # Solubilité maximale de KCl en présence de Na+ et Mg2+
    na_eff = min(mol_na, mol_na_sat)
    cl_other_k = na_eff + 2.0 * mol_mg
    # Forte influence de NaCl et MgCl2 sur KCl (calibrée : à 25°C S14 ~11.6 g/100g, 50°C ~16.9, 75°C ~22.6)
    salting_k = (0.295 * mol_mg + 0.086 * na_eff) * max(0.55, 1.0 - 0.0048 * (t - 25.0))
    ksp_k_eff = (s_kcl_pure ** 2) * sylvite_ksp_scale * math.exp(-salting_k)
    mol_k_sat = 0.5 * (-cl_other_k + math.sqrt(cl_other_k ** 2 + 4.0 * max(1e-6, ksp_k_eff)))

    # Conversion en kg sel / kg H2O
    sat_nacl_per_w = max(0.02, mol_na_sat * MW["NaCl"] / 1000.0)
    sat_kcl_per_w = max(0.02, mol_k_sat * MW["KCl"] / 1000.0)
    sat_mgcl2_per_w = max(0.10, s_mgcl2_pure * MW["MgCl2"] / 1000.0)

    return {
        "nacl_sat_per_w": sat_nacl_per_w,
        "kcl_sat_per_w": sat_kcl_per_w,
        "mgcl2_sat_per_w": sat_mgcl2_per_w,
        "mol_na_sat": mol_na_sat,
        "mol_k_sat": mol_k_sat,
    }


def flash_precipitate_stage(
    water_kgh: float,
    nacl_kgh: float,
    kcl_kgh: float,
    mgcl2_kgh: float,
    temp_c: float,
    precipitate_nacl: bool = True,
    precipitate_kcl: bool = True,
    halite_ksp_scale: float = 1.0,
    sylvite_ksp_scale: float = 1.0,
    approach_efficiency: float = 1.0,
) -> Dict[str, float]:
    """Résout la précipitation solide-liquide à T donnée pour un étage (évaporateur ou cristalliseur)."""
    w = max(1.0, water_kgh)
    r_na = nacl_kgh / w
    r_k = kcl_kgh / w
    r_mg = mgcl2_kgh / w

    # 3 itérations fixes pour coupler NaCl(sat) et KCl(sat)
    nacl_diss = nacl_kgh
    kcl_diss = kcl_kgh
    nacl_solid = 0.0
    kcl_solid = 0.0

    for _ in range(4):
        sat = quaternary_solubility_mass_per_water(
            temp_c=temp_c,
            m_nacl_water=nacl_diss / w,
            m_kcl_water=kcl_diss / w,
            m_mgcl2_water=r_mg,
            halite_ksp_scale=halite_ksp_scale,
            sylvite_ksp_scale=sylvite_ksp_scale,
        )
        if precipitate_nacl and (nacl_kgh / w) > sat["nacl_sat_per_w"]:
            target_nacl = sat["nacl_sat_per_w"] * w
            nacl_solid = max(0.0, (nacl_kgh - target_nacl) * approach_efficiency)
            nacl_diss = nacl_kgh - nacl_solid
        else:
            nacl_solid = 0.0
            nacl_diss = nacl_kgh

        if precipitate_kcl and (kcl_kgh / w) > sat["kcl_sat_per_w"]:
            target_kcl = sat["kcl_sat_per_w"] * w
            kcl_solid = max(0.0, (kcl_kgh - target_kcl) * approach_efficiency)
            kcl_diss = kcl_kgh - kcl_solid
        else:
            kcl_solid = 0.0
            kcl_diss = kcl_kgh

    sat_final = quaternary_solubility_mass_per_water(
        temp_c=temp_c,
        m_nacl_water=nacl_diss / w,
        m_kcl_water=kcl_diss / w,
        m_mgcl2_water=r_mg,
        halite_ksp_scale=halite_ksp_scale,
        sylvite_ksp_scale=sylvite_ksp_scale,
    )

    # Indice de saturation approximatif log10(IAP/Ksp)
    si_halite = math.log10(max(1e-6, (nacl_diss / w) / sat_final["nacl_sat_per_w"]))
    si_sylvite = math.log10(max(1e-6, (kcl_diss / w) / sat_final["kcl_sat_per_w"]))
    # Seuil carnallite si MgCl2 / total > ~10.5% et KCl saturé
    total_liq = w + nacl_diss + kcl_diss + mgcl2_kgh
    w_mgcl2_liq = mgcl2_kgh / max(1.0, total_liq)
    si_carnallite = (w_mgcl2_liq - 0.105) * 6.0 + 0.5 * si_sylvite

    return {
        "water_kgh": w,
        "nacl_diss_kgh": nacl_diss,
        "kcl_diss_kgh": kcl_diss,
        "mgcl2_diss_kgh": mgcl2_kgh,
        "nacl_solid_kgh": nacl_solid,
        "kcl_solid_kgh": kcl_solid,
        "si_halite": si_halite,
        "si_sylvite": si_sylvite,
        "si_carnallite": si_carnallite,
        "w_mgcl2_liq": w_mgcl2_liq,
        "sat_nacl_per_w": sat_final["nacl_sat_per_w"],
        "sat_kcl_per_w": sat_final["kcl_sat_per_w"],
    }


def brine_properties(temp_c: float, w_nacl: float, w_kcl: float, w_mgcl2: float) -> Dict[str, float]:
    """Calcule densité (kg/m3), Cp (kJ/kg·K), viscosité (mPa·s) et enthalpie massique (kJ/kg)."""
    w_salt = max(0.0, min(0.55, w_nacl + w_kcl + w_mgcl2))
    # Densité saumure multisaline
    rho_water = 1000.0 - 0.004 * ((temp_c - 4.0) ** 2)
    rho = rho_water + 720.0 * w_nacl + 650.0 * w_kcl + 860.0 * w_mgcl2
    # Cp saumure (diminue avec la salinité)
    cp = 4.184 * (1.0 - 0.85 * w_nacl - 0.92 * w_kcl - 1.05 * w_mgcl2) + 0.0004 * (temp_c - 25.0)
    cp = max(2.2, min(4.2, cp))
    # Viscosité dynamique approximative (mPa.s)
    mu_w = 0.89 * math.exp(-0.021 * (temp_c - 25.0))
    mu = mu_w * math.exp(1.9 * w_nacl + 0.9 * w_kcl + 4.8 * w_mgcl2)
    # Enthalpie massique relative à 25°C eau pure
    enthalpy_kj_kg = cp * (temp_c - 25.0) - 45.0 * w_salt
    return {
        "density_kg_m3": round(rho, 2),
        "cp_kj_kg_k": round(cp, 4),
        "viscosity_mpa_s": round(mu, 3),
        "enthalpy_kj_kg": round(enthalpy_kj_kg, 2),
    }


def evaluate_with_phreeqpython(
    stages: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Exécute une évaluation réelle via `phreeqpython` + base `pitzer.dat` pour chaque étage clé.

    Retourne le statut d'exécution, les indices de saturation (Halite, Sylvite, Carnallite, Bischofite),
    la force ionique I et l'activité de l'eau a_w calculés par PHREEQC.
    """
    if not HAS_PHREEQPYTHON:
        return {
            "available": False,
            "engine": "Extended UNIQUAC / Pitzer Calibré (phreeqpython non installé)",
            "message": "Le module Python `phreeqpython` n'est pas encore installé dans l'environnement actif. Exécutez `pip install phreeqpython` pour activer PHREEQC pitzer.dat natif.",
            "stages": [],
        }

    try:
        pp = PhreeqPython(database="pitzer.dat")
        results: List[Dict[str, Any]] = []
        for st in stages:
            w_h2o_kgh = max(1.0, float(st["water_kgh"]))
            m_na = (st["nacl_kgh"] * 1000.0 / MW["NaCl"]) / w_h2o_kgh
            m_k = (st["kcl_kgh"] * 1000.0 / MW["KCl"]) / w_h2o_kgh
            m_mg = (st["mgcl2_kgh"] * 1000.0 / MW["MgCl2"]) / w_h2o_kgh
            m_cl = m_na + m_k + 2.0 * m_mg

            sol = pp.add_solution(
                {
                    "temp": float(st["temp_c"]),
                    "units": "mol/kgw",
                    "Na": round(m_na, 5),
                    "K": round(m_k, 5),
                    "Mg": round(m_mg, 5),
                    "Cl": round(m_cl, 5),
                }
            )
            si_halite = sol.si("Halite")
            si_sylvite = sol.si("Sylvite")
            si_carnallite = sol.si("Carnallite")
            si_bischofite = sol.si("Bischofite")
            ionic_strength = sol.I
            pH = sol.pH

            # Équilibre multiphasique avec précipitation autorisée
            sol_eq = sol.copy()
            sol_eq.equalize(["Halite", "Sylvite", "Carnallite"], [0.0, 0.0, 0.0])
            halite_ppt_mol_kgw = max(0.0, m_na - sol_eq.total("Na", units="mol"))
            sylvite_ppt_mol_kgw = max(0.0, m_k - sol_eq.total("K", units="mol"))
            halite_ppt_kgh = halite_ppt_mol_kgw * st["water_kgh"] * MW["NaCl"] / 1000.0
            sylvite_ppt_kgh = sylvite_ppt_mol_kgw * st["water_kgh"] * MW["KCl"] / 1000.0

            results.append(
                {
                    "tag": st["tag"],
                    "name": st["name"],
                    "temp_c": round(float(st["temp_c"]), 2),
                    "ionic_strength_mol_kgw": round(float(ionic_strength), 3),
                    "ph": round(float(pH), 3),
                    "si_halite": round(float(si_halite), 3),
                    "si_sylvite": round(float(si_sylvite), 3),
                    "si_carnallite": round(float(si_carnallite), 3),
                    "si_bischofite": round(float(si_bischofite), 3),
                    "phreeqc_halite_ppt_kgh": round(float(halite_ppt_kgh), 2),
                    "phreeqc_sylvite_ppt_kgh": round(float(sylvite_ppt_kgh), 2),
                }
            )
            sol.forget()
            sol_eq.forget()

        return {
            "available": True,
            "engine": "PHREEQC (phreeqpython · pitzer.dat)",
            "message": "Simulation d'équilibre ionique Pitzer exécutée avec succès via phreeqpython.",
            "stages": results,
        }
    except Exception as exc:
        return {
            "available": False,
            "engine": "Extended UNIQUAC / Pitzer Calibré (fallback erreur PHREEQC)",
            "message": f"Erreur lors de l'exécution PHREEQC : {exc}",
            "stages": [],
        }


def compute_solubility_curves(
    current_trajectory: Optional[List[Dict[str, Any]]] = None,
    mgcl2_wt_pct_param: float = 10.0,
) -> Dict[str, Any]:
    """Génère les données complètes pour la page des courbes de solubilité."""
    temps = list(range(0, 125, 5))

    # 1. Courbes binaires (g sel / 100 g H2O)
    binary = {
        "temps_c": temps,
        "NaCl_pure_g100g": [round(pure_solubility_g_per_100g_h2o("NaCl", t), 2) for t in temps],
        "KCl_pure_g100g": [round(pure_solubility_g_per_100g_h2o("KCl", t), 2) for t in temps],
        "MgCl2_pure_g100g": [round(pure_solubility_g_per_100g_h2o("MgCl2", t), 2) for t in temps],
        # Courbes en présence de saumure mère (ex : MgCl2 = mgcl2_wt_pct_param % + co-saturation NaCl)
        "KCl_in_brine_g100g": [],
        "NaCl_in_brine_g100g": [],
    }
    r_mg = (mgcl2_wt_pct_param / 100.0) / max(0.45, 1.0 - mgcl2_wt_pct_param / 100.0 - 0.25)
    for t in temps:
        sat = quaternary_solubility_mass_per_water(
            temp_c=float(t),
            m_nacl_water=0.20,
            m_kcl_water=0.20,
            m_mgcl2_water=r_mg,
        )
        binary["KCl_in_brine_g100g"].append(round(sat["kcl_sat_per_w"] * 100.0, 2))
        binary["NaCl_in_brine_g100g"].append(round(sat["nacl_sat_per_w"] * 100.0, 2))

    # 2. Isothermes ternaires NaCl - KCl - H2O (g/100g H2O) à 25°C, 50°C, 75°C, 100°C
    isotherms = {}
    for iso_t in [25, 50, 75, 100]:
        pts = []
        # Branche saturée en NaCl (KCl varie de 0 jusqu'au point eutonique co-saturé)
        # Approximation rigoureuse via modèle quaternaire (MgCl2 = 0)
        sat_eut = quaternary_solubility_mass_per_water(float(iso_t), 0.30, 0.30, 0.0)
        k_eut = sat_eut["kcl_sat_per_w"] * 100.0
        na_eut = sat_eut["nacl_sat_per_w"] * 100.0
        na_pure = pure_solubility_g_per_100g_h2o("NaCl", iso_t)
        k_pure = pure_solubility_g_per_100g_h2o("KCl", iso_t)

        # Points le long de la courbe d'équilibre Halite
        for i in range(6):
            frac = i / 5.0
            k_val = frac * k_eut
            sat_b = quaternary_solubility_mass_per_water(float(iso_t), na_pure / 100.0, k_val / 100.0, 0.0)
            pts.append({"nacl_g100g": round(sat_b["nacl_sat_per_w"] * 100.0, 2), "kcl_g100g": round(k_val, 2), "branch": "Halite"})
        # Point eutonique (co-saturation Halite + Sylvite)
        pts.append({"nacl_g100g": round(na_eut, 2), "kcl_g100g": round(k_eut, 2), "branch": "Eutonique"})
        # Branche saturée en Sylvite (NaCl décroît de na_eut vers 0)
        for i in range(1, 6):
            frac = 1.0 - i / 5.0
            na_val = frac * na_eut
            sat_b = quaternary_solubility_mass_per_water(float(iso_t), na_val / 100.0, k_pure / 100.0, 0.0)
            pts.append({"nacl_g100g": round(na_val, 2), "kcl_g100g": round(sat_b["kcl_sat_per_w"] * 100.0, 2), "branch": "Sylvite"})

        isotherms[str(iso_t)] = pts

    # 3. Effet de la teneur en MgCl2 (0 à 25%) sur la solubilité de KCl et NaCl à 25°C et 75°C
    mg_levels = list(range(0, 26, 2))
    mg_effect = {
        "mgcl2_pct": mg_levels,
        "kcl_25c": [],
        "kcl_75c": [],
        "nacl_100c": [],
        "carnallite_zone_start_pct": 10.5,
    }
    for mg_p in mg_levels:
        rm = (mg_p / 100.0) / max(0.45, 1.0 - mg_p / 100.0 - 0.25)
        s25 = quaternary_solubility_mass_per_water(25.0, 0.17, 0.15, rm)
        s75 = quaternary_solubility_mass_per_water(75.0, 0.17, 0.25, rm)
        s100 = quaternary_solubility_mass_per_water(100.0, 0.20, 0.25, rm)
        mg_effect["kcl_25c"].append(round(s25["kcl_sat_per_w"] * 100.0, 2))
        mg_effect["kcl_75c"].append(round(s75["kcl_sat_per_w"] * 100.0, 2))
        mg_effect["nacl_100c"].append(round(s100["nacl_sat_per_w"] * 100.0, 2))

    return {
        "binary": binary,
        "isotherms": isotherms,
        "mg_effect": mg_effect,
        "trajectory": current_trajectory or [],
        "has_phreeqpython": HAS_PHREEQPYTHON,
    }
