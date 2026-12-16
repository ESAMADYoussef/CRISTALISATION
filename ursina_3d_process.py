"""Simulation 3D interactive du procédé KCl avec Ursina Engine + phreeqpython.

Lancement :
    python ursina_3d_process.py                     # Procédé complet (lit le dernier état ou calcule nominal)
    python ursina_3d_process.py --state state.json  # Procédé complet avec état injecté
    python ursina_3d_process.py --unit-op evaporator # Vue focalisée sur une opération unitaire DWSIM
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List

try:
    from ursina import (
        Ursina,
        Entity,
        Text,
        Button,
        EditorCamera,
        DirectionalLight,
        AmbientLight,
        camera,
        color,
        window,
        time as ursina_time,
        application,
        Vec3,
    )
    HAS_URSINA = True
except Exception as exc:
    HAS_URSINA = False
    URSINA_ERR = str(exc)

from simulation.flowsheet_solver import solve_flowsheet


def load_simulation_state(state_path: str | None) -> Dict[str, Any]:
    if state_path and Path(state_path).exists():
        try:
            with open(state_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return solve_flowsheet(run_phreeqc=True)


def run_plant_3d(state: Dict[str, Any], unit_op_focus: str | None = None) -> None:
    if not HAS_URSINA:
        print("ERREUR: Ursina Engine n'est pas installé.")
        print(f"Détail : {URSINA_ERR}")
        print("Installez avec : pip install ursina phreeqpython")
        sys.exit(1)

    app = Ursina(
        title="Ursina pour la 3D + phreeqpython — Séparation sélective KCl (G02)",
        borderless=False,
        vsync=True,
    )

    # Palette Beige & Blanc
    BEIGE_BG = color.rgb(245, 239, 228)
    BEIGE_FLOOR = color.rgb(235, 226, 211)
    WHITE_VESSEL = color.rgb(252, 250, 246)
    TAUPE_TRIM = color.rgb(138, 108, 79)
    COPPER_ACCENT = color.rgb(176, 114, 68)
    BLUE_PIPE = color.rgb(58, 115, 173)
    PINK_STEAM = color.rgb(198, 92, 130)
    GREEN_COOL = color.rgb(66, 145, 104)
    ORANGE_AIR = color.rgb(212, 132, 54)
    KCL_CRYSTAL = color.rgb(246, 224, 178)
    NACL_CRYSTAL = color.rgb(255, 255, 255)
    DARK_TEXT = color.rgb(48, 41, 34)

    window.color = BEIGE_BG
    AmbientLight(color=color.rgba(255, 250, 240, 175))
    sun = DirectionalLight()
    sun.look_at(Vec3(1, -2, 1))

    # Sol beige quadrillé
    Entity(
        model="plane",
        scale=(80, 1, 50),
        color=BEIGE_FLOOR,
        texture="white_cube",
        texture_scale=(40, 25),
        position=(0, 0, 0),
    )

    # Si mode focalisé sur une opération unitaire seule
    if unit_op_focus:
        _build_single_unit_op_scene(unit_op_focus, BEIGE_BG, WHITE_VESSEL, COPPER_ACCENT, BLUE_PIPE, PINK_STEAM, ORANGE_AIR, DARK_TEXT)
        EditorCamera()
        app.run()
        return

    kpis = state.get("kpis", {})
    streams = state.get("streams", {})
    phreeqc = state.get("phreeqc", {})

    animated_rotors: List[Dict[str, Any]] = []
    flow_particles: List[Dict[str, Any]] = []

    def make_vessel(tag: str, x: float, z: float, radius: float, height: float, col: Any, label: str) -> Entity:
        base = Entity(
            model="cylinder",
            scale=(radius * 2, height, radius * 2),
            position=(x, height / 2 + 0.3, z),
            color=col,
        )
        # Dôme supérieur
        Entity(
            model="sphere",
            scale=(radius * 2, radius * 0.9, radius * 2),
            position=(x, height + 0.3, z),
            color=TAUPE_TRIM,
        )
        # Anneau support
        Entity(
            model="cylinder",
            scale=(radius * 2.15, 0.25, radius * 2.15),
            position=(x, 0.35, z),
            color=COPPER_ACCENT,
        )
        Text(
            text=f"{tag}\n{label}",
            position=(x, height + 1.8, z),
            world_space=True,
            scale=12,
            billboard=True,
            origin=(0, 0),
            color=DARK_TEXT,
        )
        return base

    def make_pipe(p1: Tuple[float, float, float], p2: Tuple[float, float, float], col: Any, radius: float = 0.12, n_particles: int = 4) -> None:
        v1 = Vec3(*p1)
        v2 = Vec3(*p2)
        mid = (v1 + v2) / 2
        dist = (v2 - v1).length()
        if dist < 0.05:
            return
        pipe = Entity(
            model="cube",
            position=mid,
            scale=(radius * 2, radius * 2, dist),
            color=col,
        )
        pipe.look_at(v2)
        for i in range(n_particles):
            part = Entity(
                model="sphere",
                scale=radius * 2.4,
                color=color.white if col == PINK_STEAM else col.tint(0.3),
                position=v1,
            )
            flow_particles.append({"entity": part, "start": v1, "end": v2, "phase": i / max(1, n_particles), "speed": 0.45})

    # === 1. ALIMENTATION S1, P-100, MIX-101, HX-101 ===
    make_vessel("S1", -18, 4, 1.4, 3.2, WHITE_VESSEL, f"{streams.get('S1', {}).get('mass_flow_kgh', 10000):.0f} kg/h")
    make_vessel("MIX-101", -13.5, 4, 0.9, 2.0, COPPER_ACCENT, f"S2: {streams.get('S2', {}).get('mass_flow_kgh', 15228):.0f} kg/h")
    # Préchauffeur HX-101 horizontal
    Entity(model="cylinder", rotation_z=90, scale=(1.3, 2.8, 1.3), position=(-9.5, 1.5, 4), color=WHITE_VESSEL)
    Text(text="HX-101\n25->47°C", position=(-9.5, 3.0, 4), world_space=True, scale=11, billboard=True, origin=(0, 0), color=DARK_TEXT)

    # === 2. ÉVAPORATION TRIPLE EFFET : EV-103 -> EV-102 -> EV-101 ===
    ev_specs = [
        ("EV-103", -4.5, 4, f"60°C · V3={streams.get('V3', {}).get('vapor_kgh', 2121):.0f}"),
        ("EV-102", 0.5, 4, f"80°C · V2={streams.get('V2', {}).get('vapor_kgh', 2423):.0f}"),
        ("EV-101", 5.5, 4, f"100°C · V1={streams.get('V1', {}).get('vapor_kgh', 2610):.0f}"),
    ]
    for tag, x, z, lbl in ev_specs:
        make_vessel(tag, x, z, 1.25, 4.2, WHITE_VESSEL, lbl)
        # Bulles/vapeur animées au sommet
        plume = Entity(model="sphere", scale=0.8, position=(x, 5.2, z), color=PINK_STEAM)
        animated_rotors.append({"entity": plume, "mode": "pulse", "base_y": 5.1, "amp": 0.4})

    # Condenseur C-101 au-dessus de EV-103
    make_vessel("C-101", -4.5, 9.2, 0.9, 2.0, GREEN_COOL, "Condenseur")

    # Centrifugeuse NaCl S-101 & tas NaCl S7
    s101_drum = Entity(model="cylinder", scale=(1.8, 1.5, 1.8), position=(11.0, 1.4, 4), color=TAUPE_TRIM)
    animated_rotors.append({"entity": s101_drum, "mode": "spin_y", "speed": 260})
    Text(text=f"S-101 NaCl\nS7: {kpis.get('nacl_s7_kgh', 1692):.0f} kg/h", position=(11.0, 3.3, 4), world_space=True, scale=11, billboard=True, origin=(0, 0), color=DARK_TEXT)
    Entity(model="cone", scale=(2.2, 1.2, 2.2), position=(14.5, 0.6, 4), color=NACL_CRYSTAL)
    Text(text="NaCl (S7)", position=(14.5, 2.1, 4), world_space=True, scale=10, billboard=True, origin=(0, 0), color=DARK_TEXT)

    # === 3. CRISTALLISATION 3 ÉTAGES : CR-201 -> CR-202 -> CR-203 ===
    cr_specs = [
        ("CR-201", 11.0, -4.5, f"75°C · KCl {state.get('unit_ops', {}).get('CR-201', {}).get('kcl_ppt_kgh', 115):.0f}"),
        ("CR-202", 5.5, -4.5, f"50°C · KCl {state.get('unit_ops', {}).get('CR-202', {}).get('kcl_ppt_kgh', 229):.0f}"),
        ("CR-203", 0.0, -4.5, f"25°C · KCl {state.get('unit_ops', {}).get('CR-203', {}).get('kcl_ppt_kgh', 215):.0f}"),
    ]
    for tag, x, z, lbl in cr_specs:
        make_vessel(tag, x, z, 1.25, 3.2, WHITE_VESSEL, lbl)
        impeller = Entity(model="cube", scale=(1.7, 0.16, 0.3), position=(x, 1.5, z), color=KCL_CRYSTAL)
        animated_rotors.append({"entity": impeller, "mode": "spin_y", "speed": 150})

    # === 4. CENTRIFUGEUSE KCl S-201, SÉCHEUR D-201, DIVISEUR SPL-101 ===
    s201_drum = Entity(model="cylinder", scale=(1.7, 1.4, 1.7), position=(-5.5, 1.4, -4.5), color=TAUPE_TRIM)
    animated_rotors.append({"entity": s201_drum, "mode": "spin_y", "speed": 280})
    Text(text="S-201 KCl", position=(-5.5, 3.1, -4.5), world_space=True, scale=11, billboard=True, origin=(0, 0), color=DARK_TEXT)

    # Sécheur rotatif D-201
    dryer = Entity(model="cylinder", rotation_z=84, scale=(1.3, 3.4, 1.3), position=(-5.5, 1.4, -9.2), color=ORANGE_AIR)
    animated_rotors.append({"entity": dryer, "mode": "spin_x", "speed": 80})
    Text(text=f"D-201 Sécheur\nS19: {kpis.get('kcl_s19_kgh', 559):.0f} kg/h ({kpis.get('kcl_yield_pct', 93.2):.1f}%)", position=(-5.5, 3.3, -9.2), world_space=True, scale=11, billboard=True, origin=(0, 0), color=DARK_TEXT)
    Entity(model="cone", scale=(2.0, 1.2, 2.0), position=(-10.0, 0.6, -9.2), color=KCL_CRYSTAL)
    Text(text="KCl Sec (S19)", position=(-10.0, 2.0, -9.2), world_space=True, scale=10, billboard=True, origin=(0, 0), color=DARK_TEXT)

    # Diviseur SPL-101 + Purge S15
    make_vessel("SPL-101", -12.0, -4.5, 0.85, 1.8, COPPER_ACCENT, f"Purge S15: {kpis.get('purge_s15_kgh', 500):.0f}")

    # === TUYAUTERIES COULEUR PFD ===
    make_pipe((-16.6, 1.2, 4), (-14.4, 1.2, 4), BLUE_PIPE)
    make_pipe((-12.6, 1.2, 4), (-10.8, 1.5, 4), BLUE_PIPE)
    make_pipe((-8.2, 1.5, 4), (-5.8, 1.5, 4), BLUE_PIPE)
    make_pipe((-3.2, 1.2, 4), (-0.8, 1.2, 4), BLUE_PIPE)
    make_pipe((1.8, 1.2, 4), (4.2, 1.2, 4), BLUE_PIPE)
    make_pipe((6.8, 1.2, 4), (10.1, 1.4, 4), BLUE_PIPE)
    make_pipe((11.9, 1.4, 4), (13.6, 0.8, 4), NACL_CRYSTAL, 0.09, 3)

    # Ligne cristallisation S8 -> CR-201 -> CR-202 -> CR-203 -> S-201
    make_pipe((11.0, 1.2, 3.0), (11.0, 1.2, -3.2), BLUE_PIPE)
    make_pipe((9.7, 1.2, -4.5), (6.8, 1.2, -4.5), BLUE_PIPE)
    make_pipe((4.2, 1.2, -4.5), (1.3, 1.2, -4.5), BLUE_PIPE)
    make_pipe((-1.3, 1.2, -4.5), (-4.6, 1.2, -4.5), BLUE_PIPE)
    make_pipe((-5.5, 1.4, -5.4), (-5.5, 1.4, -7.8), KCL_CRYSTAL, 0.1, 3)
    make_pipe((-7.2, 1.2, -9.2), (-9.2, 0.8, -9.2), KCL_CRYSTAL, 0.1, 3)

    # Eau-mère S14 -> SPL-101 -> Recyclage S16 vers MIX-101
    make_pipe((-6.4, 1.2, -4.5), (-11.1, 1.2, -4.5), BLUE_PIPE)
    make_pipe((-12.8, 1.2, -4.5), (-13.5, 1.2, 3.1), BLUE_PIPE, 0.12, 6)

    # Vapeurs V1, V2, V3 et flash V4 (rose)
    make_pipe((5.5, 4.8, 4), (0.5, 3.6, 4), PINK_STEAM, 0.14, 4)
    make_pipe((0.5, 4.8, 4), (-4.5, 3.6, 4), PINK_STEAM, 0.14, 4)
    make_pipe((-4.5, 4.8, 4), (-4.5, 8.2, 9.2), PINK_STEAM, 0.14, 4)
    make_pipe((11.0, 3.8, -4.5), (-9.5, 2.3, 4), PINK_STEAM, 0.10, 6)

    # === HUD BEIGE & BLANC ===
    ph_engine = phreeqc.get("engine", "Pitzer / Extended UNIQUAC")
    hud_panel = Entity(
        parent=camera.ui,
        model="quad",
        scale=(0.55, 0.25),
        position=(-0.59, 0.35),
        color=color.rgba(255, 252, 246, 225),
    )
    Text(
        parent=camera.ui,
        text=(
            f"URSINA 3D + PHREEQPYTHON · PROCÉDÉ KCl (G02)\n"
            f"Moteur : {ph_engine}\n"
            f"KCl sec S19 : {kpis.get('kcl_s19_kgh', 559):.1f} kg/h (Rdt {kpis.get('kcl_yield_pct', 93.2):.1f}%)\n"
            f"NaCl S7     : {kpis.get('nacl_s7_kgh', 1692):.1f} kg/h  |  Évap : {kpis.get('total_evap_kgh', 7154):.0f} kg/h\n"
            f"MgCl2 (S14) : {kpis.get('mgcl2_s14_pct', 10.0):.2f}%  |  Purge S15 : {kpis.get('purge_s15_kgh', 500):.0f} kg/h\n"
            f"Caméra : Clic droit + WASD pour naviguer librement"
        ),
        position=(-0.84, 0.45),
        scale=0.82,
        color=DARK_TEXT,
    )

    cam_ctrl = EditorCamera()
    cam_ctrl.position = (0, 6, -2)
    cam_ctrl.rotation_x = 28

    def set_cam(pos: Tuple[float, float, float], rot_x: float) -> None:
        cam_ctrl.position = pos
        cam_ctrl.rotation = (rot_x, 0, 0)

    # Boutons caméra rapides en bas
    presets = [
        ("Vue Générale", (-0.5, 6, -2), 28, -0.55),
        ("Triple Effet EV", (0.5, 4, 2), 22, -0.25),
        ("Cristallisation CR", (5.5, 3, -7), 24, 0.08),
        ("Sécheur & Purge", (-8.5, 3, -7), 24, 0.42),
    ]
    for label, p, rx, bx in presets:
        b = Button(text=label, scale=(0.24, 0.055), position=(bx, -0.44), color=COPPER_ACCENT, text_color=color.white)
        b.on_click = lambda pos=p, r=rx: set_cam(pos, r)

    class PlantAnimator(Entity):
        def update(self) -> None:
            dt = ursina_time.dt
            t = ursina_time.time()
            for item in animated_rotors:
                mode = item["mode"]
                ent = item["entity"]
                if mode == "spin_y":
                    ent.rotation_y += item["speed"] * dt
                elif mode == "spin_x":
                    ent.rotation_x += item["speed"] * dt
                elif mode == "pulse":
                    ent.y = item["base_y"] + math.sin(t * 2.5) * item["amp"]

            for fp in flow_particles:
                fp["phase"] = (fp["phase"] + dt * fp["speed"]) % 1.0
                fp["entity"].position = fp["start"].lerp(fp["end"], fp["phase"])

    PlantAnimator()
    app.run()


def _build_single_unit_op_scene(
    unit_op: str,
    bg: Any,
    white_col: Any,
    copper_col: Any,
    blue_col: Any,
    pink_col: Any,
    orange_col: Any,
    dark_text: Any,
) -> None:
    """Construit une animation 3D dédiée pour une opération unitaire DWSIM sélectionnée."""
    vessel = Entity(model="cylinder", scale=(2.8, 4.5, 2.8), position=(0, 2.5, 0), color=white_col)
    rotor = Entity(model="cube", scale=(2.2, 0.25, 0.4), position=(0, 2.2, 0), color=copper_col)
    Text(
        parent=camera.ui,
        text=f"Opération Unitaire DWSIM : {unit_op.upper()} (Vue 3D Ursina)\nUtilisez la souris + WASD pour inspecter en 360°",
        position=(-0.82, 0.44),
        scale=0.95,
        color=dark_text,
    )

    # Particules d'écoulement internes/externes
    inlet = Entity(model="cylinder", rotation_z=90, scale=(0.45, 2.5, 0.45), position=(-2.6, 3.2, 0), color=blue_col)
    outlet = Entity(model="cylinder", rotation_z=90, scale=(0.45, 2.5, 0.45), position=(2.6, 1.5, 0), color=orange_col if "dryer" in unit_op else pink_col)
    _ = (vessel, inlet, outlet)

    class OpAnimator(Entity):
        def update(self) -> None:
            rotor.rotation_y += 180 * ursina_time.dt

    OpAnimator()


def main() -> None:
    parser = argparse.ArgumentParser(description="Ursina 3D + phreeqpython — Simulation Procédé KCl")
    parser.add_argument("--state", type=str, default=None, help="Chemin du fichier JSON d'état")
    parser.add_argument("--unit-op", type=str, default=None, help="ID d'opération unitaire DWSIM à inspecter")
    args = parser.parse_args()
    state = load_simulation_state(args.state)
    run_plant_3d(state, unit_op_focus=args.unit_op)


if __name__ == "__main__":
    main()
