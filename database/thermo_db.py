"""Base de données modérée SQLite pour le simulateur de séparation sélective de KCl.

Contient :
1. Les propriétés physico-chimiques et thermodynamiques des composés (H2O, NaCl, KCl, MgCl2, phases solides, Air).
2. Les équilibres chimiques et réactions de dissolution / précipitation (Halite, Sylvite, Carnallite, Bischofite).
3. Les scénarios de simulation (Cas Nominal G02, Saumure riche en KCl, Forte teneur MgCl2, etc.).
4. Le catalogue complet des opérations unitaires DWSIM avec principes, équations et animations 3D.
"""

from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

DB_PATH = Path(__file__).resolve().parent / "process_db.sqlite"

DEFAULT_COMPOUNDS: List[Dict[str, Any]] = [
    {
        "id": "H2O",
        "name": "Water",
        "name_fr": "Eau",
        "formula": "H2O",
        "cas": "7732-18-5",
        "phase": "Liquid/Vapor",
        "molar_mass": 18.01528,
        "tc_k": 647.096,
        "pc_bar": 220.64,
        "omega": 0.344,
        "dhf_kj_mol": -285.83,
        "dgf_kj_mol": -237.13,
        "cp_j_mol_k": 75.33,
        "density_kg_m3": 997.0,
        "antoine_a": 8.07131,
        "antoine_b": 1730.63,
        "antoine_c": 233.426,
        "uniquac_r": 0.92,
        "uniquac_q": 1.40,
        "role": "Solvant principal et vapeur de chauffe/flash",
    },
    {
        "id": "NaCl",
        "name": "Sodium chloride",
        "name_fr": "Chlorure de sodium (Halite)",
        "formula": "NaCl",
        "cas": "7647-14-5",
        "phase": "Aqueous/Solid",
        "molar_mass": 58.4428,
        "tc_k": 3400.0,
        "pc_bar": 350.0,
        "omega": 0.0,
        "dhf_kj_mol": -411.15,
        "dgf_kj_mol": -384.14,
        "cp_j_mol_k": 50.50,
        "density_kg_m3": 2165.0,
        "antoine_a": 0.0,
        "antoine_b": 0.0,
        "antoine_c": 0.0,
        "uniquac_r": 2.15,
        "uniquac_q": 2.02,
        "role": "Sel précipité sélectivement à haute température (EV-102, EV-101) -> S7",
    },
    {
        "id": "KCl",
        "name": "Potassium chloride",
        "name_fr": "Chlorure de potassium (Sylvite)",
        "formula": "KCl",
        "cas": "7447-40-7",
        "phase": "Aqueous/Solid",
        "molar_mass": 74.5513,
        "tc_k": 3200.0,
        "pc_bar": 300.0,
        "omega": 0.0,
        "dhf_kj_mol": -436.47,
        "dgf_kj_mol": -408.54,
        "cp_j_mol_k": 51.30,
        "density_kg_m3": 1984.0,
        "antoine_a": 0.0,
        "antoine_b": 0.0,
        "antoine_c": 0.0,
        "uniquac_r": 2.48,
        "uniquac_q": 2.24,
        "role": "Produit valorisable cristallisé par refroidissement (CR-201..203) -> S19",
    },
    {
        "id": "MgCl2",
        "name": "Magnesium chloride",
        "name_fr": "Chlorure de magnésium",
        "formula": "MgCl2",
        "cas": "7786-30-3",
        "phase": "Aqueous",
        "molar_mass": 95.211,
        "tc_k": 3600.0,
        "pc_bar": 400.0,
        "omega": 0.0,
        "dhf_kj_mol": -641.32,
        "dgf_kj_mol": -591.79,
        "cp_j_mol_k": 71.38,
        "density_kg_m3": 2320.0,
        "antoine_a": 0.0,
        "antoine_b": 0.0,
        "antoine_c": 0.0,
        "uniquac_r": 2.86,
        "uniquac_q": 2.65,
        "role": "Impureté régulée par purge SPL-101 (MgCl2 <= 10 % dans S14 évitant la carnallite)",
    },
    {
        "id": "Carnallite",
        "name": "Carnallite",
        "name_fr": "Carnallite (KCl·MgCl2·6H2O)",
        "formula": "KMgCl3·6H2O",
        "cas": "1318-27-0",
        "phase": "Solid (Double Salt)",
        "molar_mass": 277.85,
        "tc_k": 0.0,
        "pc_bar": 0.0,
        "omega": 0.0,
        "dhf_kj_mol": -2809.6,
        "dgf_kj_mol": -2364.2,
        "cp_j_mol_k": 350.0,
        "density_kg_m3": 1602.0,
        "antoine_a": 0.0,
        "antoine_b": 0.0,
        "antoine_c": 0.0,
        "uniquac_r": 4.20,
        "uniquac_q": 3.80,
        "role": "Sel double indésirable si MgCl2 dépasse ~10-12 % massique",
    },
    {
        "id": "Air",
        "name": "Dry Air",
        "name_fr": "Air de séchage",
        "formula": "N2/O2",
        "cas": "132259-10-0",
        "phase": "Gas",
        "molar_mass": 28.9647,
        "tc_k": 132.5,
        "pc_bar": 37.86,
        "omega": 0.035,
        "dhf_kj_mol": 0.0,
        "dgf_kj_mol": 0.0,
        "cp_j_mol_k": 29.15,
        "density_kg_m3": 1.184,
        "antoine_a": 0.0,
        "antoine_b": 0.0,
        "antoine_c": 0.0,
        "uniquac_r": 1.0,
        "uniquac_q": 1.0,
        "role": "Fluide caloporteur et vecteur d'humidité dans le sécheur rotatif D-201",
    },
]

DEFAULT_REACTIONS: List[Dict[str, Any]] = [
    {
        "id": "RXN-HALITE",
        "name": "Précipitation / Dissolution Halite (NaCl)",
        "equation": "Na+ + Cl- <-> NaCl(s)",
        "type": "Equilibrium (Precipitation)",
        "phase": "Aqueous -> Solid",
        "log_k_25c": 1.582,
        "dh_rxn_kj_mol": 3.88,
        "stoich": {"NaCl": 1.0},
        "active": 1,
        "conversion_factor": 1.0,
        "notes": "Solubilité peu sensible à T (~36 g/100g à 25°C -> ~39 g/100g à 100°C). Précipite par évaporation de l'eau dans EV-102 et EV-101.",
    },
    {
        "id": "RXN-SYLVITE",
        "name": "Cristallisation / Dissolution Sylvite (KCl)",
        "equation": "K+ + Cl- <-> KCl(s)",
        "type": "Equilibrium (Precipitation)",
        "phase": "Aqueous -> Solid",
        "log_k_25c": 0.900,
        "dh_rxn_kj_mol": 17.22,
        "stoich": {"KCl": 1.0},
        "active": 1,
        "conversion_factor": 1.0,
        "notes": "Solubilité fortement croissante avec T (~35 g/100g à 25°C -> ~56 g/100g à 100°C). Cristallise par refroidissement fractionné dans CR-201, CR-202, CR-203.",
    },
    {
        "id": "RXN-CARNALLITE",
        "name": "Formation de Carnallite (Sel Double Limite)",
        "equation": "K+ + Mg2+ + 3 Cl- + 6 H2O <-> KCl·MgCl2·6H2O(s)",
        "type": "Equilibrium (Guardrail)",
        "phase": "Aqueous -> Solid",
        "log_k_25c": 4.330,
        "dh_rxn_kj_mol": -11.40,
        "stoich": {"KCl": 1.0, "MgCl2": 1.0, "H2O": 6.0},
        "active": 1,
        "conversion_factor": 1.0,
        "notes": "Précipitation indésirable si w(MgCl2) dans l'eau-mère S14 dépasse 10-12 %. Contrôlée par la purge SPL-101 (S15).",
    },
    {
        "id": "RXN-BISCHOFITE",
        "name": "Précipitation Bischofite (MgCl2·6H2O)",
        "equation": "Mg2+ + 2 Cl- + 6 H2O <-> MgCl2·6H2O(s)",
        "type": "Equilibrium (Precipitation)",
        "phase": "Aqueous -> Solid",
        "log_k_25c": 4.455,
        "dh_rxn_kj_mol": -16.80,
        "stoich": {"MgCl2": 1.0, "H2O": 6.0},
        "active": 1,
        "conversion_factor": 1.0,
        "notes": "Très soluble (~54,6 g/100g eau à 25°C), reste en phase liquide tout au long du procédé si la purge S15 est suffisante.",
    },
    {
        "id": "RXN-VAP-H2O",
        "name": "Vaporisation de l'Eau (Évaporation & Flash)",
        "equation": "H2O(l) <-> H2O(g)",
        "type": "Phase Equilibrium (VLE)",
        "phase": "Liquid -> Vapor",
        "log_k_25c": -1.500,
        "dh_rxn_kj_mol": 40.66,
        "stoich": {"H2O": 1.0},
        "active": 1,
        "conversion_factor": 1.0,
        "notes": "Équilibre liquide-vapeur tenant compte de l'abaissement ébullioscopique (BPE) dû aux ions Na+, K+, Mg2+, Cl-.",
    },
]

NOMINAL_INPUTS: Dict[str, Any] = {
    # ---- Saumure S1 (PFD G02) ----
    "s1_mass_flow_kgh": 10000.0,
    "s1_temp_c": 25.0,
    "s1_pressure_bar": 1.013,
    "s1_w_nacl": 0.175,
    "s1_w_kcl": 0.060,
    "s1_w_mgcl2": 0.005,
    # ---- Recyclage S16 : estimation initiale (tear stream) ----
    "s16_guess_flow_kgh": 5228.0,
    "s16_guess_w_nacl": 0.1158,
    "s16_guess_w_kcl": 0.0814,
    "s16_guess_w_mgcl2": 0.1000,
    "s16_temp_c": 25.0,
    # ---- Pompes P-100 / P-202 / P-203 ----
    "pump_outlet_bar": 2.0,
    "pump_efficiency_pct": 75.0,
    # ---- Évaporateurs triple effet (EV-103 -> EV-102 -> EV-101) ----
    "ev103_temp_c": 60.0,
    "ev103_pressure_kpa": 14.2,
    "ev102_temp_c": 80.0,
    "ev102_pressure_kpa": 32.8,
    "ev101_temp_c": 100.0,
    "ev101_pressure_kpa": 65.5,
    "boiler_power_mw": 1.93,
    "boiler_steam_pressure_bar": 2.0,
    "boiler_mode": 0.0,              # 0 = puissance imposée (PFD) ; 1 = ADJ : calculée pour MgCl2 S14 = consigne
    "adj_mgcl2_target_pct": 10.0,
    # ---- Préchauffeur HX-101 (chauffé par V4) ----
    "hx101_outlet_temp_c": 47.0,
    "v4_pressure_kpa": 16.0,
    "cond_return_pct": 100.0,
    "cond_return_cr201_share_pct": 55.0,
    # ---- Eau d'appoint & lavages ----
    "s9_makeup_water_kgh": 106.0,
    "s9_temp_c": 25.0,
    "nacl_wash_pct": 4.0,
    # ---- Cristalliseurs 3 étages ----
    "cr201_temp_c": 75.0,
    "cr201_pressure_kpa": 25.3,
    "cr202_temp_c": 50.0,
    "cr202_pressure_kpa": 8.3,
    "cr203_temp_c": 25.0,
    "cr203_pressure_kpa": 101.325,
    # ---- Séparation, purge, séchage ----
    "purge_fraction_pct": 8.73,
    "centrifuge_moisture_pct": 3.5,
    "dryer_outlet_temp_c": 95.0,
    "dryer_residual_moisture_pct": 0.2,
    "dryer_air_in_temp_c": 150.0,
    "dryer_air_out_temp_c": 85.0,
    # ---- Utilités eau de refroidissement ----
    "c101_cw_in_c": 20.0,
    "c101_cw_out_c": 32.0,
    "cr203_cw_in_c": 15.0,
    "cr203_cw_out_c": 22.0,
    # ---- Dimensionnement (hypothèses de conception) ----
    "u_ev101_w_m2k": 2000.0,
    "u_ev102_w_m2k": 1800.0,
    "u_ev103_w_m2k": 1500.0,
    "u_hx101_w_m2k": 1200.0,
    "u_c101_w_m2k": 2500.0,
    "u_cr203_w_m2k": 500.0,
    "evap_ksb_m_s": 0.07,
    "evap_hd_ratio": 3.0,
    "cr_residence_h": 1.5,
    "cr_hd_ratio": 1.5,
    "cr_agitation_kw_m3": 0.30,
    "dryer_residence_min": 20.0,
    "dryer_fill_pct": 12.0,
    "dryer_ld_ratio": 5.0,
    "liquid_velocity_m_s": 1.5,
    "vapor_velocity_m_s": 25.0,
    # ---- Modèle thermodynamique ----
    "thermo_model": "PHREEQC Pitzer + Extended UNIQUAC",
    "halite_ksp_scale": 1.0,
    "sylvite_ksp_scale": 1.0,
    "carnallite_limit_mgcl2_pct": 10.0,
}

# Valeurs de référence lues sur le PFD G02 (cas nominal) — utilisées pour le calage
# du modèle d'évaporation et pour le tableau de comparaison « Simulation vs PFD ».
PFD_DESIGN: Dict[str, float] = {
    "s2_kgh": 15228.0,
    "v1_kgh": 2810.0,
    "v2_kgh": 2423.0,
    "v3_kgh": 2121.0,
    "total_evap_kgh": 7354.0,
    "nacl_ev102_kgh": 748.0,
    "nacl_ev101_kgh": 944.0,
    "nacl_s7_kgh": 1692.0,
    "v4_kgh": 468.0,
    "kcl_cr201_kgh": 115.0,
    "kcl_cr202_kgh": 229.0,
    "kcl_cr203_kgh": 215.0,
    "kcl_s19_kgh": 559.0,
    "kcl_yield_pct": 93.2,
    "purge_s15_kgh": 500.0,
    "recycle_s16_kgh": 5228.0,
    "mgcl2_s14_pct": 10.0,
}

DEFAULT_SCENARIOS: List[Dict[str, Any]] = [
    {
        "id": "nominal_g02",
        "name": "Cas Nominal G02 (Référence PFD)",
        "description": "Configuration nominale du sujet : S1 = 10 t/h (17.5% NaCl, 6% KCl, 0.5% MgCl2), triple effet 60/80/100°C, cristallisation 75/50/25°C, purge 8.73%.",
        "inputs": NOMINAL_INPUTS,
    },
    {
        "id": "rich_kcl",
        "name": "Saumure Riche en KCl (8.5%)",
        "description": "Saumure enrichie en KCl (8.5% KCl, 16% NaCl, 0.5% MgCl2), chaudière en mode ADJ (MgCl2 S14 = 10 %).",
        "inputs": {
            **NOMINAL_INPUTS,
            "s1_w_nacl": 0.160,
            "s1_w_kcl": 0.085,
            "s1_w_mgcl2": 0.005,
            "boiler_power_mw": 2.15,
            "boiler_mode": 1.0,
            "purge_fraction_pct": 9.0,
        },
    },
    {
        "id": "high_mgcl2",
        "name": "Forte Teneur MgCl2 (Risque Carnallite)",
        "description": "Saumure à 1.2% MgCl2, purge 18 %, chaudière en mode ADJ (MgCl2 S14 = 10 %).",
        "inputs": {
            **NOMINAL_INPUTS,
            "s1_w_nacl": 0.168,
            "s1_w_kcl": 0.060,
            "s1_w_mgcl2": 0.012,
            "purge_fraction_pct": 18.0,
            "boiler_mode": 1.0,
        },
    },
    {
        "id": "high_capacity",
        "name": "Capacité Industrielle 15 t/h",
        "description": "Montée en charge de 50 % (S1 = 15 000 kg/h), chaudière en mode ADJ (MgCl2 S14 = 10 %).",
        "inputs": {
            **NOMINAL_INPUTS,
            "s1_mass_flow_kgh": 15000.0,
            "boiler_power_mw": 2.85,
            "s9_makeup_water_kgh": 160.0,
            "boiler_mode": 1.0,
        },
    },
]

UNIT_OPERATIONS_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "evaporator",
        "dwsim_name": "Evaporator / Falling-Film Effect",
        "name_fr": "Évaporateur à Triple Effet (EV-101 / EV-102 / EV-103)",
        "category": "Évaporation & Cristallisation",
        "process_tags": ["EV-101", "EV-102", "EV-103"],
        "anim_type": "evaporator",
        "principle": "Concentrer une solution saline sous pression réduite en vaporisant l'eau par apport thermique de vapeur vive ou de vapeur issue de l'effet précédent (principe multi-effet). La pression décroissante (65.5 -> 32.8 -> 14.2 kPa) abaisse le point d'ébullition et permet de réutiliser la chaleur latente.",
        "equations": [
            "Bilan matière eau : F_in * w_H2O,in = V_evap + L_out * w_H2O,out",
            "Bilan NaCl : F_in * w_NaCl,in = L_out * w_NaCl,out + m_NaCl,cristal",
            "Bilan thermique : Q = U * A * (T_vapeur - T_eb_saumure) = V_evap * dH_vap",
            "Élévation du point d'ébullition (BPE) : T_eb = T_sat(P) + BPE(I, T)",
        ],
        "dwsim_params": ["Pression opératoire (kPa)", "Température de flash / Duty (MW)", "Efficacité thermique (%)", "Modèle BPE / Électrolytes"],
        "role_in_process": "Élimine ~7 354 kg/h d'eau (V1 2 810 + V2 2 423 + V3 2 121) et précipite sélectivement ~1 692 kg/h de NaCl dans EV-102 et EV-101 pendant que KCl reste dissous à chaud.",
    },
    {
        "id": "crystallizer",
        "dwsim_name": "Crystallizer (Adiabatic Flash & Cooling)",
        "name_fr": "Cristalliseur Étagé (CR-201 / CR-202 / CR-203)",
        "category": "Évaporation & Cristallisation",
        "process_tags": ["CR-201", "CR-202", "CR-203"],
        "anim_type": "crystallizer",
        "principle": "Induire une sursaturation contrôlée en KCl par refroidissement progressif (flash adiabatique sous vide dans CR-201 à 75°C et CR-202 à 50°C, puis refroidissement indirect par eau dans CR-203 à 25°C). Comme la solubilité de NaCl varie peu avec T alors que celle de KCl chute fortement, KCl cristallise sélectivement.",
        "equations": [
            "Sursaturation : S = C_KCl / C*_KCl(T, m_NaCl, m_MgCl2) > 1",
            "Rendement cristallisation : m_KCl,s = L_in * (w_KCl,in - w*_KCl(T_out))",
            "Flash adiabatique : L_in * h_in = V_flash * H_v + L_out * h_out + m_s * h_s",
        ],
        "dwsim_params": ["Température cible (°C)", "Pression de vide (kPa)", "Vitesse d'agitation (rpm)", "Distribution granulométrique (CSD)"],
        "role_in_process": "Récupère 559 kg/h de KCl cristallisé pur (115 + 229 + 215 kg/h) en 3 étages successifs.",
    },
    {
        "id": "heat_exchanger",
        "dwsim_name": "Heat Exchanger (Shell & Tube)",
        "name_fr": "Échangeur de Chaleur / Préchauffeur (HX-101)",
        "category": "Échangeurs & Thermique",
        "process_tags": ["HX-101"],
        "anim_type": "heat_exchanger",
        "principle": "Transfert thermique indirect à travers une paroi métallique (tubes/calandre) entre un fluide chaud (vapeurs flashées V4 de CR-201+CR-202) et un fluide froid (saumure S2 de 25 à 47°C).",
        "equations": [
            "Q = m_froid * Cp_froid * (T_f,out - T_f,in) = m_chaud * (H_in - H_out)",
            "Q = U * A * LMTD * F_t",
            "LMTD = (dT1 - dT2) / ln(dT1 / dT2)",
        ],
        "dwsim_params": ["Mode de calcul (Outlet Temp / Area / UA)", "Coeff. global U (W/m²·K)", "Perturbation de pression dP (kPa)", "Configuration co/contre-courant"],
        "role_in_process": "Récupère la chaleur latente des vapeurs V4 (~468 kg/h) pour préchauffer S2 de 25°C à 47°C avant l'évaporateur EV-103.",
    },
    {
        "id": "condenser",
        "dwsim_name": "Condenser / Cooler",
        "name_fr": "Condenseur Barométrique / Surface (C-101)",
        "category": "Échangeurs & Thermique",
        "process_tags": ["C-101"],
        "anim_type": "condenser",
        "principle": "Condense la vapeur V3 issue du 3e effet EV-103 (14.2 kPa, 60°C) au contact d'eau de refroidissement afin de maintenir le vide dans la ligne d'évaporation et récupérer le condensat.",
        "equations": [
            "Q_cond = m_V3 * (H_vap - h_liq) + m_V3 * Cp_liq * (T_sat - T_sub)",
            "m_eau_refr = Q_cond / (Cp_eau * dT_eau)",
        ],
        "dwsim_params": ["Fraction vapeur en sortie (0.0)", "Sous-refroidissement (°C)", "Température eau refroidissement", "Perte de charge"],
        "role_in_process": "Condense 2 121 kg/h de vapeur V3 et maintient la dépression à 14.2 kPa avec VP-101.",
    },
    {
        "id": "heater_cooler",
        "dwsim_name": "Heater / Cooler",
        "name_fr": "Réchauffeur / Refroidisseur Simple",
        "category": "Échangeurs & Thermique",
        "process_tags": ["DWSIM-HTR"],
        "anim_type": "heater",
        "principle": "Modifie l'enthalpie d'un courant matière unique en imposant soit une température de sortie, soit une charge thermique (Duty kW), soit une fraction vaporisée.",
        "equations": [
            "Q_duty = F * (H_out(T_out, P_out) - H_in(T_in, P_in))",
            "P_out = P_in - dP",
        ],
        "dwsim_params": ["Spécification (Outlet T / Duty / Vapor Fraction)", "Rendement thermique (%)", "Perte de charge dP"],
        "role_in_process": "Utilisable dans DWSIM pour modéliser le réchauffage chaudière S20 ou les bilans thermiques de refroidissement.",
    },
    {
        "id": "centrifuge",
        "dwsim_name": "Solid-Liquid Filter / Centrifuge",
        "name_fr": "Centrifugeuse Décanteuse / Essoreuse (S-101 / S-201)",
        "category": "Séparation Mécanique & Solides",
        "process_tags": ["S-101", "S-201"],
        "anim_type": "centrifuge",
        "principle": "Sépare les cristaux solides (NaCl ou KCl) de la liqueur-mère par force centrifuge (plusieurs centaines à milliers de g) avec lavage à l'eau pour éliminer l'humidité mère résiduelle.",
        "equations": [
            "Force centrifuge : F_c = m * omega² * r = G * m * g",
            "Efficacité séparation solide -> gâteau : eta_s -> ~99.5%",
            "Humidité résiduelle du gâteau : w_liq,gateau = 3 à 5 %",
        ],
        "dwsim_params": ["Efficacité de rétention solide (%)", "Humidité résiduelle gâteau (%)", "Débit eau de lavage", "Vitesse bol (rpm)"],
        "role_in_process": "S-101 sépare NaCl solide (S7 = 1 692 kg/h) ; S-201 sépare les cristaux de KCl (S13) de l'eau-mère S14.",
    },
    {
        "id": "rotary_dryer",
        "dwsim_name": "Solids Dryer (Rotary)",
        "name_fr": "Sécheur Rotatif à Air Chaud (D-201)",
        "category": "Séparation Mécanique & Solides",
        "process_tags": ["D-201"],
        "anim_type": "dryer",
        "principle": "Élimine l'humidité résiduelle du gâteau de KCl humide (S13) par contact direct à co-courant ou contre-courant avec de l'air chaud dans un tambour incliné en rotation muni de releveurs internes.",
        "equations": [
            "Évaporation eau : m_evap = m_solide * (X_in - X_out)",
            "Bilan enthalpique air-solide : m_air * (H_air,in - H_air,out) = m_evap * dH_vap + m_s * Cp_s * dT_s",
        ],
        "dwsim_params": ["Humidité finale cible (%)", "Température air chaud (°C)", "Temps de séjour / Inclinaison", "Vitesse rotation (rpm)"],
        "role_in_process": "Produit le KCl sec final S19 (559 kg/h à < 0.2% d'humidité, rendement 93.2%).",
    },
    {
        "id": "cyclone",
        "dwsim_name": "Cyclone Separator",
        "name_fr": "Séparateur Cyclone Gaz-Solide / Hydrocyclone",
        "category": "Séparation Mécanique & Solides",
        "process_tags": ["DWSIM-CYC"],
        "anim_type": "cyclone",
        "principle": "Sépare les particules solides d'un gaz ou d'un liquide par mouvement tourbillonnaire vortex sans pièces mobiles : les particules denses migrent vers la paroi conique et tombent en sousverse.",
        "equations": [
            "Diamètre de coupure d_50 = sqrt(9 * mu * W / (2 * pi * N_t * v_i * (rho_p - rho_f)))",
            "Perte de charge : dP = 0.5 * rho_f * v_i² * K_cyc",
        ],
        "dwsim_params": ["Diamètre cyclone (m)", "Nombre de spires efficaces", "Modèle efficacité (Lapple / Leith-Licht)", "Perte de charge"],
        "role_in_process": "Option DWSIM pour dépoussiérage de l'air humide en sortie du sécheur D-201 ou pré-épaississement de boues.",
    },
    {
        "id": "pump",
        "dwsim_name": "Centrifugal Pump",
        "name_fr": "Pompe Centrifuge & à Boues (P-100..P-203)",
        "category": "Mécanique des Fluides",
        "process_tags": ["P-100", "P-101", "P-102", "P-103", "P-104", "P-105", "P-106", "P-111", "P-112", "P-113", "P-201", "P-202", "P-203"],
        "anim_type": "pump",
        "principle": "Convertit l'énergie mécanique d'une roue à aubes (impeller) en énergie cinétique puis en pression statique pour vaincre les pertes de charge et les écarts de pression entre étages.",
        "equations": [
            "Puissance hydraulique : W_hyd = Q_v * (P_out - P_in)",
            "Puissance sur arbre : W_arbre = W_hyd / eta_pompe (ici eta = 75 %)",
            "NPSH disponible > NPSH requis (critique sur EV-103 sous vide !)",
        ],
        "dwsim_params": ["Pression de sortie (bar) ou dP", "Rendement global (%)", "Courbe H(Q) constructeur", "Vitesse rotation"],
        "role_in_process": "Assure l'alimentation P-100 (2 bar), transferts inter-effets, recirculation P-111..113, boues P-103/P-202 et recyclage P-203.",
    },
    {
        "id": "vacuum_pump",
        "dwsim_name": "Compressor / Vacuum Pump",
        "name_fr": "Pompe à Vide / Compresseur (VP-101 / VP-201)",
        "category": "Mécanique des Fluides",
        "process_tags": ["VP-101", "VP-201"],
        "anim_type": "vacuum_pump",
        "principle": "Extrait les gaz incondensables (air dissous, fuites) des condenseurs et cristalliseurs sous vide afin de maintenir les pressions réduites (14.2 kPa, 25.3 kPa, 8.3 kPa).",
        "equations": [
            "Travail polytropique/adiabatique : W = m * (k/(k-1)) * R * T_in * [(P_out/P_in)^((k-1)/k) - 1] / eta",
        ],
        "dwsim_params": ["Pression aspiration / refoulement", "Rendement adiabatique (%)", "Modèle thermodynamique"],
        "role_in_process": "VP-101 maintient le vide sur C-101/EV-103 ; VP-201 maintient le vide sur HX-101 / circuit V4.",
    },
    {
        "id": "valve",
        "dwsim_name": "Adiabatic Valve",
        "name_fr": "Vanne de Détente Isenthalpique (V-101 / V-102 / V-201)",
        "category": "Mécanique des Fluides",
        "process_tags": ["V-101", "V-102", "V-201"],
        "anim_type": "valve",
        "principle": "Crée une perte de charge contrôlée par étranglement pour abaisser la pression d'un courant liquide avant son entrée dans un étage sous vide, provoquant un flash adiabatique à enthalpie constante.",
        "equations": [
            "Détente isenthalpique : H_out = H_in",
            "Débit vanne : Q_v = C_v * Y * sqrt(dP / SG)",
        ],
        "dwsim_params": ["Pression de sortie imposée (kPa)", "Perte de charge dP", "Coefficient Cv / Ouverture (%)"],
        "role_in_process": "V-101 détend S3 à 14.2 kPa ; V-102 détend S8 vers CR-201 (25.3 kPa) ; V-201 détend S10 vers CR-202 (8.3 kPa).",
    },
    {
        "id": "pipe_segment",
        "dwsim_name": "Pipe Segment",
        "name_fr": "Conduite / Tuyauterie avec Pertes",
        "category": "Mécanique des Fluides",
        "process_tags": ["DWSIM-PIPE"],
        "anim_type": "pipe",
        "principle": "Calcule les pertes de charge par friction (Darcy-Weisbach) et les déperditions thermiques le long d'une canalisation de diamètre, longueur et rugosité donnés.",
        "equations": [
            "Darcy-Weisbach : dP = f * (L/D) * (rho * v² / 2) + rho * g * dZ",
            "Transfert thermique : Q_perte = U_pipe * pi * D * L * (T_fluide - T_amb)",
        ],
        "dwsim_params": ["Diamètre nominal (DN)", "Longueur & Élévation", "Rugosité interne", "Isolation thermique"],
        "role_in_process": "Permet de dimensionner la boucle de recyclage S16 et les conduites vapeur V1/V2/V3/V4.",
    },
    {
        "id": "flash_drum",
        "dwsim_name": "Gas-Liquid / Three-Phase Separator",
        "name_fr": "Ballon Séparateur Flash (V-L / Triphasique)",
        "category": "Évaporation & Cristallisation",
        "process_tags": ["DWSIM-FLASH"],
        "anim_type": "flash_drum",
        "principle": "Sépare par gravité (et dévésiculeur) la phase vapeur en tête et la phase liquide (ou liquide + solide) en fond à l'équilibre thermodynamique P-T ou P-H.",
        "equations": [
            "Équation de Rachford-Rice : sum(z_i * (K_i - 1) / (1 + beta*(K_i - 1))) = 0",
            "Vitesse critique de Souders-Brown : v_max = K_sb * sqrt((rho_L - rho_V) / rho_V)",
        ],
        "dwsim_params": ["Spécification Flash (PT / PH / PVF)", "Dimensionnement ballon", "Efficacité dévésiculeur"],
        "role_in_process": "Cœur thermodynamique des chambres de flash de EV-101..103 et CR-201..202.",
    },
    {
        "id": "mixer",
        "dwsim_name": "Stream Mixer",
        "name_fr": "Mélangeur de Courants (MIX-101)",
        "category": "Mélange & Division",
        "process_tags": ["MIX-101"],
        "anim_type": "mixer",
        "principle": "Combine deux ou plusieurs courants entrants (saumure fraîche S1 + recyclage S16) en un courant unique sortant à l'équilibre thermique et de pression.",
        "equations": [
            "Bilan massique : F_out = sum(F_k) ; w_i,out = sum(F_k * w_i,k) / F_out",
            "Bilan enthalpique : F_out * H_out = sum(F_k * H_k)",
            "P_out = min(P_k) (mode Minimum Pressure)",
        ],
        "dwsim_params": ["Règle de pression (Minimum / Maximum / Average)", "Nombre de ports d'entrée"],
        "role_in_process": "Mélange S1 (10 000 kg/h) et S16 recyclé (5 228 kg/h) pour produire S2 (15 228 kg/h).",
    },
    {
        "id": "splitter",
        "dwsim_name": "Stream Splitter",
        "name_fr": "Diviseur de Débit / Purge (SPL-101)",
        "category": "Mélange & Division",
        "process_tags": ["SPL-101"],
        "anim_type": "splitter",
        "principle": "Divise un courant entrant homogène (eau-mère S14) en deux sorties de même composition, température et pression selon un ratio massique défini.",
        "equations": [
            "F_purge = alpha * F_in ; F_recyclage = (1 - alpha) * F_in",
            "w_i,purge = w_i,recyclage = w_i,in",
        ],
        "dwsim_params": ["Ratio de division (Split Factor alpha)", "Débit spécifié de purge (kg/h)", "Contrôle sur MgCl2 max"],
        "role_in_process": "Maintient MgCl2 <= 10 % dans S14 en purgeant S15 (8.7 % = 500 kg/h) et recyclant S16 (5 228 kg/h).",
    },
    {
        "id": "component_separator",
        "dwsim_name": "Component Separator",
        "name_fr": "Séparateur Idéal par Composant",
        "category": "Mélange & Division",
        "process_tags": ["DWSIM-CSEP"],
        "anim_type": "component_separator",
        "principle": "Sépare théoriquement chaque espèce chimique vers le haut ou le bas selon des taux de séparation spécifiés, utile pour l'analyse de faisabilité ou le pré-design avant modélisation rigoureuse.",
        "equations": [
            "F_top,i = f_i * F_in,i ; F_bot,i = (1 - f_i) * F_in,i",
            "Q_req = H_top + H_bot - H_in",
        ],
        "dwsim_params": ["Fraction de récupération par composé", "Pression et température des sorties"],
        "role_in_process": "Permet de tester rapidement des cibles de récupération sélective NaCl vs KCl.",
    },
    {
        "id": "distillation_column",
        "dwsim_name": "Rigorous Distillation / Absorption Column",
        "name_fr": "Colonne à Plateaux (Distillation / Absorption)",
        "category": "Colonnes & Réacteurs",
        "process_tags": ["DWSIM-COL"],
        "anim_type": "column",
        "principle": "Met en contact à contre-courant une phase vapeur ascendante et une phase liquide descendante sur N étages théoriques (équations MESH : Mass, Equilibrium, Summation, Enthalpy).",
        "equations": [
            "MESH : L_j-1*x_j-1 + V_j+1*y_j+1 - L_j*x_j - V_j*y_j = 0",
            "Équilibre sur plateau j : y_i,j = K_i,j(T_j, P_j, x) * x_i,j",
        ],
        "dwsim_params": ["Nombre d'étages", "Taux de reflux", "Type de condenseur/rebouilleur", "Algorithme (Inside-Out / Naphtali-Sandholm)"],
        "role_in_process": "Disponible dans DWSIM pour la rectification ou le lavage des vapeurs acides/condensats si nécessaire.",
    },
    {
        "id": "conversion_reactor",
        "dwsim_name": "Conversion Reactor",
        "name_fr": "Réacteur à Conversion Imposée",
        "category": "Colonnes & Réacteurs",
        "process_tags": ["DWSIM-CRXN"],
        "anim_type": "reactor",
        "principle": "Calcule les débits de sortie à partir d'une stœchiométrie et d'un taux de conversion X(T) spécifiés pour le réactif limitant.",
        "equations": [
            "n_i,out = n_i,in + nu_i * X * n_limitant,in",
            "Q = sum(n_out*H_out) - sum(n_in*H_in)",
        ],
        "dwsim_params": ["Ensemble de réactions", "Mode thermique (Isotherme / Adiabatique)", "Courbe conversion X(T)"],
        "role_in_process": "Utilisable dans DWSIM pour représenter une précipitation stœchiométrique pilotée par conversion.",
    },
    {
        "id": "equilibrium_reactor",
        "dwsim_name": "Equilibrium / Gibbs Reactor",
        "name_fr": "Réacteur d'Équilibre & Minimisation de Gibbs",
        "category": "Colonnes & Réacteurs",
        "process_tags": ["DWSIM-ERXN"],
        "anim_type": "gibbs_reactor",
        "principle": "Détermine la composition d'équilibre chimique et de phases en résolvant les constantes d'équilibre K_eq(T) ou en minimisant l'énergie libre de Gibbs totale G = sum(n_i * mu_i).",
        "equations": [
            "Equilibre : prod(a_i ^ nu_i) = K_eq(T) = exp(-dG°(T) / (R*T))",
            "Minimisation Gibbs : min G(n) sous contraintes de conservation atomique",
        ],
        "dwsim_params": ["Base de réactions / Espèces autorisées", "Mode Gibbs vs Constante K", "Température et Pression"],
        "role_in_process": "Équivalent DWSIM direct de notre solveur PHREEQC Pitzer pour Halite, Sylvite et Carnallite.",
    },
    {
        "id": "cstr_pfr",
        "dwsim_name": "CSTR / PFR Kinetic Reactor",
        "name_fr": "Réacteurs Cinétiques (CSTR & PFR)",
        "category": "Colonnes & Réacteurs",
        "process_tags": ["DWSIM-KIN"],
        "anim_type": "cstr",
        "principle": "Intègre les vitesses de réaction cinétique r = k0 * exp(-Ea/RT) * prod(C_i^alpha) dans un réacteur parfaitement agité (CSTR) ou piston tubulaire (PFR).",
        "equations": [
            "CSTR : V = F_A0 * X_A / (-r_A)",
            "PFR : dF_A / dV = r_A(T, C)",
        ],
        "dwsim_params": ["Volume / Dimensions réacteur", "Cinétique Arrhenius (k0, Ea)", "Transfert thermique paroi"],
        "role_in_process": "Modélise la cinétique de croissance cristalline (nucléation + grossissement) dans un cristalliseur industriel.",
    },
    {
        "id": "recycle_block",
        "dwsim_name": "Recycle / Logical Block",
        "name_fr": "Bloc Logique de Recyclage (Boucle S16)",
        "category": "Contrôle & Logique DWSIM",
        "process_tags": ["REC-S16"],
        "anim_type": "recycle",
        "principle": "Ferme les boucles de recyclage matière/énergie dans un simulateur séquentiel modulaire en itérant sur un courant coupé (tear stream S16) jusqu'à convergence via accélération de Wegstein ou substitution directe.",
        "equations": [
            "Accélération de Wegstein : x_{k+1} = q * x_k + (1 - q) * g(x_k)",
            "Critère d'arrêt : ||S16_calc - S16_est|| / ||S16_calc|| < tol (1e-4)",
        ],
        "dwsim_params": ["Tolérance débit / température / composition", "Nombre max d'itérations", "Facteur d'amortissement Wegstein"],
        "role_in_process": "Fait converger le débit S16 (~5 228 kg/h à 10% MgCl2) entre SPL-101 et MIX-101.",
    },
    {
        "id": "adjust_controller",
        "dwsim_name": "Adjust / Spec / PID Controller",
        "name_fr": "Contrôleur Adjust / Spécification (Contrôle MgCl2)",
        "category": "Contrôle & Logique DWSIM",
        "process_tags": ["ADJ-MG"],
        "anim_type": "controller",
        "principle": "Modifie automatiquement une variable manipulée (ex : taux de purge SPL-101) afin de maintenir une variable contrôlée sur une consigne (ex : w_MgCl2 <= 10 % dans S14).",
        "equations": [
            "Erreur : e = y_consigne - y_mesure",
            "Recherche de racine (Newton / Sécante / Brent) sur f(u_manip) = 0",
        ],
        "dwsim_params": ["Variable manipulée", "Variable mesurée & Valeur cible", "Bornes min/max & Tolérance"],
        "role_in_process": "Régule automatiquement la purge S15 pour éviter le seuil de cristallisation de la carnallite.",
    },
]


def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialise la base de données SQLite modérée avec les données par défaut si vide."""
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS compounds (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                name_fr TEXT NOT NULL,
                formula TEXT NOT NULL,
                cas TEXT,
                phase TEXT,
                molar_mass REAL NOT NULL,
                tc_k REAL,
                pc_bar REAL,
                omega REAL,
                dhf_kj_mol REAL,
                dgf_kj_mol REAL,
                cp_j_mol_k REAL,
                density_kg_m3 REAL,
                antoine_a REAL,
                antoine_b REAL,
                antoine_c REAL,
                uniquac_r REAL,
                uniquac_q REAL,
                role TEXT
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS reactions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                equation TEXT NOT NULL,
                type TEXT NOT NULL,
                phase TEXT NOT NULL,
                log_k_25c REAL NOT NULL,
                dh_rxn_kj_mol REAL NOT NULL,
                stoich_json TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1,
                conversion_factor REAL NOT NULL DEFAULT 1.0,
                notes TEXT
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS scenarios (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                inputs_json TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS complaints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ticket_code TEXT NOT NULL,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL,
                organization TEXT,
                module TEXT NOT NULL,
                priority TEXT NOT NULL,
                subject TEXT NOT NULL,
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Enregistrée',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        # Peuplement initial des composés
        cur.execute("SELECT COUNT(*) FROM compounds")
        if cur.fetchone()[0] == 0:
            for c in DEFAULT_COMPOUNDS:
                cur.execute(
                    """
                    INSERT INTO compounds (
                        id, name, name_fr, formula, cas, phase, molar_mass,
                        tc_k, pc_bar, omega, dhf_kj_mol, dgf_kj_mol, cp_j_mol_k,
                        density_kg_m3, antoine_a, antoine_b, antoine_c,
                        uniquac_r, uniquac_q, role
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        c["id"], c["name"], c["name_fr"], c["formula"], c["cas"],
                        c["phase"], c["molar_mass"], c["tc_k"], c["pc_bar"], c["omega"],
                        c["dhf_kj_mol"], c["dgf_kj_mol"], c["cp_j_mol_k"],
                        c["density_kg_m3"], c["antoine_a"], c["antoine_b"],
                        c["antoine_c"], c["uniquac_r"], c["uniquac_q"], c["role"],
                    ),
                )

        # Peuplement initial des réactions
        cur.execute("SELECT COUNT(*) FROM reactions")
        if cur.fetchone()[0] == 0:
            for r in DEFAULT_REACTIONS:
                cur.execute(
                    """
                    INSERT INTO reactions (
                        id, name, equation, type, phase, log_k_25c,
                        dh_rxn_kj_mol, stoich_json, active, conversion_factor, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        r["id"], r["name"], r["equation"], r["type"], r["phase"],
                        r["log_k_25c"], r["dh_rxn_kj_mol"], json.dumps(r["stoich"]),
                        r["active"], r["conversion_factor"], r["notes"],
                    ),
                )

        # Peuplement initial des scénarios
        # Les scénarios par défaut sont toujours resynchronisés avec NOMINAL_INPUTS (données PFD)
        for s in DEFAULT_SCENARIOS:
            cur.execute(
                """
                INSERT INTO scenarios (id, name, description, inputs_json)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    description = excluded.description,
                    inputs_json = excluded.inputs_json
                """,
                (s["id"], s["name"], s["description"], json.dumps(s["inputs"])),
            )

        conn.commit()
    finally:
        conn.close()


def get_compounds() -> List[Dict[str, Any]]:
    init_db()
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM compounds ORDER BY rowid").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def update_compound(comp_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    allowed = {
        "molar_mass", "cp_j_mol_k", "density_kg_m3",
        "dhf_kj_mol", "dgf_kj_mol", "uniquac_r", "uniquac_q", "role"
    }
    fields = {k: v for k, v in updates.items() if k in allowed}
    if not fields:
        return {"updated": False}
    conn = get_connection()
    try:
        set_clause = ", ".join(f"{k} = ?" for k in fields)
        values = list(fields.values()) + [comp_id]
        conn.execute(f"UPDATE compounds SET {set_clause} WHERE id = ?", values)
        conn.commit()
        row = conn.execute("SELECT * FROM compounds WHERE id = ?", (comp_id,)).fetchone()
        return {"updated": True, "compound": dict(row) if row else None}
    finally:
        conn.close()


def get_reactions() -> List[Dict[str, Any]]:
    init_db()
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM reactions ORDER BY rowid").fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["stoich"] = json.loads(d.pop("stoich_json"))
            res.append(d)
        return res
    finally:
        conn.close()


def update_reaction(rxn_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    allowed = {"log_k_25c", "dh_rxn_kj_mol", "active", "conversion_factor", "notes"}
    fields = {k: v for k, v in updates.items() if k in allowed}
    if not fields:
        return {"updated": False}
    conn = get_connection()
    try:
        set_clause = ", ".join(f"{k} = ?" for k in fields)
        values = list(fields.values()) + [rxn_id]
        conn.execute(f"UPDATE reactions SET {set_clause} WHERE id = ?", values)
        conn.commit()
        row = conn.execute("SELECT * FROM reactions WHERE id = ?", (rxn_id,)).fetchone()
        if not row:
            return {"updated": False}
        d = dict(row)
        d["stoich"] = json.loads(d.pop("stoich_json"))
        return {"updated": True, "reaction": d}
    finally:
        conn.close()


def get_scenarios() -> List[Dict[str, Any]]:
    init_db()
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM scenarios ORDER BY created_at ASC").fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["inputs"] = json.loads(d.pop("inputs_json"))
            res.append(d)
        return res
    finally:
        conn.close()


def save_scenario(scenario_id: str, name: str, description: str, inputs: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO scenarios (id, name, description, inputs_json)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                description = excluded.description,
                inputs_json = excluded.inputs_json
            """,
            (scenario_id, name, description, json.dumps(inputs)),
        )
        conn.commit()
        return {"saved": True, "id": scenario_id}
    finally:
        conn.close()


def get_unit_operations_catalog() -> List[Dict[str, Any]]:
    return UNIT_OPERATIONS_CATALOG


def add_compound(comp: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    cid = str(comp.get("id") or comp.get("formula") or "COMP").strip()
    if not cid:
        return {"added": False, "error": "ID composé requis"}
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO compounds (
                id, name, name_fr, formula, cas, phase, molar_mass,
                tc_k, pc_bar, omega, dhf_kj_mol, dgf_kj_mol, cp_j_mol_k,
                density_kg_m3, antoine_a, antoine_b, antoine_c,
                uniquac_r, uniquac_q, role
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name_fr = excluded.name_fr,
                cp_j_mol_k = excluded.cp_j_mol_k,
                density_kg_m3 = excluded.density_kg_m3
            """,
            (
                cid,
                comp.get("name", cid),
                comp.get("name_fr", cid),
                comp.get("formula", cid),
                comp.get("cas", "Custom"),
                comp.get("phase", "Aqueous"),
                float(comp.get("molar_mass", 58.0)),
                float(comp.get("tc_k", 1500.0)),
                float(comp.get("pc_bar", 100.0)),
                float(comp.get("omega", 0.1)),
                float(comp.get("dhf_kj_mol", -200.0)),
                float(comp.get("dgf_kj_mol", -180.0)),
                float(comp.get("cp_j_mol_k", 55.0)),
                float(comp.get("density_kg_m3", 1500.0)),
                float(comp.get("antoine_a", 0.0)),
                float(comp.get("antoine_b", 0.0)),
                float(comp.get("antoine_c", 0.0)),
                float(comp.get("uniquac_r", 2.0)),
                float(comp.get("uniquac_q", 2.0)),
                comp.get("role", "Composé ajouté par l'utilisateur dans DWSIM"),
            ),
        )
        conn.commit()
        return {"added": True, "id": cid, "compounds": get_compounds()}
    finally:
        conn.close()


def add_reaction(rxn: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    rid = str(rxn.get("id") or f"RXN-CUSTOM-{len(get_reactions()) + 1}").strip()
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO reactions (
                id, name, equation, type, phase, log_k_25c,
                dh_rxn_kj_mol, stoich_json, active, conversion_factor, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                equation = excluded.equation,
                log_k_25c = excluded.log_k_25c,
                dh_rxn_kj_mol = excluded.dh_rxn_kj_mol
            """,
            (
                rid,
                rxn.get("name", "Nouvelle réaction DWSIM"),
                rxn.get("equation", "A + B <-> C"),
                rxn.get("type", "Equilibrium (Precipitation)"),
                rxn.get("phase", "Aqueous -> Solid"),
                float(rxn.get("log_k_25c", 1.0)),
                float(rxn.get("dh_rxn_kj_mol", 5.0)),
                json.dumps(rxn.get("stoich", {"KCl": 1.0})),
                int(rxn.get("active", 1)),
                float(rxn.get("conversion_factor", 1.0)),
                rxn.get("notes", "Réaction ajoutée depuis le gestionnaire DWSIM"),
            ),
        )
        conn.commit()
        return {"added": True, "id": rid, "reactions": get_reactions()}
    finally:
        conn.close()


def create_complaint(data: Dict[str, Any]) -> Dict[str, Any]:
    init_db()
    full_name = str(data.get("full_name", "")).strip()
    email = str(data.get("email", "")).strip()
    organization = str(data.get("organization", "")).strip()
    module = str(data.get("module", "Général")).strip()
    priority = str(data.get("priority", "Normale")).strip()
    subject = str(data.get("subject", "")).strip()
    message = str(data.get("message", "")).strip()
    if not full_name or not email or not message:
        return {"saved": False, "error": "Nom, email et message sont obligatoires."}

    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM complaints")
        count = cur.fetchone()[0] + 1
        ticket = f"REC-2026-{count:04d}"
        cur.execute(
            """
            INSERT INTO complaints (
                ticket_code, full_name, email, organization,
                module, priority, subject, message, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ticket,
                full_name,
                email,
                organization or "FST / Industrie",
                module,
                priority,
                subject or "Réclamation utilisateur",
                message,
                "Enregistrée",
            ),
        )
        conn.commit()
        return {"saved": True, "ticket_code": ticket, "complaints": get_complaints()}
    finally:
        conn.close()


def get_complaints(limit: int = 25) -> List[Dict[str, Any]]:
    init_db()
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT id, ticket_code, full_name, email, organization, module, priority, subject, message, status, created_at "
            "FROM complaints ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()
